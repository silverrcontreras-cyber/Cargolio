import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ArrowRight, Sparkles, Zap, ChevronRight, Lock, CreditCard } from 'lucide-react';
import { cn, fmtLimit } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

interface Plan {
  id: string;
  name: string;
  description: string | null;
  price_monthly: number;
  max_drivers: number | null;
  max_admins: number | null;
  position: number;
  stripe_price_id: string | null;
}

const TIER_STYLES = [
  { border: 'border-blue-500/40',    ring: 'ring-blue-500/30',    badge: 'bg-blue-500/10 text-blue-300',    icon: 'text-blue-400'    },
  { border: 'border-emerald-500/40', ring: 'ring-emerald-500/30', badge: 'bg-emerald-500/10 text-emerald-300', icon: 'text-emerald-400' },
  { border: 'border-amber-500/40',   ring: 'ring-amber-500/30',   badge: 'bg-amber-500/10 text-amber-300',   icon: 'text-amber-400'   },
  { border: 'border-red-500/40',     ring: 'ring-red-500/30',     badge: 'bg-red-500/10 text-red-300',       icon: 'text-red-400'     },
];

function FeatureRow({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2">
      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span className="text-xs text-gray-400">{text}</span>
    </div>
  );
}

export default function OnboardingPlan() {
  const navigate = useNavigate();
  const { profile, refreshProfile } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState<string>('trial');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [trialDays, setTrialDays] = useState(30);

  useEffect(() => {
    async function load() {
      const [{ data: p }, { data: t }, { data: s }] = await Promise.all([
        supabase.from('subscription_plans').select('*').eq('is_active', true).order('position'),
        profile?.tenant_id
          ? supabase.from('tenants').select('trial_ends_at').eq('id', profile.tenant_id).maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.from('platform_settings').select('value').eq('key', 'trial_duration_days').maybeSingle(),
      ]);
      setPlans((p ?? []) as Plan[]);
      if (t) setTrialEndsAt((t as { trial_ends_at: string | null }).trial_ends_at);
      if (s) {
        const parsed = parseInt((s as { value: string }).value);
        if (!isNaN(parsed) && parsed > 0) setTrialDays(parsed);
      }
      setLoading(false);
    }
    if (profile) load();
  }, [profile]);

  async function handleContinue() {
    if (!profile?.tenant_id) return;
    setCheckoutError(null);
    setSubmitting(true);

    if (selected === 'trial') {
      await supabase.from('billing_events').insert({
        tenant_id:   profile.tenant_id,
        event_type:  'trial_started',
        description: 'Customer confirmed free trial on onboarding',
      });
      await refreshProfile();
      setSubmitting(false);
      navigate('/onboarding/setup', { replace: true });
      return;
    }

    // Paid plan — redirect to Stripe Checkout
    const selectedPlan = plans.find(p => p.id === selected);
    if (!selectedPlan?.stripe_price_id) {
      setCheckoutError('This plan is not yet configured for payment. Please choose another plan or start a free trial.');
      setSubmitting(false);
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) { setCheckoutError('Session expired — please refresh and try again.'); setSubmitting(false); return; }

    const origin = window.location.origin;
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stripe-checkout`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          price_id:    selectedPlan.stripe_price_id,
          mode:        'subscription',
          success_url: `${origin}/onboarding/setup?checkout=success`,
          cancel_url:  `${origin}/onboarding/plan?checkout=cancelled`,
        }),
      }
    );

    const result = await res.json();
    if (!res.ok || result.error) {
      setCheckoutError(result.error ?? 'Checkout failed — please try again.');
      setSubmitting(false);
      return;
    }

    // Record plan intent before redirecting
    await supabase.from('billing_events').insert({
      tenant_id:   profile.tenant_id,
      event_type:  'subscription_activated',
      plan_id:     selected,
      description: `Redirected to Stripe Checkout for ${selectedPlan.name}`,
    });
    await supabase.from('tenants').update({ plan_id: selected }).eq('id', profile.tenant_id);

    // Redirect to Stripe-hosted checkout page
    window.location.href = result.url;
  }

  const selectedPlan = plans.find(p => p.id === selected);
  const trialEndFmt = trialEndsAt
    ? new Date(trialEndsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;

  return (
    <div className="min-h-screen bg-[#0a0d14] flex flex-col items-center justify-start p-4 py-10">
      {/* Logo */}
      <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-24 w-auto object-contain mb-8" />

      {/* Heading */}
      <div className="text-center mb-8 max-w-xl">
        <h1 className="text-2xl font-bold text-white">Choose Your Plan</h1>
        <p className="text-gray-400 mt-2 text-sm">
          Start with a free trial or pick the plan that fits your operation. You can change plans at any time.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-gray-500 text-sm py-16">
          <span className="w-4 h-4 border-2 border-gray-600 border-t-gray-400 rounded-full animate-spin" />
          Loading plans…
        </div>
      ) : (
        <>
          {/* Cards */}
          <div className="w-full max-w-5xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">

            {/* Free Trial Card */}
            <button
              onClick={() => setSelected('trial')}
              className={cn(
                'relative bg-[#0d1117] border rounded-2xl p-5 text-left transition-all ring-0',
                selected === 'trial'
                  ? 'border-emerald-500/50 ring-2 ring-emerald-500/20 shadow-[0_0_30px_rgba(16,185,129,0.02)]'
                  : 'border-gray-700/50 hover:border-gray-600/70'
              )}
            >
              {selected === 'trial' && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="text-[10px] font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 whitespace-nowrap">
                    Selected
                  </span>
                </div>
              )}
              <div className="absolute top-3 right-3">
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase tracking-wider">
                  Recommended
                </span>
              </div>
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-3">
                <Sparkles className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-white font-bold text-sm mb-0.5">Free Trial</p>
              <p className="text-gray-500 text-xs mb-3">No commitment · No credit card</p>
              <div className="mb-3">
                <span className="text-2xl font-black text-white">$0</span>
                <span className="text-gray-500 text-xs"> / {trialDays} days</span>
              </div>
              {trialEndFmt && (
                <p className="text-[10px] text-emerald-400 font-medium mb-3">
                  Expires {trialEndFmt}
                </p>
              )}
              <div className="space-y-1.5">
                {[
                  `${trialDays}-day full access — no restrictions`,
                  'No credit card required',
                  'All Cargolio features included',
                  'Trial expiration shown in dashboard',
                  'Upgrade anytime',
                ].map(f => <FeatureRow key={f} text={f} />)}
              </div>
            </button>

            {/* Paid Tier Cards */}
            {plans.map((plan, i) => {
              const style = TIER_STYLES[i % TIER_STYLES.length];
              const isSelected = selected === plan.id;
              return (
                <button
                  key={plan.id}
                  onClick={() => setSelected(plan.id)}
                  className={cn(
                    'relative bg-[#0d1117] border rounded-2xl p-5 text-left transition-all ring-0',
                    isSelected
                      ? `${style.border} ring-2 ${style.ring} shadow-lg`
                      : 'border-gray-700/50 hover:border-gray-600/70'
                  )}
                >
                  {isSelected && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                      <span className={cn('text-[10px] font-bold px-3 py-1 rounded-full border whitespace-nowrap', style.badge, style.border)}>
                        Selected
                      </span>
                    </div>
                  )}
                  <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center mb-3 border', style.badge, style.border)}>
                    <Zap className={cn('w-4 h-4', style.icon)} />
                  </div>
                  <p className="text-white font-bold text-sm mb-0.5">{plan.name}</p>
                  {plan.description && <p className="text-gray-500 text-xs mb-3">{plan.description}</p>}
                  <div className="mb-3">
                    <span className="text-2xl font-black text-white">${plan.price_monthly}</span>
                    <span className="text-gray-500 text-xs">/mo</span>
                  </div>
                  <div className="space-y-1.5">
                    {[
                      `${fmtLimit(plan.max_drivers)} drivers`,
                      fmtLimit(plan.max_admins) === 'Unlimited' ? 'Unlimited admins' : `${plan.max_admins} company admin${plan.max_admins === 1 ? '' : 's'}`,
                      'All Cargolio features',
                      'Priority support',
                    ].map(f => <FeatureRow key={f} text={f} />)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* CTA */}
          <div className="w-full max-w-sm flex flex-col items-center gap-3">
            {checkoutError && (
              <div className="w-full px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs text-center">
                {checkoutError}
              </div>
            )}

            <button
              onClick={handleContinue}
              disabled={submitting}
              className={cn(
                'w-full py-3.5 rounded-xl text-sm font-bold text-white transition-all flex items-center justify-center gap-2 shadow-lg',
                selected === 'trial' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-blue-600 hover:bg-blue-500',
                submitting && 'opacity-70 cursor-not-allowed'
              )}
            >
              {submitting ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                {selected === 'trial' ? 'Setting up…' : 'Redirecting to checkout…'}</>
              ) : selected === 'trial' ? (
                <>Continue with Free Trial <ArrowRight className="w-4 h-4" /></>
              ) : (
                <><CreditCard className="w-4 h-4" /> Pay ${selectedPlan?.price_monthly}/mo — {selectedPlan?.name}</>
              )}
            </button>

            {selected !== 'trial' && !submitting && (
              <div className="flex items-center gap-1.5 text-xs text-gray-600">
                <Lock className="w-3 h-3" />
                Secure checkout powered by Stripe
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate('/', { replace: true })}
              className="text-xs text-gray-600 hover:text-gray-400 transition-colors flex items-center gap-1"
            >
              Skip for now <ChevronRight className="w-3 h-3" />
            </button>          </div>
        </>
      )}
    </div>
  );
}
