import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye, EyeOff, Lock, Mail, ArrowLeft,
  CircleCheck as CheckCircle, CircleAlert as AlertCircle,
} from 'lucide-react';
import { cn, authRedirectUrl } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { portalPath, type UserRole } from '../lib/auth';
import { checkMfaOnLogin } from '../lib/mfa';

type ForgotStep = 'idle' | 'form' | 'sent';

interface AccountStatus {
  is_active: boolean;
  role: UserRole;
  tenant_id: string | null;
  tenant: { subscription_status: string } | null;
}

export default function Login() {
  const navigate = useNavigate();

  // ── Sign In ───────────────────────────────────────────────────────────────
  const [email, setEmail]         = useState('');
  const [password, setPassword]   = useState('');
  const [showPw, setShowPw]       = useState(false);
  const [signInErr, setSignInErr] = useState('');
  const [signInLoading, setSignInLoading] = useState(false);

  // ── Forgot Password ───────────────────────────────────────────────────────
  const [forgotStep, setForgotStep] = useState<ForgotStep>('idle');
  const [fpEmail, setFpEmail]       = useState('');
  const [fpLoading, setFpLoading]   = useState(false);
  const [fpErr, setFpErr]           = useState('');

  // ── Sign In handler ───────────────────────────────────────────────────────
  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setSignInErr('');
    if (!email.trim() || !password) {
      setSignInErr('Please enter your email and password.');
      return;
    }

    setSignInLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });

    if (error) {
      setSignInLoading(false);
      // Supabase returns "Email not confirmed" when email verification is required
      // but the user hasn't clicked the verification link yet.
      if (error.message.toLowerCase().includes('email not confirmed') ||
          error.message.toLowerCase().includes('not confirmed')) {
        // Save the email so the verify page can use it for resend, then redirect
        sessionStorage.setItem('pending_verification_email', email.trim());
        navigate('/verify-email', { replace: true });
        return;
      }
      setSignInErr(
        error.message === 'Invalid login credentials'
          ? 'Incorrect email or password. Please try again.'
          : error.message,
      );
      return;
    }

    const userId = data.user?.id;
    if (!userId) {
      setSignInLoading(false);
      setSignInErr('Sign in failed. Please try again.');
      return;
    }

    // Check profile, active status, and tenant status
    const { data: prof, error: profErr } = await supabase
      .from('user_profiles')
      .select('role, is_active, tenant_id, tenant:tenants(subscription_status)')
      .eq('id', userId)
      .maybeSingle();

    setSignInLoading(false);

    if (profErr) {
      console.error('[Login] Profile lookup error:', profErr.message, profErr);
    }

    // No profile — user authenticated but never completed workspace setup.
    // Redirect to /register so they can finish creating their company without
    // needing a new auth account.
    if (!prof) {
      console.warn('[Login] No profile found for user', userId, '— redirecting to complete registration');
      navigate('/register', { replace: true });
      return;
    }

    const status = prof as unknown as AccountStatus;

    // Account deactivated by admin
    if (!status.is_active) {
      setSignInErr('Your account has been suspended. Please contact support.');
      await supabase.auth.signOut();
      return;
    }

    // Tenant suspended
    const tenantStatus = status.tenant?.subscription_status;
    if (tenantStatus === 'suspended') {
      setSignInErr('Your company account has been suspended. Please contact support.');
      await supabase.auth.signOut();
      return;
    }
    if (tenantStatus === 'cancelled') {
      setSignInErr('Your company account has been cancelled. Please contact support.');
      await supabase.auth.signOut();
      return;
    }

    // ── MFA check ─────────────────────────────────────────────────────────
    const mfaResult = await checkMfaOnLogin(userId);

    if (mfaResult.error === 'MFA_REQUIRED_NOT_ENROLLED') {
      // MFA is required but user hasn't enrolled yet — redirect to setup
      navigate('/mfa-setup', { replace: true, state: { userId } });
      return;
    }

    if (mfaResult.needsMfa && mfaResult.factorId) {
      navigate('/mfa-challenge', {
        replace: true,
        state: {
          factorId: mfaResult.factorId,
          userId,
          tenantId: status.tenant_id ?? null,
          role: status.role,
        },
      });
      return;
    }

    navigate(portalPath(status.role), { replace: true });
  }

  // ── Forgot Password handler ───────────────────────────────────────────────
  async function handleForgotSend(e: React.FormEvent) {
    e.preventDefault();
    setFpErr('');
    if (!fpEmail.trim()) { setFpErr('Email address is required.'); return; }

    setFpLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(fpEmail.trim(), {
      redirectTo: authRedirectUrl('/reset-password'),
    });
    setFpLoading(false);

    // Always show the generic confirmation — never reveal whether the email exists
    if (error) {
      // Rate-limit errors are real and should be surfaced, but auth errors
      // (e.g. "user not found") are suppressed to avoid leaking account existence
      if (error.message.toLowerCase().includes('rate') || error.message.toLowerCase().includes('too many')) {
        setFpErr('Too many attempts. Please wait a minute before trying again.');
        return;
      }
    }
    setForgotStep('sent');
  }

  const inputCls = 'w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all';

  // ── Forgot Password screen ────────────────────────────────────────────────
  if (forgotStep !== 'idle') {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="flex justify-center mb-8">
            <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-24 w-auto object-contain translate-x-3" />
          </div>
          <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 shadow-xl">
            {forgotStep === 'form' ? (
              <>
                <div className="flex items-center gap-3 mb-5">
                  <button
                    onClick={() => { setForgotStep('idle'); setFpErr(''); setFpEmail(''); }}
                    className="p-1.5 rounded-xl text-gray-500 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h2 className="text-base font-semibold text-white">Reset Password</h2>
                    <p className="text-xs text-gray-500">We'll email you a reset link</p>
                  </div>
                </div>
                {fpErr && (
                  <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" /> {fpErr}
                  </div>
                )}
                <form onSubmit={handleForgotSend} className="space-y-4">
                  <div>
                    <label htmlFor="fp_email" className="block text-sm font-medium text-gray-300 mb-1.5">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input
                        id="fp_email" name="email"
                        type="email" value={fpEmail} onChange={e => setFpEmail(e.target.value)}
                        placeholder="your@email.com" autoFocus className={inputCls}
                      />
                    </div>
                  </div>
                  <button type="submit" disabled={fpLoading}
                    className={cn('w-full py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all flex items-center justify-center gap-2',
                      fpLoading && 'opacity-70 cursor-not-allowed')}>
                    {fpLoading
                      ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Sending…</>
                      : 'Send Reset Link'}
                  </button>
                </form>
              </>
            ) : (
              <div className="text-center py-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle className="w-7 h-7 text-emerald-400" />
                </div>
                <h2 className="text-base font-bold text-white mb-1">Check your email</h2>
                <p className="text-sm text-gray-400 mb-5 leading-relaxed">
                  If an account exists for that email, a password reset link has been sent.
                  The link will expire after 60 minutes.
                </p>
                <button
                  onClick={() => { setForgotStep('idle'); setFpEmail(''); }}
                  className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors"
                >
                  Back to Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Main Sign In screen ───────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Card */}
        <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 shadow-xl space-y-6">
          {/* Logo */}
          <div className="flex justify-center pt-2 pb-1">
            <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-24 w-auto object-contain translate-x-3" />
          </div>

          {/* Divider */}
          <div className="border-t border-gray-700/40" />

          <div>
            <p className="text-sm font-medium text-gray-400 text-center">Welcome • Sign in to your dashboard</p>
          </div>

          {signInErr && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{signInErr}</span>
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-300 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  id="email" name="email"
                  type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="you@company.com" autoComplete="email"
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="text-sm font-medium text-gray-300">Password</label>
                <button
                  type="button"
                  onClick={() => { setForgotStep('form'); setFpEmail(email.trim()); }}
                  className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  id="password" name="password"
                  type={showPw ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••" autoComplete="current-password"
                  className={cn(inputCls, 'pr-10')}
                />
                <button type="button" onClick={() => setShowPw(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit" disabled={signInLoading}
              className={cn(
                'w-full py-3.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all shadow-lg flex items-center justify-center gap-2',
                signInLoading && 'opacity-70 cursor-not-allowed',
              )}
            >
              {signInLoading
                ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Signing in…</>
                : 'Sign In'}
            </button>
          </form>

          <div className="border-t border-gray-700/40 pt-5 text-center space-y-2">
            <p className="text-xs text-gray-600">
              New to Cargolio?{' '}
              <button onClick={() => navigate('/register')}
                className="text-blue-400 hover:text-blue-300 transition-colors font-medium">
                Create a company workspace
              </button>
            </p>
          </div>
        </div>

        <p className="text-center text-gray-700 text-xs mt-5">Cargolio v2.1.0 — All rights reserved</p>
      </div>
    </div>
  );
}
