import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    // Verify caller is super_admin
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) throw new Error("Not authenticated");

    const { data: profile } = await userClient
      .from("user_profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role !== "super_admin") throw new Error("Access denied: super_admin only");

    const { tenant_id } = await req.json();
    if (!tenant_id) throw new Error("tenant_id is required");

    // Admin client to look up admin email and generate magic link
    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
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
      throw new Error("No admin user with email found for this company");
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: adminProfile.email,
      options: { redirectTo: `${req.headers.get("origin") ?? ""}/` },
    });

    if (linkErr) throw linkErr;

    return new Response(
      JSON.stringify({
        link: (linkData as { properties?: { action_link?: string } }).properties?.action_link ?? null,
        email: adminProfile.email,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
