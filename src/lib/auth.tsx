import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { registerSession, signOutCurrentSession, logSecurityEvent, fetchSecurityPolicy, type SecurityPolicy } from './sessionManagement';

export type UserRole = 'super_admin' | 'admin' | 'dispatcher' | 'driver' | 'vendor';

export type Permission =
  | 'payments' | 'driver_pay' | 'reimbursements' | 'rates'
  | 'tax_center' | 'reports' | 'user_management' | 'company_settings' | 'billing'
  | 'vendor_management';

export const ALL_PERMISSIONS: { key: Permission; label: string }[] = [
  { key: 'payments',        label: 'Payments' },
  { key: 'driver_pay',      label: 'Driver Pay' },
  { key: 'reimbursements',  label: 'Reimbursements' },
  { key: 'rates',           label: 'Rates' },
  { key: 'tax_center',      label: 'Tax Center' },
  { key: 'reports',         label: 'Reports' },
  { key: 'user_management', label: 'User Management' },
  { key: 'company_settings', label: 'Company Settings' },
  { key: 'billing',         label: 'Billing' },
  { key: 'vendor_management', label: 'Vendor Management' },
];

export interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  subscription_tier: string;
  subscription_status: string;
  lifecycle_status: string;
  is_own_tenant: boolean;
  email: string | null;
  invited_admin_email: string | null;
  plan_id: string | null;
  trial_starts_at: string | null;
  trial_ends_at: string | null;
  trial_lifetime_access: boolean;
  current_period_start: string | null;
  current_period_end: string | null;
  max_drivers: number | null;
  max_admins: number | null;
  is_test_company: boolean;
  api_enabled: boolean;
  suspended_reason: string | null;
}

export interface UserProfile {
  id: string;
  tenant_id: string | null;
  role: UserRole;
  first_name: string;
  last_name: string;
  phone: string;
  email: string | null;
  avatar_url: string | null;
  is_active: boolean;
  permissions: Permission[] | null;
  last_login_at: string | null;
  password_force_reset: boolean;
  email_verified_at: string | null;
  verification_sent_at: string | null;
  verification_status: 'pending' | 'verified' | 'expired';
  mfa_enabled: boolean;
  mfa_enrolled_at: string | null;
  mfa_required: boolean;
  tenant: TenantInfo | null;
}

interface AuthCtx {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  /** Non-null when tenant auto-provisioning fails; contains the actual DB error. */
  tenantError: string | null;
  /** Non-null when the tenant lifecycle_status blocks access (suspended/archived/deleted). */
  tenantBlocked: string | null;
  /** True when the user must change their password before accessing the app. */
  passwordForceReset: boolean;
  /** True when the user's email is not verified — they must verify before accessing the app. */
  emailUnverified: boolean;
  /** True when the user has MFA enrolled and active. */
  mfaEnabled: boolean;
  /** True when MFA is required for this user (role/policy-driven). */
  mfaRequired: boolean;
  /** True when the user has completed MFA verification this session. */
  mfaVerified: boolean;
  /** Set to true after MFA challenge succeeds. */
  setMfaVerified: (v: boolean) => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>({
  user: null, profile: null, loading: true, tenantError: null, tenantBlocked: null, passwordForceReset: false,
  emailUnverified: false, mfaEnabled: false, mfaRequired: false, mfaVerified: false, setMfaVerified: () => {},
  signOut: async () => {}, refreshProfile: async () => {},
});

// ── Module-level helpers (no React state) ─────────────────────────────────────

async function fetchProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*, tenant:tenants(*, plan:subscription_plans(max_drivers, max_admins))')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.error('[auth] fetchProfile error:', error.message);
  }
  if (!data) return null;
  const raw = data as UserProfile & {
    tenant: (TenantInfo & { plan?: { max_drivers: number; max_admins: number } | null; suspended_reason?: string | null }) | null;
  };
  if (raw.tenant?.plan) {
    raw.tenant.max_drivers = raw.tenant.plan.max_drivers;
    raw.tenant.max_admins  = raw.tenant.plan.max_admins;
  }
  if (raw.tenant) {
    raw.tenant.suspended_reason = (raw.tenant as { suspension_reason?: string | null }).suspension_reason ?? null;
  }
  return raw as UserProfile;
}

async function provisionTenant(u: User): Promise<string | null> {
  const { data, error } = await supabase.rpc('ensure_user_has_tenant', {
    p_user_id: u.id,
    p_email:   u.email ?? '',
  });
  if (error) return error.message;
  const result = data as { error?: string; tenant_id?: string } | null;
  return result?.error ?? null;
}

// ── Idle timeout tracking ─────────────────────────────────────────────────────
let idleTimerId: ReturnType<typeof setTimeout> | null = null;
function resetIdleTimer(policy: SecurityPolicy, onTimeout: () => void) {
  if (idleTimerId) clearTimeout(idleTimerId);
  const ms = policy.idleTimeoutMinutes * 60 * 1000;
  idleTimerId = setTimeout(onTimeout, ms);
}

function startIdleTimer(policy: SecurityPolicy, onTimeout: () => void) {

  const events = ['mousedown', 'keydown', 'touchstart', 'click'];
  const handler = () => {
    resetIdleTimer(policy, onTimeout);
  };
  events.forEach(e => window.addEventListener(e, handler, { passive: true }));

  resetIdleTimer(policy, onTimeout);
}

// ── AuthProvider ──────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser]               = useState<User | null>(null);
  const [profile, setProfile]         = useState<UserProfile | null>(null);
  const [loading, setLoading]         = useState(true);
  const [tenantError, setTenantError] = useState<string | null>(null);
  const [tenantBlocked, setTenantBlocked] = useState<string | null>(null);
  const [passwordForceReset, setPasswordForceReset] = useState(false);
  const [emailUnverified, setEmailUnverified] = useState(false);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaVerified, setMfaVerifiedState] = useState(false);

  /**
   * Loads (and optionally provisions) a user's profile.
   * Every caller passes a signal object; if signal.aborted is true before
   * any await resolves, the function bails without touching React state.
   * This makes the function safe to call from effects that may be cleaned
   * up by React Strict Mode before the async work completes.
   */
  async function loadProfile(u: User | null, signal: { aborted: boolean }) {
    if (!u) {
      if (!signal.aborted) {
        setProfile(null);
        setTenantError(null);
        setTenantBlocked(null);
        setPasswordForceReset(false);
        setEmailUnverified(false);
      }
      return;
    }

    // ── Email verification gate ───────────────────────────────────────────
    const emailConfirmed = u.email_confirmed_at != null;
    if (!emailConfirmed) {
      if (!signal.aborted) {
        setEmailUnverified(true);
        setProfile(null);
        setTenantError(null);
        setTenantBlocked(null);
        setPasswordForceReset(false);
      }
      return;
    }

    let p = await fetchProfile(u.id);
    if (signal.aborted) return;

    if (p && !p.tenant_id && p.role !== 'super_admin') {
      const err = await provisionTenant(u);
      if (signal.aborted) return;
      if (err) {
        setTenantError(err);
      } else {
        setTenantError(null);
        p = await fetchProfile(u.id);
        if (signal.aborted) return;
      }
    } else {
      setTenantError(null);
    }

    // Check lifecycle status for non-super_admin users
    if (p && p.role !== 'super_admin' && p.tenant) {
      const ls = (p.tenant as { lifecycle_status?: string }).lifecycle_status;
      if (ls === 'pending_activation') {
        if (!signal.aborted) setTenantBlocked('Your company is pending activation. Please check your email for the activation link to set up your password.');
      } else if (ls === 'suspended') {
        const reason = (p.tenant as { suspension_reason?: string | null }).suspension_reason;
        if (!signal.aborted) setTenantBlocked(reason || 'Your company account has been suspended. Please contact your account administrator.');
      } else if (ls === 'archived') {
        if (!signal.aborted) setTenantBlocked('Your company account has been archived. Please contact support.');
      } else if (ls === 'deleted') {
        if (!signal.aborted) setTenantBlocked('Your company account has been deleted. Please contact support.');
      } else {
        if (!signal.aborted) setTenantBlocked(null);
      }
    } else {
      if (!signal.aborted) setTenantBlocked(null);
    }

    // Block inactive profiles
    if (p && !p.is_active && p.role !== 'super_admin') {
      if (!signal.aborted) {
        setTenantBlocked('Your account has been disabled. Please contact your company administrator.');
      }
    }

    if (!signal.aborted) {
      setProfile(p);
      setPasswordForceReset(p?.password_force_reset ?? false);
      setEmailUnverified(false);
      setMfaEnabled(p?.mfa_enabled ?? false);
      setMfaRequired(p?.mfa_required ?? false);
    }
  }

  async function refreshProfile() {
    if (!user) return;
    const p = await fetchProfile(user.id);
    setProfile(p);
    setPasswordForceReset(p?.password_force_reset ?? false);
    setEmailUnverified(user.email_confirmed_at == null);
    setMfaEnabled(p?.mfa_enabled ?? false);
    setMfaRequired(p?.mfa_required ?? false);
  }

  function setMfaVerified(v: boolean) {
    setMfaVerifiedState(v);
  }

  useEffect(() => {
    const initSignal = { aborted: false };
    let initialized = false;
    let authSignal: { aborted: boolean } | null = null;
    let pendingTimer: ReturnType<typeof setTimeout> | null = null;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!initialized) return;

      const u = session?.user ?? null;
      setUser(u);

      if (!u) {
        setProfile(null);
        setTenantError(null);
        setTenantBlocked(null);
        setPasswordForceReset(false);
        setEmailUnverified(false);
        setMfaEnabled(false);
        setMfaRequired(false);
        setMfaVerifiedState(false);
        return;
      }

      if (authSignal) authSignal.aborted = true;
      if (pendingTimer !== null) { clearTimeout(pendingTimer); pendingTimer = null; }

      authSignal = { aborted: false };
      const mySignal = authSignal;

      setLoading(true);
      pendingTimer = setTimeout(async () => {
        pendingTimer = null;
        if (mySignal.aborted) return;
        await loadProfile(u, mySignal);
        if (!mySignal.aborted) setLoading(false);
      }, 0);
    });

    // ── Initial session load ───────────────────────────────────────────────
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (initSignal.aborted) return;
      const u = session?.user ?? null;
      setUser(u);
      await loadProfile(u, initSignal);
      if (!initSignal.aborted) {
        initialized = true;
        setLoading(false);
        if (u) {
          const { data: prof } = await supabase
            .from('user_profiles')
            .select('tenant_id')
            .eq('id', u.id)
            .maybeSingle();
          const tenantId = prof?.tenant_id ?? null;
          registerSession(u, tenantId);

          const policy = await fetchSecurityPolicy();
          startIdleTimer(policy, () => {
            (async () => {
              await logSecurityEvent(u.id, tenantId, 'session_timeout');
              await signOutCurrentSession();
              setUser(null);
              setProfile(null);
            })();
          });
        }
      }
    });

    return () => {
      initSignal.aborted = true;
      if (authSignal) authSignal.aborted = true;
      if (pendingTimer !== null) { clearTimeout(pendingTimer); pendingTimer = null; }
      if (idleTimerId) { clearTimeout(idleTimerId); idleTimerId = null; }
      subscription.unsubscribe();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signOut() {
    await signOutCurrentSession();
    setUser(null);
    setProfile(null);
    setTenantError(null);
    setTenantBlocked(null);
    setPasswordForceReset(false);
    setEmailUnverified(false);
    setMfaEnabled(false);
    setMfaRequired(false);
    setMfaVerifiedState(false);
  }

  return (
    <AuthContext.Provider value={{ user, profile, loading, tenantError, tenantBlocked, passwordForceReset, emailUnverified, mfaEnabled, mfaRequired, mfaVerified, setMfaVerified, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function portalPath(role: UserRole): string {
  switch (role) {
    case 'super_admin': return '/super-admin';
    case 'driver':      return '/driver';
    case 'vendor':      return '/vendor';
    default:            return '/';
  }
}

export function hasPermission(profile: UserProfile | null, perm: Permission): boolean {
  if (!profile) return false;
  if (profile.role === 'super_admin' || profile.role === 'admin') return true;
  if (profile.role !== 'dispatcher') return false;
  if (!profile.permissions) return false;
  return profile.permissions.includes(perm);
}
