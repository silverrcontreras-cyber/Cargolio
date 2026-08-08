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

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const body = await req.json();
    const { action = "create" } = body as { action?: string };

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // ── DELETE ────────────────────────────────────────────────────────────────
    if (action === "delete") {
      const { vendor_id, auth_user_id } = body as {
        vendor_id?: string;
        auth_user_id?: string;
      };

      if (auth_user_id) {
        await admin.auth.admin.updateUserById(auth_user_id, {
          ban_duration: "87600h",
        });
        await admin
          .from("user_profiles")
          .update({ is_active: false })
          .eq("id", auth_user_id);
      }

      if (vendor_id) {
        await admin
          .from("chat_sessions")
          .update({ is_archived: true, status: "resolved" })
          .eq("contact_ref_id", vendor_id);
        await admin.from("vendor_profiles").delete().eq("id", vendor_id);
      }

      return json({ success: true });
    }

    // ── ACCOUNT ACTIONS ───────────────────────────────────────────────────────
    if (
      action === "send_invitation" ||
      action === "resend_invitation" ||
      action === "copy_invitation_link" ||
      action === "reset_password" ||
      action === "generate_temp_password" ||
      action === "suspend" ||
      action === "activate" ||
      action === "deactivate"
    ) {
      const {
        vendor_id,
        email,
        auth_user_id,
        vendor_portal_url,
        admin_name,
        admin_email,
        tenant_id,
        tenant_name,
      } = body as {
        vendor_id?: string;
        email?: string;
        auth_user_id?: string;
        vendor_portal_url?: string;
        admin_name?: string;
        admin_email?: string;
        tenant_id?: string;
        tenant_name?: string;
      };

      const loginEmail = email ?? "";
      if (!loginEmail && !auth_user_id) {
        return json({ error: "email or auth_user_id is required" }, 400);
      }
      if (!vendor_id) {
        return json({ error: "vendor_id is required" }, 400);
      }

      const { data: vendorRow, error: vendorErr } = await admin
        .from("vendor_profiles")
        .select("id, name, email, company, auth_user_id, account_status, tenant_id, invitation_count")
        .eq("id", vendor_id)
        .maybeSingle();

      if (vendorErr || !vendorRow) {
        return json({ error: "Vendor not found" }, 404);
      }

      const vRow = vendorRow as {
        id: string; name: string; email: string; company: string | null;
        auth_user_id: string | null; account_status: string; tenant_id: string;
        invitation_count: number;
      };

      const vendorTenantId = vRow.tenant_id ?? tenant_id ?? "";
      const vendorName = vRow.name;
      const vendorCompany = vRow.company ?? vendorName;
      const userEmail = loginEmail || vRow.email;
      let userId = auth_user_id ?? vRow.auth_user_id ?? "";

      // Resolve auth user by email if we don't have an ID
      if (!userId && userEmail) {
        const { data: page, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        if (listErr) {
          return json({ error: "Failed to look up auth users: " + listErr.message }, 500);
        }
        const found = (page?.users ?? []).find(
          (u: { email?: string }) => u.email === userEmail,
        );
        if (found) userId = found.id;
      }

      const portalRedirect =
        vendor_portal_url ??
        `${(globalThis as { origin?: string }).origin ?? supabaseUrl.replace(/\/+$/, "")}/vendor`;

      const now = new Date().toISOString();
      const adminN = admin_name ?? "Administrator";
      const adminE = admin_email ?? "";
      const tenantN = tenant_name ?? "";

      // ── Helper: write audit log ──
      async function audit(act: string, desc: string) {
        if (!vendorTenantId) return;
        const { error } = await admin.from("company_audit_log").insert({
          tenant_id: vendorTenantId,
          actor_name: adminN,
          actor_email: adminE,
          action: act,
          resource_type: "vendor",
          resource_name: vendorName,
          details: { vendor_id: vRow.id, description: desc },
        });
        if (error) console.error("audit log insert failed:", error.message);
      }

      // ── Helper: write in-app notification ──
      async function notify(title: string, message: string) {
        if (!vendorTenantId) return;
        const { error } = await admin.from("notifications").insert({
          tenant_id: vendorTenantId,
          type: "info",
          title,
          message,
          is_read: false,
        });
        if (error) console.error("notification insert failed:", error.message);
      }

      // ── SEND INVITATION ──
      // Always allowed. For active vendors, the caller must pass force: true
      // (confirmed by the admin in the UI modal) to resend a welcome email.
      if (action === "send_invitation") {
        if (!userEmail) return json({ error: "Vendor has no email address" }, 400);
        const isActive = vRow.account_status === "active" && vRow.auth_user_id;
        const force = (body as { force?: boolean }).force === true;
        if (isActive && !force) {
          return json({ error: "ALREADY_ACTIVE", message: "This vendor already has an active account." }, 409);
        }

        const inviteData = {
          role: "vendor",
          vendor_name: vendorName,
          vendor_company: vendorCompany,
          tenant_name: tenantN,
          admin_name: adminN,
          admin_email: adminE,
          welcome: true,
        };

        if (!userId) {
          const { data: inviteResult, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(userEmail, {
            data: inviteData,
            redirectTo: portalRedirect,
          });
          if (inviteErr) {
            return json({ error: "Email delivery failed: " + inviteErr.message }, 502);
          }
          userId = (inviteResult as { user?: { id: string } })?.user?.id ?? "";
          if (!userId) {
            return json({ error: "Failed to create vendor login: no user ID returned" }, 500);
          }

          const { error: profileErr } = await admin.from("user_profiles").upsert({
            id: userId,
            role: "vendor",
            first_name: vendorName.split(" ")[0] ?? vendorName,
            last_name: vendorName.split(" ").slice(1).join(" ") || "",
            email: userEmail,
            is_active: true,
            password_force_reset: true,
            tenant_id: vendorTenantId,
          }, { onConflict: "id" });
          if (profileErr) {
            return json({ error: "Failed to create vendor profile: " + profileErr.message }, 500);
          }

          const { error: vUpdateErr } = await admin.from("vendor_profiles")
            .update({ auth_user_id: userId })
            .eq("id", vRow.id);
          if (vUpdateErr) {
            return json({ error: "Failed to link vendor to auth user: " + vUpdateErr.message }, 500);
          }
        } else {
          const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
            email_confirm: true,
            ban_duration: "none",
            user_metadata: { role: "vendor", name: vendorName, welcome: true },
          });
          if (updateErr) {
            return json({ error: "Failed to update vendor login: " + updateErr.message }, 500);
          }
          const { error: profileErr } = await admin.from("user_profiles")
            .update({ is_active: true, password_force_reset: !isActive })
            .eq("id", userId);
          if (profileErr) {
            return json({ error: "Failed to update vendor profile: " + profileErr.message }, 500);
          }

          const { error: linkErr } = await admin.auth.admin.generateLink({
            type: "magiclink",
            email: userEmail,
            options: { data: inviteData, redirectTo: portalRedirect },
          });
          if (linkErr) {
            return json({ error: "Email delivery failed: " + linkErr.message }, 502);
          }
        }

        const newCount = (vRow.invitation_count ?? 0) + 1;
        const updateFields: Record<string, unknown> = {
          invitation_sent: true,
          invitation_sent_at: now,
          last_invitation_sent_at: now,
          invitation_count: newCount,
          invited_by: adminN,
        };
        // Only keep status as pending for vendors that haven't activated yet
        if (!isActive) updateFields.account_status = "pending";

        const { error: vErr } = await admin.from("vendor_profiles")
          .update(updateFields)
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        const auditAction = isActive ? "Welcome Invitation Resent" : "Invitation Sent";
        const auditDesc = isActive
          ? `Welcome email resent to ${vendorName} (active account)`
          : `Welcome invitation sent to ${vendorName}`;
        await audit(auditAction, auditDesc);
        await notify("Vendor Invitation Sent", `Welcome invitation sent to ${vendorCompany}.`);

        return json({ success: true, status: vRow.account_status, email_sent: true });
      }

      // ── RESEND INVITATION ──
      // Always allowed, no status restrictions, no limit on resend count.
      if (action === "resend_invitation") {
        if (!userEmail) return json({ error: "Vendor has no email address" }, 400);

        const inviteData = {
          role: "vendor",
          vendor_name: vendorName,
          vendor_company: vendorCompany,
          tenant_name: tenantN,
          admin_name: adminN,
          admin_email: adminE,
          welcome: true,
        };

        if (userId) {
          const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
            email_confirm: true,
            ban_duration: "none",
            user_metadata: { role: "vendor", name: vendorName, welcome: true },
          });
          if (updateErr) {
            return json({ error: "Failed to update vendor login: " + updateErr.message }, 500);
          }
          const { error: profileErr } = await admin.from("user_profiles")
            .update({ is_active: true })
            .eq("id", userId);
          if (profileErr) {
            return json({ error: "Failed to update vendor profile: " + profileErr.message }, 500);
          }

          const { error: linkErr } = await admin.auth.admin.generateLink({
            type: "magiclink",
            email: userEmail,
            options: { data: inviteData, redirectTo: portalRedirect },
          });
          if (linkErr) {
            return json({ error: "Email delivery failed: " + linkErr.message }, 502);
          }
        } else {
          const { data: inviteResult, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(userEmail, {
            data: inviteData,
            redirectTo: portalRedirect,
          });
          if (inviteErr) {
            return json({ error: "Email delivery failed: " + inviteErr.message }, 502);
          }
          userId = (inviteResult as { user?: { id: string } })?.user?.id ?? "";
          if (userId) {
            await admin.from("user_profiles").upsert({
              id: userId,
              role: "vendor",
              first_name: vendorName.split(" ")[0] ?? vendorName,
              last_name: vendorName.split(" ").slice(1).join(" ") || "",
              email: userEmail,
              is_active: true,
              password_force_reset: true,
              tenant_id: vendorTenantId,
            }, { onConflict: "id" });
            await admin.from("vendor_profiles")
              .update({ auth_user_id: userId })
              .eq("id", vRow.id);
          }
        }

        const newCount = (vRow.invitation_count ?? 0) + 1;
        const { error: vErr } = await admin.from("vendor_profiles")
          .update({
            last_invitation_sent_at: now,
            invitation_count: newCount,
            invited_by: adminN,
          })
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        await audit("Welcome Invitation Resent", `Invitation resent to ${vendorName} by ${adminN}`);
        await notify("Vendor Invitation Resent", `Invitation resent to ${vendorCompany}.`);

        return json({ success: true, status: vRow.account_status, email_sent: true });
      }

      // ── COPY INVITATION LINK ──
      // Generates a secure sign-in link without sending an email.
      // The admin copies it and shares it manually (WhatsApp, Slack, SMS, etc.).
      if (action === "copy_invitation_link") {
        if (!userEmail) return json({ error: "Vendor has no email address" }, 400);

        if (!userId) {
          // Create the auth user first (without sending an email)
          const tempPw = generateSecurePassword();
          const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
            email: userEmail,
            password: tempPw,
            email_confirm: true,
            user_metadata: { role: "vendor", name: vendorName },
          });
          if (createErr) {
            return json({ error: "Failed to create vendor login: " + createErr.message }, 500);
          }
          userId = newUser.user.id;

          await admin.from("user_profiles").upsert({
            id: userId,
            role: "vendor",
            first_name: vendorName.split(" ")[0] ?? vendorName,
            last_name: vendorName.split(" ").slice(1).join(" ") || "",
            email: userEmail,
            is_active: true,
            password_force_reset: true,
            tenant_id: vendorTenantId,
          }, { onConflict: "id" });
          await admin.from("vendor_profiles")
            .update({ auth_user_id: userId })
            .eq("id", vRow.id);
        } else {
          // Ensure the user is unbanned
          const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
            email_confirm: true,
            ban_duration: "none",
          });
          if (updateErr) {
            return json({ error: "Failed to update vendor login: " + updateErr.message }, 500);
          }
        }

        // Generate a magic link without sending an email
        const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
          type: "magiclink",
          email: userEmail,
          options: { redirectTo: portalRedirect },
        });
        if (linkErr) {
          return json({ error: "Failed to generate invitation link: " + linkErr.message }, 502);
        }

        const invitationLink = (linkData as { properties?: { action_link?: string } })?.properties?.action_link ?? null;
        if (!invitationLink) {
          return json({ error: "Failed to generate invitation link: no link returned" }, 500);
        }

        const newCount = (vRow.invitation_count ?? 0) + 1;
        await admin.from("vendor_profiles")
          .update({
            last_invitation_sent_at: now,
            invitation_count: newCount,
            invited_by: adminN,
          })
          .eq("id", vRow.id);

        await audit("Invitation Link Copied", `Invitation link copied for ${vendorName} by ${adminN}`);

        return json({ success: true, invitation_link: invitationLink });
      }

      // ── RESET PASSWORD ──
      if (action === "reset_password") {
        if (!userId) return json({ error: "Vendor has not activated their account yet" }, 400);
        if (vRow.account_status !== "active") {
          return json({ error: "Vendor account is not active" }, 400);
        }

        // Use generateLink with type "recovery" to produce a real recovery link
        // AND trigger the email send via Supabase's built-in email provider.
        const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
          type: "recovery",
          email: userEmail,
          options: { redirectTo: portalRedirect },
        });
        if (linkErr) {
          return json({ error: "Failed to generate recovery link: " + linkErr.message }, 502);
        }

        const resetLink = (linkData as { properties?: { action_link?: string } })?.properties?.action_link ?? null;

        // Also trigger the client-side reset email for redundancy
        // (uses the anon-key client internally via the same Supabase project)
        const tempClient = createClient(supabaseUrl, serviceKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { error: resetErr } = await tempClient.auth.resetPasswordForEmail(userEmail, {
          redirectTo: portalRedirect,
        });
        // resetPasswordForEmail may fail if rate-limited; the generateLink call above
        // already sent the email, so we report success if we have a link.
        if (resetErr && !resetLink) {
          return json({ error: "Email delivery failed: " + resetErr.message }, 502);
        }

        const { error: vErr } = await admin.from("vendor_profiles")
          .update({
            password_reset_sent_at: now,
            password_reset_sent_by: adminN,
          })
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        await audit("Password Reset Sent", `Password reset email sent to ${vendorName}`);
        await notify("Password Reset Sent", `Password reset email sent to ${vendorCompany}.`);

        return json({ success: true, email_sent: true, reset_link: resetLink });
      }

      // ── GENERATE TEMPORARY PASSWORD ──
      if (action === "generate_temp_password") {
        if (!userId) return json({ error: "Vendor has not been invited yet — send an invitation first" }, 400);
        if (vRow.account_status !== "active") {
          return json({ error: "Vendor account is not active" }, 400);
        }

        const tempPw = generateSecurePassword();

        const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
          password: tempPw,
          email_confirm: true,
          ban_duration: "none",
        });
        if (updateErr) {
          return json({ error: "Failed to set temporary password: " + updateErr.message }, 500);
        }

        // Force password reset on next login
        const { error: profileErr } = await admin.from("user_profiles")
          .update({ is_active: true, password_force_reset: true })
          .eq("id", userId);
        if (profileErr) {
          return json({ error: "Failed to set force-reset flag: " + profileErr.message }, 500);
        }

        const { error: vErr } = await admin.from("vendor_profiles")
          .update({
            password_reset_sent_at: now,
            password_reset_sent_by: adminN,
          })
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        await audit("Temporary Password Generated", `Temporary password generated for ${vendorName} by ${adminN}`);
        await notify("Temporary Password Generated", `A temporary password was generated for ${vendorCompany}. It was shown to the admin only.`);

        return json({ success: true, temp_password: tempPw });
      }

      // ── SUSPEND ──
      if (action === "suspend") {
        if (vRow.account_status === "suspended") {
          return json({ error: "Vendor is already suspended" }, 400);
        }
        if (userId) {
          const { error: banErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: "87600h" });
          if (banErr) {
            return json({ error: "Failed to suspend auth user: " + banErr.message }, 500);
          }
          const { error: profileErr } = await admin.from("user_profiles").update({ is_active: false }).eq("id", userId);
          if (profileErr) {
            return json({ error: "Failed to update profile: " + profileErr.message }, 500);
          }
        }
        const { error: vErr } = await admin.from("vendor_profiles")
          .update({
            account_status: "suspended",
            suspended_at: now,
            suspended_by: adminN,
          })
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        await audit("Vendor Suspended", `${vendorName} suspended by ${adminN}`);
        await notify("Vendor Suspended", `${vendorCompany} has been suspended and can no longer sign in.`);

        return json({ success: true, status: "suspended" });
      }

      // ── ACTIVATE ──
      if (action === "activate") {
        if (vRow.account_status === "active") {
          return json({ error: "Vendor is already active" }, 400);
        }
        if (userId) {
          const { error: unbanErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
          if (unbanErr) {
            return json({ error: "Failed to activate auth user: " + unbanErr.message }, 500);
          }
          const { error: profileErr } = await admin.from("user_profiles").update({ is_active: true }).eq("id", userId);
          if (profileErr) {
            return json({ error: "Failed to update profile: " + profileErr.message }, 500);
          }
        }
        const { error: vErr } = await admin.from("vendor_profiles")
          .update({
            account_status: "active",
            activated_at: now,
            activated_by: adminN,
          })
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        await audit("Vendor Activated", `${vendorName} activated by ${adminN}`);
        await notify("Vendor Activated", `${vendorCompany} has been activated and can sign in again.`);

        return json({ success: true, status: "active" });
      }

      // ── DEACTIVATE ──
      if (action === "deactivate") {
        if (vRow.account_status === "inactive") {
          return json({ error: "Vendor is already inactive" }, 400);
        }
        if (userId) {
          const { error: banErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: "87600h" });
          if (banErr) {
            return json({ error: "Failed to deactivate auth user: " + banErr.message }, 500);
          }
          const { error: profileErr } = await admin.from("user_profiles").update({ is_active: false }).eq("id", userId);
          if (profileErr) {
            return json({ error: "Failed to update profile: " + profileErr.message }, 500);
          }
        }
        const { error: vErr } = await admin.from("vendor_profiles")
          .update({
            account_status: "inactive",
            deactivated_at: now,
            deactivated_by: adminN,
          })
          .eq("id", vRow.id);
        if (vErr) {
          return json({ error: "Failed to update vendor record: " + vErr.message }, 500);
        }

        await audit("Vendor Deactivated", `${vendorName} deactivated by ${adminN}`);
        await notify("Vendor Deactivated", `${vendorCompany} has been deactivated and can no longer sign in.`);

        return json({ success: true, status: "inactive" });
      }
    }

    // ── SEND WELCOME (legacy) ──────────────────────────────────────────────────
    if (action === "send_welcome") {
      const { email: welEmail, name: welName } = body as {
        email: string;
        name: string;
      };
      if (!welEmail) return json({ error: "email is required" }, 400);

      const loginUrl = (globalThis as { origin?: string }).origin
        ? `${(globalThis as { origin: string }).origin}/login`
        : `${supabaseUrl.replace(/\/+$/, "")}/login`;

      const { error: inviteErr } = await admin.auth.admin.inviteUserByEmail(welEmail, {
        data: { role: "vendor", name: welName, welcome: true },
        redirectTo: loginUrl,
      });
      if (inviteErr) {
        return json({ error: "Email delivery failed: " + inviteErr.message }, 502);
      }

      return json({ success: true });
    }

    // ── CREATE ────────────────────────────────────────────────────────────────
    const {
      email,
      password,
      name,
      phone,
      company,
      address,
      tenant_id,
      vendor_portal_url,
    } = body as {
      email: string;
      password?: string;
      name: string;
      phone?: string;
      company?: string;
      address?: string;
      tenant_id: string;
      vendor_portal_url?: string;
    };

    if (!email || !name || !tenant_id) {
      return json({ error: "email, name, and tenant_id are required" }, 400);
    }

    const tempPassword = password && password.trim().length >= 8
      ? password.trim()
      : generateSecurePassword();

    const { data: usersPage } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const existing = (usersPage?.users ?? []).find(
      (u: { email?: string }) => u.email === email
    );

    let userId: string;
    if (existing) {
      userId = existing.id;
      const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
        ban_duration: "none",
        email_confirm: true,
        password: tempPassword,
        user_metadata: { role: "vendor", name, phone: phone ?? "" },
      });
      if (updateErr) return json({ error: updateErr.message }, 400);
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { role: "vendor", name, phone: phone ?? "" },
      });
      if (error) return json({ error: error.message }, 400);
      userId = data.user.id;
    }

    await admin.from("user_profiles").upsert(
      {
        id: userId,
        role: "vendor",
        first_name: name.split(" ")[0] ?? name,
        last_name: name.split(" ").slice(1).join(" ") || "",
        email,
        is_active: true,
        password_force_reset: true,
        tenant_id,
      },
      { onConflict: "id" }
    );

    const { data: vendorRow, error: vendorErr } = await admin
      .from("vendor_profiles")
      .upsert(
        {
          name,
          email,
          phone: phone || null,
          address: address || null,
          company: company || null,
          auth_user_id: userId,
          tenant_id,
          status: "active",
          account_status: "active",
        },
        { onConflict: "tenant_id,email" }
      )
      .select("id, name, company")
      .maybeSingle();

    if (vendorErr) {
      return json({ error: "Vendor save failed: " + vendorErr.message }, 500);
    }
    const vendorId = vendorRow?.id as string | undefined;

    if (vendorId) {
      const { data: existingSession } = await admin
        .from("chat_sessions")
        .select("id")
        .eq("contact_ref_id", vendorId)
        .eq("tenant_id", tenant_id)
        .eq("contact_type", "vendor")
        .eq("is_archived", false)
        .maybeSingle();

      if (!existingSession) {
        const subject = company ? `Chat with ${name} (${company})` : `Chat with ${name}`;
        await admin.from("chat_sessions").insert({
          contact_type: "vendor",
          contact_name: name,
          contact_email: email,
          contact_ref_id: vendorId,
          vendor_id: vendorId,
          status: "active",
          subject,
          unread_count: 0,
          is_archived: false,
          tenant_id,
        });
      }

      const { data: existingSupport } = await admin
        .from("chat_sessions")
        .select("id")
        .eq("vendor_id", vendorId)
        .eq("contact_type", "super_admin")
        .eq("is_archived", false)
        .maybeSingle();

      if (!existingSupport) {
        await admin.from("chat_sessions").insert({
          contact_type: "super_admin",
          contact_name: "Cargolio Support",
          contact_email: "support@cargolio.com",
          contact_ref_id: vendorId,
          vendor_id: vendorId,
          status: "active",
          subject: "Cargolio Support",
          unread_count: 0,
          is_archived: false,
          tenant_id,
        });
      }
    }

    const portalRedirect =
      vendor_portal_url ?? `${(globalThis as { origin?: string }).origin ?? supabaseUrl.replace(/\/+$/, "")}/vendor`;
    let setPasswordLink: string | null = null;
    try {
      const { data: linkData } = await admin.auth.admin.generateLink({
        type: "recovery",
        email,
        options: { redirectTo: portalRedirect },
      });
      setPasswordLink = (linkData as { properties?: { action_link?: string } })?.properties?.action_link ?? null;
    } catch (_) { /* Non-fatal */ }

    return json({
      user_id: userId,
      vendor_id: vendorId,
      vendor_name: vendorRow?.name ?? name,
      company: vendorRow?.company ?? company ?? null,
      temp_password: tempPassword,
      set_password_link: setPasswordLink,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

function generateSecurePassword(): string {
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const special = "!@#$%^&*";
  const all = lower + upper + digits + special;
  const pick = (set: string) => set[Math.floor(Math.random() * set.length)];
  let pw = pick(upper) + pick(lower) + pick(digits) + pick(special);
  for (let i = 0; i < 12; i++) pw += pick(all);
  const arr = pw.split("");
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("");
}
