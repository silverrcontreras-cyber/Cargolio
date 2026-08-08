import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Lock, Loader as Loader2, CircleCheck as CheckCircle2, CircleAlert as AlertCircle, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { validatePassword } from '../lib/passwordPolicy';
import PasswordStrengthMeter from '../components/PasswordStrengthMeter';

export default function ForcePasswordChange() {
  const { user, profile, loading: authLoading, passwordForceReset, refreshProfile, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (!passwordForceReset && !done && profile) return <Navigate to="/" replace />;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const validation = validatePassword(newPassword, {
      email: user?.email ?? undefined,
      firstName: profile?.first_name,
      lastName: profile?.last_name,
    });
    if (!validation.valid) {
      setError(validation.errors[0]);
      return;
    }
    if (newPassword !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) throw updateErr;

      await supabase
        .from('user_profiles')
        .update({ password_force_reset: false })
        .eq('id', user!.id);

      await refreshProfile();
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="min-h-screen bg-[#0d1117] flex items-center justify-center px-4">
        <div className="w-full max-w-md space-y-4 text-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          </div>
          <h1 className="text-xl font-bold text-white">Password Updated</h1>
          <p className="text-sm text-white/50">Your password has been changed successfully. You can now access the platform.</p>
          <button
            onClick={() => window.location.assign('/')}
            className="px-5 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-medium transition-colors"
          >
            Continue to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const inputCls = 'w-full px-3 py-2.5 bg-[#0d1117] border border-[#1e2836] rounded-lg text-sm text-white outline-none focus:border-blue-500/50 transition-colors';

  return (
    <div className="min-h-screen bg-[#0d1117] flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-7 h-7 text-amber-400" />
          </div>
          <h1 className="text-xl font-bold text-white">Change Your Password</h1>
          <p className="text-sm text-white/50 mt-1.5">
            A temporary password was set for your account. Please choose a new password to continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 bg-[#161b22] border border-[#1e2836] rounded-xl p-6">
          {error && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 text-xs">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-white/60 mb-1.5 block">New Password</label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                autoFocus
                className={inputCls + ' pr-10'}
                placeholder="Min. 12 characters with upper, lower, number, and special"
              />
              <button type="button" onClick={() => setShowPw(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition-colors">
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <PasswordStrengthMeter
              password={newPassword}
              context={{ email: user?.email ?? undefined, firstName: profile?.first_name, lastName: profile?.last_name }}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-white/60 mb-1.5 block">Confirm Password</label>
            <input
              type={showPw ? 'text' : 'password'}
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              className={inputCls}
              placeholder="Re-enter new password"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !newPassword || !confirm}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-500 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            Update Password
          </button>

          <button
            type="button"
            onClick={() => signOut()}
            className="w-full text-xs text-white/30 hover:text-white/60 transition-colors pt-1"
          >
            Sign out instead
          </button>
        </form>
      </div>
    </div>
  );
}
