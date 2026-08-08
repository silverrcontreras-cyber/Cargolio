import { useEffect, useState } from 'react';
import { ScrollText, RefreshCw, Search, X, ListFilter as Filter } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

type LogSource = 'billing' | 'admin';

interface BillingEvent {
  id: string;
  source: 'billing';
  event_type: string;
  description: string | null;
  amount: number | null;
  created_at: string;
  tenant_name: string | null;
  tenant_slug: string | null;
  plan_name: string | null;
}

interface AdminAction {
  id: string;
  source: 'admin';
  event_type: string;
  description: string | null;
  amount: null;
  created_at: string;
  tenant_name: string | null;
  tenant_slug: string | null;
  plan_name: null;
  actor_email: string | null;
  actor_name: string | null;
  ip_address: string | null;
  notes: string | null;
  target_name: string | null;
}

type LogEntry = BillingEvent | AdminAction;

const EVENT_BADGE: Record<string, string> = {
  trial_started:          'bg-blue-500/10 text-blue-300',
  trial_extended:         'bg-sky-500/10 text-sky-300',
  trial_expired:          'bg-red-500/10 text-red-400',
  trial_restarted:        'bg-blue-500/10 text-blue-300',
  trial_enabled:          'bg-emerald-500/10 text-emerald-400',
  trial_ended:            'bg-red-500/10 text-red-400',
  lifetime_granted:       'bg-amber-500/10 text-amber-400',
  lifetime_removed:       'bg-amber-500/10 text-amber-400',
  subscription_activated: 'bg-emerald-500/10 text-emerald-400',
  subscription_renewed:   'bg-emerald-500/10 text-emerald-400',
  subscription_cancelled: 'bg-red-500/10 text-red-400',
  subscription_paused:    'bg-orange-500/10 text-orange-400',
  payment_succeeded:      'bg-emerald-500/10 text-emerald-400',
  payment_failed:         'bg-red-500/10 text-red-400',
  payment_past_due:       'bg-orange-500/10 text-orange-400',
  upgrade:                'bg-blue-500/10 text-blue-300',
  downgrade:              'bg-amber-500/10 text-amber-400',
  suspended:              'bg-orange-500/10 text-orange-400',
  reactivated:            'bg-emerald-500/10 text-emerald-400',
  refunded:               'bg-sky-500/10 text-sky-300',
  status_updated:         'bg-white/8 text-white/50',
  company_suspended:         'bg-amber-500/10 text-amber-300',
  company_activated:         'bg-emerald-500/10 text-emerald-400',
  company_archived:          'bg-white/8 text-white/50',
  company_restored:          'bg-blue-500/10 text-blue-300',
  company_deleted:           'bg-red-500/10 text-red-400',
  company_permanently_deleted: 'bg-red-500/15 text-red-400',
  company_settings_changed:  'bg-sky-500/10 text-sky-300',
  platform_settings_changed: 'bg-violet-500/10 text-violet-300',
  user_accessed_by_super_admin: 'bg-white/8 text-white/50',
  // admin actions
  tenant_created:         'bg-blue-500/10 text-blue-300',
  tenant_deleted:         'bg-red-500/10 text-red-400',
  plan_changed:           'bg-sky-500/10 text-sky-300',
  user_suspended:         'bg-orange-500/10 text-orange-400',
  user_reactivated:       'bg-emerald-500/10 text-emerald-400',
  message_sent:           'bg-white/8 text-white/50',
};

function fmt(d: string) {
  return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function SuperAdminAuditLogs() {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | LogSource>('all');

  async function load() {
    const [{ data: billingData }, { data: adminData }] = await Promise.all([
      supabase
        .from('billing_events')
        .select('id, event_type, description, amount, created_at, tenant:tenants(name, slug), plan:subscription_plans(name)')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('super_admin_actions')
        .select('id, action, details, created_at, actor_email, actor_name, target_name, target_type, tenant_id, tenant_name, ip_address, notes')
        .order('created_at', { ascending: false })
        .limit(200),
    ]);

    const billing: BillingEvent[] = (billingData ?? []).map(r => ({
      id: r.id,
      source: 'billing' as const,
      event_type: r.event_type,
      description: r.description,
      amount: r.amount,
      created_at: r.created_at,
      tenant_name: Array.isArray(r.tenant) ? (r.tenant[0]?.name ?? null) : (r.tenant as { name: string; slug: string } | null)?.name ?? null,
      tenant_slug: Array.isArray(r.tenant) ? (r.tenant[0]?.slug ?? null) : (r.tenant as { name: string; slug: string } | null)?.slug ?? null,
      plan_name:   Array.isArray(r.plan)   ? (r.plan[0]?.name   ?? null) : (r.plan as { name: string } | null)?.name ?? null,
    }));

    const admin: AdminAction[] = (adminData ?? []).map(r => ({
      id: r.id,
      source: 'admin' as const,
      event_type: r.action,
      description: r.notes ?? r.target_name ?? (typeof r.details === 'object' && r.details !== null ? JSON.stringify(r.details) : null),
      amount: null,
      created_at: r.created_at,
      tenant_name: r.tenant_name ?? null,
      tenant_slug: null,
      plan_name: null,
      actor_email: r.actor_email,
      actor_name: r.actor_name ?? null,
      ip_address: r.ip_address ?? null,
      notes: r.notes ?? null,
      target_name: r.target_name ?? null,
    }));

    // Merge and sort by created_at desc
    const merged = [...billing, ...admin].sort((a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    setEntries(merged);
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { load(); }, []);

  const filtered = entries.filter(e => {
    const q = search.toLowerCase();
    const matchS = sourceFilter === 'all' || e.source === sourceFilter;
    const matchQ = !q ||
      (e.tenant_name ?? '').toLowerCase().includes(q) ||
      e.event_type.includes(q) ||
      (e.description ?? '').toLowerCase().includes(q) ||
      (e.source === 'admin' && ((e as AdminAction).actor_email ?? '').toLowerCase().includes(q));
    return matchS && matchQ;
  });

  const billingCount = entries.filter(e => e.source === 'billing').length;
  const adminCount   = entries.filter(e => e.source === 'admin').length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Audit Logs</h1>
          <p className="text-white/40 text-sm mt-1">Platform-wide billing events and super admin actions</p>
        </div>
        <button onClick={() => { setRefreshing(true); load(); }} disabled={refreshing}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors disabled:opacity-50">
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
        </button>
      </div>

      {/* Source filter + search */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-[#161616] border border-[#2a2a2a] rounded-xl">
          {([
            { key: 'all',     label: `All (${entries.length})` },
            { key: 'billing', label: `Billing (${billingCount})` },
            { key: 'admin',   label: `Admin Actions (${adminCount})` },
          ] as { key: 'all' | LogSource; label: string }[]).map(opt => (
            <button
              key={opt.key}
              onClick={() => setSourceFilter(opt.key)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all',
                sourceFilter === opt.key ? 'bg-white/10 text-white' : 'text-white/30 hover:text-white/60'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 max-w-sm ml-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search company, event, actor…"
            className="w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 pl-9 pr-9 text-sm text-white placeholder-dark-500 outline-none focus:border-[#253040] transition-all" />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#2a2a2a] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-white/30" /> Events
          </h2>
          <span className="text-xs text-white/30">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-white/20 text-sm">
            <span className="w-4 h-4 border-2 border-white/20 border-t-white/50 rounded-full animate-spin" /> Loading…
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-white/20 text-sm">
            <ScrollText className="w-8 h-8 mx-auto mb-3 opacity-30" />
            {search ? 'No events match your search.' : 'No audit events yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#2a2a2a] max-h-[700px] overflow-y-auto">
            {filtered.map(e => (
              <div key={`${e.source}-${e.id}`} className="flex items-start gap-3 px-5 py-3 hover:bg-[#141c28] transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    {/* Source badge */}
                    <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide border',
                      e.source === 'billing'
                        ? 'bg-emerald-500/8 text-emerald-400/70 border-emerald-500/15'
                        : 'bg-blue-500/8 text-blue-400/70 border-blue-500/15'
                    )}>
                      {e.source === 'billing' ? 'Billing' : 'Admin'}
                    </span>
                    {/* Event type */}
                    <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full capitalize', EVENT_BADGE[e.event_type] ?? 'bg-white/8 text-white/40')}>
                      {e.event_type.replace(/_/g, ' ')}
                    </span>
                    {/* Tenant name */}
                    {e.tenant_name && (
                      <span className="text-xs font-semibold text-white">{e.tenant_name}</span>
                    )}
                    {/* Admin actor */}
                    {e.source === 'admin' && (
                      <span className="text-[10px] text-white/30">
                        by {(e as AdminAction).actor_name ?? (e as AdminAction).actor_email ?? 'Unknown'}
                        {(e as AdminAction).ip_address && ` • ${(e as AdminAction).ip_address}`}
                      </span>
                    )}
                    {e.plan_name && (
                      <span className="text-[10px] text-white/30">{e.plan_name}</span>
                    )}
                  </div>
                  {e.description && (
                    <p className="text-xs text-white/40 mt-0.5">{e.description}</p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  {e.amount != null && e.amount > 0 && (
                    <p className="text-xs font-bold text-emerald-400">${e.amount.toLocaleString()}</p>
                  )}
                  <p className="text-[10px] text-white/25">{fmt(e.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
