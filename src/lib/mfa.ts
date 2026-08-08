import { supabase } from './supabase';

// ── Types ────────────────────────────────────────────────────────────────────

export interface MfaEnrollmentStatus {
  enrolled: boolean;
  required: boolean;
  enrolledAt: string | null;
  backupCodesRemaining: number;
}

export type MfaPolicy = 'optional' | 'required_admins' | 'required_all';

export interface MfaFactor {
  id: string;
  status: 'verified' | 'unverified';
  friendlyName: string | null;
  factorType: 'totp';
}

// ── Factor management ────────────────────────────────────────────────────────

export async function getMfaFactors(): Promise<MfaFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    console.error('[mfa] getMfaFactors error:', error.message);
    return [];
  }
  return (data?.totp ?? []).map(f => ({
    id: f.id,
    status: f.status as 'verified' | 'unverified',
    friendlyName: f.friendly_name ?? null,
    factorType: 'totp' as const,
  }));
}

export async function startMfaEnrollment(): Promise<{ qrCode: string; secret: string; factorId: string } | null> {
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
  if (error) {
    console.error('[mfa] startMfaEnrollment error:', error.message);
    return null;
  }
  return {
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    factorId: data.id,
  };
}

export async function verifyMfaEnrollment(factorId: string, code: string): Promise<boolean> {
  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
  if (challengeError || !challenge) {
    console.error('[mfa] challenge error:', challengeError?.message);
    return false;
  }
  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code,
  });
  if (verifyError) {
    console.error('[mfa] verify error:', verifyError.message);
    return false;
  }
  return true;
}

export async function disableMfa(factorId: string): Promise<boolean> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    console.error('[mfa] disableMfa error:', error.message);
    return false;
  }
  return true;
}

// ── MFA challenge (login flow) ────────────────────────────────────────────────

export async function createMfaChallenge(factorId: string): Promise<string | null> {
  const { data, error } = await supabase.auth.mfa.challenge({ factorId });
  if (error) {
    console.error('[mfa] createMfaChallenge error:', error.message);
    return null;
  }
  return data?.id ?? null;
}

export async function verifyMfaChallenge(factorId: string, challengeId: string, code: string): Promise<boolean> {
  const { error } = await supabase.auth.mfa.verify({ factorId, challengeId, code });
  if (error) {
    console.error('[mfa] verifyMfaChallenge error:', error.message);
    return false;
  }
  return true;
}

// ── Enrollment status ────────────────────────────────────────────────────────

export async function getMfaEnrollmentStatus(userId: string): Promise<MfaEnrollmentStatus> {
  const { data: profile, error } = await supabase
    .from('user_profiles')
    .select('mfa_enabled, mfa_enrolled_at, mfa_required')
    .eq('id', userId)
    .maybeSingle();

  if (error || !profile) {
    return { enrolled: false, required: false, enrolledAt: null, backupCodesRemaining: 0 };
  }

  const { data: countResult } = await supabase.rpc('count_remaining_backup_codes', { p_user_id: userId });
  const remaining = typeof countResult === 'number' ? countResult : 0;

  return {
    enrolled: profile.mfa_enabled ?? false,
    required: profile.mfa_required ?? false,
    enrolledAt: profile.mfa_enrolled_at ?? null,
    backupCodesRemaining: remaining,
  };
}

// ── Backup codes ─────────────────────────────────────────────────────────────
// The database stores bcrypt-style hashes via the pgcrypto `crypt()` function.
// We cannot hash client-side, so we call the `mfa-backup-codes` edge function
// which uses the service-role key to hash and store codes server-side.

function generateBackupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function generateBackupCodes(count = 10): string[] {
  return Array.from({ length: count }, () => generateBackupCode());
}

export async function regenerateBackupCodes(userId: string): Promise<string[] | null> {
  const codes = generateBackupCodes();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mfa-backup-codes`;
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ action: 'regenerate', userId, codes }),
  });
  const result = await response.json();
  if (!response.ok || result.error) {
    console.error('[mfa] regenerateBackupCodes error:', result.error);
    return null;
  }
  return codes;
}

export async function verifyBackupCode(userId: string, code: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('verify_backup_code', {
    p_user_id: userId,
    p_plaintext_code: code,
  });
  if (error) {
    console.error('[mfa] verifyBackupCode error:', error.message);
    return false;
  }
  return data === true;
}

export async function countRemainingBackupCodes(userId: string): Promise<number> {
  const { data, error } = await supabase.rpc('count_remaining_backup_codes', { p_user_id: userId });
  if (error) return 0;
  return typeof data === 'number' ? data : 0;
}

// ── Tenant MFA policy ─────────────────────────────────────────────────────────
// MFA policy is stored in `app_settings` with key `mfa_policy`.
// Platform-level defaults live in `platform_settings` with key `mfa_default_policy`.

export async function getTenantMfaPolicy(tenantId: string): Promise<MfaPolicy> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('tenant_id', tenantId)
    .eq('key', 'mfa_policy')
    .maybeSingle();
  if (error || !data) return 'optional';
  return data.value as MfaPolicy;
}

export async function setTenantMfaPolicy(tenantId: string, policy: MfaPolicy): Promise<boolean> {
  const { error } = await supabase.from('app_settings').upsert(
    { tenant_id: tenantId, key: 'mfa_policy', value: policy, updated_at: new Date().toISOString() },
    { onConflict: 'tenant_id,key' },
  );
  if (error) {
    console.error('[mfa] setTenantMfaPolicy error:', error.message);
    return false;
  }
  return true;
}

// ── Update user_profiles MFA columns ──────────────────────────────────────────

export async function markMfaEnabled(userId: string, enabled: boolean): Promise<boolean> {
  const updates: Record<string, unknown> = { mfa_enabled: enabled };
  if (enabled) {
    updates.mfa_enrolled_at = new Date().toISOString();
  } else {
    updates.mfa_enrolled_at = null;
  }
  const { error } = await supabase.from('user_profiles').update(updates).eq('id', userId);
  if (error) {
    console.error('[mfa] markMfaEnabled error:', error.message);
    return false;
  }
  return true;
}

// ── Login flow: check MFA requirement ─────────────────────────────────────────

export interface MfaLoginCheck {
  needsMfa: boolean;
  factorId: string | null;
  error: string | null;
}

export async function checkMfaOnLogin(userId: string): Promise<MfaLoginCheck> {
  const status = await getMfaEnrollmentStatus(userId);
  if (status.enrolled) {
    const factors = await getMfaFactors();
    const verified = factors.find(f => f.status === 'verified');
    if (verified) {
      return { needsMfa: true, factorId: verified.id, error: null };
    }
    // Enrolled flag is set but no verified factor — treat as not enrolled
    return { needsMfa: false, factorId: null, error: null };
  }
  if (status.required) {
    return { needsMfa: false, factorId: null, error: 'MFA_REQUIRED_NOT_ENROLLED' };
  }
  return { needsMfa: false, factorId: null, error: null };
}
