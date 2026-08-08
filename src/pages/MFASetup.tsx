import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Shield, Key, CircleAlert as AlertCircle, ArrowLeft, Download, Copy,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { portalPath, useAuth } from '../lib/auth';
import {
  startMfaEnrollment, verifyMfaEnrollment, generateBackupCodes,
  regenerateBackupCodes, markMfaEnabled,
} from '../lib/mfa';

type Step = 'enroll' | 'verify' | 'backup' | 'done';

export default function MFASetup() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setMfaVerified } = useAuth();
  const userId = (location.state as { userId?: string } | null)?.userId;

  const [step, setStep] = useState<Step>('enroll');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [factorId, setFactorId] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!userId) {
      navigate('/login', { replace: true });
      return;
    }
    initEnrollment();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function initEnrollment() {
    setLoading(true);
    setError('');
    const result = await startMfaEnrollment();
    if (!result) {
      setError('Failed to start MFA enrollment. Please try again.');
      setLoading(false);
      return;
    }
    setQrCode(result.qrCode);
    setSecret(result.secret);
    setFactorId(result.factorId);
    setLoading(false);
  }

  async function handleVerify() {
    setError('');
    if (verifyCode.length !== 6) {
      setError('Please enter the 6-digit code from your authenticator app.');
      return;
    }
    setLoading(true);
    const success = await verifyMfaEnrollment(factorId, verifyCode);
    if (!success) {
      setError('Invalid code. Please try again.');
      setLoading(false);
      return;
    }

    // Generate and store backup codes
    const codes = generateBackupCodes(10);
    const saved = await regenerateBackupCodes(userId!);
    if (!saved) {
      setError('MFA verified, but failed to generate backup codes. You can regenerate them later in Settings.');
      // Still proceed — MFA is enrolled
    }
    setBackupCodes(saved ?? codes);
    setStep('backup');
    setLoading(false);
  }

  async function handleFinish() {
    // Mark MFA as enabled in user_profiles
    await markMfaEnabled(userId!, true);

    // Determine where to redirect — fetch role
    const { data: prof } = await supabase
      .from('user_profiles')
      .select('role')
      .eq('id', userId!)
      .maybeSingle();

    if (prof?.role) {
      setMfaVerified(true);
      navigate(portalPath(prof.role as 'super_admin' | 'admin' | 'dispatcher' | 'driver' | 'vendor'), { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  }

  function copyCodes() {
    const text = backupCodes.join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  }

  function downloadCodes() {
    const text = `Cargolio Backup Recovery Codes\n\n${backupCodes.join('\n')}\n\nGenerated: ${new Date().toLocaleString()}\n\nKeep these codes safe. Each can be used only once.`;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cargolio-backup-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── Backup codes step ─────────────────────────────────────────────────────
  if (step === 'backup') {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="flex justify-center mb-8">
            <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-24 w-auto object-contain translate-x-3" />
          </div>
          <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
                <Key className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Save Your Backup Codes</h2>
                <p className="text-xs text-gray-500">Use these if you lose access to your authenticator</p>
              </div>
            </div>

            <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-3 mb-4">
              <p className="text-xs text-amber-300/80 leading-relaxed">
                Each code can be used only once. Store them in a safe place — you will not see them again.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-[#080c12] rounded-xl p-4 border border-gray-700/40 mb-4">
              {backupCodes.map((code, i) => (
                <div key={i} className="text-center font-mono text-sm text-white tracking-wider py-1">{code}</div>
              ))}
            </div>

            <div className="flex gap-2 mb-4">
              <button
                onClick={copyCodes}
                className="flex-1 py-2.5 rounded-xl bg-dark-700 hover:bg-dark-600 text-dark-200 text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                <Copy className="w-4 h-4" /> {copied ? 'Copied!' : 'Copy'}
              </button>
              <button
                onClick={downloadCodes}
                className="flex-1 py-2.5 rounded-xl bg-dark-700 hover:bg-dark-600 text-dark-200 text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> Download
              </button>
            </div>

            <button
              onClick={handleFinish}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors"
            >
              I've Saved My Codes
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Enrollment / verify step ───────────────────────────────────────────────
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
              <h2 className="text-base font-semibold text-white">Set Up Two-Factor Authentication</h2>
              <p className="text-xs text-gray-500">Protect your account with an authenticator app</p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === 'enroll' && (
            <>
              <p className="text-sm text-gray-400">
                Scan this QR code with your authenticator app (Google Authenticator, Authy, 1Password, etc.).
              </p>
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : qrCode ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="bg-white rounded-xl p-3">
                    <img src={qrCode} alt="MFA QR Code" className="w-48 h-48" />
                  </div>
                  <div className="w-full">
                    <p className="text-xs text-gray-500 mb-1">Can't scan? Enter this code manually:</p>
                    <div className="bg-[#080c12] border border-gray-700/40 rounded-lg p-2.5 font-mono text-xs text-gray-300 break-all">
                      {secret}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-500 text-center py-4">Failed to generate QR code.</p>
              )}
              <button
                onClick={() => setStep('verify')}
                disabled={!qrCode}
                className={cn(
                  'w-full py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors',
                  !qrCode && 'opacity-50 cursor-not-allowed',
                )}
              >
                Next: Enter Code
              </button>
            </>
          )}

          {step === 'verify' && (
            <>
              <p className="text-sm text-gray-400">
                Enter the 6-digit verification code from your authenticator app.
              </p>
              <input
                type="text"
                value={verifyCode}
                onChange={e => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                autoFocus
                maxLength={6}
                className="w-full text-center text-2xl tracking-[0.5em] font-mono bg-[#111827] border border-gray-700/60 rounded-xl py-4 text-white placeholder-gray-700 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all"
                onKeyDown={e => { if (e.key === 'Enter') handleVerify(); }}
              />
              <button
                onClick={handleVerify}
                disabled={loading || verifyCode.length !== 6}
                className={cn(
                  'w-full py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors flex items-center justify-center gap-2',
                  (loading || verifyCode.length !== 6) && 'opacity-70 cursor-not-allowed',
                )}
              >
                {loading
                  ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Verifying…</>
                  : 'Verify & Continue'}
              </button>
              <button
                onClick={() => setStep('enroll')}
                className="w-full py-2 text-xs text-gray-500 hover:text-gray-400 transition-colors flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to QR Code
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
