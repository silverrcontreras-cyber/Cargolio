import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  RefreshCw,
  CircleAlert as AlertCircle,
  CircleCheck as CheckCircle,
  Loader as Loader2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { authRedirectUrl } from '../lib/utils';

const COOLDOWN_SECONDS = 60;

export default function VerificationExpired() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem('pending_verification_email');
    if (stored) {
      setEmail(stored);
    } else {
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
        setResendMsg({ type: 'success', text: 'A new verification link has been sent. Check your inbox.' });
        setResendCooldown(COOLDOWN_SECONDS);
      }
    } catch {
      setResendMsg({ type: 'error', text: 'Failed to resend. Please try again.' });
    } finally {
      setResending(false);
    }
  }, [email, resendCooldown, resending]);

  const handleBackToVerify = useCallback(() => {
    navigate('/verify-email', { replace: true });
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-20 w-auto object-contain translate-x-3" />
        </div>
        <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 shadow-xl">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-4">
              <Clock className="w-8 h-8 text-amber-400" />
            </div>
            <h1 className="text-lg font-bold text-white mb-2">Verification link expired</h1>
            <p className="text-sm text-gray-400">
              The verification link you used has expired.
              <br />
              Request a new link below to verify your email.
            </p>
            {email && (
              <p className="text-xs text-gray-500 mt-3">
                Email: <span className="text-white font-medium">{email}</span>
              </p>
            )}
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
              onClick={handleResend}
              disabled={resending || resendCooldown > 0}
              className="w-full py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {resending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Sending…
                </>
              ) : resendCooldown > 0 ? (
                `Resend available in ${resendCooldown}s`
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" /> Send new verification link
                </>
              )}
            </button>

            <button
              onClick={handleBackToVerify}
              className="w-full py-2.5 text-xs text-gray-500 hover:text-gray-300 transition-colors"
            >
              Back to verification page
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
