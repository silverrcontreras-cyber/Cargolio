import { supabase } from './supabase';
import type { User } from '@supabase/supabase-js';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SessionInfo {
  id: string;
  user_id: string;
  tenant_id: string | null;
  device_type: string;
  browser: string;
  operating_system: string;
  location: string | null;
  ip_address: string | null;
  is_current: boolean;
  last_activity_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export type SecurityEventType =
  | 'login'
  | 'logout'
  | 'session_revoked'
  | 'session_expired'
  | 'password_confirmation'
  | 'session_timeout';

export interface SecurityPolicy {
  idleTimeoutMinutes: number;
  maxSessionMinutes: number;
  maxConcurrentSessions: number | null;
  requireReauth: boolean;
}

export const DEFAULT_SECURITY_POLICY: SecurityPolicy = {
  idleTimeoutMinutes: 30,
  maxSessionMinutes: 1440,
  maxConcurrentSessions: null,
  requireReauth: true,
};

// ── User-Agent parsing ───────────────────────────────────────────────────────

export function parseUserAgent(ua: string): {
  deviceType: string;
  browser: string;
  os: string;
} {
  const lower = ua.toLowerCase();

  // Device type
  let deviceType = 'Desktop';
  if (/mobile|iphone|android.*mobile|blackberry|opera mini/i.test(ua)) {
    deviceType = 'Mobile';
  } else if (/ipad|tablet|kindle|silk|playbook|android(?!.*mobile)/i.test(ua)) {
    deviceType = 'Tablet';
  }

  // Browser
  let browser = 'Unknown';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios|chromium/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  const versionMatch = new RegExp(`${browser.toLowerCase()}\\/([\\d.]+)`, 'i').exec(lower);
  if (versionMatch) browser += ` ${versionMatch[1].split('.')[0]}`;

  // OS
  let os = 'Unknown';
  if (/windows nt 10/i.test(ua)) os = 'Windows 10/11';
  else if (/windows nt 6\.3/i.test(ua)) os = 'Windows 8.1';
  else if (/windows nt 6\.1/i.test(ua)) os = 'Windows 7';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/android/i.test(ua)) {
    const am = /android\s([0-9.]+)/i.exec(ua);
    os = am ? `Android ${am[1].split('.')[0]}` : 'Android';
  } else if (/iphone|ipad|ios/i.test(ua)) {
    const im = /os\s([0-9_]+)/i.exec(ua);
    os = im ? `iOS ${im[1].replace(/_/g, '.').split('.')[0]}` : 'iOS';
  } else if (/linux/i.test(ua)) os = 'Linux';

  return { deviceType, browser, os };
}

function maskIp(ip: string): string {
  if (ip.includes(':')) {
    // IPv6 — mask last two groups
    const parts = ip.split(':');
    if (parts.length > 2) {
      parts[parts.length - 1] = 'xxxx';
      parts[parts.length - 2] = 'xxxx';
      return parts.join(':');
    }
  } else {
    // IPv4 — mask last octet
    const parts = ip.split('.');
    if (parts.length === 4) {
      parts[3] = 'xxx';
      return parts.join('.');
    }
  }
  return ip;
}

// ── Session lifecycle ────────────────────────────────────────────────────────

let currentSessionId: string | null = null;

export async function registerSession(user: User, tenantId: string | null): Promise<void> {
  const ua = navigator.userAgent;
  const { deviceType, browser, os } = parseUserAgent(ua);

  // Generate a unique session token from crypto
  const sessionToken = crypto.randomUUID();

  // Try to get IP from a public service (best-effort, non-blocking on failure)
  let ip: string | null = null;
  try {
    const resp = await fetch('https://api.ipify.org?format=json');
    if (resp.ok) {
      const data = await resp.json();
      ip = maskIp(data.ip);
    }
  } catch {
    // IP detection is best-effort
  }

  const { data, error } = await supabase
    .from('user_sessions')
    .insert({
      user_id: user.id,
      tenant_id: tenantId,
      session_token: sessionToken,
      device_type: deviceType,
      browser,
      operating_system: os,
      ip_address: ip,
      user_agent: ua,
      is_current: true,
      last_activity_at: new Date().toISOString(),
    })
    .select('id')
    .single();

  if (!error && data) {
    // Mark all other sessions for this user as not current
    await supabase
      .from('user_sessions')
      .update({ is_current: false })
      .eq('user_id', user.id)
      .neq('id', data.id);

    currentSessionId = data.id;
    await logSecurityEvent(user.id, tenantId, 'login', data.id);
  }
}

export async function fetchActiveSessions(): Promise<SessionInfo[]> {
  const { data, error } = await supabase
    .from('user_sessions')
    .select('*')
    .is('revoked_at', null)
    .order('created_at', { ascending: false });

  if (error) return [];
  return (data ?? []) as SessionInfo[];
}

export async function updateSessionActivity(): Promise<void> {
  if (!currentSessionId) return;
  await supabase
    .from('user_sessions')
    .update({ last_activity_at: new Date().toISOString() })
    .eq('id', currentSessionId);
}

export async function revokeSession(sessionId: string, isCurrent: boolean): Promise<{ error: string | null }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('tenant_id')
    .eq('id', user.id)
    .maybeSingle();

  const { error } = await supabase
    .from('user_sessions')
    .update({ revoked_at: new Date().toISOString(), is_current: false })
    .eq('id', sessionId)
    .eq('user_id', user.id);

  if (error) return { error: error.message };

  await logSecurityEvent(user.id, profile?.tenant_id ?? null, 'session_revoked', sessionId);

  if (isCurrent) {
    await supabase.auth.signOut();
  }

  return { error: null };
}

export async function revokeAllOtherSessions(): Promise<{ error: string | null; count: number }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated', count: 0 };

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('tenant_id')
    .eq('id', user.id)
    .maybeSingle();

  const now = new Date().toISOString();

  const { data: revoked, error } = await supabase
    .from('user_sessions')
    .update({ revoked_at: now, is_current: false })
    .eq('user_id', user.id)
    .neq('id', currentSessionId ?? '')
    .is('revoked_at', null)
    .select('id');

  if (error) return { error: error.message, count: 0 };

  const count = revoked?.length ?? 0;
  for (const s of revoked ?? []) {
    await logSecurityEvent(user.id, profile?.tenant_id ?? null, 'session_revoked', s.id);
  }

  return { error: null, count };
}

export async function signOutCurrentSession(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('tenant_id')
      .eq('id', user.id)
      .maybeSingle();

    if (currentSessionId) {
      await supabase
        .from('user_sessions')
        .update({ revoked_at: new Date().toISOString(), is_current: false })
        .eq('id', currentSessionId);
      await logSecurityEvent(user.id, profile?.tenant_id ?? null, 'logout', currentSessionId);
    } else {
      await logSecurityEvent(user.id, profile?.tenant_id ?? null, 'logout');
    }
  }
  currentSessionId = null;
  await supabase.auth.signOut();
}

export function getCurrentSessionId(): string | null {
  return currentSessionId;
}

// ── Security event logging ───────────────────────────────────────────────────

export async function logSecurityEvent(
  userId: string,
  tenantId: string | null,
  eventType: SecurityEventType,
  sessionId?: string | null,
  details?: Record<string, unknown>,
): Promise<void> {
  await supabase.from('security_event_log').insert({
    user_id: userId,
    tenant_id: tenantId,
    event_type: eventType,
    session_id: sessionId ?? null,
    ip_address: null,
    user_agent: navigator.userAgent,
    details: details ?? {},
  });
}

// ── Security policy ──────────────────────────────────────────────────────────

export async function fetchSecurityPolicy(): Promise<SecurityPolicy> {
  // Fetch tenant settings and global defaults in parallel
  const [tenantRes, globalRes] = await Promise.all([
    supabase.from('app_settings').select('key, value').in('key', [
      'security_idle_timeout_minutes',
      'security_max_session_minutes',
      'security_max_concurrent_sessions',
      'security_require_reauth',
    ]),
    supabase.from('platform_settings').select('key, value').in('key', [
      'global_session_idle_timeout_minutes',
      'global_session_max_lifetime_minutes',
    ]),
  ]);

  const tMap: Record<string, string> = {};
  (tenantRes.data ?? []).forEach(r => { tMap[r.key] = r.value; });
  const gMap: Record<string, string> = {};
  (globalRes.data ?? []).forEach(r => { gMap[r.key] = r.value; });

  const idle = parseInt(tMap.security_idle_timeout_minutes || gMap.global_session_idle_timeout_minutes || '30', 10);
  const max = parseInt(tMap.security_max_session_minutes || gMap.global_session_max_lifetime_minutes || '1440', 10);
  const concurrent = tMap.security_max_concurrent_sessions
    ? parseInt(tMap.security_max_concurrent_sessions, 10)
    : null;
  const requireReauth = tMap.security_require_reauth !== 'false';

  return {
    idleTimeoutMinutes: isNaN(idle) ? 30 : idle,
    maxSessionMinutes: isNaN(max) ? 1440 : max,
    maxConcurrentSessions: concurrent,
    requireReauth,
  };
}

// ── Password re-authentication ────────────────────────────────────────────────

export async function reauthenticate(password: string): Promise<{ verified: boolean; error: string | null }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { verified: false, error: 'No active session.' };

  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reauthenticate`;
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ password }),
  });

  const result = await response.json();
  if (!response.ok || result.error) {
    return { verified: false, error: result.error || 'Re-authentication failed.' };
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('tenant_id')
      .eq('id', user.id)
      .maybeSingle();
    await logSecurityEvent(user.id, profile?.tenant_id ?? null, 'password_confirmation', currentSessionId);
  }

  return { verified: true, error: null };
}
