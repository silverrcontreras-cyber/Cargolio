import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const now = new Date();

  // Load global reminder schedule from platform_settings
  const { data: settingsRows } = await supabase
    .from("platform_settings")
    .select("key, value")
    .in("key", ["trial_reminder_schedule", "trial_grace_period_days", "trial_auto_convert_to_paid"]);

  const settings: Record<string, string> = {};
  for (const row of settingsRows ?? []) {
    settings[row.key] = row.value;
  }

  const globalSchedule = (settings.trial_reminder_schedule || "14,7,3,1,0")
    .split(",")
    .map(Number)
    .filter((n) => !isNaN(n));
  const gracePeriodDays = parseInt(settings.trial_grace_period_days || "7");

  // Fetch all tenants on trial
  const { data: tenants, error } = await supabase
    .from("tenants")
    .select(`
      id, name, billing_email, email, trial_ends_at, trial_reminder_sent,
      trial_plan_id, trial_auto_convert, stripe_customer_id, trial_payment_method_id,
      plan_id
    `)
    .eq("subscription_status", "trial")
    .not("trial_ends_at", "is", null);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let sent = 0;
  let expired = 0;
  let converted = 0;
  let suspended = 0;

  for (const tenant of tenants ?? []) {
    const trialEnd = new Date(tenant.trial_ends_at);
    const msRemaining = trialEnd.getTime() - now.getTime();
    const daysRemaining = Math.ceil(msRemaining / 86_400_000);

    // ── Trial expired — handle auto-conversion or suspension ───────────────
    if (daysRemaining < 0) {
      const autoConvert = tenant.trial_auto_convert ?? (settings.trial_auto_convert_to_paid === "true");

      if (autoConvert && tenant.stripe_customer_id && tenant.trial_payment_method_id) {
        // Attempt to create a Stripe subscription with the saved payment method
        // The actual Stripe subscription creation happens in the webhook handler
        // when checkout.session.completed fires. Here we mark for conversion.
        await supabase
          .from("tenants")
          .update({
            subscription_status: "past_due",
            grace_period_ends_at: new Date(now.getTime() + gracePeriodDays * 86_400_000).toISOString(),
          })
          .eq("id", tenant.id);

        await supabase.from("billing_events").insert({
          tenant_id: tenant.id,
          event_type: "payment_failed",
          description: "Trial ended — attempting to convert to paid subscription",
          metadata: { auto_convert: true, grace_period_days: gracePeriodDays },
        });

        // Note: The actual Stripe charge happens via a separate cron/edge function
        // that creates the subscription. The webhook then updates the tenant status.
        converted++;
      } else {
        // No auto-convert or no payment method — suspend
        await supabase
          .from("tenants")
          .update({
            subscription_status: "suspended",
            grace_period_ends_at: new Date(now.getTime() + gracePeriodDays * 86_400_000).toISOString(),
          })
          .eq("id", tenant.id);

        await supabase.from("billing_events").insert({
          tenant_id: tenant.id,
          event_type: "suspended",
          description: "Trial ended — subscription suspended (no payment method or auto-convert disabled)",
          metadata: { grace_period_days: gracePeriodDays },
        });

        suspended++;
      }

      // Log trial_expired event
      await supabase.from("billing_events").insert({
        tenant_id: tenant.id,
        event_type: "trial_expired",
        description: "Trial period ended",
        metadata: { days_remaining: daysRemaining },
      });

      expired++;
      continue;
    }

    // ── Send reminders based on per-plan or global schedule ────────────────
    const { data: plan } = await supabase
      .from("subscription_plans")
      .select("trial_reminder_schedule")
      .eq("id", tenant.trial_plan_id || tenant.plan_id)
      .maybeSingle();

    const schedule = plan?.trial_reminder_schedule ?? globalSchedule;
    const alreadySent: number[] = tenant.trial_reminder_sent ?? [];
    const shouldSend = schedule.filter(
      (d: number) => daysRemaining <= d && !alreadySent.includes(d)
    );

    for (const day of shouldSend) {
      const reminderText = day === 0
        ? "Trial ends today"
        : `${day} day${day > 1 ? "s" : ""} remaining`;

      await supabase.from("billing_events").insert({
        tenant_id: tenant.id,
        event_type: "trial_reminder_sent",
        description: `Trial reminder — ${reminderText}`,
        metadata: { days_remaining: daysRemaining, reminder_threshold: day },
      });

      // Mark as sent
      await supabase
        .from("tenants")
        .update({ trial_reminder_sent: [...alreadySent, day] })
        .eq("id", tenant.id);

      sent++;
    }
  }

  // ── Check grace periods for past_due tenants ────────────────────────────
  const { data: pastDueTenants } = await supabase
    .from("tenants")
    .select("id, name, grace_period_ends_at")
    .eq("subscription_status", "past_due")
    .not("grace_period_ends_at", "is", null);

  for (const t of pastDueTenants ?? []) {
    if (new Date(t.grace_period_ends_at) < now) {
      // Grace period expired — suspend
      await supabase
        .from("tenants")
        .update({ subscription_status: "suspended" })
        .eq("id", t.id);

      await supabase.from("billing_events").insert({
        tenant_id: t.id,
        event_type: "suspended",
        description: "Subscription suspended — grace period expired after failed payment",
      });

      suspended++;
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      reminders_sent: sent,
      trials_expired: expired,
      auto_converted: converted,
      suspended,
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
