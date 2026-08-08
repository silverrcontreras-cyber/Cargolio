import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface AuthUser {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  created_at?: string;
  last_sign_in_at?: string | null;
  phone?: string | null;
  factors?: unknown[];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { email, tenant_id } = await req.json();

    if (!email) {
      return new Response(
        JSON.stringify({ error: "email is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    // 1. Check if the email exists in Supabase Auth
    const { data: userList, error: listErr } = await admin.auth.admin.listUsers();
    if (listErr) {
      return new Response(
        JSON.stringify({ error: listErr.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const authUser = (userList?.users ?? []).find(
      (u: AuthUser) => (u.email ?? "").toLowerCase() === normalizedEmail,
    ) as AuthUser | undefined;

    if (!authUser) {
      return new Response(
        JSON.stringify({
          exists_in_auth: false,
          has_profile: false,
          linked_to_tenant: false,
          profile_id: null,
          auth_user_id: null,
          email_verified: false,
          last_login: null,
          auth_created_at: null,
          mfa_enabled: false,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // 2. Check if a user_profiles record exists for this auth user
    const { data: profile } = await admin
      .from("user_profiles")
      .select("id, role, tenant_id, is_active, first_name, last_name, email, phone, password_force_reset, last_login_at, created_at")
      .eq("id", authUser.id)
      .maybeSingle();

    const linkedToThisTenant = profile?.tenant_id === tenant_id;
    const linkedToOtherTenant = profile?.tenant_id && profile.tenant_id !== tenant_id;
    const mfaEnabled = Array.isArray(authUser.factors) && authUser.factors.length > 0;

    return new Response(
      JSON.stringify({
        exists_in_auth: true,
        has_profile: !!profile,
        linked_to_tenant: linkedToThisTenant,
        linked_to_other_tenant: !!linkedToOtherTenant,
        other_tenant_id: linkedToOtherTenant ? profile!.tenant_id : null,
        auth_user_id: authUser.id,
        profile_id: profile?.id ?? null,
        profile_role: profile?.role ?? null,
        is_active: profile?.is_active ?? null,
        first_name: profile?.first_name ?? null,
        last_name: profile?.last_name ?? null,
        email: profile?.email ?? authUser.email ?? null,
        phone: profile?.phone ?? authUser.phone ?? null,
        password_force_reset: profile?.password_force_reset ?? null,
        // Auth-side data
        email_verified: !!authUser.email_confirmed_at,
        last_login: profile?.last_login_at ?? authUser.last_sign_in_at ?? null,
        auth_created_at: authUser.created_at ?? null,
        profile_created_at: profile?.created_at ?? null,
        mfa_enabled: mfaEnabled,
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
