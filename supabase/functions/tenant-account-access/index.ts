import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function generateTempPassword(length: number): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const numbers = "23456789";
  const symbols = "!@#$%^&*";
  const all = upper + lower + numbers + symbols;
  const crypto = globalThis.crypto;
  const rand = (n: number) => {
    const arr = new Uint8Array(n);
    crypto.getRandomValues(arr);
    return arr;
  };
  const pick = (set: string) => {
    const r = rand(1);
    return set[r[0] % set.length];
  };
  let pw = pick(upper) + pick(lower) + pick(numbers) + pick(symbols);
  const rest = rand(length - 4);
  for (let i = 0; i < rest.length; i++) {
    pw += all[rest[i] % all.length];
  }
  const arr = pw.split("");
  const shuffleR = rand(arr.length);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = shuffleR[i] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) throw new Error("Not authenticated");

    const { data: profile } = await userClient
      .from("user_profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role !== "super_admin") {
      throw new Error("Access denied: super_admin only");
    }

    const { tenant_id, action } = await req.json();
    if (!tenant_id) throw new Error("tenant_id is required");
    if (!action) throw new Error("action is required");

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: adminProfile } = await adminClient
      .from("user_profiles")
      .select("id, email")
      .eq("tenant_id", tenant_id)
      .eq("role", "admin")
      .not("email", "is", null)
      .order("created_at")
      .limit(1)
      .maybeSingle();

    if (!adminProfile?.email) {
      throw new Error("No Tenant Administrator has been assigned to this company");
    }

    if (action === "generate_temp_password") {
      const tempPassword = generateTempPassword(14);

      const { error: updateErr } = await adminClient.auth.admin.updateUserById(
        adminProfile.id,
        { password: tempPassword },
      );
      if (updateErr) throw updateErr;

      await adminClient
        .from("user_profiles")
        .update({ password_force_reset: true })
        .eq("id", adminProfile.id);

      await adminClient.from("super_admin_actions").insert({
        actor_email: user.email,
        actor_name: user.email ?? "Super Admin",
        action: "temp_password_generated",
        target_type: "user",
        target_id: adminProfile.id,
        target_name: adminProfile.email,
        tenant_id: tenant_id,
        details: { method: "manual", force_reset: true },
      });

      return new Response(
        JSON.stringify({ temp_password: tempPassword, email: adminProfile.email }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (action === "send_reset_email") {
      // SITE_URL is the production app URL (must be configured as a Supabase
      // Auth redirect URL). Fall back to cargolio.com so we never emit localhost.
      const siteUrl = (Deno.env.get("SITE_URL") ?? "https://cargolio.com").replace(/\/+$/, "");
      const { error: resetErr } = await adminClient.auth.resetPasswordForEmail(
        adminProfile.email,
        {
          redirectTo: `${siteUrl}/reset-password`,
        },
      );
      if (resetErr) throw resetErr;

      await adminClient.from("super_admin_actions").insert({
        actor_email: user.email,
        actor_name: user.email ?? "Super Admin",
        action: "password_reset_email_sent",
        target_type: "user",
        target_id: adminProfile.id,
        target_name: adminProfile.email,
        tenant_id: tenant_id,
        details: { method: "email", expiry_minutes: 60 },
      });

      return new Response(
        JSON.stringify({ success: true, email: adminProfile.email }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    throw new Error("Unknown action: " + action);
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
