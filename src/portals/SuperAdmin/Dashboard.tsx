import { useEffect, useState } from 'react';
import { Building2, Users, TrendingUp, Activity, Clock, DollarSign, TrendingDown, TriangleAlert as AlertTriangle, Headphones, ChartBar as BarChart2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface SaasMetrics {
  mrr: number;
  arr: number;
  total_tenants: number;
  active_tenants: number;
  trial_tenants: number;
  trial_conversions: number;
  churn_rate: number;
  failed_payments: number;
  open_support_tickets: number;
  total_users: number;
}

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  subscription_tier: string;
  subscription_status: string;
  is_own_tenant: boolean;
  created_at: string;
  user_count?: number;
  plan_name?: string;
  plan_price?: number;
}

const TIER_COLORS: Record<string, string> = {
  trial:      'text-amber-400',
  starter:    'text-blue-400',
  pro:        'text-sky-400',
  enterprise: 'text-emerald-400',
};

const STATUS_DOT: Record<string, string> = {
  active:    'bg-emerald-400 sa-status-dot-active',
  trial:     'bg-amber-400 sa-status-dot-trial',
  suspended: 'bg-red-400',
  cancelled: 'bg-gray-500 sa-status-dot-inactive',
  expired:   'bg-gray-500 sa-status-dot-inactive',
  past_due:  'bg-orange-400',
};

function MetricCard({
  label, value, sub, icon: Icon, iconBg, iconColor, accentColor, valueColor,
  trend, trendUp, trendColor,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  accentColor: string;
  valueColor?: string;
  trend?: string;
  trendUp?: boolean;
  trendColor?: string;
}) {
  return (
    <div className={cn(
      'relative group flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[#0d1117] border transition-all duration-200',
      'hover:scale-[1.02] hover:-translate-y-0.5 active:scale-[0.98]',
      'shadow-[0_2px_12px_rgba(0,0,0,0.01)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.01)]',
      accentColor,
    )}>
      <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all', iconBg)}>
        <Icon className={cn('w-3.5 h-3.5', iconColor)} />
      </div>
      <p className={cn('text-2xl font-black leading-none tabular-nums tracking-tight', valueColor ?? 'text-white')}>{value}</p>
      <p className="text-[10px] text-white/50 font-medium leading-tight text-center">{label}</p>
      {trend && (
        <div className={cn('flex items-center gap-0.5 text-[9px] font-semibold', trendColor ?? (trendUp ? 'text-emerald-400' : 'text-red-400'))}>
          {trendUp ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
          <span>{trend}</span>
        </div>
      )}
      {sub && <p className="text-[9px] text-white/25 mt-0.5 text-center leading-tight">{sub}</p>}
    </div>
  );
}

export default function SuperAdminDashboard() {
  const [metrics, setMetrics] = useState<SaasMetrics | null>(null);
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    const [{ data: ts }, { data: ups }, { data: plans }, { data: billing }, { data: support }] = await Promise.all([
      supabase.from('tenants').select('id, name, slug, subscription_tier, subscription_status, is_own_tenant, created_at, cancelled_at, plan_id').order('created_at', { ascending: false }),
      supabase.from('user_profiles').select('id, tenant_id, role'),
      supabase.from('subscription_plans').select('id, name, price_monthly'),
      supabase.from('billing_events').select('event_type, tenant_id').order('created_at', { ascending: false }).limit(1000),
      supabase.from('support_requests').select('id, status'),
    ]);

    const tenantList = (ts ?? []) as (TenantRow & { plan_id: string | null; cancelled_at: string | null })[];
    const userList   = ups ?? [];
    const planList   = (plans ?? []) as { id: string; name: string; price_monthly: number }[];
    const billingList = billing ?? [];

    const enriched: TenantRow[] = tenantList.map(t => {
      const plan = planList.find(p => p.id === t.plan_id);
      return {
        ...t,
        user_count: userList.filter(u => u.tenant_id === t.id).length,
        plan_name:  plan?.name,
        plan_price: plan?.price_monthly,
      };
    });

    const mrr = tenantList
      .filter(t => t.subscription_status === 'active')
      .reduce((sum, t) => {
        const plan = planList.find(p => p.id === t.plan_id);
        return sum + (plan?.price_monthly ?? 0);
      }, 0);

    const conversions = billingList.filter(e => e.event_type === 'subscription_activated').length;
    const failedPayments = billingList.filter(e => e.event_type === 'payment_failed').length;

    const nonOwn = tenantList.filter(t => !t.is_own_tenant);
    const recentlyCancelled = nonOwn.filter(t => {
      if (t.subscription_status !== 'cancelled') return false;
      if (!t.cancelled_at) return false;
      const days = (Date.now() - new Date(t.cancelled_at).getTime()) / 86400000;
      return days <= 30;
    }).length;
    const churnRate = nonOwn.length > 0 ? (recentlyCancelled / nonOwn.length) * 100 : 0;

    const supportList = support ?? [];
    const openTickets = supportList.filter(r => r.status !== 'closed' && r.status !== 'resolved').length;

    setTenants(enriched);
    setMetrics({
      mrr,
      arr: mrr * 12,
      total_tenants:      tenantList.length,
      active_tenants:     tenantList.filter(t => t.subscription_status === 'active').length,
      trial_tenants:      tenantList.filter(t => t.subscription_status === 'trial').length,
      trial_conversions:  conversions,
      churn_rate:         churnRate,
      failed_payments:    failedPayments,
      open_support_tickets: openTickets,
      total_users:        userList.length,
    });
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { load(); }, []);

  const fmt = (n: number, currency = false) =>
    currency ? `$${n.toLocaleString()}` : n.toLocaleString();

  return (
    <div className="space-y-5" style={{ background: '#0c0c0c' }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Platform Overview</h1>
          <p className="text-sm mt-1" style={{ color: '#888888' }}>SaaS metrics and company activity across Cargolio</p>
        </div>
        <button
          onClick={() => { setRefreshing(true); load(); }}
          disabled={refreshing}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-white transition-all sa-btn-glow-blue disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%)' }}
        >
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* Metrics grid — 5 cols on desktop, matches admin KPI card style */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        <MetricCard
          label="MRR" value={loading ? '…' : fmt(metrics?.mrr ?? 0, true)}
          icon={DollarSign} iconBg="bg-emerald-500/15" iconColor="text-emerald-400"
          accentColor="border-emerald-500/45" valueColor="text-emerald-400"
        />
        <MetricCard
          label="ARR" value={loading ? '…' : fmt(metrics?.arr ?? 0, true)}
          icon={BarChart2} iconBg="bg-blue-500/15" iconColor="text-blue-400"
          accentColor="border-blue-500/40"
        />
        <MetricCard
          label="Trial Conversions" value={loading ? '…' : fmt(metrics?.trial_conversions ?? 0)}
          icon={TrendingUp} iconBg="bg-sky-500/15" iconColor="text-sky-400"
          accentColor="border-sky-500/45" trend="18%" trendUp
        />
        <MetricCard
          label="Churn Rate" value={loading ? '…' : `${(metrics?.churn_rate ?? 0).toFixed(1)}%`}
          icon={TrendingDown} iconBg="bg-rose-500/15" iconColor="text-rose-400"
          accentColor="border-rose-500/45" valueColor="text-rose-400"
          trend={`${(metrics?.churn_rate ?? 0).toFixed(1)}%`} trendUp={false}
        />
        <MetricCard
          label="Active Companies" value={loading ? '…' : fmt(metrics?.active_tenants ?? 0)}
          icon={Building2} iconBg="bg-emerald-500/15" iconColor="text-emerald-400"
          accentColor="border-emerald-500/45" valueColor="text-emerald-400"
        />
        <MetricCard
          label="Trial Accounts" value={loading ? '…' : fmt(metrics?.trial_tenants ?? 0)}
          icon={Clock} iconBg="bg-amber-500/15" iconColor="text-amber-400"
          accentColor="border-amber-500/50" valueColor="text-amber-400"
        />
        <MetricCard
          label="Failed Payments" value={loading ? '…' : fmt(metrics?.failed_payments ?? 0)}
          icon={AlertTriangle} iconBg="bg-red-500/15" iconColor="text-red-400"
          accentColor="border-red-500/50" valueColor="text-red-400"
        />
        <MetricCard
          label="Open Tickets" value={loading ? '…' : fmt(metrics?.open_support_tickets ?? 0)}
          icon={Headphones} iconBg="bg-sky-500/15" iconColor="text-sky-400"
          accentColor="border-sky-500/45"
        />
        <MetricCard
          label="Total Companies" value={loading ? '…' : fmt(metrics?.total_tenants ?? 0)}
          icon={Activity} iconBg="bg-violet-500/15" iconColor="text-violet-400"
          accentColor="border-violet-500/45" valueColor="text-violet-400"
        />
        <MetricCard
          label="Total Users" value={loading ? '…' : fmt(metrics?.total_users ?? 0)}
          icon={Users} iconBg="bg-slate-500/15" iconColor="text-slate-400"
          accentColor="border-slate-600/60"
        />
      </div>

      {/* Recent Companies table — full width */}
      <div className="rounded-xl overflow-hidden sa-card border border-[#2a2a2a]">
        <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid #2a2a2a' }}>
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-400" /> Recent Companies
          </h2>
          <span className="text-xs" style={{ color: '#888888' }}>{tenants.length} companies</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="text-xs uppercase tracking-wider" style={{ borderBottom: '1px solid #2a2a2a', color: '#888888' }}>
                <th className="px-5 py-3 font-medium">Company</th>
                <th className="px-5 py-3 font-medium">Plan</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">MRR</th>
                <th className="px-5 py-3 font-medium">Users</th>
                <th className="px-5 py-3 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-xs" style={{ color: '#888888' }}>Loading…</td></tr>
              )}
              {!loading && tenants.map(t => (
                <tr key={t.id} className="transition-colors" style={{ borderBottom: '1px solid #2a2a2a' }}
                    onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.background = '#1e1e1e'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.background = ''; }}
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 sa-icon-glow-blue"
                           style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #7c3aed 100%)', color: '#fff' }}>
                        {t.name[0]}
                      </div>
                      <div className="min-w-0">
                        <span className="font-medium text-white block truncate max-w-[160px]">{t.name}</span>
                        <span className="text-[10px] font-mono" style={{ color: '#888888' }}>{t.slug}</span>
                      </div>
                      {t.is_own_tenant && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase shrink-0 text-white"
                              style={{ background: '#7c3aed' }}>Own</span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {t.plan_name ? (
                      <span className={cn('text-xs font-medium capitalize', TIER_COLORS[t.subscription_tier] ?? TIER_COLORS.starter)}>
                        {t.plan_name}
                      </span>
                    ) : (
                      <span className="text-xs" style={{ color: '#666666' }}>—</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <span className={cn('w-2 h-2 rounded-full', STATUS_DOT[t.subscription_status] ?? 'bg-gray-500')} />
                      <span className="text-xs text-white/70 capitalize">{t.subscription_status}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-white/60 text-xs font-mono">
                    {t.subscription_status === 'active' && t.plan_price ? `${t.plan_price}/mo` : <span style={{ color: '#666666' }}>—</span>}
                  </td>
                  <td className="px-5 py-3 text-white/60">{t.user_count ?? 0}</td>
                  <td className="px-5 py-3 text-xs" style={{ color: '#888888' }}>
                    {new Date(t.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
              {!loading && tenants.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-xs" style={{ color: '#888888' }}>No companies yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
