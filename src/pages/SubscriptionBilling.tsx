import { useState, useEffect } from 'react';
import {
  CreditCard, Zap, TrendingUp, CircleCheck as CheckCircle2, Clock,
  Receipt, ArrowUpRight, Shield, Package, Users, Truck, FileText,
  ChevronRight, Star, CircleAlert as AlertCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

interface BillingRecord {
  id: string;
  description: string;
  amount: number;
  status: 'paid' | 'pending' | 'failed';
  created_at: string;
}

interface UsageItem {
  label: string;
  used: number;
  limit: number | null;
  icon: React.ElementType;
  color: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt$(n: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}
function fmtDate(dt: string) {
  return new Date(dt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const PLAN_META: Record<string, { color: string; gradient: string; badge: string }> = {
  free:       { color: 'text-dark-300',   gradient: 'from-dark-700 to-dark-800',    badge: 'bg-dark-700 text-dark-300' },
  starter:    { color: 'text-sky-400',    gradient: 'from-sky-500/20 to-sky-600/10', badge: 'bg-sky-500/10 text-sky-400' },
  pro:        { color: 'text-brand-400',  gradient: 'from-brand-500/20 to-brand-600/10', badge: 'bg-brand-500/10 text-brand-400' },
  enterprise: { color: 'text-amber-400',  gradient: 'from-amber-500/20 to-amber-600/10', badge: 'bg-amber-500/10 text-amber-400' },
  unlimited:  { color: 'text-emerald-400', gradient: 'from-emerald-500/20 to-emerald-600/10', badge: 'bg-emerald-500/10 text-emerald-400' },
};

const UPGRADE_PLANS = [
  {
    name: 'Starter', price: 49, period: 'mo',
    features: ['Up to 3 drivers', '500 deliveries/mo', 'Basic analytics', 'Email support'],
    color: 'border-sky-500/30',
  },
  {
    name: 'Pro', price: 149, period: 'mo', popular: true,
    features: ['Up to 20 drivers', 'Unlimited deliveries', 'Advanced analytics', 'Priority support', 'Custom integrations'],
    color: 'border-brand-500/40',
  },
  {
    name: 'Enterprise', price: 499, period: 'mo',
    features: ['Unlimited drivers', 'Unlimited deliveries', 'Custom reporting', 'Dedicated support', 'SLA guarantee', 'White-label options'],
    color: 'border-amber-500/30',
  },
];

// ── Usage Bar ─────────────────────────────────────────────────────────────────

function UsageBar({ item }: { item: UsageItem }) {
  const pct = item.limit ? Math.min((item.used / item.limit) * 100, 100) : 0;
  const unlimited = item.limit === null;
  const warn = pct >= 80 && !unlimited;
  const over = pct >= 100 && !unlimited;

  return (
    <div className="flex items-center gap-4 py-3 border-b border-[#1e2836] last:border-0">
      <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', `bg-${item.color}-500/10`)}>
        <item.icon className={cn('w-4 h-4', `text-${item.color}-400`)} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-1">
          <p className="text-sm font-medium text-white">{item.label}</p>
          <span className={cn('text-xs font-semibold', over ? 'text-red-400' : warn ? 'text-amber-400' : 'text-dark-400')}>
            {unlimited ? <span className="text-emerald-400">Unlimited</span> : `${item.used.toLocaleString()} / ${item.limit!.toLocaleString()}`}
          </span>
        </div>
        {!unlimited && (
          <div className="h-1.5 bg-dark-700 rounded-full overflow-hidden">
            <div
              className={cn('h-full rounded-full transition-all duration-500', over ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-brand-500')}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function SubscriptionBilling() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [subscription, setSubscription] = useState<{
    plan_name: string;
    status: string;
    billing_cycle: string;
    trial_ends_at: string | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  } | null>(null);
  const [plan, setPlan] = useState<{
    name: string;
    price_monthly: number;
    max_drivers: number | null;
    max_deliveries_per_month: number | null;
  } | null>(null);
  const [billing, setBilling]   = useState<BillingRecord[]>([]);
  const [counts, setCounts]     = useState({ drivers: 0, deliveries: 0, teamMembers: 0 });
  const [loading, setLoading]   = useState(true);
  const [tab, setTab]           = useState<'overview' | 'billing' | 'upgrade'>('overview');

  useEffect(() => {
    if (!tenantId) { setLoading(false); return; }
    (async () => {
      const [{ data: subData }, { data: driversData }, { data: deliveriesData }, { data: membersData }] = await Promise.all([
        supabase.from('subscriptions').select('*, subscription_plans(*)').eq('tenant_id', tenantId).maybeSingle(),
        supabase.from('drivers').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
        supabase.from('team_members').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
      ]);

      if (subData) {
        setSubscription({
          plan_name: subData.subscription_plans?.name ?? 'Free',
          status: subData.status,
          billing_cycle: subData.billing_cycle ?? 'monthly',
          trial_ends_at: subData.trial_ends_at,
          current_period_end: subData.current_period_end,
          cancel_at_period_end: subData.cancel_at_period_end ?? false,
        });
        if (subData.subscription_plans) {
          setPlan({
            name: subData.subscription_plans.name,
            price_monthly: subData.subscription_plans.price_monthly ?? 0,
            max_drivers: subData.subscription_plans.max_drivers,
            max_deliveries_per_month: subData.subscription_plans.max_deliveries_per_month,
          });
        }
      }

      setCounts({
        drivers: (driversData as unknown as { count: number })?.count ?? 0,
        deliveries: (deliveriesData as unknown as { count: number })?.count ?? 0,
        teamMembers: (membersData as unknown as { count: number })?.count ?? 0,
      });

      setBilling([]);
      setLoading(false);
    })();
  }, [tenantId]);

  const planName = subscription?.plan_name ?? profile?.tenant?.subscription_tier ?? 'Free';
  const planMeta = PLAN_META[planName.toLowerCase()] ?? PLAN_META.free;
  const isTrialing = subscription?.status === 'trialing';
  const trialEnd = subscription?.trial_ends_at ? new Date(subscription.trial_ends_at) : null;
  const daysLeft = trialEnd ? Math.max(0, Math.ceil((trialEnd.getTime() - Date.now()) / 86400000)) : 0;

  const usageItems: UsageItem[] = [
    { label: 'Drivers',           used: counts.drivers,    limit: plan?.max_drivers ?? null,                icon: Truck,    color: 'brand' },
    { label: 'Monthly Deliveries', used: counts.deliveries, limit: plan?.max_deliveries_per_month ?? null,  icon: Package,  color: 'emerald' },
    { label: 'Team Members',      used: counts.teamMembers, limit: null,                                    icon: Users,    color: 'sky' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-white">Subscription &amp; Billing</h1>
        <p className="text-dark-400 text-sm mt-0.5">Manage your plan, usage, and payment history</p>
      </div>

      {/* Trial banner */}
      {isTrialing && daysLeft > 0 && (
        <div className="flex items-center justify-between gap-4 p-4 bg-amber-500/8 border border-amber-500/20 rounded-xl">
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-300">
                Free trial — {daysLeft} day{daysLeft !== 1 ? 's' : ''} remaining
              </p>
              <p className="text-xs text-dark-400">
                Trial ends {trialEnd ? fmtDate(trialEnd.toISOString()) : ''}. Add a payment method to continue after expiry.
              </p>
            </div>
          </div>
          <button onClick={() => setTab('upgrade')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-dark-950 text-xs font-semibold hover:bg-amber-400 transition-colors shrink-0">
            Upgrade <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-[#0d1117] border border-[#1e2836] rounded-xl p-1 w-fit">
        {(['overview', 'billing', 'upgrade'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={cn('px-4 py-1.5 rounded-lg text-sm font-medium capitalize transition-colors',
              tab === t ? 'bg-brand-500/10 text-brand-400' : 'text-dark-400 hover:text-white'
            )}>
            {t === 'upgrade' ? 'Upgrade Plan' : t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Overview tab */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Current plan card */}
          <div className={cn('relative bg-gradient-to-br rounded-xl p-5 border border-[#1e2836] overflow-hidden', planMeta.gradient)}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-dark-400 mb-1">Current Plan</p>
                <div className="flex items-center gap-2">
                  <h2 className={cn('text-2xl font-bold', planMeta.color)}>{planName}</h2>
                  <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider', planMeta.badge)}>
                    {subscription?.status ?? 'active'}
                  </span>
                </div>
                {plan && plan.price_monthly > 0 && (
                  <p className="text-sm text-dark-300 mt-1">
                    {fmt$(plan.price_monthly)} / {subscription?.billing_cycle ?? 'month'}
                  </p>
                )}
              </div>
              <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center">
                <Zap className={cn('w-6 h-6', planMeta.color)} />
              </div>
            </div>

            {subscription?.current_period_end && !isTrialing && (
              <div className="mt-4 flex items-center gap-2 text-xs text-dark-400">
                <Clock className="w-3.5 h-3.5" />
                {subscription.cancel_at_period_end
                  ? <span className="text-red-400">Cancels {fmtDate(subscription.current_period_end)}</span>
                  : <>Renews {fmtDate(subscription.current_period_end)}</>
                }
              </div>
            )}
          </div>

          {/* Usage */}
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1e2836]">
              <p className="text-sm font-semibold text-white">Current Usage</p>
              <p className="text-xs text-dark-400 mt-0.5">Usage resets at the start of each billing cycle</p>
            </div>
            <div className="px-5 py-2">
              {usageItems.map(item => <UsageBar key={item.label} item={item} />)}
            </div>
          </div>

          {/* Payment method placeholder */}
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm font-semibold text-white">Payment Method</p>
              <button className="text-xs text-brand-400 hover:text-brand-300 font-medium transition-colors">
                Update
              </button>
            </div>
            <div className="flex items-center gap-3 p-3 bg-dark-800/50 rounded-xl border border-dark-700/30">
              <div className="w-10 h-7 rounded-md bg-gradient-to-r from-dark-600 to-dark-700 flex items-center justify-center">
                <CreditCard className="w-4 h-4 text-dark-300" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">•••• •••• •••• 4242</p>
                <p className="text-xs text-dark-400">Expires 12/27</p>
              </div>
              <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400">Primary</span>
            </div>
          </div>

          {/* Manage buttons */}
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setTab('upgrade')}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors">
              <TrendingUp className="w-4 h-4" />
              Upgrade Plan
            </button>
            <button className="flex items-center gap-2 px-4 py-2 rounded-lg bg-dark-700 border border-dark-600 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
              <Receipt className="w-4 h-4" />
              Download Invoice
            </button>
          </div>
        </div>
      )}

      {/* Billing history tab */}
      {tab === 'billing' && (
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#1e2836] flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-white">Billing History</p>
              <p className="text-xs text-dark-400 mt-0.5">Past invoices and payment records</p>
            </div>
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
              <FileText className="w-3.5 h-3.5" />
              Export All
            </button>
          </div>
          {billing.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Receipt className="w-10 h-10 text-dark-600 mb-3" />
              <p className="text-sm font-medium text-dark-400">No billing records yet</p>
              <p className="text-xs text-dark-600 mt-1">Your invoices will appear here once your trial ends.</p>
            </div>
          ) : (
            <div>
              {billing.map(r => (
                <div key={r.id} className="flex items-center gap-4 px-5 py-3.5 border-b border-[#1e2836] last:border-0 hover:bg-white/[0.02] transition-colors">
                  <div className="w-8 h-8 rounded-lg bg-dark-700 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4 text-dark-400" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-white">{r.description}</p>
                    <p className="text-xs text-dark-400">{fmtDate(r.created_at)}</p>
                  </div>
                  <span className={cn('text-sm font-semibold', r.status === 'paid' ? 'text-emerald-400' : r.status === 'failed' ? 'text-red-400' : 'text-amber-400')}>
                    {fmt$(r.amount)}
                  </span>
                  <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded capitalize',
                    r.status === 'paid' ? 'bg-emerald-500/10 text-emerald-400' : r.status === 'failed' ? 'bg-red-500/10 text-red-400' : 'bg-amber-500/10 text-amber-400'
                  )}>
                    {r.status}
                  </span>
                  <button className="text-dark-500 hover:text-white transition-colors">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Upgrade tab */}
      {tab === 'upgrade' && (
        <div className="space-y-5">
          <p className="text-sm text-dark-400">Choose the plan that best fits your team. All plans include a 14-day free trial.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {UPGRADE_PLANS.map(p => (
              <div key={p.name} className={cn(
                'relative bg-[#0d1117] border rounded-xl p-5 flex flex-col',
                p.popular ? 'border-brand-500/40 shadow-[0_0_30px_rgba(14,165,233,0.02)]' : 'border-[#1e2836]'
              )}>
                {p.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-brand-500 text-dark-950 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    <Star className="w-3 h-3" />Most Popular
                  </div>
                )}
                <div className="mb-4">
                  <p className="text-base font-bold text-white">{p.name}</p>
                  <div className="flex items-end gap-1 mt-1">
                    <span className="text-2xl font-bold text-white">{fmt$(p.price)}</span>
                    <span className="text-dark-400 text-sm mb-0.5">/ {p.period}</span>
                  </div>
                </div>
                <ul className="space-y-2 flex-1 mb-5">
                  {p.features.map(f => (
                    <li key={f} className="flex items-center gap-2 text-sm text-dark-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <button className={cn(
                  'w-full py-2 rounded-lg text-sm font-semibold transition-colors',
                  p.popular
                    ? 'bg-brand-500 text-dark-950 hover:bg-brand-400'
                    : 'bg-dark-700 text-dark-200 hover:bg-dark-600'
                )}>
                  {planName.toLowerCase() === p.name.toLowerCase() ? 'Current Plan' : 'Select Plan'}
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-3 p-4 bg-dark-800/50 border border-dark-700/30 rounded-xl">
            <Shield className="w-4 h-4 text-brand-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-white">Enterprise Plan</p>
              <p className="text-xs text-dark-400 mt-0.5">
                Need unlimited drivers, custom SLA, dedicated support, or white-label options?
                Contact us for a custom Enterprise quote.
              </p>
              <button className="mt-2 flex items-center gap-1.5 text-xs text-brand-400 hover:text-brand-300 font-medium transition-colors">
                Contact Sales <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {subscription?.status === 'trialing' && (
            <div className="flex items-center gap-3 p-4 bg-amber-500/5 border border-amber-500/20 rounded-xl">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <p className="text-sm text-amber-300">
                You're currently on a free trial. Your trial ends in <strong>{daysLeft} days</strong>.
                Upgrade now to avoid service interruption.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
