import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function generateSecurePassword(length = 16): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let pw = "";
  for (let i = 0; i < length; i++) {
    pw += chars[bytes[i] % chars.length];
  }
  return pw;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { action, tenant_id, email, first_name, last_name, password, auth_user_id } = body;

    if (!action || !tenant_id) {
      return new Response(
        JSON.stringify({ error: "action and tenant_id are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    // Verify tenant exists
    const { data: tenant } = await admin
      .from("tenants")
      .select("id, name, email")
      .eq("id", tenant_id)
      .maybeSingle();

    if (!tenant) {
      return new Response(
        JSON.stringify({ error: "Tenant not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const ownerEmail = (email ?? tenant.email ?? "").trim().toLowerCase();

    switch (action) {
      // ── Create Auth User ──────────────────────────────────────────────────
      case "create_auth_user": {
        if (!ownerEmail) {
          return new Response(JSON.stringify({ error: "Email is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const finalPassword = password?.trim() || generateSecurePassword();
        const { data, error } = await admin.auth.admin.createUser({
          email: ownerEmail,
          password: finalPassword,
          email_confirm: true,
          user_metadata: { role: "admin", first_name: first_name ?? "", last_name: last_name ?? "" },
        });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({
          success: true, action: "create_auth_user",
          auth_user_id: data.user.id, temp_password: finalPassword,
          auto_generated: !password?.trim(),
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Create User Profile ───────────────────────────────────────────────
      case "create_profile": {
        if (!auth_user_id) {
          return new Response(JSON.stringify({ error: "auth_user_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const { error } = await admin.from("user_profiles").upsert({
          id: auth_user_id,
          role: "admin",
          tenant_id,
          first_name: first_name ?? "",
          last_name: last_name ?? "",
          email: ownerEmail,
          is_active: true,
          password_force_reset: true,
        }, { onConflict: "id" });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ success: true, action: "create_profile" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Link User to Company ──────────────────────────────────────────────
      case "link_user": {
        if (!auth_user_id) {
          return new Response(JSON.stringify({ error: "auth_user_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const { error } = await admin.from("user_profiles")
          .update({ tenant_id, role: "admin" })
          .eq("id", auth_user_id);
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ success: true, action: "link_user" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Activate Account ──────────────────────────────────────────────────
      case "activate_account": {
        if (!auth_user_id) {
          return new Response(JSON.stringify({ error: "auth_user_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const { error } = await admin.from("user_profiles")
          .update({ is_active: true })
          .eq("id", auth_user_id);
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ success: true, action: "activate_account" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Generate Temporary Password ───────────────────────────────────────
      case "generate_temp_password": {
        if (!auth_user_id) {
          return new Response(JSON.stringify({ error: "auth_user_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const finalPassword = password?.trim() || generateSecurePassword();
        const { error } = await admin.auth.admin.updateUserById(auth_user_id, { password: finalPassword });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        // Force reset on next login
        await admin.from("user_profiles")
          .update({ password_force_reset: true })
          .eq("id", auth_user_id);
        return new Response(JSON.stringify({
          success: true, action: "generate_temp_password",
          temp_password: finalPassword, auto_generated: !password?.trim(),
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Send Password Reset Email ─────────────────────────────────────────
      case "send_password_reset": {
        if (!ownerEmail) {
          return new Response(JSON.stringify({ error: "Email is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        // Use the anon-key client so Supabase Auth sends the actual password-reset
        // email through the configured SMTP provider. The service-role client
        // bypasses email delivery. redirectTo points to the CargoLio reset page.
        // SITE_URL is the production app URL (must be configured as a Supabase
        // Auth redirect URL). Fall back to cargolio.com so we never emit localhost.
        const siteUrl = (Deno.env.get("SITE_URL") ?? "https://cargolio.com").replace(/\/+$/, "");
        const redirectUrl = `${siteUrl}/reset-password`;
        const anonClient = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_ANON_KEY")!,
          { auth: { autoRefreshToken: false, persistSession: false } },
        );
        const { error } = await anonClient.auth.resetPasswordForEmail(ownerEmail, {
          redirectTo: redirectUrl,
        });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({
          success: true, action: "send_password_reset",
          message: "Password reset email sent. The link expires in 60 minutes.",
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Send Welcome Email ────────────────────────────────────────────────
      case "send_welcome_email": {
        if (!ownerEmail) {
          return new Response(JSON.stringify({ error: "Email is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const siteUrl = Deno.env.get("SUPABASE_URL")!.replace(/\/+$/, "");
        const { error } = await admin.auth.admin.inviteUserByEmail(ownerEmail, {
          redirectTo: siteUrl,
        });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ success: true, action: "send_welcome_email" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // ── Transfer Ownership ────────────────────────────────────────────────
      case "transfer_ownership": {
        if (!auth_user_id) {
          return new Response(JSON.stringify({ error: "auth_user_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        // Demote any existing admins on this tenant
        await admin.from("user_profiles")
          .update({ role: "member" })
          .eq("tenant_id", tenant_id)
          .neq("id", auth_user_id)
          .in("role", ["admin"]);
        // Promote the target user
        const { error } = await admin.from("user_profiles")
          .update({ role: "admin", tenant_id, is_active: true })
          .eq("id", auth_user_id);
        if (error) {
          return new Response(JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ success: true, action: "transfer_ownership" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      default:
        return new Response(JSON.stringify({ error: `Unknown action: ${action}` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
