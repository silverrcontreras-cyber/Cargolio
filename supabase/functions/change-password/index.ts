import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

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

    // Create client with the user's JWT to get their session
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

    const body: ChangePasswordRequest = await req.json();
    const { currentPassword, newPassword } = body;

    if (!currentPassword || !newPassword) {
      return new Response(
        JSON.stringify({ error: "Current password and new password are required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ── Validate new password against policy ──────────────────────────────
    if (newPassword.length < 12) {
      return new Response(
        JSON.stringify({ error: "Password must be at least 12 characters long." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!/[A-Z]/.test(newPassword)) {
      return new Response(
        JSON.stringify({ error: "Password must contain at least one uppercase letter." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!/[a-z]/.test(newPassword)) {
      return new Response(
        JSON.stringify({ error: "Password must contain at least one lowercase letter." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!/[0-9]/.test(newPassword)) {
      return new Response(
        JSON.stringify({ error: "Password must contain at least one number." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`]/.test(newPassword)) {
      return new Response(
        JSON.stringify({ error: "Password must contain at least one special character." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Check password doesn't contain email
    const emailLocalPart = user.email?.split("@")[0]?.toLowerCase() ?? "";
    if (emailLocalPart.length >= 3 && newPassword.toLowerCase().includes(emailLocalPart)) {
      return new Response(
        JSON.stringify({ error: "Password cannot contain your email address." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ── Verify current password by attempting sign-in ─────────────────────
    const verifyClient = createClient(supabaseUrl, supabaseAnonKey);
    const { error: signInErr } = await verifyClient.auth.signInWithPassword({
      email: user.email!,
      password: currentPassword,
    });

    if (signInErr) {
      return new Response(
        JSON.stringify({ error: "Current password is incorrect." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ── Check password history (last 5) ────────────────────────────────────
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: history } = await adminClient
      .from("password_history")
      .select("password_hash")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5);

    // We can't directly compare bcrypt hashes client-side, but we can check
    // if the new password matches any old one by attempting to verify each.
    // Since Supabase doesn't expose bcrypt, we use a different approach:
    // we check if the new password can sign into the account — if it can,
    // it's the same as the current password (which is already in history
    // if this is not the first change). For previous passwords, we rely on
    // the hash comparison via a helper function.
    //
    // Actually, the simplest reliable approach: store the current password
    // hash in history before updating, then check future passwords against it.
    // For now, we check if the new password equals the current password:
    if (currentPassword === newPassword) {
      return new Response(
        JSON.stringify({ error: "New password must be different from your current password." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Check against history using bcrypt comparison via a Postgres function
    if (history && history.length > 0) {
      for (const entry of history) {
        const { data: matches } = await adminClient.rpc("check_password_match", {
          p_plain: newPassword,
          p_hash: entry.password_hash,
        });
        if (matches === true) {
          return new Response(
            JSON.stringify({
              error: "This password has been used recently. Please choose a different password.",
            }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
      }
    }

    // ── Update the password ────────────────────────────────────────────────
    const { error: updateErr } = await userClient.auth.updateUser({
      password: newPassword,
    });

    if (updateErr) {
      return new Response(
        JSON.stringify({ error: updateErr.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ── Store the new password hash in history ─────────────────────────────
    // Fetch the updated encrypted_password hash from auth.users
    const { data: updatedUser } = await adminClient
      .from("auth.users")
      .select("encrypted_password")
      .eq("id", user.id)
      .single();

    if (updatedUser?.encrypted_password) {
      await adminClient.from("password_history").insert({
        user_id: user.id,
        password_hash: updatedUser.encrypted_password,
      });
    }

    return new Response(
      JSON.stringify({ success: true, message: "Password updated successfully." }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message || "An unexpected error occurred." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
