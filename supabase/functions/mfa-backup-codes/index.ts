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
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const body = await req.json();
    const { action, userId, codes } = body;

    if (action !== "regenerate") {
      return new Response(
        JSON.stringify({ error: "Unknown action" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (userId !== user.id) {
      return new Response(
        JSON.stringify({ error: "Cannot regenerate backup codes for another user" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!codes || !Array.isArray(codes) || codes.length === 0) {
      return new Response(
        JSON.stringify({ error: "Codes array is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Hash each code using pgcrypto's crypt() function via the service-role client
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const hashedCodes: string[] = [];
    for (const code of codes) {
      const { data: hashResult, error: hashError } = await adminClient.rpc("crypt", {
        p_plaintext: code,
        p_salt: "bf", // bcrypt
      });
      if (hashError || !hashResult) {
        // Fallback: use gen_salt + crypt
        const { data: salt } = await adminClient.rpc("gen_salt", { p_type: "bf" });
        const { data: hash } = await adminClient.rpc("crypt", {
          p_plaintext: code,
          p_salt: salt,
        });
        if (hash) {
          hashedCodes.push(hash);
        } else {
          return new Response(
            JSON.stringify({ error: "Failed to hash backup codes" }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
      } else {
        hashedCodes.push(hashResult);
      }
    }

    const { error: regenError } = await adminClient.rpc("regenerate_backup_codes", {
      p_user_id: userId,
      p_code_hashes: hashedCodes,
    });

    if (regenError) {
      return new Response(
        JSON.stringify({ error: regenError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message || "An unexpected error occurred." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
