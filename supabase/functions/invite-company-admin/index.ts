import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { action = "create" } = body as { action?: string };

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // ── RESEND ───────────────────────────────────────────────────────────────
    if (action === "resend") {
      const { tenant_id } = body as { tenant_id?: string };
      if (!tenant_id) return json({ error: "tenant_id is required" }, 400);

      const { data: tenant } = await admin
        .from("tenants")
        .select("id, name, invited_admin_email")
        .eq("id", tenant_id)
        .maybeSingle();

      if (!tenant) return json({ error: "Company not found" }, 404);
      if (!tenant.invited_admin_email) {
        return json({ error: "No invited admin email on record for this company" }, 400);
      }

      const email = tenant.invited_admin_email;
      const portalRedirect = `${supabaseUrl.replace(/\/+$/, "")}`;

      // Send a fresh invitation email (Supabase sends a built-in invite email)
      const { error: inviteErr } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: portalRedirect,
      });

      if (inviteErr) {
        return json({ error: "Failed to resend invitation: " + inviteErr.message }, 500);
      }

      // Update invitation timestamp
      await admin
        .from("tenants")
        .update({ invitation_sent_at: new Date().toISOString() })
        .eq("id", tenant_id);

      return json({ ok: true, email, resent: true });
    }

    // ── CREATE ───────────────────────────────────────────────────────────────
    const {
      company_name,
      company_slug,
      admin_email,
      admin_first_name,
      admin_last_name,
      trial_days = 30,
      is_test = false,
    } = body as {
      company_name: string;
      company_slug: string;
      admin_email: string;
      admin_first_name?: string;
      admin_last_name?: string;
      trial_days?: number;
      is_test?: boolean;
    };

    if (!company_name || !company_slug || !admin_email) {
      return json({ error: "company_name, company_slug, and admin_email are required" }, 400);
    }

    // Block platform-reserved email from being used as a tenant admin
    if (admin_email.trim().toLowerCase() === "admin@cargolio.com") {
      return json({ error: "admin@cargolio.com is reserved for the platform super admin and cannot be used as a company admin email" }, 400);
    }

    // 1. Insert the tenant with lifecycle_status = 'pending_activation'
    const trialEnd = new Date(Date.now() + (trial_days || 30) * 86_400_000).toISOString();
    const { data: tenantRow, error: tenantErr } = await admin
      .from("tenants")
      .insert({
        name: company_name,
        slug: company_slug,
        email: admin_email,
        primary_color: "#3b82f6",
        subscription_status: "trial",
        subscription_tier: "trial",
        lifecycle_status: "pending_activation",
        trial_starts_at: new Date().toISOString(),
        trial_ends_at: trialEnd,
        trial_lifetime_access: false,
        max_drivers: 10,
        max_warehouses: 3,
        max_dispatchers: 5,
        country: "US",
        is_test_company: is_test,
        company_version: "1.0.0",
        api_enabled: true,
        invited_admin_email: admin_email,
        invitation_sent_at: new Date().toISOString(),
      })
      .select("id")
      .maybeSingle();

    if (tenantErr) {
      return json({ error: "Failed to create company: " + tenantErr.message }, 500);
    }
    const tenantId = tenantRow!.id;

    // 2. Create auth user (unconfirmed — they set their own password via invite link)
    //    Check if user already exists first (idempotent)
    const { data: usersPage } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = (usersPage?.users ?? []).find(
      (u: { email?: string }) => u.email === admin_email,
    );

    let userId: string;
    if (existing) {
      userId = existing.id;
      // Un-ban if previously banned, keep email confirmed
      await admin.auth.admin.updateUserById(userId, {
        ban_duration: "none",
        email_confirm: false,
        user_metadata: { role: "admin", company: company_name },
      });
    } else {
      const { data: newUser, error: userErr } = await admin.auth.admin.createUser({
        email: admin_email,
        email_confirm: false,
        user_metadata: { role: "admin", company: company_name },
      });
      if (userErr) {
        return json({ error: "Failed to create admin user: " + userErr.message }, 500);
      }
      userId = newUser.user.id;
    }

    // 3. Create user_profiles row (role = admin, linked to the new tenant)
    //    password_force_reset ensures the owner sets their own password on first login
    const { error: profileErr } = await admin.from("user_profiles").upsert(
      {
        id: userId,
        role: "admin",
        first_name: admin_first_name ?? "",
        last_name: admin_last_name ?? "",
        email: admin_email,
        is_active: true,
        tenant_id: tenantId,
        password_force_reset: true,
      },
      { onConflict: "id" },
    );

    if (profileErr) {
      return json({ error: "User created but profile failed: " + profileErr.message }, 500);
    }

    // 4. Send invitation email with secure activation link
    //    Supabase's inviteUserByEmail sends a built-in email with a link that
    //    lets the user set their own password. No password is ever emailed.
    const portalRedirect = `${supabaseUrl.replace(/\/+$/, "")}`;
    const { error: inviteErr } = await admin.auth.admin.inviteUserByEmail(admin_email, {
      redirectTo: portalRedirect,
    });

    let emailSent = !inviteErr;

    // If invite fails, try recovery link as fallback (still no password emailed)
    if (inviteErr) {
      try {
        const { error: recoveryErr } = await admin.auth.admin.generateLink({
          type: "recovery",
          email: admin_email,
          options: { redirectTo: portalRedirect },
        });
        emailSent = !recoveryErr;
      } catch (_) {
        emailSent = false;
      }
    }

    return json({
      ok: true,
      tenant_id: tenantId,
      user_id: userId,
      email: admin_email,
      email_sent: emailSent,
    });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
