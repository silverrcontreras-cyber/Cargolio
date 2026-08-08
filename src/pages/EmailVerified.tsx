import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CircleCheck as CheckCircle,
  CircleAlert as AlertCircle,
  Loader as Loader2,
  Building2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

interface PendingRegistration {
  userId: string;
  companyName: string;
  companySlug: string;
  firstName: string;
  lastName: string;
  email: string;
}

export default function EmailVerified() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<'loading' | 'creating' | 'success' | 'error' | 'no-pending'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [pending, setPending] = useState<PendingRegistration | null>(null);
  const initiatedRef = useRef(false);

  useEffect(() => {
    if (initiatedRef.current) return;
    initiatedRef.current = true;

    (async () => {
      try {
        // Get the current session — the user should have arrived here via
        // the email verification link, which establishes a session.
        const { data: { session }, error: sessionErr } = await supabase.auth.getSession();

        if (sessionErr || !session?.user) {
          setStatus('error');
          setErrorMsg('No active session found. Please use the verification link from your email.');
          return;
        }

        if (!session.user.email_confirmed_at) {
          // Email not actually confirmed — redirect to the pending page
          navigate('/verify-email', { replace: true });
          return;
        }

        // Check if there's a pending workspace registration
        const stored = sessionStorage.getItem('pending_registration');
        if (!stored) {
          // No pending registration — the user might be an invited user (dispatcher/driver/vendor/customer)
          // or an existing user who just verified. Redirect to their portal.
          setStatus('success');
          setTimeout(() => {
            sessionStorage.removeItem('pending_registration');
            sessionStorage.removeItem('pending_verification_email');
            navigate('/', { replace: true });
          }, 2000);
          return;
        }

        const reg: PendingRegistration = JSON.parse(stored);
        setPending(reg);
        setStatus('success');

        // Redirect to plan selection — tenant is created after plan + payment
        setTimeout(() => {
          navigate('/choose-plan', { replace: true });
        }, 1500);
      } catch (err) {
        setStatus('error');
        setErrorMsg((err as Error).message || 'An unexpected error occurred.');
      }
    })();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-20 w-auto object-contain translate-x-3" />
        </div>
        <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-8 shadow-xl">
          {status === 'loading' && (
            <div className="flex flex-col items-center text-center py-4">
              <Loader2 className="w-8 h-8 text-blue-400 animate-spin mb-4" />
              <h1 className="text-base font-bold text-white mb-1">Confirming your email…</h1>
              <p className="text-sm text-gray-400">Please wait while we verify your email address.</p>
            </div>
          )}

          {status === 'creating' && (
            <div className="flex flex-col items-center text-center py-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mb-4">
                <Building2 className="w-7 h-7 text-blue-400 animate-pulse" />
              </div>
              <h1 className="text-base font-bold text-white mb-1">Creating your workspace…</h1>
              <p className="text-sm text-gray-400">
                Setting up <span className="text-white font-medium">{pending?.companyName}</span>
              </p>
            </div>
          )}

          {status === 'success' && (
            <div className="flex flex-col items-center text-center py-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4">
                <CheckCircle className="w-7 h-7 text-emerald-400" />
              </div>
              <h1 className="text-base font-bold text-white mb-1">
                {pending ? 'Workspace created!' : 'Email verified!'}
              </h1>
              <p className="text-sm text-gray-400">
                {pending
                  ? `Welcome to Cargolio, ${pending.firstName || 'there'}! Redirecting to setup…`
                  : 'Your email has been confirmed. Redirecting…'}
              </p>
            </div>
          )}

          {status === 'error' && (
            <div className="flex flex-col items-center text-center py-4">
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-4">
                <AlertCircle className="w-7 h-7 text-red-400" />
              </div>
              <h1 className="text-base font-bold text-white mb-1">Verification issue</h1>
              <p className="text-sm text-red-400 mb-5">{errorMsg}</p>
              <button
                onClick={() => navigate('/verify-email', { replace: true })}
                className="px-5 py-2.5 rounded-xl text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 transition-all"
              >
                Back to verification
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
