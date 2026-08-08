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
    const {
      email,
      password,
      role,
      tenant_id,
      first_name,
      last_name,
      metadata,
      upsert,
      send_welcome_email,
    } = await req.json();

    if (!email || !role) {
      return new Response(
        JSON.stringify({ error: "email and role are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const finalPassword = password?.trim() || generateSecurePassword();

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    let userId: string;

    if (upsert) {
      const { data: existing } = await supabaseAdmin.auth.admin.listUsers();
      const found = existing?.users?.find(
        (u: { email?: string }) => u.email === email,
      );

      if (found) {
        const { data: updated, error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(
          found.id,
          { password: finalPassword, email_confirm: false, user_metadata: { role, ...metadata } },
        );
        if (updateErr) {
          return new Response(
            JSON.stringify({ error: updateErr.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
        userId = updated.user.id;
      } else {
        const { data, error } = await supabaseAdmin.auth.admin.createUser({
          email,
          password: finalPassword,
          email_confirm: false,
          user_metadata: { role, ...metadata },
        });
        if (error) {
          return new Response(
            JSON.stringify({ error: error.message }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
        userId = data.user.id;
      }
    } else {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: finalPassword,
        email_confirm: false,
        user_metadata: { role, ...metadata },
      });
      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      userId = data.user.id;
    }

    const profilePayload: Record<string, unknown> = {
      id: userId,
      role,
      first_name: first_name ?? "",
      last_name: last_name ?? "",
      is_active: true,
      password_force_reset: true,
    };
    if (tenant_id !== undefined) profilePayload.tenant_id = tenant_id;

    const { error: profileErr } = await supabaseAdmin
      .from("user_profiles")
      .upsert(profilePayload, { onConflict: "id" });

    if (profileErr) {
      return new Response(
        JSON.stringify({ error: "User created but profile failed: " + profileErr.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let welcomeSent = false;
    if (send_welcome_email) {
      const portalRedirect = `${Deno.env.get("SUPABASE_URL")!.replace(/\/+$/, "")}`;
      const { error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        redirectTo: portalRedirect,
      });
      welcomeSent = !inviteErr;
    }

    return new Response(
      JSON.stringify({
        user_id: userId,
        email,
        role,
        temp_password: finalPassword,
        password_was_auto_generated: !password?.trim(),
        welcome_email_sent: welcomeSent,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
