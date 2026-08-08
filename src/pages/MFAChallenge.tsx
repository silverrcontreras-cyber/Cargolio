import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Shield, Lock, Key, CircleAlert as AlertCircle, ArrowLeft,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { portalPath, useAuth, type UserRole } from '../lib/auth';
import {
  createMfaChallenge, verifyMfaChallenge, verifyBackupCode,
  getMfaFactors,
} from '../lib/mfa';

interface ChallengeState {
  factorId: string;
  userId: string;
  tenantId: string | null;
  role: UserRole;
}

type Mode = 'authenticator' | 'backup';

export default function MFAChallenge() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setMfaVerified } = useAuth();
  const state = (location.state as ChallengeState | null);

  const [mode, setMode] = useState<Mode>('authenticator');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [factorId, setFactorId] = useState(state?.factorId ?? '');
  const [userId, setUserId] = useState(state?.userId ?? '');
  const [role, setRole] = useState<UserRole>(state?.role ?? 'admin');

  useEffect(() => {
    // If we have state from Login redirect, use it directly
    if (state?.factorId && state?.userId) {
      initChallenge(state.factorId);
      return;
    }
    // Otherwise, we came from RoleRoute redirect — fetch the user's factor
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate('/login', { replace: true });
        return;
      }
      const { data: prof } = await supabase
        .from('user_profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      const factors = await getMfaFactors();
      const verified = factors.find(f => f.status === 'verified');
      if (!verified) {
        navigate('/mfa-setup', { replace: true, state: { userId: user.id } });
        return;
      }
      setFactorId(verified.id);
      setUserId(user.id);
      setRole((prof?.role ?? 'admin') as UserRole);
      initChallenge(verified.id);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function initChallenge(fid: string) {
    const cid = await createMfaChallenge(fid);
    if (!cid) {
      setError('Failed to create MFA challenge. Please refresh and try again.');
      return;
    }
    setChallengeId(cid);
  }

  async function handleVerify() {
    setError('');
    if (!code.trim()) {
      setError('Please enter a code.');
      return;
    }
    if (!state?.factorId || !challengeId) return;

    setLoading(true);

    if (mode === 'authenticator') {
      if (code.length !== 6) {
        setError('Authenticator codes are 6 digits.');
        setLoading(false);
        return;
      }
      const success = await verifyMfaChallenge(factorId, challengeId, code);
      if (!success) {
        setError('Invalid code. Please try again.');
        setCode('');
        // Re-create challenge for retry
        await initChallenge(factorId);
        setLoading(false);
        return;
      }
    } else {
      // Backup code mode
      const success = await verifyBackupCode(userId, code.trim().toUpperCase());
      if (!success) {
        setError('Invalid backup code. Please try again.');
        setCode('');
        setLoading(false);
        return;
      }
    }

    setLoading(false);
    setMfaVerified(true);
    navigate(portalPath(role), { replace: true });
  }

  function handleCancel() {
    supabase.auth.signOut();
    navigate('/login', { replace: true });
  }

  const inputCls = 'w-full text-center text-2xl tracking-[0.3em] font-mono bg-[#111827] border border-gray-700/60 rounded-xl py-4 text-white placeholder-gray-700 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all';

  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-24 w-auto object-contain translate-x-3" />
        </div>
        <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 shadow-xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Two-Factor Authentication</h2>
              <p className="text-xs text-gray-500">Verify your identity to continue</p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Mode toggle */}
          <div className="flex gap-2 p-1 bg-[#080c12] rounded-xl border border-gray-700/40">
            <button
              onClick={() => { setMode('authenticator'); setCode(''); setError(''); }}
              className={cn(
                'flex-1 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2',
                mode === 'authenticator' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white',
              )}
            >
              <Lock className="w-3.5 h-3.5" /> Authenticator
            </button>
            <button
              onClick={() => { setMode('backup'); setCode(''); setError(''); }}
              className={cn(
                'flex-1 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2',
                mode === 'backup' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white',
              )}
            >
              <Key className="w-3.5 h-3.5" /> Backup Code
            </button>
          </div>

          <p className="text-sm text-gray-400">
            {mode === 'authenticator'
              ? 'Enter the 6-digit code from your authenticator app.'
              : 'Enter one of your saved backup recovery codes.'}
          </p>

          <input
            type="text"
            value={code}
            onChange={e => {
              if (mode === 'authenticator') {
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
              } else {
                setCode(e.target.value.toUpperCase().slice(0, 8));
              }
            }}
            placeholder={mode === 'authenticator' ? '000000' : 'XXXXXXXX'}
            autoFocus
            maxLength={mode === 'authenticator' ? 6 : 8}
            className={inputCls}
            onKeyDown={e => { if (e.key === 'Enter') handleVerify(); }}
          />

          <button
            onClick={handleVerify}
            disabled={loading || !code.trim()}
            className={cn(
              'w-full py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors flex items-center justify-center gap-2',
              (loading || !code.trim()) && 'opacity-70 cursor-not-allowed',
            )}
          >
            {loading
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Verifying…</>
              : 'Verify & Sign In'}
          </button>

          <button
            onClick={handleCancel}
            className="w-full py-2 text-xs text-gray-500 hover:text-gray-400 transition-colors flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Cancel & Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
