import { useEffect, useState } from 'react';
import { Lock, Check, Zap, ArrowRight, RefreshCw } from 'lucide-react';
import { cn, fmtLimit } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useSubscription } from '../lib/subscription';

interface Plan {
  id: string;
  name: string;
  description: string | null;
  price_monthly: number;
  max_drivers: number | null;
  max_admins: number | null;
  position: number;
}

const TIER_COLORS = [
  { ring: 'ring-blue-500/40',   badge: 'bg-blue-500/10 text-blue-300',   btn: 'bg-blue-600 hover:bg-blue-500' },
  { ring: 'ring-emerald-500/40', badge: 'bg-emerald-500/10 text-emerald-300', btn: 'bg-emerald-600 hover:bg-emerald-500' },
  { ring: 'ring-amber-500/40',  badge: 'bg-amber-500/10 text-amber-300',  btn: 'bg-amber-600 hover:bg-amber-500' },
  { ring: 'ring-red-500/40',    badge: 'bg-red-500/10 text-red-300',      btn: 'bg-red-600 hover:bg-red-500' },
];

export default function TrialExpiredScreen() {
  const { isExpired, isSuspended } = useSubscription();
  const { profile, refreshProfile } = useAuth();
  const [plans, setPlans]   = useState<Plan[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    supabase
      .from('subscription_plans')
      .select('*')
      .eq('is_active', true)
      .order('position')
      .then(({ data }) => { setPlans((data ?? []) as Plan[]); setLoading(false); });
  }, []);

  if (!isExpired && !isSuspended) return null;

  async function handleSelect() {
    if (!selected || !profile?.tenant_id) return;
    setSubmitting(true);
    // Without Stripe configured: record the intent and notify the platform owner
    await supabase.from('billing_events').insert({
      tenant_id:   profile.tenant_id,
      event_type:  'subscription_activated',
      plan_id:     selected,
      description: 'Plan selected — awaiting payment configuration',
    });
    setSuccessMsg('Plan selected! Your request has been submitted. The platform administrator will activate your subscription shortly.');
    setSubmitting(false);
    await refreshProfile();
  }

  const isSuspendedState = isSuspended && !isExpired;

  return (
    <div className="fixed inset-0 z-[9999] bg-[#04060a]/98 backdrop-blur-sm flex flex-col items-center justify-center p-4 overflow-y-auto">

      {/* Header */}
      <div className="w-full max-w-4xl mx-auto text-center mb-8">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-5">
          <Lock className="w-8 h-8 text-red-400" />
        </div>
        <h1 className="text-3xl font-bold text-white mb-2">
          {isSuspendedState ? 'Account Suspended' : 'Your Free Trial Has Ended'}
        </h1>
        <p className="text-dark-400 text-base max-w-md mx-auto">
          {isSuspendedState
            ? 'Your account has been suspended. Please contact support or choose a plan to restore access.'
            : 'Your trial has expired. All your data is safely preserved. Choose a subscription plan below to restore full access.'}
        </p>
      </div>

      {successMsg ? (
        <div className="w-full max-w-md bg-emerald-950/60 border border-emerald-700/40 rounded-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
            <Check className="w-6 h-6 text-emerald-400" />
          </div>
          <h3 className="text-lg font-bold text-white">Request Submitted</h3>
          <p className="text-sm text-dark-400">{successMsg}</p>
          <button onClick={() => window.location.reload()}
            className="mt-2 flex items-center gap-2 mx-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      ) : (
        <>
          {/* Plans grid */}
          {loading ? (
            <div className="flex items-center gap-2 text-dark-500 text-sm">
              <div className="w-4 h-4 border-2 border-dark-600 border-t-dark-300 rounded-full animate-spin" />
              Loading plans…
            </div>
          ) : (
            <div className="w-full max-w-4xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((plan, i) => {
                const col = TIER_COLORS[i % TIER_COLORS.length];
                const isSelected = selected === plan.id;
                return (
                  <button
                    key={plan.id}
                    onClick={() => setSelected(plan.id)}
                    className={cn(
                      'relative bg-dark-900 border rounded-2xl p-5 text-left transition-all ring-0 ring-offset-0',
                      isSelected
                        ? `border-transparent ring-2 ring-offset-2 ring-offset-[#04060a] ${col.ring} bg-dark-800`
                        : 'border-dark-700/50 hover:border-dark-600 hover:bg-dark-800/80'
                    )}
                  >
                    {isSelected && (
                      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                        <span className={cn('text-[10px] font-bold px-2.5 py-1 rounded-full', col.badge)}>
                          Selected
                        </span>
                      </div>
                    )}
                    <div className="mb-4">
                      <p className="text-white font-bold text-base">{plan.name}</p>
                      {plan.description && (
                        <p className="text-dark-500 text-xs mt-0.5">{plan.description}</p>
                      )}
                    </div>
                    <div className="mb-4">
                      <span className="text-3xl font-black text-white">${plan.price_monthly}</span>
                      <span className="text-dark-500 text-sm">/mo</span>
                    </div>
                    <div className="space-y-2">
                      {[
                        `${fmtLimit(plan.max_drivers)} drivers`,
                        `${fmtLimit(plan.max_admins)} admin${plan.max_admins != null && plan.max_admins === 1 ? '' : 's'}`,
                        'All core features',
                        'Priority support',
                      ].map(f => (
                        <div key={f} className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-xs text-dark-300">{f}</span>
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* CTA */}
          {!loading && (
            <div className="mt-8 flex flex-col items-center gap-3 w-full max-w-sm">
              <button
                onClick={handleSelect}
                disabled={!selected || submitting}
                className={cn(
                  'w-full py-3.5 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2',
                  selected && !submitting
                    ? 'bg-brand-500 hover:bg-brand-400 text-white shadow-[0_0_30px_rgba(59,130,246,0.01)]'
                    : 'bg-dark-800 text-dark-600 cursor-not-allowed'
                )}
              >
                {submitting
                  ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Processing…</>
                  : <><Zap className="w-4 h-4" /> Continue with Selected Plan <ArrowRight className="w-4 h-4" /></>}
              </button>
              <p className="text-xs text-dark-600 text-center">
                Payment processing will be enabled once Stripe is configured.
                Your data is fully preserved and will be immediately available on activation.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
