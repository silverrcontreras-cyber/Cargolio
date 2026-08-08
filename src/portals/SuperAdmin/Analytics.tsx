import { useEffect, useState } from 'react';
import { Building2, Users, TrendingUp, DollarSign, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar,
} from 'recharts';

interface MonthPoint { month: string; tenants: number; users: number }

export default function SuperAdminAnalytics() {
  const [tenants, setTenants] = useState<{ subscription_status: string; subscription_tier: string; plan?: { price_monthly: number } | null; created_at: string }[]>([]);
  const [userCount, setUserCount] = useState(0);
  const [growth, setGrowth] = useState<MonthPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    const [{ data: t }, { count: uc }] = await Promise.all([
      supabase.from('tenants').select('subscription_status, subscription_tier, created_at, plan:subscription_plans(price_monthly)'),
      supabase.from('user_profiles').select('*', { count: 'exact', head: true }),
    ]);
    setTenants((t ?? []).map(r => ({ ...r, plan: Array.isArray(r.plan) ? (r.plan[0] ?? null) : r.plan })) as unknown as typeof tenants);
    setUserCount(uc ?? 0);

    // Build last-6-months growth
    const pts: MonthPoint[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const label = d.toLocaleString('en-US', { month: 'short' });
      const cutoff = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString();
      const tCount = (t ?? []).filter(x => x.created_at <= cutoff).length;
      pts.push({ month: label, tenants: tCount, users: 0 });
    }
    setGrowth(pts);
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { load(); }, []);

  if (loading) return <div className="flex items-center gap-2 text-white/30 text-sm py-10"><span className="w-4 h-4 border-2 border-white/20 border-t-white/50 rounded-full animate-spin" /> Loading…</div>;

  const active = tenants.filter(t => t.subscription_status === 'active');
  const trial  = tenants.filter(t => t.subscription_status === 'trial');
  const mrr    = active.reduce((s, t) => s + ((t.plan as { price_monthly?: number } | null)?.price_monthly ?? 0), 0);

  const tierDist = tenants.reduce<Record<string, number>>((acc, t) => {
    const k = t.subscription_tier || 'trial';
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
  const tierData = Object.entries(tierDist).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Platform Analytics</h1>
          <p className="text-white/40 text-sm mt-1">Platform-wide growth and subscription metrics</p>
        </div>
        <button onClick={() => { setRefreshing(true); load(); }} disabled={refreshing}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors disabled:opacity-50">
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
        </button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Companies', value: tenants.length,     icon: Building2,   color: 'text-blue-400',    bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
          { label: 'Active Paying',   value: active.length,      icon: TrendingUp,  color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
          { label: 'On Free Trial',   value: trial.length,       icon: Users,       color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/20' },
          { label: 'MRR',             value: `$${mrr.toLocaleString()}`, icon: DollarSign,  color: 'text-[#d4a017]',  bg: 'bg-yellow-500/10',  border: 'border-yellow-500/20' },
        ].map(c => (
          <div key={c.label} className={cn('bg-[#161616] border rounded-xl p-4', c.border)}>
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center mb-3', c.bg)}>
              <c.icon className={cn('w-5 h-5', c.color)} />
            </div>
            <p className={cn('text-2xl font-bold', c.color)}>{c.value}</p>
            <p className="text-xs text-white/40 mt-1">{c.label}</p>
          </div>
        ))}
      </div>

      {/* Growth chart */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Company Growth — Last 6 Months</h2>
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={growth} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="tGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%"   stopColor="#ef4444" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, fontSize: 12 }} labelStyle={{ color: 'rgba(255,255,255,0.5)' }} itemStyle={{ color: '#ef4444' }} />
              <Area type="monotone" dataKey="tenants" name="Companies" stroke="#ef4444" strokeWidth={2} fill="url(#tGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tier distribution */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Subscription Tier Distribution</h2>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={tierData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'rgba(255,255,255,0.25)', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, fontSize: 12 }} labelStyle={{ color: 'rgba(255,255,255,0.5)' }} itemStyle={{ color: '#3b82f6' }} />
              <Bar dataKey="value" name="Companies" fill="#3b82f6" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Stats table */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#2a2a2a]">
          <h2 className="text-sm font-semibold text-white">Quick Stats</h2>
        </div>
        <div className="divide-y divide-[#2a2a2a]">
          {[
            ['Total Companies',     tenants.length],
            ['Active Subscribers',  active.length],
            ['Free Trials',         trial.length],
            ['Total Users',         userCount],
            ['MRR',                 `$${mrr.toLocaleString()}`],
            ['ARR',                 `$${(mrr * 12).toLocaleString()}`],
            ['Trial Conversion',    tenants.length > 0 ? `${Math.round((active.length / tenants.length) * 100)}%` : '0%'],
          ].map(([label, value]) => (
            <div key={String(label)} className="flex items-center justify-between px-5 py-3 text-sm">
              <span className="text-white/40">{label}</span>
              <span className="text-white font-semibold">{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
