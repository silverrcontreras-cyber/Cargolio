import { useEffect, useState } from 'react';
import { Check, Zap, ArrowRight } from 'lucide-react';
import { cn, fmtLimit } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useSubscription } from '../lib/subscription';
import { useNavigate } from 'react-router-dom';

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
  { ring: 'ring-blue-500/40',    badge: 'bg-blue-500/10 text-blue-300',    btn: 'bg-blue-600 hover:bg-blue-500' },
  { ring: 'ring-emerald-500/40', badge: 'bg-emerald-500/10 text-emerald-300', btn: 'bg-emerald-600 hover:bg-emerald-500' },
  { ring: 'ring-amber-500/40',   badge: 'bg-amber-500/10 text-amber-300',  btn: 'bg-amber-600 hover:bg-amber-500' },
  { ring: 'ring-red-500/40',     badge: 'bg-red-500/10 text-red-300',      btn: 'bg-red-600 hover:bg-red-500' },
];

export default function PlansPage() {
  const { profile, refreshProfile } = useAuth();
  const { planId } = useSubscription();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState<string | null>(planId);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    supabase
      .from('subscription_plans')
      .select('*')
      .eq('is_active', true)
      .order('position')
      .then(({ data }) => {
        const loaded = (data ?? []) as Plan[];
        setPlans(loaded);
        // Pre-select Growth if the user has no active plan yet
        if (!planId) {
          const growth = loaded.find(p => p.name === 'Growth');
          if (growth) setSelected(growth.id);
        }
        setLoading(false);
      });
  }, []);

  async function handleSelect() {
    if (!selected || !profile?.tenant_id) return;
    setSubmitting(true);
    await supabase.from('billing_events').insert({
      tenant_id:   profile.tenant_id,
      event_type:  'subscription_activated',
      plan_id:     selected,
      description: 'Plan selected — awaiting payment configuration',
    });
    await refreshProfile();
    setDone(true);
    setSubmitting(false);
  }

  if (done) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
          <Check className="w-7 h-7 text-emerald-400" />
        </div>
        <h2 className="text-xl font-bold text-dark-100">Plan Selected!</h2>
        <p className="text-sm text-dark-400 text-center max-w-sm">
          Your plan request has been submitted. The platform administrator will activate your subscription shortly.
        </p>
        <button onClick={() => navigate('/')} className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-400 text-white text-sm font-bold transition-colors">
          Back to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-dark-100">Choose Your Plan</h1>
        <p className="text-dark-400 text-sm mt-2">Select the plan that fits your operation. All plans include full access to core features.</p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 justify-center text-dark-500 text-sm py-12">
          <div className="w-4 h-4 border-2 border-dark-600 border-t-dark-300 rounded-full animate-spin" />
          Loading plans…
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start pt-5">
          {plans.map((plan, i) => {
            const col = TIER_COLORS[i % TIER_COLORS.length];
            const isSelected = selected === plan.id;
            const isCurrent  = planId === plan.id;
            const isPopular  = plan.name === 'Growth';
            return (
              <button
                key={plan.id}
                onClick={() => setSelected(plan.id)}
                className={cn(
                  'relative bg-dark-900 border rounded-2xl p-5 text-left transition-all duration-200 ring-0 ring-offset-0 w-full',
                  isPopular && 'scale-[1.06] z-10',
                  isSelected
                    ? `border-transparent ring-2 ring-offset-2 ring-offset-dark-950 ${col.ring} bg-dark-800`
                    : isPopular
                      ? 'border-emerald-500/35 bg-dark-800/70 shadow-[0_0_28px_rgba(16,185,129,0.04)] hover:shadow-[0_0_36px_rgba(16,185,129,0.06)] hover:border-emerald-500/50'
                      : 'border-dark-700/50 hover:border-dark-600 hover:bg-dark-800/80'
                )}
              >
                {/* Most Popular badge — always visible on Growth */}
                {isPopular && !isCurrent && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-3 py-1 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-dark-950 shadow-[0_0_14px_rgba(245,158,11,0.11)]">
                      ⭐ Most Popular
                    </span>
                  </div>
                )}

                {/* Current plan badge */}
                {isCurrent && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap">
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-brand-500/10 text-brand-400">Current</span>
                  </div>
                )}

                {/* Selected badge — non-Growth, non-current */}
                {isSelected && !isCurrent && !isPopular && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap">
                    <span className={cn('text-[10px] font-bold px-2.5 py-1 rounded-full', col.badge)}>Selected</span>
                  </div>
                )}

                <div className="mb-4">
                  <p className={cn('font-bold text-base', isPopular ? 'text-white' : 'text-dark-100')}>{plan.name}</p>
                  {plan.description && <p className="text-dark-500 text-xs mt-0.5">{plan.description}</p>}
                </div>
                <div className="mb-4">
                  <span className={cn('text-3xl font-black', isPopular ? 'text-white' : 'text-dark-100')}>${plan.price_monthly}</span>
                  <span className="text-dark-500 text-sm">/mo</span>
                </div>
                <div className="space-y-2">
                  {[
                    `${fmtLimit(plan.max_drivers)} drivers`,
                    fmtLimit(plan.max_admins) === 'Unlimited' ? 'Unlimited admins' : `Up to ${plan.max_admins} admin${plan.max_admins === 1 ? '' : 's'}`,
                    'All core features',
                    'Priority support',
                  ].map(f => (
                    <div key={f} className="flex items-center gap-2">
                      <Check className={cn('w-3.5 h-3.5 shrink-0', isPopular ? 'text-emerald-400' : 'text-emerald-400')} />
                      <span className={cn('text-xs', isPopular ? 'text-dark-200' : 'text-dark-300')}>{f}</span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {!loading && (
        <div className="flex flex-col items-center gap-3">
          <button
            onClick={handleSelect}
            disabled={!selected || submitting || selected === planId}
            className={cn(
              'px-8 py-3.5 rounded-2xl text-sm font-bold transition-all flex items-center gap-2',
              selected && !submitting && selected !== planId
                ? 'bg-brand-500 hover:bg-brand-400 text-white shadow-[0_0_30px_rgba(59,130,246,0.06)]'
                : 'bg-dark-800 text-dark-600 cursor-not-allowed'
            )}
          >
            {submitting
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Processing…</>
              : <><Zap className="w-4 h-4" /> Continue with Selected Plan <ArrowRight className="w-4 h-4" /></>}
          </button>
          <p className="text-xs text-dark-600 text-center max-w-sm">
            Payment processing will be enabled once Stripe is configured.
            Your data is preserved and available immediately on activation.
          </p>
        </div>
      )}
    </div>
  );
}
