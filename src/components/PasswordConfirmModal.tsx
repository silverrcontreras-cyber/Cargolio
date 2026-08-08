import { useState, type ReactNode } from 'react';
import { Lock, RefreshCw, X, TriangleAlert as AlertTriangle } from 'lucide-react';
import { cn } from '../lib/utils';
import { reauthenticate, fetchSecurityPolicy } from '../lib/sessionManagement';

interface PasswordConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}

export function PasswordConfirmModal({
  open, title, description, confirmLabel = 'Confirm & Continue', onConfirm, onCancel, children,
}: PasswordConfirmModalProps) {
  const [password, setPassword] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [policyChecked, setPolicyChecked] = useState(false);
  const [reauthRequired, setReauthRequired] = useState(true);

  if (!open) return null;

  async function handleConfirm() {
    setError(null);

    if (reauthRequired && !password) {
      setError('Please enter your password to confirm.');
      return;
    }

    if (reauthRequired && password) {
      setVerifying(true);
      const { verified, error: verifyError } = await reauthenticate(password);
      setVerifying(false);
      if (!verified) {
        setError(verifyError ?? 'Password verification failed.');
        return;
      }
    }

    setVerifying(true);
    try {
      await onConfirm();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setVerifying(false);
    }
  }

  if (!policyChecked) {
    setPolicyChecked(true);
    fetchSecurityPolicy().then((p: { requireReauth: boolean }) => setReauthRequired(p.requireReauth));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div
        className="bg-[#0d1117] border border-blue-500/40 rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-white">{title}</h3>
            <p className="text-xs text-dark-400 mt-1 leading-relaxed">{description}</p>
          </div>
          <button onClick={onCancel} className="text-dark-400 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {children}

        {reauthRequired && (
          <div className="mt-4">
            <label className="text-xs text-dark-300 font-medium mb-1.5 block">Confirm your password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleConfirm(); }}
                placeholder="Enter your password"
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#080c12] border border-blue-500/40 text-white text-sm placeholder:text-dark-500 focus:border-blue-500 focus:outline-none transition-colors"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
            {error}
          </div>
        )}

        <div className="flex items-center gap-3 justify-end mt-5">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg bg-dark-700 hover:bg-dark-600 text-dark-200 text-sm font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={verifying}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50',
              'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30',
            )}
          >
            {verifying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
