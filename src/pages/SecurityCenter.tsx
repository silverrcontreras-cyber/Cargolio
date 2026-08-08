import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Monitor, Smartphone, Tablet, LogOut, LogOut as LogOutIcon, Trash2, Clock, MapPin, Wifi, ShieldAlert, RefreshCw, TriangleAlert as AlertTriangle, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { useAuth } from '../lib/auth';
import {
  fetchActiveSessions, revokeSession, revokeAllOtherSessions,
  signOutCurrentSession,
  type SessionInfo,
} from '../lib/sessionManagement';

function deviceIcon(type: string) {
  switch (type) {
    case 'Mobile': return Smartphone;
    case 'Tablet': return Tablet;
    default:       return Monitor;
  }
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
}

export default function SecurityCenter() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<SessionInfo | null>(null);
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    const data = await fetchActiveSessions();
    setSessions(data);
    setLoading(false);
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  async function handleRevoke(session: SessionInfo) {
    setActionLoading(session.id);
    const { error } = await revokeSession(session.id, session.is_current);
    if (error) {
      setToast({ type: 'error', msg: error });
    } else {
      setToast({ type: 'success', msg: session.is_current ? 'Signed out of current session.' : 'Session revoked.' });
      if (session.is_current) {
        navigate('/login');
        return;
      }
      await loadSessions();
    }
    setActionLoading(null);
    setConfirmRevoke(null);
    setTimeout(() => setToast(null), 3000);
  }

  async function handleSignOutAll() {
    setActionLoading('all');
    const { error, count } = await revokeAllOtherSessions();
    if (error) {
      setToast({ type: 'error', msg: error });
    } else {
      setToast({ type: 'success', msg: `Signed out of ${count} other session${count !== 1 ? 's' : ''}.` });
      await loadSessions();
    }
    setActionLoading(null);
    setConfirmSignOutAll(false);
    setTimeout(() => setToast(null), 3000);
  }

  async function handleSignOutCurrent() {
    setActionLoading('current');
    await signOutCurrentSession();
    navigate('/login');
  }

  const activeSessions = sessions.filter(s => !s.revoked_at);
  const _currentSession = activeSessions.find(s => s.is_current); void _currentSession;
  const otherSessions = activeSessions.filter(s => !s.is_current);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-white">Security Center</h1>
        <p className="text-dark-400 text-sm mt-0.5">Manage your active sessions and view security activity.</p>
      </div>

      {/* Toast */}
      {toast && (
        <div className={cn(
          'flex items-center gap-2 px-4 py-3 rounded-xl text-sm border',
          toast.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
            : 'bg-red-500/10 border-red-500/20 text-red-400',
        )}>
          {toast.type === 'success' ? <ShieldAlert className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}

      {/* Active Sessions */}
      <div className="bg-[#0d1117] border border-blue-500/40 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-blue-500/40 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Active Sessions</h3>
            <p className="text-xs text-dark-400 mt-0.5">Devices currently signed in to your account</p>
          </div>
          <button
            onClick={loadSessions}
            disabled={loading}
            className="flex items-center gap-1.5 text-xs text-dark-300 hover:text-white transition-colors"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </button>
        </div>

        <div className="divide-y divide-blue-500/40">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : activeSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-dark-400">
              <Monitor className="w-8 h-8 mb-2 text-dark-500" />
              <p className="text-sm">No active sessions found.</p>
            </div>
          ) : (
            activeSessions.map(session => {
              const Icon = deviceIcon(session.device_type);
              return (
                <div key={session.id} className="px-6 py-4 flex items-center gap-4">
                  <div className={cn(
                    'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                    session.is_current ? 'bg-brand-500/10 border border-brand-500/20' : 'bg-dark-700',
                  )}>
                    <Icon className={cn('w-5 h-5', session.is_current ? 'text-brand-400' : 'text-dark-300')} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-white">
                        {session.browser} · {session.operating_system}
                      </span>
                      {session.is_current && (
                        <span className="px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 text-[10px] font-semibold uppercase tracking-wide">
                          This Device
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 mt-1 text-xs text-dark-400 flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Signed in {timeAgo(session.created_at)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Wifi className="w-3 h-3" />
                        Active {timeAgo(session.last_activity_at)}
                      </span>
                      {session.ip_address && (
                        <span className="flex items-center gap-1 font-mono">
                          {session.ip_address}
                        </span>
                      )}
                      {session.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {session.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0">
                    {session.is_current ? (
                      <button
                        onClick={handleSignOutCurrent}
                        disabled={actionLoading === 'current'}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-700 hover:bg-dark-600 text-dark-200 text-xs font-medium transition-colors disabled:opacity-50"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmRevoke(session)}
                        disabled={actionLoading === session.id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {otherSessions.length > 0 && (
          <div className="px-6 py-3 border-t border-blue-500/40 bg-dark-800/30">
            <button
              onClick={() => setConfirmSignOutAll(true)}
              disabled={actionLoading === 'all'}
              className="flex items-center gap-2 text-sm text-red-400 hover:text-red-300 font-medium transition-colors disabled:opacity-50"
            >
              <LogOutIcon className="w-4 h-4" />
              Sign Out of All Other Sessions ({otherSessions.length})
            </button>
          </div>
        )}
      </div>

      {/* Security Activity (recent events) */}
      <SecurityActivityLog userId={user?.id ?? null} />

      {/* Confirm Revoke Modal */}
      {confirmRevoke && (
        <ConfirmModal
          title="Revoke this session?"
          message="The user on this device will be signed out immediately. They will need to sign in again to access the dashboard."
          confirmLabel="Revoke Session"
          confirmColor="red"
          loading={actionLoading === confirmRevoke.id}
          onConfirm={() => handleRevoke(confirmRevoke)}
          onCancel={() => setConfirmRevoke(null)}
        />
      )}

      {/* Confirm Sign Out All Modal */}
      {confirmSignOutAll && (
        <ConfirmModal
          title="Sign out of all other sessions?"
          message={`This will sign out ${otherSessions.length} other active session${otherSessions.length !== 1 ? 's' : ''}. Your current session will remain active.`}
          confirmLabel="Sign Out All"
          confirmColor="red"
          loading={actionLoading === 'all'}
          onConfirm={handleSignOutAll}
          onCancel={() => setConfirmSignOutAll(false)}
        />
      )}
    </div>
  );
}

// ── Security Activity Log ────────────────────────────────────────────────────

function SecurityActivityLog({ userId }: { userId: string | null }) {
  const [events, setEvents] = useState<Array<{
    id: string;
    event_type: string;
    created_at: string;
    details: Record<string, unknown>;
  }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!userId) return;
      const { data } = await supabaseQuery(userId);
      setEvents(data);
      setLoading(false);
    }
    load();
  }, [userId]);

  async function supabaseQuery(uid: string) {
    const { supabase } = await import('../lib/supabase');
    const { data, error } = await supabase
      .from('security_event_log')
      .select('id, event_type, created_at, details')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(10);
    return { data: (data ?? []) as typeof events, error };
  }

  const eventLabels: Record<string, { label: string; color: string }> = {
    login:               { label: 'Sign In',           color: 'text-emerald-400' },
    logout:              { label: 'Sign Out',          color: 'text-dark-300' },
    session_revoked:    { label: 'Session Revoked',   color: 'text-red-400' },
    session_expired:    { label: 'Session Expired',   color: 'text-amber-400' },
    password_confirmation: { label: 'Password Confirmed', color: 'text-blue-400' },
    session_timeout:    { label: 'Session Timeout',   color: 'text-amber-400' },
  };

  return (
    <div className="bg-[#0d1117] border border-blue-500/40 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-blue-500/40">
        <h3 className="text-sm font-semibold text-white">Recent Security Activity</h3>
        <p className="text-xs text-dark-400 mt-0.5">Last 10 authentication events</p>
      </div>
      <div className="divide-y divide-blue-500/40">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : events.length === 0 ? (
          <div className="py-8 text-center text-sm text-dark-400">No security events recorded yet.</div>
        ) : (
          events.map(event => {
            const meta = eventLabels[event.event_type] ?? { label: event.event_type, color: 'text-dark-300' };
            return (
              <div key={event.id} className="px-6 py-3 flex items-center gap-3">
                <span className={cn('text-sm font-medium', meta.color)}>{meta.label}</span>
                <span className="text-xs text-dark-400 ml-auto">{timeAgo(event.created_at)}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ── Confirm Modal ────────────────────────────────────────────────────────────

function ConfirmModal({
  title, message, confirmLabel, confirmColor, loading, onConfirm, onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  confirmColor: 'red' | 'blue';
  loading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div
        className="bg-[#0d1117] border border-blue-500/40 rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
            confirmColor === 'red' ? 'bg-red-500/10' : 'bg-blue-500/10',
          )}>
            <AlertTriangle className={cn('w-5 h-5', confirmColor === 'red' ? 'text-red-400' : 'text-blue-400')} />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-white">{title}</h3>
            <p className="text-xs text-dark-400 mt-1 leading-relaxed">{message}</p>
          </div>
          <button onClick={onCancel} className="text-dark-400 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-3 justify-end">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg bg-dark-700 hover:bg-dark-600 text-dark-200 text-sm font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50',
              confirmColor === 'red'
                ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                : 'bg-brand-500/20 text-brand-400 hover:bg-brand-500/30',
            )}
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
