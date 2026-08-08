import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, RefreshCw, CircleCheck as CheckCircle, CircleAlert as AlertCircle, Loader as Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { authRedirectUrl } from '../lib/utils';

const COOLDOWN_SECONDS = 60;

export default function VerifyEmail() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const stored = sessionStorage.getItem('pending_verification_email');
    if (stored) {
      setEmail(stored);
    } else {
      // Try to get email from current session
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user?.email) {
          setEmail(session.user.email);
          sessionStorage.setItem('pending_verification_email', session.user.email);
        }
      });
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleResend = useCallback(async () => {
    if (resendCooldown > 0 || resending || !email) return;
    setResending(true);
    setResendMsg(null);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: authRedirectUrl('/email-verified') },
      });

      if (error) {
        setResendMsg({
          type: 'error',
          text: error.message.includes('rate')
            ? 'Too many requests. Please wait a moment before trying again.'
            : error.message,
        });
      } else {
        setResendMsg({ type: 'success', text: 'Verification email sent. Check your inbox.' });
        setResendCooldown(COOLDOWN_SECONDS);
      }
    } catch {
      setResendMsg({ type: 'error', text: 'Failed to resend. Please try again.' });
    } finally {
      setResending(false);
    }
  }, [email, resendCooldown, resending]);

  const handleCheckVerified = useCallback(async () => {
    setChecking(true);
    try {
      // Refresh the session — if the user verified their email, the session
      // will have email_confirmed_at set and onAuthStateChange will redirect.
      const { data: { session }, error } = await supabase.auth.refreshSession();
      if (error) {
        setResendMsg({ type: 'error', text: 'Could not check verification status. Try again.' });
        return;
      }
      if (session?.user?.email_confirmed_at) {
        // Email is verified — redirect to the email-verified page
        navigate('/email-verified', { replace: true });
        return;
      }
      // Still not verified
      setResendMsg({ type: 'error', text: 'Your email is not verified yet. Please check your inbox.' });
    } catch {
      setResendMsg({ type: 'error', text: 'Could not check verification status.' });
    } finally {
      setChecking(false);
    }
  }, [navigate]);

  const handleSignInRedirect = useCallback(async () => {
    await supabase.auth.signOut();
    sessionStorage.removeItem('pending_registration');
    sessionStorage.removeItem('pending_verification_email');
    navigate('/login', { replace: true });
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-20 w-auto object-contain translate-x-3" />
        </div>
        <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 shadow-xl">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mb-4">
              <Mail className="w-8 h-8 text-blue-400" />
            </div>
            <h1 className="text-lg font-bold text-white mb-2">Verify your email</h1>
            <p className="text-sm text-gray-400">
              We sent a verification link to
              <br />
              <span className="text-white font-medium">{email || 'your email'}</span>
            </p>
            <p className="text-xs text-gray-500 mt-3">
              Click the link in the email to activate your account.
              The link expires in 24 hours.
            </p>
          </div>

          {resendMsg && (
            <div
              className={`mb-4 p-3 rounded-xl text-sm flex items-start gap-2 ${
                resendMsg.type === 'success'
                  ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                  : 'bg-red-500/10 border border-red-500/20 text-red-400'
              }`}
            >
              {resendMsg.type === 'success' ? (
                <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{resendMsg.text}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={handleCheckVerified}
              disabled={checking}
              className="w-full py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Checking…
                </>
              ) : (
                "I've verified my email"
              )}
            </button>

            <button
              onClick={handleResend}
              disabled={resending || resendCooldown > 0}
              className="w-full py-3 rounded-xl text-sm font-medium text-gray-300 bg-gray-800/60 hover:bg-gray-700/60 border border-gray-700/50 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {resending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Sending…
                </>
              ) : resendCooldown > 0 ? (
                `Resend available in ${resendCooldown}s`
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" /> Resend verification email
                </>
              )}
            </button>

            <button
              onClick={handleSignInRedirect}
              className="w-full py-2.5 text-xs text-gray-500 hover:text-gray-300 transition-colors"
            >
              Use a different account
            </button>
          </div>
        </div>
        <p className="text-center text-xs text-gray-600 mt-4">
          Didn't receive an email? Check your spam folder or try resending.
        </p>
      </div>
    </div>
  );
}
