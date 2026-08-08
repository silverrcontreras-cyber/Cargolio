import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Building2, X, ChevronDown, ChevronUp, RefreshCw, Plus, Check, MoveVertical as MoreVertical, FolderOpen, Ban, Archive, RotateCcw, Trash2, CreditCard as Edit, ShieldAlert, Mail, Send, Pencil } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import {
  type CompanyActionTarget, type ModalKind,
  SuspendModal, ActivateModal, ArchiveModal, RestoreModal, DeleteModal, PermanentDeleteModal, EditModal,
} from './CompanyActionModals';

interface Plan { id: string; name: string; price_monthly: number }

interface Tenant extends CompanyActionTarget {
  logo_url: string | null;
  primary_color: string;
  subscription_status: string;
  subscription_tier: string;
  plan_id: string | null;
  trial_starts_at: string | null;
  trial_ends_at: string | null;
  trial_lifetime_access: boolean;
  onboarding_completed: boolean;
  last_login_at: string | null;
  created_at: string;
  company_version: string | null;
  api_enabled: boolean;
  plan: Plan | null;
  email: string | null;
  invited_admin_email: string | null;
  invitation_sent_at: string | null;
  invitation_accepted_at: string | null;
}

interface TenantStats {
  dispatchers: number;
  drivers: number;
  vendors: number;
  customers: number;
  totalUsers: number;
  activeShipments: number;
  monthlyRevenue: number;
  lastActivity: string | null;
  health: 'healthy' | 'warning' | 'attention';
  adminName: string | null;
  adminEmail: string | null;
}

function fmt(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtRelative(d: string | null) {
  if (!d) return '—';
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return fmt(d);
}

function daysRemaining(end: string | null): number | null {
  if (!end) return null;
  const ms = new Date(end).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

const LIFECYCLE_META: Record<string, { label: string; dot: string; badge: string }> = {
  active:              { label: 'Active',     dot: '#10b981', badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  trial:               { label: 'Trial',      dot: '#3b82f6', badge: 'bg-blue-500/10 text-blue-300 border-blue-500/20' },
  pending_activation:  { label: 'Pending',    dot: '#a78bfa', badge: 'bg-violet-500/10 text-violet-300 border-violet-500/20' },
  suspended:           { label: 'Suspended',  dot: '#f59e0b', badge: 'bg-amber-500/10 text-amber-300 border-amber-500/20' },
  archived:            { label: 'Archived',   dot: '#6b7280', badge: 'bg-white/5 text-white/40 border-white/10' },
  deleted:             { label: 'Deleted',    dot: '#ef4444', badge: 'bg-red-500/10 text-red-400 border-red-500/20' },
};

function LifecycleBadge({ status }: { status: string }) {
  const m = LIFECYCLE_META[status] ?? LIFECYCLE_META.active;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wide', m.badge)}>
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: m.dot }} />
      {m.label}
    </span>
  );
}

function TrialBadge({ tenant }: { tenant: Tenant }) {
  if (tenant.trial_lifetime_access) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20">Lifetime</span>;
  if (tenant.subscription_status === 'active') return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Paid</span>;
  if (tenant.subscription_status === 'trial') {
    const days = daysRemaining(tenant.trial_ends_at);
    if (days === null) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-300 border border-blue-500/20">No expiry</span>;
    if (days === 0) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20">Expired</span>;
    return <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', days <= 3 ? 'bg-red-500/10 text-red-400 border-red-500/20' : days <= 7 ? 'bg-amber-500/10 text-amber-300 border-amber-500/20' : 'bg-blue-500/10 text-blue-300 border-blue-500/20')}>{days}d left</span>;
  }
  return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/5 text-white/30 border border-white/10">—</span>;
}

const HEALTH_META: Record<string, { label: string; dot: string; text: string }> = {
  healthy:   { label: 'Healthy',        dot: '#10b981', text: 'text-emerald-400' },
  warning:   { label: 'Warning',        dot: '#f59e0b', text: 'text-amber-400' },
  attention: { label: 'Needs Attention', dot: '#ef4444', text: 'text-red-400' },
};

function HealthBadge({ health }: { health: string }) {
  const m = HEALTH_META[health] ?? HEALTH_META.healthy;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[10px] font-semibold', m.text)}>
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: m.dot }} />
      {m.label}
    </span>
  );
}

type SortKey = 'name' | 'lifecycle_status' | 'created_at' | 'totalUsers' | 'activeShipments' | 'monthlyRevenue';
type ViewSection = 'default' | 'archived' | 'deleted';

const STATUS_FILTERS = [
  { key: 'all',       label: 'All' },
  { key: 'trial',     label: 'Trial' },
  { key: 'active',    label: 'Active' },
  { key: 'suspended', label: 'Suspended' },
];

const TRIAL_FILTERS = [
  { key: 'all',       label: 'All Trials' },
  { key: 'trial',     label: 'On Trial' },
  { key: 'lifetime',  label: 'Lifetime' },
  { key: 'paid',      label: 'Paid' },
  { key: 'expired',   label: 'Trial Expired' },
];

export default function SuperAdminTenants() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [platformSettings, setPlatformSettings] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPlan, setFilterPlan] = useState('all');
  const [filterTrial, setFilterTrial] = useState('all');
  const [filterActive, setFilterActive] = useState('all');
  const [viewSection, setViewSection] = useState<ViewSection>('default');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortAsc, setSortAsc] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [statsMap, setStatsMap] = useState<Record<string, TenantStats>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [actionMenu, setActionMenu] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [modalCompany, setModalCompany] = useState<Tenant | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pageSize = 25;
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);

  async function handleResendInvitation(t: Tenant) {
    setResending(true);
    setResendMsg(null);
    try {
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invite-company-admin`;
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ action: 'resend', tenant_id: t.id }),
      });
      const result = await res.json();
      if (!res.ok) {
        setResendMsg(result.error || 'Failed to resend invitation');
      } else {
        setResendMsg(`Invitation resent to ${result.email}`);
        await load();
      }
    } catch {
      setResendMsg('Failed to resend invitation');
    }
    setResending(false);
    setTimeout(() => setResendMsg(null), 5000);
  }

  async function load() {
    const [{ data: t }, { data: p }, { data: ps }] = await Promise.all([
      supabase.from('tenants')
        .select('*, plan:subscription_plans(id, name, price_monthly)')
        .order('created_at', { ascending: false }),
      supabase.from('subscription_plans').select('id, name, price_monthly').eq('is_active', true).order('position'),
      supabase.from('platform_settings').select('key, value').in('key', ['tenant_mgmt_allow_permanent_deletion', 'tenant_mgmt_require_name_confirmation', 'tenant_mgmt_auto_archive_suspended_days', 'tenant_mgmt_auto_purge_deleted_days']),
    ]);
    const tenantList = (t ?? []).map(row => ({
      ...row,
      trial_lifetime_access: row.trial_lifetime_access ?? false,
      last_login_at: row.last_login_at ?? null,
      lifecycle_status: row.lifecycle_status ?? 'active',
      is_test_company: row.is_test_company ?? false,
      company_version: row.company_version ?? '1.0.0',
      api_enabled: row.api_enabled ?? true,
      plan: Array.isArray(row.plan) ? (row.plan[0] ?? null) : row.plan,
    })) as Tenant[];
    setTenants(tenantList);
    setPlans((p ?? []) as Plan[]);
    const psMap: Record<string, string> = {};
    (ps ?? []).forEach(s => { psMap[s.key] = s.value; });
    setPlatformSettings(psMap);
    setLoading(false);
    setRefreshing(false);

    // Load stats in batches
    const newStats: Record<string, TenantStats> = {};
    await Promise.all(tenantList.slice(0, 50).map(async (tn) => {
      const [users, vendors, customers, activeShip, lastLogin, monthlyRev] = await Promise.all([
        supabase.from('user_profiles').select('role', { count: 'exact' }).eq('tenant_id', tn.id),
        supabase.from('vendor_profiles').select('id', { count: 'exact', head: true }).eq('tenant_id', tn.id),
        supabase.from('customers').select('id', { count: 'exact', head: true }).eq('tenant_id', tn.id),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tn.id).in('status', ['new', 'pending', 'scheduled', 'active', 'in_transit', 'out_for_delivery']),
        supabase.from('user_profiles').select('last_login_at').eq('tenant_id', tn.id).order('last_login_at', { ascending: false }).limit(1),
        supabase.from('delivery_orders').select('revenue').eq('tenant_id', tn.id).gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString()),
      ]);
      const roles = (users.data ?? []) as { role: string }[];
      const revData = (monthlyRev.data ?? []) as { revenue: number | null }[];
      const rev = revData.reduce((s, r) => s + (Number(r.revenue) || 0), 0);
      const lastAct = (lastLogin.data?.[0] as { last_login_at: string | null })?.last_login_at ?? tn.last_login_at;

      // Health calculation
      let health: 'healthy' | 'warning' | 'attention' = 'healthy';
      const trialDays = tn.trial_ends_at ? daysRemaining(tn.trial_ends_at) : null;
      if (tn.lifecycle_status === 'suspended') health = 'attention';
      else if (tn.subscription_status === 'expired' || tn.subscription_status === 'past_due') health = 'attention';
      else if (trialDays !== null && trialDays <= 3) health = 'warning';
      else if (!tn.api_enabled) health = 'warning';
      else if (!lastAct) health = 'warning';

      // Fetch primary admin name + email for all tenants
      let adminName: string | null = null;
      let adminEmail: string | null = tn.invited_admin_email ?? tn.email ?? null;
      const { data: adminRow } = await supabase
        .from('user_profiles')
        .select('first_name, last_name, email')
        .eq('tenant_id', tn.id)
        .eq('role', 'admin')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (adminRow) {
        const n = [adminRow.first_name, adminRow.last_name].filter(Boolean).join(' ').trim();
        if (n) adminName = n;
        if (!adminEmail && adminRow.email) adminEmail = adminRow.email;
      }

      newStats[tn.id] = {
        dispatchers: roles.filter(r => r.role === 'dispatcher').length,
        drivers: roles.filter(r => r.role === 'driver').length,
        vendors: vendors.count ?? 0,
        customers: customers.count ?? 0,
        totalUsers: users.count ?? 0,
        activeShipments: activeShip.count ?? 0,
        monthlyRevenue: rev,
        lastActivity: lastAct,
        health,
        adminName,
        adminEmail,
      };
    }));
    setStatsMap(newStats);
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActionMenu(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleRefresh() { setRefreshing(true); load(); }

  function toggleSort(k: SortKey) {
    if (sortKey === k) setSortAsc(v => !v);
    else { setSortKey(k); setAsc(true); }
  }
  function setAsc(v: boolean) { setSortAsc(v); }

  // Filter by view section
  const sectionTenants = tenants.filter(t => {
    if (viewSection === 'default') return t.lifecycle_status !== 'archived' && t.lifecycle_status !== 'deleted';
    if (viewSection === 'archived') return t.lifecycle_status === 'archived';
    if (viewSection === 'deleted') return t.lifecycle_status === 'deleted';
    return true;
  });

  const filtered = [...sectionTenants]
    .filter(t => {
      const q = search.toLowerCase();
      const matchQ = !q || t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q) || (t.email ?? '').toLowerCase().includes(q);
      const matchS = filterStatus === 'all' || t.lifecycle_status === filterStatus || (filterStatus === 'active' && t.lifecycle_status === 'active');
      const matchP = filterPlan === 'all' || (filterPlan === 'none' && !t.plan_id) || t.plan_id === filterPlan;
      const matchA = filterActive === 'all' || (filterActive === 'active' && ['trial', 'active'].includes(t.subscription_status)) || (filterActive === 'inactive' && ['expired', 'suspended', 'cancelled', 'past_due'].includes(t.subscription_status));
      let matchT = true;
      if (filterTrial === 'trial') matchT = t.subscription_status === 'trial' && !t.trial_lifetime_access;
      else if (filterTrial === 'lifetime') matchT = t.trial_lifetime_access;
      else if (filterTrial === 'paid') matchT = t.subscription_status === 'active';
      else if (filterTrial === 'expired') matchT = t.subscription_status === 'trial' && daysRemaining(t.trial_ends_at) === 0;
      return matchQ && matchS && matchP && matchA && matchT;
    })
    .sort((a, b) => {
      const getVal = (t: Tenant): string | number => {
        if (sortKey === 'totalUsers') return statsMap[t.id]?.totalUsers ?? 0;
        if (sortKey === 'activeShipments') return statsMap[t.id]?.activeShipments ?? 0;
        if (sortKey === 'monthlyRevenue') return statsMap[t.id]?.monthlyRevenue ?? 0;
        return (t as unknown as Record<string, string>)[sortKey] ?? '';
      };
      const av = getVal(a), bv = getVal(b);
      if (typeof av === 'number' && typeof bv === 'number') return sortAsc ? av - bv : bv - av;
      const c = String(av).localeCompare(String(bv));
      return sortAsc ? c : -c;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => { setCurrentPage(1); }, [search, filterStatus, filterPlan, filterTrial, filterActive, viewSection]);

  function SortBtn({ k, label, className }: { k: SortKey; label: string; className?: string }) {
    return (
      <button onClick={() => toggleSort(k)} className={cn('flex items-center gap-1 hover:text-white/60 transition-colors uppercase tracking-wider', className)}>
        {label}
        {sortKey === k && (sortAsc ? <ChevronUp className="w-3 h-3 text-red-400" /> : <ChevronDown className="w-3 h-3 text-red-400" />)}
      </button>
    );
  }

  const lifecycleCounts = tenants.reduce<Record<string, number>>((acc, t) => {
    acc[t.lifecycle_status] = (acc[t.lifecycle_status] ?? 0) + 1;
    return acc;
  }, {});

  const selCls = 'bg-[#161616] border border-[#2a2a2a] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500/40 transition-all';

  // Actions menu per lifecycle status
  function getActions(t: Tenant) {
    const actions: { label: string; icon: React.ComponentType<{ className?: string }>; color: string; action: () => void }[] = [];
    const openModal = (kind: ModalKind) => { setModal(kind); setModalCompany(t); setActionMenu(null); };

    if (t.lifecycle_status !== 'deleted' && t.lifecycle_status !== 'archived') {
      actions.push({ label: 'Open Company', icon: FolderOpen, color: 'text-blue-400', action: () => { setActionMenu(null); navigate(`/super-admin/tenants/${t.id}/dashboard`); } });
      actions.push({ label: 'Edit Company', icon: Edit, color: 'text-white/60', action: () => openModal('edit') });
    }
    if (t.lifecycle_status === 'active' || t.lifecycle_status === 'trial') {
      actions.push({ label: 'Suspend Company', icon: Ban, color: 'text-amber-400', action: () => openModal('suspend') });
      actions.push({ label: 'Archive Company', icon: Archive, color: 'text-white/60', action: () => openModal('archive') });
      actions.push({ label: 'Delete Company', icon: Trash2, color: 'text-red-400', action: () => openModal('delete') });
    }
    if (t.lifecycle_status === 'suspended') {
      actions.push({ label: 'Open Company', icon: FolderOpen, color: 'text-blue-400', action: () => { setActionMenu(null); navigate(`/super-admin/tenants/${t.id}/dashboard`); } });
      actions.push({ label: 'Activate Company', icon: Check, color: 'text-emerald-400', action: () => openModal('activate') });
      actions.push({ label: 'Archive Company', icon: Archive, color: 'text-white/60', action: () => openModal('archive') });
      actions.push({ label: 'Delete Company', icon: Trash2, color: 'text-red-400', action: () => openModal('delete') });
    }
    if (t.lifecycle_status === 'pending_activation') {
      actions.push({ label: 'Open Company', icon: FolderOpen, color: 'text-blue-400', action: () => { setActionMenu(null); navigate(`/super-admin/tenants/${t.id}/dashboard`); } });
      actions.push({ label: 'Resend Invitation', icon: Send, color: 'text-violet-400', action: () => { setActionMenu(null); handleResendInvitation(t); } });
      actions.push({ label: 'Edit Company', icon: Edit, color: 'text-white/60', action: () => openModal('edit') });
      actions.push({ label: 'Archive Company', icon: Archive, color: 'text-white/60', action: () => openModal('archive') });
      actions.push({ label: 'Delete Company', icon: Trash2, color: 'text-red-400', action: () => openModal('delete') });
    }
    if (t.lifecycle_status === 'archived') {
      actions.push({ label: 'Restore Company', icon: RotateCcw, color: 'text-blue-400', action: () => openModal('restore') });
      actions.push({ label: 'Delete Company', icon: Trash2, color: 'text-red-400', action: () => openModal('delete') });
    }
    if (t.lifecycle_status === 'deleted') {
      actions.push({ label: 'Restore Company', icon: RotateCcw, color: 'text-blue-400', action: () => openModal('restore') });
      actions.push({ label: 'Permanently Delete', icon: ShieldAlert, color: 'text-red-400', action: () => openModal('permanent-delete') });
    }
    return actions;
  }

  function handleModalDone() {
    setModal(null);
    setModalCompany(null);
    load();
  }

  const modalProps = modalCompany ? {
    company: modalCompany as CompanyActionTarget,
    onClose: () => { setModal(null); setModalCompany(null); },
    onDone: handleModalDone,
    platformSettings,
  } : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Companies</h1>
          <p className="text-white/40 text-sm mt-1">{tenants.length} {tenants.length === 1 ? 'company' : 'companies'} on the platform</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleRefresh} disabled={refreshing}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors disabled:opacity-50">
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          </button>
          <button onClick={() => setShowNewModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-500 transition-colors">
            <Plus className="w-4 h-4" /> New Company
          </button>
        </div>
      </div>

      {/* View section tabs */}
      <div className="flex items-center gap-1 border-b border-[#2a2a2a]">
        {([
          { key: 'default' as ViewSection, label: 'Active Companies', count: (lifecycleCounts['active'] ?? 0) + (lifecycleCounts['trial'] ?? 0) + (lifecycleCounts['suspended'] ?? 0) },
          { key: 'archived' as ViewSection, label: 'Archived', count: lifecycleCounts['archived'] ?? 0 },
          { key: 'deleted' as ViewSection, label: 'Deleted', count: lifecycleCounts['deleted'] ?? 0 },
        ]).map(tab => (
          <button key={tab.key} onClick={() => setViewSection(tab.key)}
            className={cn('flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors relative',
              viewSection === tab.key ? 'text-red-400' : 'text-white/40 hover:text-white/70')}>
            {tab.label}
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/5 text-white/40">{tab.count}</span>
            {viewSection === tab.key && <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-red-500 rounded-full" />}
          </button>
        ))}
      </div>

      {/* Search + Filters — unified across all tabs */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder={`Search ${viewSection === 'default' ? 'company name, slug, or email' : `${viewSection} companies`}...`}
            className="w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 pl-9 pr-9 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#253040] transition-all" />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {viewSection === 'default' && (
          <div className="flex flex-wrap gap-2">
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className={selCls}>
              {STATUS_FILTERS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <select value={filterPlan} onChange={e => setFilterPlan(e.target.value)} className={selCls}>
              <option value="all">All Plans</option>
              <option value="none">No Plan</option>
              {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select value={filterTrial} onChange={e => setFilterTrial(e.target.value)} className={selCls}>
              {TRIAL_FILTERS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <select value={filterActive} onChange={e => setFilterActive(e.target.value)} className={selCls}>
              <option value="all">All Activity</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        {loading ? (
          <div className="text-center py-16 text-white/20 text-sm flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white/20 border-t-white/50 rounded-full animate-spin" /> Loading companies...
          </div>
        ) : paged.length === 0 ? (
          <div className="text-center py-16 text-white/20 text-sm">
            <Building2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
            {viewSection === 'archived' ? 'No archived companies.' : viewSection === 'deleted' ? 'No deleted companies.' : 'No companies match your filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#2a2a2a] text-[10px] font-semibold text-white/25 uppercase tracking-wider">
                  <th className="px-4 py-3 text-left"><SortBtn k="name" label="Company" /></th>
                  {(viewSection === 'deleted' || viewSection === 'archived') && (
                    <th className="px-4 py-3 text-left">Primary Admin</th>
                  )}
                  <th className="px-4 py-3 text-left">Plan</th>
                  <th className="px-4 py-3 text-left">Trial</th>
                  <th className="px-4 py-3 text-left"><SortBtn k="lifecycle_status" label="Lifecycle" /></th>
                  <th className="px-4 py-3 text-center">Disp.</th>
                  <th className="px-4 py-3 text-center">Driv.</th>
                  <th className="px-4 py-3 text-center">Vend.</th>
                  <th className="px-4 py-3 text-center">Cust.</th>
                  <th className="px-4 py-3 text-center"><SortBtn k="totalUsers" label="Users" /></th>
                  <th className="px-4 py-3 text-center"><SortBtn k="activeShipments" label="Ship." /></th>
                  <th className="px-4 py-3 text-right"><SortBtn k="monthlyRevenue" label="Revenue" /></th>
                  <th className="px-4 py-3 text-left">Health</th>
                  <th className="px-4 py-3 text-left">Last Login</th>
                  <th className="px-4 py-3 text-center">API</th>
                  <th className="px-4 py-3 text-left"><SortBtn k="created_at" label="Created" /></th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2a2a]">
                {paged.map(t => {
                  const s = statsMap[t.id];
                  const actions = getActions(t);
                  return (
                    <tr key={t.id} className="hover:bg-white/[0.02] transition-colors group"
                      onClick={() => t.lifecycle_status !== 'deleted' && t.lifecycle_status !== 'archived' && navigate(`/super-admin/tenants/${t.id}/dashboard`)}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {t.logo_url ? (
                            <img src={t.logo_url} alt={t.name} className="w-8 h-8 rounded-lg object-cover shrink-0" />
                          ) : (
                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 font-bold text-sm"
                              style={{ background: (t.primary_color || '#3b82f6') + '18', border: `1px solid ${t.primary_color || '#3b82f6'}30`, color: t.primary_color || '#3b82f6' }}>
                              {t.name[0].toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-white truncate">{t.name}</span>
                              {t.is_own_tenant && <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 font-bold uppercase shrink-0">Platform</span>}
                              {t.is_test_company && <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 font-bold uppercase shrink-0">Test</span>}
                            </div>
                            <span className="text-xs text-white/25 font-mono">{t.slug}</span>
                          </div>
                        </div>
                      </td>
                      {(viewSection === 'deleted' || viewSection === 'archived') && (
                        <td className="px-4 py-3">
                          {(s?.adminName || s?.adminEmail) ? (
                            <div className="min-w-0">
                              {s.adminName && (
                                <div className="text-xs font-medium text-white/80 truncate max-w-[160px]">{s.adminName}</div>
                              )}
                              {s.adminEmail && (
                                <div className="text-[11px] text-white/40 font-mono truncate max-w-[160px]">{s.adminEmail}</div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-white/25 italic">No Admin Assigned</span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs text-white/50">
                        {t.plan?.name ?? (t.subscription_status === 'trial' ? 'Free Trial' : '—')}
                      </td>
                      <td className="px-4 py-3"><TrialBadge tenant={t} /></td>
                      <td className="px-4 py-3"><LifecycleBadge status={t.lifecycle_status} /></td>
                      <td className="px-4 py-3 text-center text-sm text-white/60">{s?.dispatchers ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-sm text-white/60">{s?.drivers ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-sm text-white/60">{s?.vendors ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-sm text-white/60">{s?.customers ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-sm font-semibold text-white">{s?.totalUsers ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-sm text-white/60">{s?.activeShipments ?? '—'}</td>
                      <td className="px-4 py-3 text-right text-sm text-emerald-400 font-medium">{s ? `$${s.monthlyRevenue.toFixed(0)}` : '—'}</td>
                      <td className="px-4 py-3">{s && <HealthBadge health={s.health} />}</td>
                      <td className="px-4 py-3 text-xs text-white/30 whitespace-nowrap">{s ? fmtRelative(s.lastActivity) : '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={cn('text-[10px] font-semibold', t.api_enabled ? 'text-emerald-400' : 'text-white/20')}>{t.api_enabled ? 'On' : 'Off'}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-white/30 whitespace-nowrap">{fmt(t.created_at)}</td>
                      <td className="px-4 py-3 text-right relative" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {t.lifecycle_status !== 'deleted' && t.lifecycle_status !== 'archived' && (
                            <button
                              onClick={() => { setModal('edit'); setModalCompany(t); }}
                              className="p-1.5 rounded-lg hover:bg-blue-500/10 text-white/30 hover:text-blue-400 transition-colors"
                              title="Edit company">
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => setActionMenu(actionMenu === t.id ? null : t.id)}
                            className="p-1.5 rounded-lg hover:bg-white/5 text-white/30 hover:text-white/70 transition-colors">
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </div>
                        {actionMenu === t.id && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setActionMenu(null)} />
                            <div ref={menuRef} className="absolute right-4 top-10 z-50 w-48 bg-[#161b22] border border-[#2a2a2a] rounded-lg shadow-xl py-1 text-sm">
                              {actions.map((a, i) => {
                                const Icon = a.icon;
                                return (
                                  <button key={i} onClick={a.action}
                                    className={cn('w-full flex items-center gap-2.5 px-3 py-2 text-white/70 hover:bg-white/5 transition-colors', a.color)}>
                                    <Icon className="w-3.5 h-3.5" /> {a.label}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && filtered.length > pageSize && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[#2a2a2a]">
            <p className="text-xs text-white/30">
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
            </p>
            <div className="flex items-center gap-1">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={safePage === 1}
                className="px-3 py-1.5 rounded-lg text-xs text-white/50 hover:text-white bg-white/5 hover:bg-white/8 disabled:opacity-30 transition-colors">Prev</button>
              <span className="px-3 py-1.5 text-xs text-white/60">{safePage} / {totalPages}</span>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={safePage === totalPages}
                className="px-3 py-1.5 rounded-lg text-xs text-white/50 hover:text-white bg-white/5 hover:bg-white/8 disabled:opacity-30 transition-colors">Next</button>
            </div>
          </div>
        )}
      </div>

      {!loading && (
        <p className="text-xs text-white/15 text-right">
          {filtered.length !== sectionTenants.length ? `${filtered.length} of ${sectionTenants.length}` : sectionTenants.length} {sectionTenants.length === 1 ? 'company' : 'companies'}
        </p>
      )}

      {showNewModal && <QuickCreateModal onClose={() => setShowNewModal(false)} onCreated={() => { setShowNewModal(false); load(); }} />}

      {/* Resend invitation toast */}
      {resendMsg && (
        <div className={cn('fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl border shadow-2xl text-sm transition-all',
          resendMsg.startsWith('Invitation resent')
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
            : 'bg-red-500/10 border-red-500/20 text-red-300')}>
          <span className="flex items-center gap-2">
            {resendMsg.startsWith('Invitation resent') ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
            {resending ? 'Sending...' : resendMsg}
          </span>
        </div>
      )}

      {/* Action modals */}
      {modal && modalProps && (
        <>
          {modal === 'suspend' && <SuspendModal {...modalProps} />}
          {modal === 'activate' && <ActivateModal {...modalProps} />}
          {modal === 'archive' && <ArchiveModal {...modalProps} />}
          {modal === 'restore' && <RestoreModal {...modalProps} />}
          {modal === 'delete' && <DeleteModal {...modalProps} />}
          {modal === 'permanent-delete' && <PermanentDeleteModal {...modalProps} />}
          {modal === 'edit' && <EditModal {...modalProps} />}
        </>
      )}
    </div>
  );
}

// ── Quick Create Modal ──────────────────────────────────────────────────────────
function QuickCreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminFirstName, setAdminFirstName] = useState('');
  const [adminLastName, setAdminLastName] = useState('');
  const [trialDays, setTrialDays] = useState('30');
  const [isTest, setIsTest] = useState(false);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  function slugify(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleCreate() {
    if (!name.trim() || !slug.trim()) { setErr('Company name and slug are required.'); return; }
    if (!adminEmail.trim()) { setErr('Admin email is required — the first company admin will receive an activation link.'); return; }
    if (adminEmail.trim().toLowerCase() === 'admin@cargolio.com') {
      setErr('admin@cargolio.com is reserved for the platform super admin and cannot be used as a company admin email.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invite-company-admin`;
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          company_name: name.trim(),
          company_slug: slug.trim(),
          admin_email: adminEmail.trim(),
          admin_first_name: adminFirstName.trim() || undefined,
          admin_last_name: adminLastName.trim() || undefined,
          trial_days: parseInt(trialDays) || 30,
          is_test: isTest,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setErr(result.error || 'Failed to create company');
        setSaving(false);
        return;
      }
      setSuccess(true);
      setSaving(false);
      setTimeout(() => onCreated(), 2000);
    } catch {
      setErr('Network error — please try again');
      setSaving(false);
    }
  }

  const inp = 'w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#253040] transition-all';

  if (success) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
        <div className="relative bg-[#161616] border border-emerald-500/20 rounded-2xl w-full max-w-sm shadow-2xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto">
            <Mail className="w-7 h-7 text-emerald-400" />
          </div>
          <h3 className="text-sm font-bold text-white">Company Created &amp; Invitation Sent</h3>
          <p className="text-xs text-white/50 leading-relaxed">
            <span className="text-white/70">{name}</span> has been created with status <span className="text-violet-300">Pending Activation</span>.
            An activation link has been emailed to <span className="text-white/70">{adminEmail}</span>.
            The admin can set their own password by clicking the link.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-[#161616] border border-[#2a2a2a] rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Create Company</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/8 transition-colors"><X className="w-4 h-4" /></button>
        </div>
        {err && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{err}</div>}
        <div className="space-y-3">
          <div>
            <label className="text-xs text-white/40 block mb-1">Company Name *</label>
            <input value={name} onChange={e => { setName(e.target.value); setSlug(slugify(e.target.value)); }} placeholder="Acme Logistics" className={inp} />
          </div>
          <div>
            <label className="text-xs text-white/40 block mb-1">URL Slug *</label>
            <input value={slug} onChange={e => setSlug(slugify(e.target.value))} placeholder="acme-logistics" className={inp} />
          </div>
          <div className="pt-1 border-t border-[#2a2a2a]">
            <p className="text-xs text-violet-300/80 mt-2 mb-2 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> First Admin &amp; Invitation</p>
          </div>
          <div>
            <label className="text-xs text-white/40 block mb-1">Admin Email *</label>
            <input type="email" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} placeholder="admin@company.com" className={inp} />
            <p className="text-[10px] text-white/30 mt-1">An activation link will be emailed. No password is sent.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-white/40 block mb-1">First Name</label>
              <input value={adminFirstName} onChange={e => setAdminFirstName(e.target.value)} placeholder="John" className={inp} />
            </div>
            <div>
              <label className="text-xs text-white/40 block mb-1">Last Name</label>
              <input value={adminLastName} onChange={e => setAdminLastName(e.target.value)} placeholder="Doe" className={inp} />
            </div>
          </div>
          <div>
            <label className="text-xs text-white/40 block mb-1">Trial Length (days)</label>
            <input type="number" min={1} value={trialDays} onChange={e => setTrialDays(e.target.value)} placeholder="30" className={inp} />
          </div>
          <label className="flex items-center gap-3 cursor-pointer py-1">
            <input type="checkbox" checked={isTest} onChange={e => setIsTest(e.target.checked)}
              className="w-4 h-4 rounded border-[#2a2a2a] accent-blue-500" />
            <span className="text-sm text-white/70">Test Company</span>
          </label>
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={handleCreate} disabled={saving}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-500 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check className="w-4 h-4" />}
            Create &amp; Invite
          </button>
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl text-sm text-white/40 bg-white/5 hover:bg-white/8 transition-colors">Cancel</button>
        </div>
      </div>
    </div>
  );
}
