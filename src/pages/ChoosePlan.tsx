import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check, ArrowRight, Zap, Lock, CreditCard, Loader as Loader2,
  CircleAlert as AlertCircle, ShieldCheck, Users, Truck, UserCog,
  Sparkles, TrendingUp,
} from 'lucide-react';
import { cn, fmtLimit } from '../lib/utils';
import { supabase } from '../lib/supabase';

interface Plan {
  id: string;
  name: string;
  description: string | null;
  price_monthly: number;
  price_annual: number | null;
  max_drivers: number | null;
  max_admins: number | null;
  max_dispatchers: number | null;
  max_users: number | null;
  features: string[] | null;
  trial_length_days: number | null;
  is_recommended: boolean;
  stripe_price_id: string | null;
  position: number;
  overage_enabled: boolean;
  overage_price_per_driver: number | null;
  overage_description: string | null;
}

interface PendingRegistration {
  userId: string;
  companyName: string;
  companySlug: string;
  firstName: string;
  lastName: string;
  email: string;
}

type Mode = 'choice' | 'trial' | 'subscribe';

const TIER_STYLES = [
  { border: 'border-blue-500/40',    ring: 'ring-blue-500/30',    badge: 'bg-blue-500/10 text-blue-300',    icon: 'text-blue-400'    },
  { border: 'border-emerald-500/40', ring: 'ring-emerald-500/30', badge: 'bg-emerald-500/10 text-emerald-300', icon: 'text-emerald-400' },
  { border: 'border-amber-500/40',   ring: 'ring-amber-500/30',   badge: 'bg-amber-500/10 text-amber-300',   icon: 'text-amber-400'   },
  { border: 'border-red-500/40',     ring: 'ring-red-500/30',     badge: 'bg-red-500/10 text-red-300',       icon: 'text-red-400'     },
];

export default function ChoosePlan() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingRegistration | null>(null);
  const [trialDays, setTrialDays] = useState(30);
  const [ccRequired, setCcRequired] = useState(true);
  const [mode, setMode] = useState<Mode>('choice');
  const [setupIntentClientSecret, setSetupIntentClientSecret] = useState<string | null>(null);
  const [stripeLoaded, setStripeLoaded] = useState(false);
  const [cardComplete, setCardComplete] = useState(false);
  const [stripeError, setStripeError] = useState<string | null>(null);
  const stripeCardRef = useCallback((el: HTMLElement | null) => {
    if (!el || !setupIntentClientSecret || !stripeLoaded) return;
    const stripe = (window as any).Stripe;
    if (!stripe) return;
    const stripeInstance = stripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '');
    const elements = stripeInstance.elements();
    const card = elements.create('card', {
      style: {
        base: {
          color: '#fff',
          fontSize: '14px',
          '::placeholder': { color: '#6b7280' },
        },
        invalid: { color: '#ef4444' },
      },
    });
    card.mount(el);
    card.on('change', (e: any) => {
      setCardComplete(e.complete);
      setStripeError(e.error?.message || null);
    });
    (el as any)._stripeCard = card;
    (el as any)._stripeInstance = stripeInstance;
  }, [setupIntentClientSecret, stripeLoaded]);

  useEffect(() => {
    const stored = sessionStorage.getItem('pending_registration');
    if (!stored) {
      navigate('/', { replace: true });
      return;
    }
    setPending(JSON.parse(stored));
  }, [navigate]);

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/v3/';
    script.async = true;
    script.onload = () => setStripeLoaded(true);
    document.head.appendChild(script);
    return () => { document.head.removeChild(script); };
  }, []);

  useEffect(() => {
    async function load() {
      const [{ data: p }, { data: settingsRows }] = await Promise.all([
        supabase.from('subscription_plans').select('*').eq('is_active', true).order('position'),
        supabase.from('platform_settings').select('key, value').in('key', [
          'trial_duration_days', 'trial_credit_card_required',
        ]),
      ]);

      const plansData = (p ?? []) as Plan[];
      setPlans(plansData);

      const settings: Record<string, string> = {};
      for (const row of settingsRows ?? []) settings[row.key] = row.value;
      setTrialDays(parseInt(settings.trial_duration_days || '30'));
      setCcRequired(settings.trial_credit_card_required !== 'false');

      const recommended = plansData.find(pl => pl.is_recommended);
      if (recommended) setSelected(recommended.id);
      else if (plansData.length > 0) setSelected(plansData[0].id);

      setLoading(false);
    }
    load();
  }, []);

  // Create a SetupIntent when entering trial mode and CC is required
  useEffect(() => {
    if (mode !== 'trial' || !ccRequired || !stripeLoaded) return;
    createSetupIntent();
  }, [mode, ccRequired, stripeLoaded]);

  async function createSetupIntent() {
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError('Session expired — please refresh.'); return; }

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/start-trial`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ action: 'setup_intent' }),
        },
      );
      const result = await res.json();
      if (!res.ok || result.error) {
        setError(result.error || 'Failed to initialize payment form.');
        return;
      }
      setSetupIntentClientSecret(result.client_secret);
    } catch {
      setError('Could not initialize payment form.');
    }
  }

  // ── Start Free Trial ──────────────────────────────────────────────────────────
  async function handleStartTrial() {
    if (!pending || !selected) return;
    setError(null);
    setSubmitting(true);

    try {
      const selectedPlan = plans.find(p => p.id === selected);
      if (!selectedPlan) { setError('Please select a plan.'); setSubmitting(false); return; }

      let paymentMethodId: string | null = null;

      if (ccRequired) {
        const cardEl = document.getElementById('stripe-card-element') as any;
        if (!cardEl?._stripeCard || !cardEl?._stripeInstance) {
          setError('Payment form not loaded. Please refresh.');
          setSubmitting(false);
          return;
        }
        if (!cardComplete) {
          setError('Please enter your card details.');
          setSubmitting(false);
          return;
        }

        const stripeInstance = cardEl._stripeInstance;
        const card = cardEl._stripeCard;
        const { error: confirmErr, setupIntent } = await stripeInstance.confirmCardSetup(
          setupIntentClientSecret,
          { payment_method: { card } },
        );

        if (confirmErr) {
          setError(confirmErr.message || 'Card verification failed.');
          setSubmitting(false);
          return;
        }
        paymentMethodId = setupIntent.payment_method;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError('Session expired — please refresh.'); setSubmitting(false); return; }

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/start-trial`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            plan_id: selected,
            payment_method_id: paymentMethodId,
            registration_data: pending,
          }),
        },
      );

      const result = await res.json();
      if (!res.ok || result.error) {
        setError(result.error || 'Failed to start trial.');
        setSubmitting(false);
        return;
      }

      sessionStorage.removeItem('pending_registration');
      sessionStorage.removeItem('pending_verification_email');
      navigate('/onboarding/setup', { replace: true });
    } catch (err) {
      setError((err as Error).message || 'An unexpected error occurred.');
      setSubmitting(false);
    }
  }

  // ── Subscribe Now (Stripe Checkout) ────────────────────────────────────────────
  async function handleSubscribeNow() {
    if (!pending || !selected) return;
    setError(null);
    setSubmitting(true);

    try {
      const selectedPlan = plans.find(p => p.id === selected);
      if (!selectedPlan) { setError('Please select a plan.'); setSubmitting(false); return; }

      if (!selectedPlan.stripe_price_id) {
        setError('This plan is not yet configured for payment. Please choose another plan or start a free trial.');
        setSubmitting(false);
        return;
      }

      // First create the tenant via start-trial with no payment (so the user has a workspace)
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError('Session expired — please refresh.'); setSubmitting(false); return; }

      // Create tenant first with immediate subscription (no trial)
      const tenantRes = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/start-trial`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            action: 'create_tenant_only',
            plan_id: selected,
            registration_data: pending,
          }),
        },
      );
      const tenantResult = await tenantRes.json();
      if (!tenantRes.ok || tenantResult.error) {
        setError(tenantResult.error || 'Failed to create workspace.');
        setSubmitting(false);
        return;
      }

      // Now redirect to Stripe Checkout for immediate subscription
      const origin = window.location.origin;
      const checkoutRes = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stripe-checkout`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            price_id: selectedPlan.stripe_price_id,
            mode: 'subscription',
            success_url: `${origin}/onboarding/setup?checkout=success`,
            cancel_url: `${origin}/choose-plan?checkout=cancelled`,
          }),
        },
      );
      const checkoutResult = await checkoutRes.json();
      if (!checkoutRes.ok || checkoutResult.error) {
        setError(checkoutResult.error || 'Checkout failed — please try again.');
        setSubmitting(false);
        return;
      }

      sessionStorage.removeItem('pending_registration');
      sessionStorage.removeItem('pending_verification_email');
      window.location.href = checkoutResult.url;
    } catch (err) {
      setError((err as Error).message || 'An unexpected error occurred.');
      setSubmitting(false);
    }
  }

  // ── Loading ─────────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // ── Choice screen: Trial vs Subscribe Now ─────────────────────────────────────────
  if (mode === 'choice') {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex flex-col items-center justify-start p-4 py-10">
        <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-24 w-auto object-contain mb-8" />

        <div className="text-center mb-10 max-w-xl">
          <h1 className="text-2xl font-bold text-white">Welcome to Cargolio!</h1>
          <p className="text-gray-400 mt-2 text-sm">
            Your email is verified and your workspace is ready. Choose how you'd like to get started.
          </p>
        </div>

        <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Start Free Trial — Recommended */}
          <button
            onClick={() => setMode('trial')}
            className="relative bg-[#0d1117] border-2 border-emerald-500/50 rounded-2xl p-6 text-left transition-all hover:border-emerald-500/70 hover:shadow-[0_0_40px_rgba(16,185,129,0.06)] group"
          >
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
              <span className="text-[10px] font-bold px-4 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 whitespace-nowrap uppercase tracking-wider">
                Recommended
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4 mt-2">
              <Sparkles className="w-6 h-6 text-emerald-400" />
            </div>
            <h2 className="text-lg font-bold text-white mb-1">Start {trialDays}-Day Free Trial</h2>
            <p className="text-sm text-gray-400 mb-4">
              Get full access to all features for {trialDays} days. No charge today.
            </p>
            <div className="space-y-2 mb-5">
              {[
                'Full access to all Cargolio features',
                `${trialDays} days completely free`,
                'Cancel anytime before trial ends',
                'Your card won\'t be charged during the trial',
              ].map(f => (
                <div key={f} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs text-gray-400">{f}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-gray-700/40">
              <span className="text-2xl font-black text-white">$0</span>
              <span className="text-xs text-gray-500">for {trialDays} days</span>
            </div>
            <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-emerald-400 group-hover:gap-3 transition-all">
              Start Free Trial <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          {/* Subscribe Now */}
          <button
            onClick={() => setMode('subscribe')}
            className="relative bg-[#0d1117] border-2 border-blue-500/40 rounded-2xl p-6 text-left transition-all hover:border-blue-500/60 hover:shadow-[0_0_40px_rgba(59,130,246,0.06)] group"
          >
            <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mb-4 mt-2">
              <CreditCard className="w-6 h-6 text-blue-400" />
            </div>
            <h2 className="text-lg font-bold text-white mb-1">Subscribe Now</h2>
            <p className="text-sm text-gray-400 mb-4">
              Pick a plan and start your paid subscription immediately. Billed monthly.
            </p>
            <div className="space-y-2 mb-5">
              {[
                'Choose from all available plans',
                'Immediate access to all features',
                'Secure checkout powered by Stripe',
                'Change or cancel anytime',
              ].map(f => (
                <div key={f} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="text-xs text-gray-400">{f}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-gray-700/40">
              <span className="text-sm text-gray-500">Starting from</span>
              <span className="text-2xl font-black text-white">${Math.min(...plans.map(p => Number(p.price_monthly)))}<span className="text-sm font-normal text-gray-500">/mo</span></span>
            </div>
            <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-blue-400 group-hover:gap-3 transition-all">
              Choose a Plan <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </div>

        <button
          onClick={() => navigate('/', { replace: true })}
          className="mt-8 text-xs text-gray-600 hover:text-gray-400 transition-colors"
        >
          Skip for now
        </button>
      </div>
    );
  }

  // ── Trial mode: plan selection + card capture ───────────────────────────────────
  if (mode === 'trial') {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex flex-col items-center justify-start p-4 py-10">
        <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-20 w-auto object-contain mb-6" />

        <button onClick={() => setMode('choice')} className="text-xs text-gray-500 hover:text-gray-300 transition-colors mb-4 flex items-center gap-1.5">
          <ArrowRight className="w-3.5 h-3.5 rotate-180" /> Back to options
        </button>

        <div className="text-center mb-6 max-w-xl">
          <h1 className="text-2xl font-bold text-white">Start Your {trialDays}-Day Free Trial</h1>
          <p className="text-gray-400 mt-2 text-sm">Select a plan to trial. You won't be charged for {trialDays} days.</p>
        </div>

        {/* Plan Cards */}
        <div className="w-full max-w-5xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {plans.map((plan, i) => {
            const style = TIER_STYLES[i % TIER_STYLES.length];
            const isSelected = selected === plan.id;
            return (
              <button
                key={plan.id}
                onClick={() => setSelected(plan.id)}
                className={cn(
                  'relative bg-[#0d1117] border rounded-2xl p-5 text-left transition-all',
                  isSelected ? `${style.border} ring-2 ${style.ring} shadow-lg` : 'border-gray-700/50 hover:border-gray-600/70',
                )}
              >
                {plan.is_recommended && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="text-[10px] font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 whitespace-nowrap">Recommended</span>
                  </div>
                )}
                {isSelected && !plan.is_recommended && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className={cn('text-[10px] font-bold px-3 py-1 rounded-full border whitespace-nowrap', style.badge, style.border)}>Selected</span>
                  </div>
                )}
                <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center mb-3 border', style.badge, style.border)}>
                  <Zap className={cn('w-4 h-4', style.icon)} />
                </div>
                <p className="text-white font-bold text-sm mb-0.5">{plan.name}</p>
                {plan.description && <p className="text-gray-500 text-xs mb-3">{plan.description}</p>}
                <div className="mb-1">
                  <span className="text-2xl font-black text-white">${plan.price_monthly}</span>
                  <span className="text-gray-500 text-xs">/mo</span>
                </div>
                {plan.price_annual && (
                  <div className="mb-3">
                    <span className="text-sm font-semibold text-gray-300">${plan.price_annual}</span>
                    <span className="text-gray-500 text-xs">/yr</span>
                  </div>
                )}
                {!plan.price_annual && <div className="mb-3" />}

                {/* Included limits */}
                <div className="space-y-1 mb-3">
                  <div className="flex items-center gap-1.5 text-xs text-gray-400">
                    <Truck className="w-3 h-3 text-gray-500" />
                    {fmtLimit(plan.max_drivers)} drivers included
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-400">
                    <UserCog className="w-3 h-3 text-gray-500" />
                    {fmtLimit(plan.max_dispatchers)} dispatchers
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-400">
                    <Users className="w-3 h-3 text-gray-500" />
                    {fmtLimit(plan.max_users)} users
                  </div>
                </div>

                {/* Overage info */}
                {plan.overage_enabled && plan.overage_description && (
                  <div className="p-2 rounded-lg bg-amber-500/5 border border-amber-500/15 mb-3">
                    <div className="flex items-start gap-1.5">
                      <TrendingUp className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                      <p className="text-[10px] text-amber-400/80 leading-relaxed">{plan.overage_description}</p>
                    </div>
                  </div>
                )}

                {/* Features */}
                {plan.features && plan.features.length > 0 && (
                  <div className="space-y-1.5 border-t border-gray-700/40 pt-3">
                    {plan.features.map((f, j) => (
                      <div key={j} className="flex items-center gap-2">
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="text-xs text-gray-400">{f}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 pt-3 border-t border-gray-700/40">
                  <span className="text-[10px] text-gray-500">{plan.trial_length_days ?? trialDays}-day free trial</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Required disclosure */}
        <div className="w-full max-w-md mb-4">
          <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-400">
                  Your card will not be charged today.
                </p>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  Your subscription begins automatically after your {trialDays}-day trial unless cancelled.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Credit Card Section */}
        {ccRequired && selected && (
          <div className="w-full max-w-md mb-6">
            <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <CreditCard className="w-4 h-4 text-gray-400" />
                <h3 className="text-sm font-bold text-white">Payment Method Required</h3>
              </div>
              <p className="text-xs text-gray-500 mb-4">
                We require a card on file to start your trial. Your card is authorized but not charged. You'll be billed automatically when your trial ends.
              </p>
              {stripeError && (
                <div className="mb-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{stripeError}</div>
              )}
              <div id="stripe-card-element" ref={stripeCardRef} className="min-h-[40px] p-3 rounded-lg bg-[#0a0d14] border border-gray-700/50" />
              <div className="flex items-center gap-1.5 mt-3 text-xs text-gray-600">
                <Lock className="w-3 h-3" />
                Secured by Stripe · We never store your card details
              </div>
            </div>
          </div>
        )}

        {/* CTA */}
        <div className="w-full max-w-md flex flex-col items-center gap-3">
          {error && (
            <div className="w-full px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs text-center flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}
          <button
            onClick={handleStartTrial}
            disabled={submitting || (ccRequired && !cardComplete)}
            className={cn(
              'w-full py-3.5 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-all flex items-center justify-center gap-2 shadow-lg',
              (submitting || (ccRequired && !cardComplete)) && 'opacity-70 cursor-not-allowed',
            )}
          >
            {submitting
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Starting your trial…</>
              : <><ShieldCheck className="w-4 h-4" /> Start {trialDays}-Day Free Trial <ArrowRight className="w-4 h-4" /></>}
          </button>
          <div className="flex items-center gap-1.5 text-xs text-gray-600">
            <Lock className="w-3 h-3" />
            {ccRequired ? 'Card authorized — not charged during trial' : 'No credit card required'}
          </div>
        </div>
      </div>
    );
  }

  // ── Subscribe mode: plan selection + Stripe Checkout ──────────────────────────────
  return (
    <div className="min-h-screen bg-[#0a0d14] flex flex-col items-center justify-start p-4 py-10">
      <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-20 w-auto object-contain mb-6" />

      <button onClick={() => setMode('choice')} className="text-xs text-gray-500 hover:text-gray-300 transition-colors mb-4 flex items-center gap-1.5">
        <ArrowRight className="w-3.5 h-3.5 rotate-180" /> Back to options
      </button>

      <div className="text-center mb-6 max-w-xl">
        <h1 className="text-2xl font-bold text-white">Subscribe Now</h1>
        <p className="text-gray-400 mt-2 text-sm">Choose a plan and start your subscription immediately. Billed monthly via Stripe.</p>
      </div>

      {/* Plan Cards */}
      <div className="w-full max-w-5xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {plans.map((plan, i) => {
          const style = TIER_STYLES[i % TIER_STYLES.length];
          const isSelected = selected === plan.id;
          return (
            <button
              key={plan.id}
              onClick={() => setSelected(plan.id)}
              className={cn(
                'relative bg-[#0d1117] border rounded-2xl p-5 text-left transition-all',
                isSelected ? `${style.border} ring-2 ${style.ring} shadow-lg` : 'border-gray-700/50 hover:border-gray-600/70',
              )}
            >
              {plan.is_recommended && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="text-[10px] font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 whitespace-nowrap">Recommended</span>
                </div>
              )}
              {isSelected && !plan.is_recommended && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className={cn('text-[10px] font-bold px-3 py-1 rounded-full border whitespace-nowrap', style.badge, style.border)}>Selected</span>
                </div>
              )}
              <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center mb-3 border', style.badge, style.border)}>
                <Zap className={cn('w-4 h-4', style.icon)} />
              </div>
              <p className="text-white font-bold text-sm mb-0.5">{plan.name}</p>
              {plan.description && <p className="text-gray-500 text-xs mb-3">{plan.description}</p>}
              <div className="mb-1">
                <span className="text-2xl font-black text-white">${plan.price_monthly}</span>
                <span className="text-gray-500 text-xs">/mo</span>
              </div>
              {plan.price_annual && (
                <div className="mb-3">
                  <span className="text-sm font-semibold text-gray-300">${plan.price_annual}</span>
                  <span className="text-gray-500 text-xs">/yr</span>
                </div>
              )}
              {!plan.price_annual && <div className="mb-3" />}

              {/* Included limits */}
              <div className="space-y-1 mb-3">
                <div className="flex items-center gap-1.5 text-xs text-gray-400">
                  <Truck className="w-3 h-3 text-gray-500" />
                  {fmtLimit(plan.max_drivers)} drivers included
                </div>
                <div className="flex items-center gap-1.5 text-xs text-gray-400">
                  <UserCog className="w-3 h-3 text-gray-500" />
                  {fmtLimit(plan.max_dispatchers)} dispatchers
                </div>
                <div className="flex items-center gap-1.5 text-xs text-gray-400">
                  <Users className="w-3 h-3 text-gray-500" />
                  {fmtLimit(plan.max_users)} users
                </div>
              </div>

              {/* Overage info */}
              {plan.overage_enabled && plan.overage_description && (
                <div className="p-2 rounded-lg bg-amber-500/5 border border-amber-500/15 mb-3">
                  <div className="flex items-start gap-1.5">
                    <TrendingUp className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                    <p className="text-[10px] text-amber-400/80 leading-relaxed">{plan.overage_description}</p>
                  </div>
                </div>
              )}

              {/* Features */}
              {plan.features && plan.features.length > 0 && (
                <div className="space-y-1.5 border-t border-gray-700/40 pt-3">
                  {plan.features.map((f, j) => (
                    <div key={j} className="flex items-center gap-2">
                      <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="text-xs text-gray-400">{f}</span>
                    </div>
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* CTA */}
      <div className="w-full max-w-md flex flex-col items-center gap-3">
        {error && (
          <div className="w-full px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs text-center flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
        <button
          onClick={handleSubscribeNow}
          disabled={submitting}
          className={cn(
            'w-full py-3.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all flex items-center justify-center gap-2 shadow-lg',
            submitting && 'opacity-70 cursor-not-allowed',
          )}
        >
          {submitting
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Redirecting to checkout…</>
            : <><CreditCard className="w-4 h-4" /> Subscribe Now <ArrowRight className="w-4 h-4" /></>}
        </button>
        <div className="flex items-center gap-1.5 text-xs text-gray-600">
          <Lock className="w-3 h-3" /> Secure checkout powered by Stripe
        </div>
      </div>
    </div>
  );
}