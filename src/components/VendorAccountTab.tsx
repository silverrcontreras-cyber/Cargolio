import { useState } from 'react';
import { Mail, Clock, Send, KeyRound, Ban, Power, UserCheck, UserX, Loader as Loader2, CircleCheck as CheckCircle, Info, TriangleAlert as AlertTriangle, Key, Copy, CircleCheck as Check, Link2 } from 'lucide-react';
import type { Vendor } from '../data/mockData';
import { supabase } from '../lib/supabase';
import { useAuth, hasPermission } from '../lib/auth';
import type { Permission } from '../lib/auth';

type AccountStatus = 'pending' | 'active' | 'suspended' | 'inactive';

const STATUS_STYLES: Record<AccountStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  active: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  suspended: 'bg-red-500/15 text-red-400 border-red-500/30',
  inactive: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
};

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

type ConfirmAction = 'suspend' | 'activate' | 'deactivate' | 'send_active' | null;

export default function AccountTab({
  vendor,
  onUpdated,
}: {
  vendor: Vendor;
  onUpdated: (v: Vendor) => void;
}) {
  const { user, profile } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const status = (vendor.accountStatus ?? 'pending') as AccountStatus;

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function callVendorOnboard(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action);
    setError(null);
    setToast(null);
    try {
      const adminName = profile?.first_name
        ? `${profile.first_name} ${profile.last_name ?? ''}`.trim()
        : (user?.email ?? 'Administrator');
      const adminEmail = user?.email ?? '';
      const tenantId = profile?.tenant_id ?? '';
      const tenantName = (profile as { tenant_name?: string } | null)?.tenant_name ?? '';

      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vendor-onboard`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          action,
          vendor_id: vendor.id,
          auth_user_id: vendor.authUserId,
          email: vendor.loginEmail || vendor.email,
          admin_name: adminName,
          admin_email: adminEmail,
          tenant_id: tenantId,
          tenant_name: tenantName,
          ...extra,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || `Request failed (${res.status})`);
      return json;
    } finally {
      setBusy(null);
    }
  }

  async function refreshVendor() {
    const { data } = await supabase
      .from('vendor_profiles')
      .select('account_status, invitation_sent_at, last_invitation_sent_at, invitation_count, invited_by, password_reset_sent_at, last_login_at, suspended_at, activated_at, deactivated_at, auth_user_id')
      .eq('id', vendor.id)
      .maybeSingle();
    if (data) {
      const d = data as {
        account_status: AccountStatus;
        invitation_sent_at: string | null;
        last_invitation_sent_at: string | null;
        invitation_count: number | null;
        invited_by: string | null;
        password_reset_sent_at: string | null;
        last_login_at: string | null;
        suspended_at: string | null;
        activated_at: string | null;
        deactivated_at: string | null;
        auth_user_id: string | null;
      };
      onUpdated({
        ...vendor,
        accountStatus: d.account_status,
        invitationSentAt: d.invitation_sent_at,
        invitationCount: d.invitation_count ?? undefined,
        lastInvitationSentAt: d.last_invitation_sent_at,
        invitedBy: d.invited_by,
        passwordResetAt: d.password_reset_sent_at,
        lastLoginAt: d.last_login_at,
        authUserId: d.auth_user_id ?? vendor.authUserId,
      });
    }
  }

  async function handleSendInvitation() {
    try {
      await callVendorOnboard('send_invitation');
      await refreshVendor();
      showToast('Welcome invitation sent successfully.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to send invitation.';
      if (msg === 'ALREADY_ACTIVE') {
        setConfirm('send_active');
      } else {
        setError(msg);
      }
    }
  }

  async function handleSendInvitationForce() {
    setConfirm(null);
    try {
      await callVendorOnboard('send_invitation', { force: true });
      await refreshVendor();
      showToast('Welcome email sent to active vendor.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send invitation.');
    }
  }

  async function handleResend() {
    try {
      await callVendorOnboard('resend_invitation');
      await refreshVendor();
      showToast('Invitation resent successfully.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to resend invitation.');
    }
  }

  async function handleCopyInvitationLink() {
    try {
      const res = await callVendorOnboard('copy_invitation_link');
      if (res.invitation_link) {
        await navigator.clipboard.writeText(res.invitation_link);
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 3000);
        showToast('Invitation link copied to clipboard.');
      } else {
        setError('Failed to generate invitation link.');
      }
      await refreshVendor();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to copy invitation link.');
    }
  }

  async function handleReset() {
    try {
      await callVendorOnboard('reset_password');
      await refreshVendor();
      showToast('Password reset email sent.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send reset email.');
    }
  }

  async function handleGenerateTempPassword() {
    try {
      const res = await callVendorOnboard('generate_temp_password');
      await refreshVendor();
      setTempPassword(res.temp_password);
      setCopied(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate temporary password.');
    }
  }

  function copyTempPassword() {
    if (!tempPassword) return;
    navigator.clipboard.writeText(tempPassword).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleSuspend() {
    setConfirm(null);
    try {
      await callVendorOnboard('suspend');
      await refreshVendor();
      showToast('Vendor account suspended.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to suspend account.');
    }
  }

  async function handleActivate() {
    setConfirm(null);
    try {
      await callVendorOnboard('activate');
      await refreshVendor();
      showToast('Vendor account activated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to activate account.');
    }
  }

  async function handleDeactivate() {
    setConfirm(null);
    try {
      await callVendorOnboard('deactivate');
      await refreshVendor();
      showToast('Vendor deactivated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to deactivate account.');
    }
  }

  const btn = 'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
  const btnDisabled = 'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors opacity-40 cursor-not-allowed';

  // Tenant Owner (admin) and Super Admin always have unrestricted access.
  // Team members (dispatchers) are gated by the vendor_management permission.
  const canManage = hasPermission(profile, 'vendor_management' as Permission);

  // All buttons are always visible. Send/Resend are always enabled (no status restriction).
  // Other buttons are enabled based on vendor status + permission.
  const enableSendInvitation = canManage;
  const enableResend = canManage;
  const enableCopyLink = canManage;
  const enablePasswordReset = canManage && status === 'active';
  const enableSuspend = canManage && (status === 'active' || status === 'pending');
  const enableActivate = canManage && (status === 'suspended' || status === 'inactive');
  const enableDeactivate = canManage && status === 'active';
  const enableTempPassword = canManage && status === 'active' && !!vendor.authUserId;

  const confirmConfig: Record<Exclude<ConfirmAction, null>, { title: string; body: string; confirmLabel: string; onConfirm: () => void; color: string }> = {
    suspend: {
      title: 'Suspend Vendor?',
      body: 'This vendor will immediately lose access to CargoLio and cannot sign in.',
      confirmLabel: 'Suspend',
      onConfirm: handleSuspend,
      color: 'bg-red-600 hover:bg-red-500 text-white',
    },
    activate: {
      title: 'Activate Vendor?',
      body: 'The vendor will regain access immediately.',
      confirmLabel: 'Activate',
      onConfirm: handleActivate,
      color: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    },
    deactivate: {
      title: 'Deactivate Vendor?',
      body: 'The vendor will no longer be able to sign in. The account is preserved and can be reactivated later.',
      confirmLabel: 'Deactivate',
      onConfirm: handleDeactivate,
      color: 'bg-slate-600 hover:bg-slate-500 text-white',
    },
    send_active: {
      title: 'Vendor Already Active',
      body: 'This vendor already has an active account. Do you want to send a new welcome email anyway?',
      confirmLabel: 'Send New Welcome Email Anyway',
      onConfirm: handleSendInvitationForce,
      color: 'bg-blue-600 hover:bg-blue-500 text-white',
    },
  };

  return (
    <div className="space-y-4 mt-3">
      {/* Status badge */}
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-dark-500">Account Status</span>
        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border capitalize ${STATUS_STYLES[status]}`}>
          {status}
        </span>
      </div>

      {/* Account fields */}
      <div className="space-y-2.5 bg-dark-800/40 rounded-xl p-3 border border-dark-700/40">
        <div className="flex items-center gap-2 text-xs">
          <Mail className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Login Email</span>
          <span className="text-white font-medium truncate">{vendor.loginEmail || vendor.email || '—'}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Clock className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Last Login</span>
          <span className="text-white font-medium">{fmtDate(vendor.lastLoginAt)}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Send className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Invitation Sent</span>
          <span className="text-white font-medium">{fmtDate(vendor.invitationSentAt)}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <KeyRound className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Password Reset</span>
          <span className="text-white font-medium">{fmtDate(vendor.passwordResetAt)}</span>
        </div>
      </div>

      {/* Invitation history */}
      <div className="space-y-2.5 bg-dark-800/40 rounded-xl p-3 border border-dark-700/40">
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-dark-500">
          <Send className="w-3 h-3" /> Invitation History
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Clock className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Last Sent</span>
          <span className="text-white font-medium">{fmtDate(vendor.lastInvitationSentAt ?? vendor.invitationSentAt)}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Send className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Times Sent</span>
          <span className="text-white font-medium">{vendor.invitationCount ?? 0}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Mail className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className="text-dark-500 w-28 shrink-0">Last Sent By</span>
          <span className="text-white font-medium">{vendor.invitedBy ?? '—'}</span>
        </div>
      </div>

      {/* Toast / error */}
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs text-emerald-400">
          <CheckCircle className="w-3.5 h-3.5" /> {toast}
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" /> <span>{error}</span>
        </div>
      )}

      {/* Action buttons — always visible, enabled/disabled by status + permission */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={handleSendInvitation}
          disabled={!enableSendInvitation || !!busy}
          className={enableSendInvitation ? `${btn} bg-blue-600 text-white hover:bg-blue-500` : btnDisabled + ' bg-blue-600/20 text-blue-400/50 border border-blue-500/20'}
        >
          {busy === 'send_invitation' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          Send Welcome Invitation
        </button>
        <button
          onClick={handleResend}
          disabled={!enableResend || !!busy}
          className={enableResend ? `${btn} bg-blue-500/15 text-blue-400 border border-blue-500/30 hover:bg-blue-500/25` : btnDisabled + ' bg-blue-500/10 text-blue-400/50 border border-blue-500/20'}
        >
          {busy === 'resend_invitation' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          Resend Invitation
        </button>
        <button
          onClick={handleCopyInvitationLink}
          disabled={!enableCopyLink || !!busy}
          className={enableCopyLink ? `${btn} bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 hover:bg-cyan-500/25` : btnDisabled + ' bg-cyan-500/10 text-cyan-400/50 border border-cyan-500/20'}
        >
          {busy === 'copy_invitation_link' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
          {linkCopied ? 'Copied!' : 'Copy Invitation Link'}
        </button>
        <button
          onClick={handleReset}
          disabled={!enablePasswordReset || !!busy}
          className={enablePasswordReset ? `${btn} bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25` : btnDisabled + ' bg-amber-500/10 text-amber-400/50 border border-amber-500/20'}
        >
          {busy === 'reset_password' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
          Send Password Reset
        </button>
        <button
          onClick={handleGenerateTempPassword}
          disabled={!enableTempPassword || !!busy}
          className={enableTempPassword ? `${btn} bg-purple-500/15 text-purple-400 border border-purple-500/30 hover:bg-purple-500/25` : btnDisabled + ' bg-purple-500/10 text-purple-400/50 border border-purple-500/20'}
        >
          {busy === 'generate_temp_password' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Key className="w-3.5 h-3.5" />}
          Generate Temp Password
        </button>
        <button
          onClick={() => setConfirm('suspend')}
          disabled={!enableSuspend || !!busy}
          className={enableSuspend ? `${btn} bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25` : btnDisabled + ' bg-red-500/10 text-red-400/50 border border-red-500/20'}
        >
          <Ban className="w-3.5 h-3.5" />
          Suspend Account
        </button>
        <button
          onClick={() => setConfirm('activate')}
          disabled={!enableActivate || !!busy}
          className={enableActivate ? `${btn} bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25` : btnDisabled + ' bg-emerald-500/10 text-emerald-400/50 border border-emerald-500/20'}
        >
          {busy === 'activate' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
          Activate Account
        </button>
        <button
          onClick={() => setConfirm('deactivate')}
          disabled={!enableDeactivate || !!busy}
          className={enableDeactivate ? `${btn} bg-slate-500/15 text-slate-300 border border-slate-500/30 hover:bg-slate-500/25` : btnDisabled + ' bg-slate-500/10 text-slate-300/50 border border-slate-500/20'}
        >
          {busy === 'deactivate' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserX className="w-3.5 h-3.5" />}
          Deactivate Account
        </button>
      </div>

      {/* Status-specific info banner */}
      {status === 'suspended' && (
        <div className="flex items-center gap-2 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">
          <Ban className="w-3.5 h-3.5 shrink-0" /> Account Suspended — vendor cannot sign in.
        </div>
      )}
      {status === 'inactive' && (
        <div className="flex items-center gap-2 px-3 py-2 bg-slate-500/10 border border-slate-500/20 rounded-lg text-xs text-slate-400">
          <Power className="w-3.5 h-3.5 shrink-0" /> Account Inactive — vendor cannot sign in.
        </div>
      )}
      {linkCopied && (
        <div className="flex items-center gap-2 px-3 py-2 bg-cyan-500/10 border border-cyan-500/20 rounded-lg text-xs text-cyan-400">
          <Check className="w-3.5 h-3.5 shrink-0" /> Invitation link copied! Paste it into Gmail, Outlook, WhatsApp, Slack, or any messaging app.
        </div>
      )}

      <p className="text-[10px] text-dark-500 leading-relaxed flex items-start gap-1.5">
        <Power className="w-3 h-3 shrink-0 mt-0.5" />
        Send and Resend Invitation are always available — use them whenever the vendor needs a new link. Copy Invitation Link generates a secure sign-in link you can paste into any messaging app. Suspended and deactivated accounts cannot sign in. Activating an account restores access immediately.
      </p>

      {/* Temporary password modal */}
      {tempPassword && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
          onClick={() => setTempPassword(null)}
        >
          <div
            className="bg-dark-800 border border-dark-600 rounded-xl p-5 max-w-sm w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-3">
              <Key className="w-5 h-5 text-purple-400" />
              <h3 className="text-sm font-bold text-white">Temporary Password Generated</h3>
            </div>
            <p className="text-xs text-dark-400 mb-3">
              This password is shown only once. Copy it and share it with the vendor through a secure channel. The vendor will be forced to set a new password on first login.
            </p>
            <div className="bg-dark-900 border border-dark-600 rounded-lg p-3 mb-4 flex items-center justify-between gap-2">
              <code className="text-sm font-mono text-purple-300 break-all">{tempPassword}</code>
              <button
                onClick={copyTempPassword}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-purple-500/20 text-purple-300 hover:bg-purple-500/30 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setTempPassword(null)}
                className="px-3 py-2 rounded-lg text-xs font-semibold text-dark-300 bg-dark-700 hover:bg-dark-600"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation modal */}
      {confirm && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
          onClick={() => setConfirm(null)}
        >
          <div
            className="bg-dark-800 border border-dark-600 rounded-xl p-5 max-w-sm w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
              <h3 className="text-sm font-bold text-white">{confirmConfig[confirm].title}</h3>
            </div>
            <p className="text-xs text-dark-400 mb-4">{confirmConfig[confirm].body}</p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setConfirm(null)}
                disabled={!!busy}
                className="px-3 py-2 rounded-lg text-xs font-semibold text-dark-300 bg-dark-700 hover:bg-dark-600"
              >
                Cancel
              </button>
              <button
                onClick={confirmConfig[confirm].onConfirm}
                disabled={!!busy}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${confirmConfig[confirm].color}`}
              >
                {busy === confirm || (confirm === 'send_active' && busy === 'send_invitation') ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                {confirmConfig[confirm].confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
