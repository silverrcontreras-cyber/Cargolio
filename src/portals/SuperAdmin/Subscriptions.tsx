import { useEffect, useState } from 'react';
import { Search, RefreshCw, ChevronDown, CircleCheck as CheckCircle2, Clock, TriangleAlert as AlertTriangle, Circle as XCircle, Ban, CreditCard, Play, CirclePause as PauseCircle, X, ArrowUpRight, ArrowDownRight, Plus } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';

type SubStatus = 'trial' | 'active' | 'expired' | 'suspended' | 'past_due' | 'cancelled';

interface Plan {
  id: string;
  name: string;
  price_monthly: number;
}

interface Tenant {
  id: string;
  name: string;
  slug: string;
  subscription_status: SubStatus;
  plan_id: string | null;
  trial_starts_at: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  billing_email: string | null;
  cancelled_at?: string | null;
  plan: Plan | null;
  admin_name: string | null;
  admin_email: string | null;
}

interface BillingEvent {
  id: string;
  event_type: string;
  description: string | null;
  amount: number | null;
  created_at: string;
  plan: Plan | null;
}

const STATUS_META: Record<SubStatus, { label: string; icon: React.ElementType; badge: string }> = {
  trial:     { label: 'Trial',     icon: Clock,         badge: 'bg-blue-500/10 text-blue-300 border-blue-500/20' },
  active:    { label: 'Active',    icon: CheckCircle2,  badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  expired:   { label: 'Expired',   icon: XCircle,       badge: 'bg-red-500/10 text-red-400 border-red-500/20' },
  suspended: { label: 'Suspended', icon: Ban,           badge: 'bg-orange-500/10 text-orange-400 border-orange-500/20' },
  past_due:  { label: 'Past Due',  icon: AlertTriangle, badge: 'bg-amber-500/10 text-amber-300 border-amber-500/20' },
  cancelled: { label: 'Cancelled', icon: XCircle,       badge: 'bg-white/5 text-white/30 border-white/10' },
};

function StatusBadge({ status }: { status: SubStatus }) {
  const m = STATUS_META[status] ?? STATUS_META.cancelled;
  const Icon = m.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border', m.badge)}>
      <Icon className="w-3 h-3" /> {m.label}
    </span>
  );
}

function fmt(dateStr: string | null) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function TenantRow({ tenant, plans, onUpdate }: {
  tenant: Tenant;
  plans: Plan[];
  onUpdate: (id: string, patch: Partial<Tenant>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [events, setEvents] = useState<BillingEvent[]>([]);
  const [evLoading, setEvLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editStatus, setEditStatus] = useState<SubStatus>(tenant.subscription_status);
  const [editPlan, setEditPlan] = useState<string>(tenant.plan_id ?? '');
  const [saved, setSaved] = useState(false);

  async function loadEvents() {
    if (events.length > 0) return;
    setEvLoading(true);
    const { data } = await supabase
      .from('billing_events')
      .select('*, plan:subscription_plans(name, price_monthly)')
      .eq('tenant_id', tenant.id)
      .order('created_at', { ascending: false })
      .limit(20);
    setEvents((data ?? []) as BillingEvent[]);
    setEvLoading(false);
  }

  function handleToggle() {
    setExpanded(v => !v);
    if (!expanded) loadEvents();
  }

  async function handleSave() {
    setSaving(true);
    const patch: Record<string, unknown> = { subscription_status: editStatus };
    if (editPlan) patch.plan_id = editPlan;
    const { error } = await supabase.from('tenants').update(patch).eq('id', tenant.id);
    if (!error) {
      const planObj = plans.find(p => p.id === editPlan) ?? null;
      onUpdate(tenant.id, {
        subscription_status: editStatus,
        plan_id: editPlan || null,
        plan: planObj,
      });
      // Log billing event
      await supabase.from('billing_events').insert({
        tenant_id: tenant.id,
        event_type: 'status_updated',
        plan_id: editPlan || null,
        description: `Status changed to ${editStatus}${editPlan ? `, plan set to ${planObj?.name}` : ''}`,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      setEvents([]);
    }
    setSaving(false);
  }

  const sel = 'bg-[#161616] border border-[#2a2a2a] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand-500/40 transition-all';

  return (
    <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
      {/* Summary */}
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          <div className="min-w-0">
            <p className="font-semibold text-white truncate">{tenant.name}</p>
            <p className="text-xs text-white/30 truncate">{tenant.slug}</p>
            {tenant.admin_name || tenant.admin_email ? (
              <div className="mt-1.5 min-w-0">
                {tenant.admin_name && (
                  <p className="text-[11px] text-white/55 truncate">{tenant.admin_name}</p>
                )}
                {tenant.admin_email && (
                  <p className="text-[11px] text-white/35 font-mono truncate">{tenant.admin_email}</p>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-[10px] italic text-white/20">No Primary Admin Assigned</p>
            )}
          </div>
          <div className="flex items-center">
            <StatusBadge status={tenant.subscription_status} />
          </div>
          <div className="text-white/50 text-xs">
            <p>{tenant.plan?.name ?? '—'}</p>
            {tenant.plan && <p className="text-white/30">${tenant.plan.price_monthly}/mo</p>}
          </div>
          <div className="text-white/40 text-xs">
            {tenant.subscription_status === 'trial'
              ? <p>Trial ends {fmt(tenant.trial_ends_at)}</p>
              : <p>Period ends {fmt(tenant.current_period_end)}</p>}
            {tenant.billing_email && <p className="truncate">{tenant.billing_email}</p>}
          </div>
        </div>
        <button
          onClick={handleToggle}
          className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/5 transition-colors"
        >
          <ChevronDown className={cn('w-4 h-4 transition-transform', expanded && 'rotate-180')} />
        </button>
      </div>

      {/* Expanded */}
      {expanded && (
        <div className="border-t border-[#2a2a2a] bg-[#161616] px-4 py-4 space-y-5">

          {/* Quick action buttons */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40 mb-3">Quick Actions</p>
            <div className="flex flex-wrap gap-2">
              {/* Upgrade */}
              <button
                onClick={() => { setEditStatus('active'); if (plans.length > 0) setEditPlan(plans[plans.length - 1].id); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-semibold transition-colors border border-emerald-500/20"
              >
                <ArrowUpRight className="w-3 h-3" /> Upgrade
              </button>
              {/* Downgrade */}
              <button
                onClick={() => { setEditStatus('active'); if (plans.length > 0) setEditPlan(plans[0].id); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-xs font-semibold transition-colors border border-amber-500/20"
              >
                <ArrowDownRight className="w-3 h-3" /> Downgrade
              </button>
              {/* Pause */}
              {tenant.subscription_status !== 'suspended' && (
                <button
                  onClick={async () => {
                    setSaving(true);
                    await supabase.from('tenants').update({ subscription_status: 'suspended' }).eq('id', tenant.id);
                    await supabase.from('billing_events').insert({ tenant_id: tenant.id, event_type: 'suspended', description: 'Subscription paused by super admin' });
                    onUpdate(tenant.id, { subscription_status: 'suspended' as SubStatus });
                    setSaved(true); setTimeout(() => setSaved(false), 2000);
                    setSaving(false);
                  }}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 text-xs font-semibold transition-colors border border-orange-500/20 disabled:opacity-50"
                >
                  <PauseCircle className="w-3 h-3" /> Pause
                </button>
              )}
              {/* Resume */}
              {tenant.subscription_status === 'suspended' && (
                <button
                  onClick={async () => {
                    setSaving(true);
                    await supabase.from('tenants').update({ subscription_status: 'active' }).eq('id', tenant.id);
                    await supabase.from('billing_events').insert({ tenant_id: tenant.id, event_type: 'reactivated', description: 'Subscription resumed by super admin' });
                    onUpdate(tenant.id, { subscription_status: 'active' as SubStatus });
                    setSaved(true); setTimeout(() => setSaved(false), 2000);
                    setSaving(false);
                  }}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-semibold transition-colors border border-emerald-500/20 disabled:opacity-50"
                >
                  <Play className="w-3 h-3" /> Resume
                </button>
              )}
              {/* Cancel */}
              {tenant.subscription_status !== 'cancelled' && (
                <button
                  onClick={async () => {
                    if (!confirm(`Cancel subscription for ${tenant.name}? This will mark them as cancelled.`)) return;
                    setSaving(true);
                    await supabase.from('tenants').update({ subscription_status: 'cancelled', cancelled_at: new Date().toISOString() } as Record<string, unknown>).eq('id', tenant.id);
                    await supabase.from('billing_events').insert({ tenant_id: tenant.id, event_type: 'subscription_cancelled', description: 'Subscription cancelled by super admin' });
                    onUpdate(tenant.id, { subscription_status: 'cancelled' as SubStatus });
                    setSaved(true); setTimeout(() => setSaved(false), 2000);
                    setSaving(false);
                  }}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold transition-colors border border-red-500/20 disabled:opacity-50"
                >
                  <X className="w-3 h-3" /> Cancel
                </button>
              )}
              {/* Extend Trial */}
              <button
                onClick={async () => {
                  const base = tenant.trial_ends_at && new Date(tenant.trial_ends_at) > new Date()
                    ? new Date(tenant.trial_ends_at)
                    : new Date();
                  const newEnd = new Date(base.getTime() + 14 * 86_400_000).toISOString();
                  setSaving(true);
                  await supabase.from('tenants').update({ trial_ends_at: newEnd, subscription_status: 'trial' }).eq('id', tenant.id);
                  await supabase.from('billing_events').insert({ tenant_id: tenant.id, event_type: 'trial_extended', description: `Trial extended +14 days by super admin` });
                  onUpdate(tenant.id, { subscription_status: 'trial' as SubStatus, trial_ends_at: newEnd });
                  setSaved(true); setTimeout(() => setSaved(false), 2000);
                  setSaving(false);
                }}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 text-xs font-semibold transition-colors border border-blue-500/20 disabled:opacity-50"
              >
                <Plus className="w-3 h-3" /> Extend Trial (+14d)
              </button>
            </div>
          </div>

          {/* Manual controls */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40 mb-3">Manual Override</p>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="text-[10px] text-white/30 block mb-1">Status</label>
                <select value={editStatus} onChange={e => setEditStatus(e.target.value as SubStatus)} className={sel}>
                  {(Object.keys(STATUS_META) as SubStatus[]).map(s => (
                    <option key={s} value={s}>{STATUS_META[s].label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-white/30 block mb-1">Plan</label>
                <select value={editPlan} onChange={e => setEditPlan(e.target.value)} className={sel}>
                  <option value="">— No plan —</option>
                  {plans.map(p => (
                    <option key={p.id} value={p.id}>{p.name} (${p.price_monthly}/mo)</option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                {saving
                  ? <span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                  : <CreditCard className="w-3 h-3" />}
                Save
              </button>
              {saved && <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Saved</span>}
            </div>
          </div>

          {/* Billing events */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40 mb-3">Billing History</p>
            {evLoading ? (
              <div className="flex items-center gap-2 text-white/20 text-xs py-2">
                <span className="w-3 h-3 border border-white/20 border-t-white/50 rounded-full animate-spin" /> Loading…
              </div>
            ) : events.length === 0 ? (
              <p className="text-xs text-white/20 py-2">No billing events yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin">
                {events.map(ev => (
                  <div key={ev.id} className="flex items-start gap-3 px-3 py-2 rounded-lg bg-[#161616] text-xs">
                    <span className="text-white/30 shrink-0 mt-0.5 tabular-nums">{fmt(ev.created_at)}</span>
                    <span className="flex-1 text-white/60">
                      <span className="text-white/80 font-medium capitalize">{ev.event_type.replace(/_/g, ' ')}</span>
                      {ev.description && ` — ${ev.description}`}
                    </span>
                    {ev.amount != null && (
                      <span className="text-emerald-400 font-semibold shrink-0">${ev.amount}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SuperAdminSubscriptions() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<SubStatus | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    const [{ data: t }, { data: p }] = await Promise.all([
      supabase
        .from('tenants')
        .select('id, name, slug, subscription_status, plan_id, trial_starts_at, trial_ends_at, current_period_end, billing_email, email, invited_admin_email, plan:subscription_plans(id, name, price_monthly)')
        .order('name'),
      supabase
        .from('subscription_plans')
        .select('id, name, price_monthly')
        .eq('is_active', true)
        .order('position'),
    ]);

    const tenantRows = (t ?? []) as Array<Record<string, unknown> & { id: string; invited_admin_email: string | null; email: string | null; plan: Plan | Plan[] | null }>;
    const tenantIds = tenantRows.map(r => r.id);

    // Batch-fetch primary admin profiles for all tenants in a single query
    let adminMap: Record<string, { name: string; email: string }> = {};
    if (tenantIds.length > 0) {
      const { data: admins } = await supabase
        .from('user_profiles')
        .select('tenant_id, first_name, last_name, email')
        .eq('role', 'admin')
        .in('tenant_id', tenantIds)
        .order('created_at', { ascending: true });
      for (const a of (admins ?? [])) {
        if (!adminMap[a.tenant_id]) {
          const n = [a.first_name, a.last_name].filter(Boolean).join(' ').trim();
          adminMap[a.tenant_id] = { name: n, email: a.email ?? '' };
        }
      }
    }

    setTenants(tenantRows.map(row => {
      const a = adminMap[row.id];
      let adminName: string | null = a?.name || null;
      let adminEmail: string | null = a?.email || row.invited_admin_email || row.email || null;
      return {
        ...row,
        plan: Array.isArray(row.plan) ? (row.plan[0] ?? null) : row.plan,
        admin_name: adminName,
        admin_email: adminEmail,
      } as unknown as Tenant;
    }));
    setPlans((p ?? []) as Plan[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function updateTenant(id: string, patch: Partial<Tenant>) {
    setTenants(ts => ts.map(t => t.id === id ? { ...t, ...patch } : t));
  }

  const filtered = tenants.filter(t => {
    const matchSearch = !search || t.name.toLowerCase().includes(search.toLowerCase()) || t.slug.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'all' || t.subscription_status === filterStatus;
    return matchSearch && matchStatus;
  });

  const counts = tenants.reduce<Record<string, number>>((acc, t) => {
    acc[t.subscription_status] = (acc[t.subscription_status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Subscriptions</h1>
          <p className="text-white/40 text-sm mt-1">Manage company subscription status and billing history</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/8 text-white/60 hover:text-white text-sm transition-colors disabled:opacity-50"
        >
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* MRR / ARR metrics */}
      {!loading && (() => {
        const activeTenants = tenants.filter(t => t.subscription_status === 'active' && t.plan);
        const mrr = activeTenants.reduce((s, t) => s + (t.plan?.price_monthly ?? 0), 0);
        const arr = mrr * 12;
        const trialCount = counts.trial ?? 0;
        const expiringCount = tenants.filter(t => {
          if (!t.trial_ends_at) return false;
          const days = (new Date(t.trial_ends_at).getTime() - Date.now()) / 86400000;
          return days >= 0 && days <= 7;
        }).length;
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'MRR',              value: `$${mrr.toLocaleString()}`,   sub: 'Monthly recurring',     color: 'text-emerald-400', border: 'border-emerald-500/20' },
              { label: 'ARR',              value: `$${arr.toLocaleString()}`,   sub: 'Annual recurring',      color: 'text-blue-400',    border: 'border-blue-500/20' },
              { label: 'Active Trials',    value: trialCount,                   sub: 'On free trial',         color: 'text-amber-400',   border: 'border-amber-500/20' },
              { label: 'Expiring Soon',    value: expiringCount,                sub: 'Trial ends in ≤7 days', color: 'text-red-400',     border: 'border-red-500/20' },
            ].map(m => (
              <div key={m.label} className={`bg-[#161616] border ${m.border} rounded-xl p-4`}>
                <p className={`text-2xl font-bold ${m.color}`}>{m.value}</p>
                <p className="text-xs font-semibold text-white/60 mt-1">{m.label}</p>
                <p className="text-[10px] text-white/25 mt-0.5">{m.sub}</p>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Status filter pills */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {(Object.keys(STATUS_META) as SubStatus[]).map(s => {
          const m = STATUS_META[s];
          return (
            <button
              key={s}
              onClick={() => setFilterStatus(prev => prev === s ? 'all' : s)}
              className={cn(
                'flex flex-col items-center p-2.5 rounded-xl border text-center transition-all',
                filterStatus === s ? m.badge : 'bg-white/3 border-white/8 text-white/40 hover:border-white/15'
              )}
            >
              <span className="text-lg font-bold">{counts[s] ?? 0}</span>
              <span className="text-[10px] font-medium">{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="flex items-center gap-2 bg-[#161616] border border-[#2a2a2a] rounded-xl px-3 py-2">
        <Search className="w-4 h-4 text-white/30 shrink-0" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search companies…"
          className="flex-1 bg-transparent text-sm text-white outline-none placeholder-white/25"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="text-center py-16 text-white/20 text-sm">Loading subscriptions…</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-white/20 text-sm">No companies match your filters.</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(t => (
            <TenantRow key={t.id} tenant={t} plans={plans} onUpdate={updateTenant} />
          ))}
        </div>
      )}
    </div>
  );
}
