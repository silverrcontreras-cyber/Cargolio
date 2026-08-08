import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Save, Check, KeyRound, Mail, Copy, ShieldAlert, Loader as Loader2, CircleCheck as CheckCircle2, TriangleAlert as AlertTriangle, UserPlus, Link2, X, RefreshCw, Send, Stethoscope, CircleCheck, CircleX, Crown, Wrench, UserCog, KeySquare, MailCheck, ShieldCheck, ArrowRightLeft, Clipboard, HeartPulse, Lock, OctagonAlert as AlertOctagon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import { logSuperAdminAction } from '../../lib/superAdminAudit';
import type { TenantInfo } from './TenantWorkspaceLayout';

interface AdminProfile {
  id: string;
  email: string | null;
  first_name: string;
  last_name: string;
  phone: string;
  is_active: boolean;
  last_login_at: string | null;
  password_force_reset: boolean;
  created_at: string | null;
}

export default function TenantSettings() {
  const { tenant, refreshTenant } = useOutletContext<{ tenant: TenantInfo; refreshTenant: () => Promise<void> }>();
  const [form, setForm] = useState({
    name: '', slug: '', email: '', primary_color: '#3b82f6',
    subscription_status: '', subscription_tier: '',
    trial_ends_at: '', trial_lifetime_access: false,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [adminLoading, setAdminLoading] = useState(true);
  const [tempPassword] = useState<string | null>(null);
  const [accessMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);

  // ── Diagnostics state ────────────────────────────────────────────────────
  interface RepairHistoryEntry {
    id: string;
    action: string;
    actor_name: string | null;
    actor_email: string | null;
    created_at: string;
    details: { outcome?: string; error?: string } | null;
  }

  interface Diagnostics {
    existsInAuth: boolean;
    hasProfile: boolean;
    linkedToTenant: boolean;
    isActive: boolean | null;
    authUserId: string | null;
    contactEmailChecked: boolean;
    emailVerified: boolean;
    lastLogin: string | null;
    authCreatedAt: string | null;
    mfaEnabled: boolean;
    passwordForceReset: boolean | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    authEmail: string | null;
  }
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkMsg, setLinkMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [repairLoading, setRepairLoading] = useState<string | null>(null);
  const [repairMsg, setRepairMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [repairTempPassword, setRepairTempPassword] = useState<string | null>(null);
  const [repairCopied, setRepairCopied] = useState(false);
  const [, setRepairHistory] = useState<RepairHistoryEntry[]>([]);

  async function runDiagnostics() {
    if (!tenant) return;
    setDiagLoading(true);
    setDiag(null);
    try {
      const contactEmail = tenant.email?.trim();
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/check-auth-user`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ email: contactEmail, tenant_id: tenant.id }),
      });
      const result = await res.json();
      if (res.ok) {
        setDiag({
          existsInAuth: result.exists_in_auth,
          hasProfile: result.has_profile,
          linkedToTenant: result.linked_to_tenant,
          isActive: result.is_active ?? null,
          authUserId: result.auth_user_id ?? null,
          contactEmailChecked: !!contactEmail,
          emailVerified: result.email_verified ?? false,
          lastLogin: result.last_login ?? null,
          authCreatedAt: result.auth_created_at ?? null,
          mfaEnabled: result.mfa_enabled ?? false,
          passwordForceReset: result.password_force_reset ?? null,
          firstName: result.first_name ?? null,
          lastName: result.last_name ?? null,
          phone: result.phone ?? null,
          authEmail: result.email ?? null,
        });
        // If the auth user has an email and the tenant's contact email is missing
        // or stale, sync it back to the tenants table so the field is never blank.
        const authEmail: string | null = result.email ?? null;
        if (authEmail && tenant && authEmail !== (tenant.email ?? null)) {
          await supabase.from('tenants').update({ email: authEmail }).eq('id', tenant.id);
          setForm(f => ({ ...f, email: authEmail }));
          refreshTenant();
        }
      }
    } catch {
      // silently fail — diagnostics are optional
    } finally {
      setDiagLoading(false);
    }
  }

  async function callRepair(action: string, extra?: Record<string, unknown>) {
    if (!tenant) return null;
    setRepairLoading(action);
    setRepairMsg(null);
    setRepairTempPassword(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tenant-owner-repair`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          action,
          tenant_id: tenant.id,
          email: tenant.email,
          first_name: tenant.owner_first_name ?? diag?.firstName ?? '',
          last_name: tenant.owner_last_name ?? diag?.lastName ?? '',
          auth_user_id: diag?.authUserId,
          ...extra,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setRepairMsg({ type: 'error', text: result.error || 'Repair action failed' });
        await logSuperAdminAction({
          action: `owner_repair_${action}`,
          targetType: 'user',
          targetId: diag?.authUserId ?? tenant.id,
          targetName: tenant.email ?? tenant.name,
          tenantId: tenant.id,
          tenantName: tenant.name,
          details: { action, outcome: 'failed', error: result.error, ...extra },
        });
        return null;
      }

      // Audit log — includes action, outcome, timestamp, admin, company
      await logSuperAdminAction({
        action: `owner_repair_${action}`,
        targetType: 'user',
        targetId: diag?.authUserId ?? tenant.id,
        targetName: tenant.email ?? tenant.name,
        tenantId: tenant.id,
        tenantName: tenant.name,
        details: { action, outcome: 'success', ...extra },
      });

      setRepairMsg({ type: 'success', text: getRepairSuccessMsg(action) });
      if (result.temp_password) setRepairTempPassword(result.temp_password);

      // Auto-refresh everything: diagnostics, owner profile, dashboard counts/users/login, repair history
      loadAdmin();
      runDiagnostics();
      refreshTenant();
      loadRepairHistory();
      return result;
    } catch {
      setRepairMsg({ type: 'error', text: 'Network error — please try again' });
      return null;
    } finally {
      setRepairLoading(null);
    }
  }

  async function loadRepairHistory() {
    if (!tenant) return;
    const { data } = await supabase
      .from('super_admin_actions')
      .select('id, action, actor_name, actor_email, created_at, details')
      .eq('tenant_id', tenant.id)
      .like('action', 'owner_repair_%')
      .order('created_at', { ascending: false })
      .limit(10);
    setRepairHistory((data as RepairHistoryEntry[] | null) ?? []);
  }

  function getRepairSuccessMsg(action: string): string {
    const msgs: Record<string, string> = {
      create_auth_user: 'Auth user created. The owner can now log in.',
      create_profile: 'User profile created and linked to this company.',
      link_user: 'User has been linked to this company as administrator.',
      activate_account: 'Account has been activated. The owner can now log in.',
      generate_temp_password: 'Temporary password generated. The owner must change it on next login.',
      send_password_reset: 'Password reset email sent. The link expires in 60 minutes.',
      send_welcome_email: 'Welcome email sent to the owner.',
      transfer_ownership: 'Ownership transferred successfully.',
    };
    return msgs[action] ?? 'Action completed.';
  }

  async function handleLinkContactAsOwner() {
    if (!tenant || !diag?.authUserId) return;
    setLinkLoading(true);
    setLinkMsg(null);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .upsert({
          id: diag.authUserId,
          tenant_id: tenant.id,
          role: 'admin',
          is_active: true,
          password_force_reset: true,
        }, { onConflict: 'id' });
      if (error) { setLinkMsg({ type: 'error', text: error.message }); setLinkLoading(false); return; }

      await logSuperAdminAction({
        action: 'admin_linked_from_contact_email',
        targetType: 'user',
        targetId: diag.authUserId,
        targetName: tenant.email ?? 'Unknown',
        tenantId: tenant.id,
        tenantName: tenant.name,
        details: { method: 'link_contact_email', email: tenant.email },
      });

      setLinkMsg({ type: 'success', text: 'Auth user linked as Tenant Administrator. They must change their password on next login.' });
      setLinkLoading(false);
      loadAdmin();
      runDiagnostics();
      refreshTenant();
    } catch {
      setLinkMsg({ type: 'error', text: 'Failed to link user' });
      setLinkLoading(false);
    }
  }

  function loadAdmin() {
    if (!tenant) return;
    setAdminLoading(true);
    supabase
      .from('user_profiles')
      .select('id, email, first_name, last_name, phone, is_active, last_login_at, password_force_reset, created_at')
      .eq('tenant_id', tenant.id)
      .eq('role', 'admin')
      .order('created_at')
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        setAdmin((data as AdminProfile | null) ?? null);
        setAdminLoading(false);
      });
  }

  useEffect(() => {
    if (!tenant) return;
    setForm({
      name: tenant.name,
      slug: tenant.slug,
      email: tenant.email ?? '',
      primary_color: tenant.primary_color || '#3b82f6',
      subscription_status: tenant.subscription_status,
      subscription_tier: tenant.subscription_tier,
      trial_ends_at: tenant.trial_ends_at ? tenant.trial_ends_at.split('T')[0] : '',
      trial_lifetime_access: tenant.trial_lifetime_access,
    });
    setLoading(false);
  }, [tenant]);

  useEffect(() => { loadAdmin(); }, [tenant]);

  useEffect(() => {
    if (tenant && !adminLoading) {
      runDiagnostics();
      loadRepairHistory();
    }
  }, [tenant, adminLoading, admin]);

  async function handleSave() {
    if (!tenant) return;
    setSaving(true);
    const updates: Record<string, unknown> = {
      name: form.name,
      slug: form.slug,
      email: form.email || null,
      primary_color: form.primary_color,
      subscription_status: form.subscription_status,
      subscription_tier: form.subscription_tier,
      trial_ends_at: form.trial_ends_at ? new Date(form.trial_ends_at).toISOString() : null,
      trial_lifetime_access: form.trial_lifetime_access,
    };
    await supabase.from('tenants').update(updates).eq('id', tenant.id);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function fmtDate(ts: string | null): string {
    if (!ts) return 'Never';
    const d = new Date(ts);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-5">
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Company Information</h2>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Company Name">
            <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50" />
          </Field>
          <Field label="Slug">
            <input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })}
              className="w-full px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white font-mono focus:outline-none focus:border-blue-500/50" />
          </Field>
        </div>

        <Field label="Contact Email">
          <input value={form.email}
            readOnly={!!diag?.authEmail}
            onChange={e => setForm({ ...form, email: e.target.value })}
            className={cn(
              'w-full px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50',
              diag?.authEmail && 'opacity-70 cursor-not-allowed border-blue-500/20',
            )} />
          <p className="text-[10px] text-white/30 mt-1">
            {diag?.authEmail
              ? 'Synced from the Tenant Administrator\'s Supabase Auth login email and kept up to date automatically.'
              : 'The company\'s public business email shown to customers and on documents.'}
          </p>
        </Field>

        <Field label="Brand Color">
          <div className="flex items-center gap-3">
            <input type="color" value={form.primary_color} onChange={e => setForm({ ...form, primary_color: e.target.value })}
              className="w-10 h-10 rounded-lg bg-[#161b22] border border-[#2a2a2a] cursor-pointer" />
            <input value={form.primary_color} onChange={e => setForm({ ...form, primary_color: e.target.value })}
              className="w-32 px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white font-mono focus:outline-none focus:border-blue-500/50" />
          </div>
        </Field>
      </div>

      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Subscription</h2>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Status">
            <select value={form.subscription_status} onChange={e => setForm({ ...form, subscription_status: e.target.value })}
              className="w-full px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
              <option value="trial">Trial</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="expired">Expired</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </Field>
          <Field label="Tier">
            <select value={form.subscription_tier} onChange={e => setForm({ ...form, subscription_tier: e.target.value })}
              className="w-full px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
              <option value="trial">Trial</option>
              <option value="starter">Starter</option>
              <option value="professional">Professional</option>
              <option value="enterprise">Enterprise</option>
              <option value="unlimited">Unlimited</option>
            </select>
          </Field>
        </div>

        <Field label="Trial End Date">
          <input type="date" value={form.trial_ends_at} onChange={e => setForm({ ...form, trial_ends_at: e.target.value })}
            className="w-full px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50" />
        </Field>

        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={form.trial_lifetime_access} onChange={e => setForm({ ...form, trial_lifetime_access: e.target.checked })}
            className="w-4 h-4 rounded border-[#2a2a2a] accent-blue-500" />
          <span className="text-sm text-white/70">Lifetime Access (no trial expiration)</span>
        </label>
      </div>

      {/* Tenant Administrator */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">Tenant Administrator</h2>
        </div>

        {adminLoading ? (
          <div className="flex items-center gap-2 text-sm text-white/40 py-6 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading administrator…
          </div>
        ) : admin ? (
          <>
            {/* ── Owner Profile Section ─────────────────────────────────────── */}
            <div className="flex items-center gap-2 mb-1">
              <Crown className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-white/80">Owner Account</span>
              <span className={cn(
                'text-[10px] font-semibold px-2 py-0.5 rounded-full ml-auto',
                admin.is_active
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/15 text-red-400 border border-red-500/20'
              )}>
                {admin.is_active ? 'Active' : 'Disabled'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <InfoField label="Owner First Name" value={admin.first_name || '—'} />
              <InfoField label="Owner Last Name" value={admin.last_name || '—'} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <InfoField label="Email" value={admin.email ?? '—'} mono />
              <InfoField label="Phone" value={admin.phone || '—'} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <InfoField label="Last Login" value={fmtDate(admin.last_login_at)} />
              <InfoField label="Created Date" value={fmtDate(admin.created_at)} />
            </div>

            {/* Status badges row */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-white/40 font-medium">Account Status:</span>
              <span className={cn(
                'text-xs font-semibold px-2.5 py-1 rounded-full',
                admin.is_active
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/15 text-red-400 border border-red-500/20'
              )}>
                {admin.is_active ? 'Active' : 'Disabled'}
              </span>
              {diag?.emailVerified && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                  Email Verified
                </span>
              )}
              {diag && !diag.emailVerified && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/20">
                  Email Unverified
                </span>
              )}
              {admin.password_force_reset && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/20">
                  Password Reset Required
                </span>
              )}
              {diag?.mfaEnabled ? (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                  MFA Enabled
                </span>
              ) : (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/5 text-white/40 border border-white/10">
                  MFA Off
                </span>
              )}
            </div>

            {/* Auth User ID — Super Admin only */}
            {diag?.authUserId && (
              <InfoField label="Auth User ID (Super Admin only)" value={diag.authUserId} mono />
            )}

            {accessMsg && (
              <div className={cn(
                'flex items-start gap-2 px-3 py-2.5 rounded-lg text-xs',
                accessMsg.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/10 text-red-400 border border-red-500/20'
              )}>
                {accessMsg.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                <span>{accessMsg.text}</span>
              </div>
            )}

            {tempPassword && (
              <div className="px-3 py-3 bg-[#161b22] border border-amber-500/20 rounded-lg space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400/70">Temporary Password</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2.5 py-2 bg-[#161616] border border-[#2a2a2a] rounded text-sm text-white font-mono break-all">
                    {tempPassword}
                  </code>
                  <button
                    onClick={() => { navigator.clipboard.writeText(tempPassword); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                    className="px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[10px] text-amber-400/60">This password is temporary. The admin will be required to change it on their next login.</p>
              </div>
            )}

            {/* ── Diagnostics ───────────────────────────────────────────────── */}
            <DiagnosticsPanel
              diag={diag}
              loading={diagLoading}
              onRefresh={runDiagnostics}
              contactEmail={tenant.email}
              adminEmail={admin.email}
            />

            {/* ── Account Health ───────────────────────────────────────────── */}
            <AccountHealthCard
              diag={diag}
              loading={diagLoading}
              onValidate={runDiagnostics}
              contactEmail={tenant.email}
              ownerEmail={admin.email ?? tenant.email}
            />

            {/* ── Account Repair ────────────────────────────────────────────── */}
            <RepairPanel
              diag={diag}
              loading={repairLoading}
              msg={repairMsg}
              tempPassword={repairTempPassword}
              onAction={callRepair}
              onCopy={() => { if (repairTempPassword) { navigator.clipboard.writeText(repairTempPassword); setRepairCopied(true); setTimeout(() => setRepairCopied(false), 2000); } }}
              copied={repairCopied}
              ownerEmail={admin.email ?? tenant.email}
              companyName={tenant.name}
            />

            <p className="text-[10px] text-white/25">
              All actions are logged in the audit trail. Temporary passwords are for phone or support use only and are never emailed automatically.
            </p>
          </>
        ) : (
          /* No admin found — warning + diagnostics + repair */
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <p className="text-sm font-bold text-amber-400">No Tenant Administrator has been assigned to this company</p>
                  <p className="text-xs text-amber-300/70 mt-1 leading-relaxed">
                    An administrator account is required for the company owner to log in and manage their workspace.
                  </p>
                </div>
              </div>

              {/* Contact-email detection: offer to link if the contact email matches an Auth user */}
              {diag?.contactEmailChecked && diag.existsInAuth && !diag.linkedToTenant && (
                <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Link2 className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <p className="text-xs text-blue-300 font-medium">
                        The Contact Email <span className="font-mono text-white/70">{tenant.email}</span> belongs to an existing Auth user.
                      </p>
                      <p className="text-[10px] text-blue-300/60 mt-0.5">
                        {diag.hasProfile
                          ? 'This user has a profile but is not linked to this company. Linking will move them here.'
                          : 'This user exists in Auth but has no profile. Linking will create one and assign them as administrator.'}
                      </p>
                    </div>
                  </div>
                  {linkMsg && (
                    <div className={cn(
                      'px-3 py-2 rounded-lg text-xs',
                      linkMsg.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-red-500/10 text-red-400 border border-red-500/20'
                    )}>{linkMsg.text}</div>
                  )}
                  <button
                    onClick={handleLinkContactAsOwner}
                    disabled={linkLoading}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-blue-500/15 text-blue-400 border border-blue-500/20 hover:bg-blue-500/25 transition-all disabled:opacity-50"
                  >
                    {linkLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                    Link as Tenant Administrator
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-amber-500/15 text-amber-400 border border-amber-500/20 hover:bg-amber-500/25 transition-all"
                >
                  <UserPlus className="w-4 h-4" />
                  Create Owner Account
                </button>
                <button
                  onClick={() => setShowAssignModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-blue-500/15 text-blue-400 border border-blue-500/20 hover:bg-blue-500/25 transition-all"
                >
                  <Link2 className="w-4 h-4" />
                  Assign Existing User
                </button>
              </div>
            </div>

            {/* Diagnostics panel */}
            <DiagnosticsPanel
              diag={diag}
              loading={diagLoading}
              onRefresh={runDiagnostics}
              contactEmail={tenant.email}
            />

            {/* Account Health */}
            <AccountHealthCard
              diag={diag}
              loading={diagLoading}
              onValidate={runDiagnostics}
              contactEmail={tenant.email}
              ownerEmail={tenant.email}
            />

            {/* Repair panel */}
            <RepairPanel
              diag={diag}
              loading={repairLoading}
              msg={repairMsg}
              tempPassword={repairTempPassword}
              onAction={callRepair}
              onCopy={() => { if (repairTempPassword) { navigator.clipboard.writeText(repairTempPassword); setRepairCopied(true); setTimeout(() => setRepairCopied(false), 2000); } }}
              copied={repairCopied}
              ownerEmail={tenant.email}
              companyName={tenant.name}
            />
          </div>
        )}
      </div>

      <div className="flex justify-end gap-3">
        <button onClick={handleSave} disabled={saving}
          className={cn('flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all',
            saved ? 'bg-emerald-500/20 text-emerald-400' : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30',
            saving && 'opacity-50')}>
          {saved ? <><Check className="w-4 h-4" /> Saved</> : <><Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Changes'}</>}
        </button>
      </div>

      {showCreateModal && (
        <CreateAdminModal
          tenant={tenant}
          onClose={() => setShowCreateModal(false)}
          onCreated={() => { setShowCreateModal(false); loadAdmin(); runDiagnostics(); refreshTenant(); }}
        />
      )}
      {showAssignModal && (
        <AssignUserModal
          tenant={tenant}
          onClose={() => setShowAssignModal(false)}
          onAssigned={() => { setShowAssignModal(false); loadAdmin(); runDiagnostics(); refreshTenant(); }}
        />
      )}
    </div>
  );
}

// ── Create Administrator Modal ───────────────────────────────────────────────

function CreateAdminModal({ tenant, onClose, onCreated }: {
  tenant: TenantInfo;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState<{
    name: string;
    email: string;
    tempPassword: string;
    autoGenerated: boolean;
    userId: string;
    welcomeSent: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendingWelcome, setSendingWelcome] = useState(false);
  const [welcomeSent, setWelcomeSent] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function generatePassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    let pw = '';
    for (let i = 0; i < 16; i++) pw += chars[bytes[i] % chars.length];
    setPassword(pw);
    setShowPassword(true);
  }

  async function handleCreate() {
    if (!email.trim()) { setErr('Administrator email is required.'); return; }
    if (password.trim() && password.length < 8) { setErr('Password must be at least 8 characters.'); return; }
    if (email.trim().toLowerCase() === 'admin@cargolio.com') {
      setErr('admin@cargolio.com is reserved for the platform super admin.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-portal-user`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim() || undefined,
          role: 'admin',
          tenant_id: tenant.id,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          metadata: { phone: phone.trim() || undefined },
        }),
      });
      const result = await res.json();
      if (!res.ok) { setErr(result.error || 'Failed to create administrator'); setSaving(false); return; }

      if (phone.trim()) {
        await supabase.from('user_profiles').update({ phone: phone.trim() }).eq('id', result.user_id);
      }

      await logSuperAdminAction({
        action: 'admin_created',
        targetType: 'user',
        targetId: result.user_id,
        targetName: email.trim(),
        tenantId: tenant.id,
        tenantName: tenant.name,
        details: { method: 'create_admin', email: email.trim(), first_name: firstName.trim(), last_name: lastName.trim() },
      });

      setSuccess({
        name: `${firstName.trim()} ${lastName.trim()}`.trim() || '—',
        email: email.trim(),
        tempPassword: result.temp_password,
        autoGenerated: result.password_was_auto_generated,
        userId: result.user_id,
        welcomeSent: false,
      });
      setSaving(false);
    } catch {
      setErr('Network error — please try again');
      setSaving(false);
    }
  }

  async function handleSendWelcomeEmail() {
    if (!success) return;
    setSendingWelcome(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-portal-user`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          email: success.email,
          password: success.tempPassword,
          role: 'admin',
          tenant_id: tenant.id,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          metadata: { phone: phone.trim() || undefined },
          upsert: true,
          send_welcome_email: true,
        }),
      });
      const result = await res.json();
      if (res.ok && result.welcome_email_sent) {
        setWelcomeSent(true);
        setSuccess({ ...success, welcomeSent: true });
      }
    } catch {
      // silently fail — UI shows unsent state
    } finally {
      setSendingWelcome(false);
    }
  }

  const inp = 'w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#253040] transition-all';

  // ── Success dialog ───────────────────────────────────────────────────────
  if (success) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onCreated} />
        <div className="relative bg-[#161616] border border-emerald-500/20 rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-5">
          <div className="text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-emerald-400" />
            </div>
            <h3 className="text-sm font-bold text-white">Administrator Created</h3>
            <p className="text-xs text-white/50">The owner account has been created and linked to this company.</p>
          </div>

          <div className="space-y-2.5 px-4 py-3 bg-[#161b22] border border-[#2a2a2a] rounded-xl">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/40">Owner Name</span>
              <span className="text-white font-medium">{success.name}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/40">Email</span>
              <span className="text-white font-mono">{success.email}</span>
            </div>
            <div className="pt-2 border-t border-[#2a2a2a] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/40">Temporary Password</span>
                {success.autoGenerated && (
                  <span className="text-[10px] text-amber-400/70 font-medium">Auto-generated</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-2 bg-[#161616] border border-[#2a2a2a] rounded text-sm text-white font-mono break-all">
                  {success.tempPassword}
                </code>
                <button
                  onClick={() => { navigator.clipboard.writeText(success.tempPassword); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                  className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors shrink-0 flex items-center gap-1.5 text-xs font-medium"
                >
                  {copied ? <><Check className="w-3.5 h-3.5 text-emerald-400" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
                </button>
              </div>
            </div>
          </div>

          <div className="text-center">
            <p className="text-[10px] text-amber-400/60 leading-relaxed">
              The owner will be required to change this password on their first login.
            </p>
          </div>

          <div className="flex gap-2">
            <button onClick={onCreated}
              className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors">
              Done
            </button>
            <button
              onClick={handleSendWelcomeEmail}
              disabled={sendingWelcome || welcomeSent}
              className={cn(
                'px-4 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2',
                welcomeSent
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                  : 'bg-white/5 text-white/60 hover:bg-white/10 border border-[#2a2a2a]',
                (sendingWelcome || welcomeSent) && 'cursor-not-allowed'
              )}
            >
              {sendingWelcome ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : welcomeSent ? <CheckCircle2 className="w-3.5 h-3.5" />
                : <Send className="w-3.5 h-3.5" />}
              {welcomeSent ? 'Sent' : 'Send Welcome Email'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Create form ──────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-[#161616] border border-[#2a2a2a] rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center">
              <UserPlus className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Create Administrator</h3>
              <p className="text-xs text-white/40">{tenant.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/8 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        {err && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{err}</div>}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-white/40 block mb-1">First Name</label>
              <input value={firstName} onChange={e => setFirstName(e.target.value)} placeholder="John" className={inp} />
            </div>
            <div>
              <label className="text-xs text-white/40 block mb-1">Last Name</label>
              <input value={lastName} onChange={e => setLastName(e.target.value)} placeholder="Doe" className={inp} />
            </div>
          </div>
          <div>
            <label className="text-xs text-white/40 block mb-1">Administrator Email *</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@company.com" className={inp} />
          </div>
          <div>
            <label className="text-xs text-white/40 block mb-1">Phone Number</label>
            <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="(310) 555-1234" className={inp} />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-white/40">Temporary Password</label>
              <button
                type="button"
                onClick={generatePassword}
                className="flex items-center gap-1.5 text-[10px] text-blue-400 hover:text-blue-300 transition-colors font-medium"
              >
                <RefreshCw className="w-3 h-3" />
                Generate Password
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Leave blank to auto-generate"
                className={cn(inp, 'pr-10')}
              />
              {password && (
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition-colors"
                >
                  {showPassword ? <X className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
            <p className="text-[10px] text-white/30 mt-1">
              Optional — leave blank to auto-generate a secure random password. The owner will be required to change it on first login.
            </p>
          </div>
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl text-sm text-white/40 bg-white/5 hover:bg-white/8 transition-colors">Cancel</button>
          <button onClick={handleCreate} disabled={saving}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-amber-600 hover:bg-amber-500 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <UserPlus className="w-4 h-4" />}
            Create Administrator
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Assign Existing User Modal ───────────────────────────────────────────────

function AssignUserModal({ tenant, onClose, onAssigned }: {
  tenant: TenantInfo;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Array<{ id: string; email: string | null; first_name: string; last_name: string; role: string; tenant_id: string | null }>>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<typeof results[0] | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (search.length < 2) { setResults([]); return; }
    setSearching(true);
    const t = setTimeout(() => {
      supabase
        .from('user_profiles')
        .select('id, email, first_name, last_name, role, tenant_id')
        .or(`email.ilike.%${search}%,first_name.ilike.%${search}%,last_name.ilike.%${search}%`)
        .limit(10)
        .then(({ data }) => {
          setResults(data ?? []);
          setSearching(false);
        });
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  async function handleAssign() {
    if (!selected) return;
    setSaving(true);
    setErr('');
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ tenant_id: tenant.id, role: 'admin', is_active: true })
        .eq('id', selected.id);
      if (error) { setErr(error.message); setSaving(false); return; }

      await logSuperAdminAction({
        action: 'admin_assigned',
        targetType: 'user',
        targetId: selected.id,
        targetName: selected.email ?? 'Unknown',
        tenantId: tenant.id,
        tenantName: tenant.name,
        details: { method: 'assign_existing', previous_role: selected.role, previous_tenant: selected.tenant_id },
      });

      setSaving(false);
      onAssigned();
    } catch {
      setErr('Network error — please try again');
      setSaving(false);
    }
  }

  const inp = 'w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#253040] transition-all';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-[#161616] border border-[#2a2a2a] rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
              <Link2 className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Assign Existing User</h3>
              <p className="text-xs text-white/40">{tenant.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/8 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        {err && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{err}</div>}
        <div>
          <label className="text-xs text-white/40 block mb-1">Search by name or email</label>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Type at least 2 characters…" className={inp} autoFocus />
        </div>

        {searching && <p className="text-xs text-white/30 text-center py-2">Searching…</p>}

        {results.length > 0 && !selected && (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {results.map(u => (
              <button
                key={u.id}
                onClick={() => setSelected(u)}
                className={cn(
                  'w-full text-left px-3 py-2.5 rounded-lg border transition-all',
                  'bg-[#161b22] border-[#2a2a2a] hover:border-blue-500/40 hover:bg-blue-500/5'
                )}
              >
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-white font-medium truncate">
                      {u.first_name} {u.last_name}
                    </p>
                    <p className="text-xs text-white/40 truncate">{u.email ?? 'No email'}</p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <span className="text-[10px] text-white/30 uppercase">{u.role}</span>
                    {u.tenant_id && (
                      <p className="text-[10px] text-amber-400/60">Has company</p>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {results.length === 0 && search.length >= 2 && !searching && (
          <p className="text-xs text-white/30 text-center py-4">No users found matching "{search}"</p>
        )}

        {selected && (
          <div className="space-y-3">
            <div className="px-3 py-3 rounded-lg bg-blue-500/5 border border-blue-500/20">
              <p className="text-sm text-white font-medium">{selected.first_name} {selected.last_name}</p>
              <p className="text-xs text-white/50">{selected.email ?? 'No email'}</p>
              {selected.tenant_id && selected.tenant_id !== tenant.id && (
                <p className="text-[10px] text-amber-400/70 mt-1">
                  Warning: This user is currently assigned to another company. Assigning them will move them to this company.
                </p>
              )}
            </div>
            <button onClick={() => setSelected(null)} className="text-xs text-white/40 hover:text-white/70 transition-colors">
              Choose a different user
            </button>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl text-sm text-white/40 bg-white/5 hover:bg-white/8 transition-colors">Cancel</button>
          <button onClick={handleAssign} disabled={!selected || saving}
            className={cn(
              'flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors flex items-center justify-center gap-2',
              (!selected || saving) && 'opacity-50 cursor-not-allowed'
            )}>
            {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Link2 className="w-4 h-4" />}
            Assign as Administrator
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Account Health Card ──────────────────────────────────────────────────────

function AccountHealthCard({ diag, loading, onValidate, contactEmail, ownerEmail }: {
  diag: {
    existsInAuth: boolean;
    hasProfile: boolean;
    linkedToTenant: boolean;
    isActive: boolean | null;
    emailVerified: boolean;
    lastLogin: string | null;
    passwordForceReset: boolean | null;
  } | null;
  loading: boolean;
  onValidate: () => void;
  contactEmail: string | null;
  ownerEmail: string | null;
}) {
  if (!diag) {
    return (
      <div className="rounded-xl border border-[#2a2a2a] bg-[#161b22] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-white/40" />
            <span className="text-xs font-semibold text-white/60">Account Health</span>
          </div>
          <button
            onClick={onValidate}
            disabled={loading}
            className="flex items-center gap-1.5 text-[10px] font-medium text-white/50 hover:text-white/80 transition-colors"
          >
            <RefreshCw className={cn('w-3 h-3', loading && 'animate-spin')} />
            Run Validation
          </button>
        </div>
        <div className="flex items-center gap-2 mt-3 text-xs text-white/30">
          <AlertOctagon className="w-4 h-4 text-amber-400/60" />
          Click "Run Validation" to check account health.
        </div>
      </div>
    );
  }

  const emailMatches = contactEmail && ownerEmail && contactEmail.trim().toLowerCase() === ownerEmail.trim().toLowerCase();
  const checks = [
    { label: 'Auth User Exists', status: diag.existsInAuth },
    { label: 'User Profile Exists', status: diag.hasProfile },
    { label: 'Linked to Tenant', status: diag.linkedToTenant },
    { label: 'Email Verified', status: diag.emailVerified },
    { label: 'Active Account', status: diag.isActive === true },
    { label: 'Password Force Reset', status: diag.passwordForceReset === true },
    { label: 'Has Logged In', status: !!diag.lastLogin },
    { label: 'Contact Email matches Owner Email', status: emailMatches === true },
  ];

  const passed = checks.filter(c => c.status).length;
  const allPassed = passed === checks.length;
  const failedChecks = checks.filter(c => !c.status);

  return (
    <div className={cn(
      'rounded-xl border p-4 space-y-3',
      allPassed ? 'border-emerald-500/30 bg-emerald-500/[0.03]' : 'border-red-500/30 bg-red-500/[0.03]'
    )}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={cn(
            'w-7 h-7 rounded-lg flex items-center justify-center',
            allPassed ? 'bg-emerald-500/15' : 'bg-red-500/15'
          )}>
            <HeartPulse className={cn('w-4 h-4', allPassed ? 'text-emerald-400' : 'text-red-400')} />
          </div>
          <div>
            <span className="text-xs font-semibold text-white/70">Account Health</span>
            <p className={cn('text-sm font-bold', allPassed ? 'text-emerald-400' : 'text-red-400')}>
              {allPassed ? 'Healthy' : 'Needs Attention'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn(
            'text-[10px] font-bold px-2 py-1 rounded-full',
            allPassed ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
          )}>
            {passed}/{checks.length}
          </span>
          <button
            onClick={onValidate}
            disabled={loading}
            className="flex items-center gap-1.5 text-[10px] font-medium text-white/50 hover:text-white/80 transition-colors"
          >
            <RefreshCw className={cn('w-3 h-3', loading && 'animate-spin')} />
            Run Validation
          </button>
        </div>
      </div>

      {/* Failed checks summary */}
      {failedChecks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {failedChecks.map(c => (
            <span key={c.label} className="text-[10px] px-2 py-0.5 rounded bg-red-500/10 text-red-400/80 border border-red-500/15">
              {c.label}
            </span>
          ))}
        </div>
      )}

      {/* All checks grid */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1">
        {checks.map(c => (
          <DiagCheck key={c.label} label={c.label} status={c.status} />
        ))}
      </div>
    </div>
  );
}

// ── Transfer Ownership Modal ─────────────────────────────────────────────────

function TransferOwnershipModal({ open, companyName, onConfirm, onCancel, loading }: {
  open: boolean;
  companyName: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const [typedName, setTypedName] = useState('');
  if (!open) return null;
  const matches = typedName.trim() === companyName.trim();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-[#161616] p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-500/15 flex items-center justify-center shrink-0">
            <ArrowRightLeft className="w-5 h-5 text-red-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Transfer Ownership</h3>
            <p className="text-[11px] text-white/40">This is a protected action.</p>
          </div>
        </div>

        <div className="rounded-lg bg-red-500/5 border border-red-500/20 p-3 space-y-2">
          <p className="text-xs text-red-300/80 leading-relaxed">
            Transferring ownership will demote the current owner to a regular member and promote the linked
            Auth user to administrator of this company. This action is logged in the audit trail.
          </p>
          <p className="text-xs text-white/50">
            To confirm, type the company name: <span className="font-bold text-white">{companyName}</span>
          </p>
        </div>

        <input
          type="text"
          value={typedName}
          onChange={e => setTypedName(e.target.value)}
          placeholder={`Type "${companyName}" to confirm`}
          className="w-full px-3 py-2.5 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-red-500/40"
          autoFocus
        />

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="flex-1 px-4 py-2.5 rounded-lg text-sm font-medium bg-white/5 text-white/60 border border-[#2a2a2a] hover:bg-white/10 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={!matches || loading}
            className={cn(
              'flex-1 px-4 py-2.5 rounded-lg text-sm font-bold transition-all',
              matches
                ? 'bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30'
                : 'bg-white/5 text-white/20 border border-[#2a2a2a] cursor-not-allowed'
            )}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Transfer Ownership'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Diagnostics Panel ─────────────────────────────────────────────────────────

function DiagCheck({ label, status }: { label: string; status: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {status ? (
        <CircleCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      ) : (
        <CircleX className="w-3.5 h-3.5 text-red-400/70 shrink-0" />
      )}
      <span className={cn('text-xs', status ? 'text-white/50' : 'text-white/30')}>{label}</span>
    </div>
  );
}

function DiagnosticsPanel({ diag, loading, onRefresh, contactEmail, adminEmail }: {
  diag: {
    existsInAuth: boolean;
    hasProfile: boolean;
    linkedToTenant: boolean;
    isActive: boolean | null;
    authUserId: string | null;
    contactEmailChecked: boolean;
    emailVerified: boolean;
    lastLogin: string | null;
    authCreatedAt: string | null;
    mfaEnabled: boolean;
    passwordForceReset: boolean | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
  } | null;
  loading: boolean;
  onRefresh: () => void;
  contactEmail: string | null;
  adminEmail?: string | null;
}) {
  if (loading && !diag) {
    return (
      <div className="flex items-center gap-2 text-xs text-white/40 py-3 justify-center">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running diagnostics…
      </div>
    );
  }

  if (!diag) return null;

  const checks = [
    { label: 'Auth User Exists', status: diag.existsInAuth },
    { label: 'User Profile Exists', status: diag.hasProfile },
    { label: 'Linked to Tenant', status: diag.linkedToTenant },
    { label: 'Email Verified', status: diag.emailVerified },
    { label: 'Active Account', status: diag.isActive === true },
    { label: 'Password Force Reset', status: diag.passwordForceReset === true },
    { label: 'Has Logged In', status: !!diag.lastLogin },
  ];

  return (
    <div className="rounded-xl border border-[#2a2a2a] bg-[#161b22] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Stethoscope className="w-3.5 h-3.5 text-white/40" />
          <span className="text-xs font-semibold text-white/60">Owner Account Diagnostics</span>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="flex items-center gap-1.5 text-[10px] text-white/40 hover:text-white/70 transition-colors"
        >
          <RefreshCw className={cn('w-3 h-3', loading && 'animate-spin')} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {checks.map(c => (
          <DiagCheck key={c.label} label={c.label} status={c.status} />
        ))}
      </div>

      {/* Last Login row */}
      <div className="flex items-center gap-2 text-xs pt-2 border-t border-[#2a2a2a]">
        <span className="text-white/30">Last Login:</span>
        <span className="text-white/50">{diag.lastLogin ? new Date(diag.lastLogin).toLocaleString() : 'Never'}</span>
      </div>

      {/* Contact Email match */}
      {contactEmail && (
        <div className="pt-2 border-t border-[#2a2a2a] space-y-1">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-white/30">Contact Email:</span>
            <span className="text-white/50 font-mono">{contactEmail}</span>
            {diag.existsInAuth ? (
              <span className="text-[10px] text-emerald-400/70">matches Auth user</span>
            ) : (
              <span className="text-[10px] text-white/30">no Auth user found</span>
            )}
          </div>
          {adminEmail && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-white/30">Admin Email:</span>
              <span className="text-white/50 font-mono">{adminEmail}</span>
              {adminEmail === contactEmail ? (
                <span className="text-[10px] text-emerald-400/70">same as contact</span>
              ) : (
                <span className="text-[10px] text-amber-400/70">differs from contact</span>
              )}
            </div>
          )}
          {diag.authUserId && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-white/30">Auth User ID:</span>
              <span className="text-white/40 font-mono text-[10px]">{diag.authUserId}</span>
            </div>
          )}
        </div>
      )}

      {diag.isActive === false && (
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20">
          <AlertTriangle className="w-3 h-3 text-red-400 shrink-0" />
          <span className="text-[10px] text-red-400">Owner account is disabled — login will be blocked.</span>
        </div>
      )}
    </div>
  );
}

// ── Repair Panel ──────────────────────────────────────────────────────────────

function RepairButton({ icon: Icon, label, loading, onClick, disabled }: {
  icon: React.ElementType;
  label: string;
  loading: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading || disabled}
      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-white/5 text-white/60 border border-[#2a2a2a] hover:bg-white/10 hover:text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />}
      {label}
    </button>
  );
}

function RepairPanel({ diag, loading, msg, tempPassword, onAction, onCopy, copied, ownerEmail, companyName }: {
  diag: {
    existsInAuth: boolean;
    hasProfile: boolean;
    linkedToTenant: boolean;
    isActive: boolean | null;
    authUserId: string | null;
    emailVerified: boolean;
    passwordForceReset: boolean | null;
  } | null;
  loading: string | null;
  msg: { type: 'success' | 'error'; text: string } | null;
  tempPassword: string | null;
  onAction: (action: string, extra?: Record<string, unknown>) => void;
  onCopy: () => void;
  copied: boolean;
  ownerEmail: string | null;
  companyName: string;
}) {
  const [emailCopied, setEmailCopied] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  if (!diag) return null;

  // ── Section 1: Account (day-to-day actions, always available when auth user exists)
  const accountActions: { id: string; icon: React.ElementType; label: string; show: boolean; onClick?: () => void }[] = [
    { id: 'generate_temp_password', icon: KeySquare, label: 'Generate Temporary Password', show: diag.existsInAuth },
    { id: 'send_password_reset', icon: Mail, label: 'Send Password Reset Email', show: diag.existsInAuth },
    { id: 'send_welcome_email', icon: MailCheck, label: 'Send Welcome Email', show: diag.existsInAuth },
    {
      id: 'copy_login_email',
      icon: Clipboard,
      label: emailCopied ? 'Email Copied' : 'Copy Login Email',
      show: diag.existsInAuth && !!ownerEmail,
      onClick: () => { if (ownerEmail) { navigator.clipboard.writeText(ownerEmail); setEmailCopied(true); setTimeout(() => setEmailCopied(false), 2000); } },
    },
  ];

  // ── Section 2: Repairs (only show actions that are needed)
  const repairActions: { id: string; icon: React.ElementType; label: string; show: boolean }[] = [
    { id: 'create_auth_user', icon: UserCog, label: 'Create Auth User', show: !diag.existsInAuth },
    { id: 'create_profile', icon: UserCog, label: 'Create User Profile', show: diag.existsInAuth && !diag.hasProfile },
    { id: 'link_user', icon: Link2, label: 'Link User to Company', show: diag.existsInAuth && diag.hasProfile && !diag.linkedToTenant },
    { id: 'activate_account', icon: ShieldCheck, label: 'Activate Account', show: diag.existsInAuth && diag.isActive === false },
  ];

  const visibleAccount = accountActions.filter(a => a.show);
  const visibleRepairs = repairActions.filter(a => a.show);

  if (visibleAccount.length === 0 && visibleRepairs.length === 0 && !diag.existsInAuth) return null;

  return (
    <>
      <div className="rounded-xl border border-[#2a2a2a] bg-[#161b22] p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Wrench className="w-3.5 h-3.5 text-white/40" />
          <span className="text-xs font-semibold text-white/60">Account Repair & Management</span>
        </div>

        {msg && (
          <div className={cn(
            'flex items-start gap-2 px-3 py-2.5 rounded-lg text-xs',
            msg.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              : 'bg-red-500/10 text-red-400 border border-red-500/20'
          )}>
            {msg.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
            <span>{msg.text}</span>
          </div>
        )}

        {tempPassword && (
          <div className="px-3 py-3 bg-[#161616] border border-amber-500/20 rounded-lg space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400/70">New Temporary Password</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-2 bg-[#161b22] border border-[#2a2a2a] rounded text-sm text-white font-mono break-all">
                {tempPassword}
              </code>
              <button
                onClick={onCopy}
                className="px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[10px] text-amber-400/60">The owner must change this password on their next login.</p>
          </div>
        )}

        {/* ── Section: Account ─────────────────────────────────────────── */}
        {visibleAccount.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40">Account</p>
            <div className="flex flex-wrap gap-2">
              {visibleAccount.map(a => (
                <RepairButton
                  key={a.id}
                  icon={a.icon}
                  label={a.label}
                  loading={loading === a.id}
                  onClick={() => a.onClick ? a.onClick() : onAction(a.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── Section: Repairs ─────────────────────────────────────────── */}
        {visibleRepairs.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[#2a2a2a]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40">Repairs</p>
            <div className="flex flex-wrap gap-2">
              {visibleRepairs.map(a => (
                <RepairButton
                  key={a.id}
                  icon={a.icon}
                  label={a.label}
                  loading={loading === a.id}
                  onClick={() => onAction(a.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── Section: Advanced ────────────────────────────────────────── */}
        {diag.existsInAuth && (
          <div className="space-y-2 pt-2 border-t border-[#2a2a2a]">
            <div className="flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-red-400/60" />
              <p className="text-[10px] font-semibold uppercase tracking-wider text-red-400/60">Advanced</p>
            </div>
            <RepairButton
              icon={ArrowRightLeft}
              label="Transfer Ownership"
              loading={loading === 'transfer_ownership'}
              onClick={() => setShowTransferModal(true)}
            />
          </div>
        )}
      </div>

      {/* Transfer Ownership confirmation modal */}
      <TransferOwnershipModal
        open={showTransferModal}
        companyName={companyName}
        loading={loading === 'transfer_ownership'}
        onConfirm={() => { setShowTransferModal(false); onAction('transfer_ownership'); }}
        onCancel={() => setShowTransferModal(false)}
      />
    </>
  );
}

// ── Shared components ────────────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-white/40 font-medium">{label}</label>
      {children}
    </div>
  );
}

function InfoField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-white/40 font-medium">{label}</label>
      <div className={cn('px-3 py-2 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white/70', mono && 'font-mono')}>
        {value}
      </div>
    </div>
  );
}
