import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Users, Truck, Building2, ShoppingBag, Package, Send,
  CreditCard, DollarSign, HardDrive, Activity, Heart,
  Crown, Mail, Phone, Calendar, Pencil,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import type { TenantInfo } from './TenantWorkspaceLayout';
import { EditModal } from './CompanyActionModals';

interface PrimaryAdmin {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  last_login_at: string | null;
}

interface Stats {
  totalUsers: number;
  drivers: number;
  vendors: number;
  customers: number;
  totalShipments: number;
  activeShipments: number;
  monthlyRevenue: number;
  storageUsed: string;
  lastLogin: string | null;
  trialDaysLeft: number | null;
  health: 'healthy' | 'warning' | 'attention';
  healthReasons: string[];
  primaryAdmin: PrimaryAdmin | null;
}

interface RecentActivity {
  id: string;
  action: string;
  actor_name: string | null;
  created_at: string;
}

interface RecentUser {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
}

interface RecentShipment {
  id: string;
  order_number: string;
  shipment_number: string | null;
  status: string;
  customer_name: string | null;
  created_at: string;
}

interface BillingEvent {
  id: string;
  event_type: string;
  description: string | null;
  amount: number | null;
  created_at: string;
}

interface LoginHistory {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  last_login_at: string | null;
}

function fmtRel(d: string | null) {
  if (!d) return 'Never';
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const STATUS_BADGE: Record<string, string> = {
  delivered: 'bg-emerald-500/10 text-emerald-400', completed: 'bg-emerald-500/10 text-emerald-400',
  in_transit: 'bg-blue-500/10 text-blue-400', active: 'bg-blue-500/10 text-blue-400',
  pending: 'bg-amber-500/10 text-amber-400', new: 'bg-sky-500/10 text-sky-400',
  cancelled: 'bg-red-500/10 text-red-400', failed: 'bg-red-500/10 text-red-400',
};

// ── KPI Card (matches Reports page style) ─────────────────────────────────────
interface KpiCardProps {
  icon: React.ElementType;
  label: string;
  value: string | number;
  iconBg: string;
  iconColor: string;
  sub?: string;
}

function KpiCard({ icon: Icon, label, value, iconBg, iconColor, sub }: KpiCardProps) {
  return (
    <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4 h-full flex flex-col">
      <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center mb-3', iconBg)}>
        <Icon className={cn('w-4 h-4', iconColor)} />
      </div>
      <p className="text-xl font-bold text-white truncate">{value}</p>
      <p className="text-[11px] text-white/40 mt-0.5">{label}</p>
      {sub && <p className="text-[10px] text-white/25 mt-1 truncate">{sub}</p>}
    </div>
  );
}

// ── Company Information Card (compact, same grid cell as KPI cards) ───────────
interface CompanyInfoCardProps {
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  admin: PrimaryAdmin | null;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  tenantEmail: string | null;
  tenantPhone: string | null;
  invitedAdminEmail: string | null;
  createdAt: string;
  lifecycleStatus: string;
  subscriptionStatus: string;
  subscriptionTier: string;
  onEdit: () => void;
}

function CompactRow({ icon: Icon, iconColor, label, children }: { icon: React.ElementType; iconColor: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <Icon className={cn('w-3 h-3 shrink-0', iconColor)} />
      <span className="text-[9px] text-white/30 w-12 shrink-0">{label}</span>
      <span className="text-[11px] text-white/70 truncate flex-1 min-w-0">{children}</span>
    </div>
  );
}

function CompanyInfoCard({
  name, logoUrl, primaryColor, admin, ownerFirstName, ownerLastName, tenantEmail, tenantPhone, invitedAdminEmail, createdAt, lifecycleStatus, subscriptionStatus, subscriptionTier, onEdit,
}: CompanyInfoCardProps) {
  const statusColor = lifecycleStatus === 'active' ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    : lifecycleStatus === 'suspended' ? 'text-amber-400 bg-amber-500/10 border-amber-500/20'
    : lifecycleStatus === 'deleted' ? 'text-red-400 bg-red-500/10 border-red-500/20'
    : 'text-white/40 bg-white/5 border-white/10';

  const subColor = subscriptionStatus === 'active' ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    : subscriptionStatus === 'trial' ? 'text-blue-400 bg-blue-500/10 border-blue-500/20'
    : subscriptionStatus === 'past_due' || subscriptionStatus === 'canceled' ? 'text-red-400 bg-red-500/10 border-red-500/20'
    : 'text-white/40 bg-white/5 border-white/10';

  const ownerName = (ownerFirstName || ownerLastName)
    ? `${ownerFirstName ?? ''} ${ownerLastName ?? ''}`.trim()
    : admin ? `${admin.first_name} ${admin.last_name}`.trim() : null;
  const primaryAdminEmail = admin?.email ?? tenantEmail ?? invitedAdminEmail ?? null;
  const ownerPhone = admin?.phone || tenantPhone || null;

  return (
    <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 mb-3">
        {logoUrl ? (
          <img src={logoUrl} alt={name} className="w-9 h-9 rounded-lg object-cover shrink-0" />
        ) : (
          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-bold text-base"
            style={{ background: (primaryColor || '#3b82f6') + '18', border: `1px solid ${primaryColor || '#3b82f6'}30`, color: primaryColor || '#3b82f6' }}>
            {name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white truncate leading-tight">{name}</p>
          <p className="text-[10px] text-white/30 leading-tight">Company Information</p>
        </div>
        <button onClick={onEdit}
          className="p-1.5 rounded-lg text-white/30 hover:text-blue-400 hover:bg-blue-500/10 transition-colors shrink-0"
          title="Edit company">
          <Pencil className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* Owner + info rows */}
      <div className="space-y-1.5 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <Crown className="w-3 h-3 text-amber-400 shrink-0" />
          <span className="text-[9px] text-white/30 w-12 shrink-0">Owner</span>
          {ownerName ? (
            <span className="text-[11px] text-white/80 truncate font-semibold flex-1 min-w-0">{ownerName}</span>
          ) : (
            <span className="text-[11px] text-amber-400/60 italic flex-1">No Owner Assigned</span>
          )}
        </div>
        <CompactRow icon={Mail} iconColor="text-blue-400" label="Email">
          {primaryAdminEmail ?? '—'}
        </CompactRow>
        <CompactRow icon={Phone} iconColor="text-emerald-400" label="Phone">
          {ownerPhone ?? 'Not Provided'}
        </CompactRow>
        <CompactRow icon={Calendar} iconColor="text-violet-400" label="Joined">
          {new Date(createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
        </CompactRow>
      </div>
      {/* Status badges */}
      <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-[#2a2a2a]">
        <span className={cn('text-[9px] font-semibold px-2 py-0.5 rounded border capitalize', statusColor)}>
          {lifecycleStatus}
        </span>
        <span className={cn('text-[9px] font-semibold px-2 py-0.5 rounded border capitalize', subColor)}>
          {subscriptionTier} · {subscriptionStatus}
        </span>
      </div>
    </div>
  );
}

// ── Info Panel (matches Reports page styling) ─────────────────────────────────
interface PanelProps {
  title: string;
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  children: React.ReactNode;
  className?: string;
}

function InfoPanel({ title, icon: Icon, iconBg, iconColor, children, className }: PanelProps) {
  return (
    <div className={cn('bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden flex flex-col', className)}>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-[#2a2a2a] shrink-0">
        <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center', iconBg)}>
          <Icon className={cn('w-3.5 h-3.5', iconColor)} />
        </div>
        <h2 className="text-sm font-semibold text-white">{title}</h2>
      </div>
      {children}
    </div>
  );
}

export default function TenantDashboard() {
  const { tenant, refreshTenant } = useOutletContext<{ tenant: TenantInfo; refreshTenant: () => Promise<void> }>();
  const [stats, setStats] = useState<Stats | null>(null);
  const [activity, setActivity] = useState<RecentActivity[]>([]);
  const [recentUsers, setRecentUsers] = useState<RecentUser[]>([]);
  const [recentShipments, setRecentShipments] = useState<RecentShipment[]>([]);
  const [billingEvents, setBillingEvents] = useState<BillingEvent[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [showEdit, setShowEdit] = useState(false);

  useEffect(() => {
    if (!tenant?.id) return;
    const tid = tenant.id;

    async function load() {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const monthAgo = new Date(); monthAgo.setMonth(monthAgo.getMonth() - 1);

      const [users, vendors, customers, totalShip, activeShip, monthlyRev, lastLogin, audit, recentU, recentS, billing, logins, failedDispatch, adminResult] = await Promise.all([
        supabase.from('user_profiles').select('role, last_login_at').eq('tenant_id', tid),
        supabase.from('vendor_profiles').select('id', { count: 'exact', head: true }).eq('tenant_id', tid),
        supabase.from('customers').select('id', { count: 'exact', head: true }).eq('tenant_id', tid),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tid),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tid).in('status', ['new', 'pending', 'scheduled', 'active', 'in_transit', 'out_for_delivery']),
        supabase.from('delivery_orders').select('revenue').eq('tenant_id', tid).gte('created_at', monthAgo.toISOString()),
        supabase.from('user_profiles').select('last_login_at').eq('tenant_id', tid).not('last_login_at', 'is', null).order('last_login_at', { ascending: false }).limit(1),
        supabase.from('company_audit_log').select('id, action, actor_name, created_at').eq('tenant_id', tid).order('created_at', { ascending: false }).limit(8),
        supabase.from('user_profiles').select('id, first_name, last_name, email, role, is_active, created_at').eq('tenant_id', tid).order('created_at', { ascending: false }).limit(5),
        supabase.from('delivery_orders').select('id, order_number, shipment_number, status, customer_name, created_at').eq('tenant_id', tid).order('created_at', { ascending: false }).limit(5),
        supabase.from('billing_events').select('id, event_type, description, amount, created_at').eq('tenant_id', tid).order('created_at', { ascending: false }).limit(5),
        supabase.from('user_profiles').select('id, first_name, last_name, email, last_login_at').eq('tenant_id', tid).order('last_login_at', { ascending: false, nullsFirst: false }).limit(5),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tid).eq('status', 'cancelled').gte('created_at', monthAgo.toISOString()),
        supabase.from('user_profiles').select('first_name, last_name, email, phone, last_login_at').eq('tenant_id', tid).in('role', ['admin', 'super_admin']).order('created_at', { ascending: true }).limit(1),
      ]);

      const primaryAdmin = (adminResult.data?.[0] as PrimaryAdmin) ?? null;
      const roles = (users.data ?? []) as { role: string; last_login_at: string | null }[];
      const rev = (monthlyRev.data ?? []) as { revenue: number | null }[];
      const totalRev = rev.reduce((s, r) => s + (Number(r.revenue) || 0), 0);
      const stats_failedDispatches = failedDispatch.count ?? 0;

      const trialDays = tenant.trial_ends_at ? Math.max(0, Math.ceil((new Date(tenant.trial_ends_at).getTime() - Date.now()) / 86_400_000)) : null;
      const lastLoginVal = (lastLogin.data?.[0] as { last_login_at: string | null })?.last_login_at ?? null;

      const healthReasons: string[] = [];
      if (tenant.subscription_status === 'expired' || tenant.subscription_status === 'past_due') healthReasons.push('Billing issue');
      if (trialDays !== null && trialDays <= 3 && !tenant.trial_lifetime_access) healthReasons.push('Trial expiring soon');
      if (!lastLoginVal) healthReasons.push('No recent logins');
      if (stats_failedDispatches > 0) healthReasons.push(`${stats_failedDispatches} failed dispatches`);
      const health: 'healthy' | 'warning' | 'attention' = healthReasons.length >= 2 ? 'attention' : healthReasons.length === 1 ? 'warning' : 'healthy';

      setStats({
        totalUsers: users.count ?? 0,
        drivers: roles.filter(r => r.role === 'driver').length,
        vendors: vendors.count ?? 0,
        customers: customers.count ?? 0,
        totalShipments: totalShip.count ?? 0,
        activeShipments: activeShip.count ?? 0,
        monthlyRevenue: totalRev,
        storageUsed: '2.4 GB',
        lastLogin: lastLoginVal,
        trialDaysLeft: tenant.trial_lifetime_access ? null : trialDays,
        health,
        healthReasons,
        primaryAdmin,
      });
      setActivity((audit.data ?? []) as RecentActivity[]);
      setRecentUsers((recentU.data ?? []) as RecentUser[]);
      setRecentShipments((recentS.data ?? []) as RecentShipment[]);
      setBillingEvents((billing.data ?? []) as BillingEvent[]);
      setLoginHistory((logins.data ?? []) as LoginHistory[]);
      setLoading(false);
    }
    load();
  }, [tenant?.id, tenant?.trial_ends_at, tenant?.trial_lifetime_access]);

  if (loading || !stats) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  const HEALTH_META: Record<string, { label: string; text: string; bg: string }> = {
    healthy:   { label: 'Healthy',         text: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    warning:   { label: 'Warning',         text: 'text-amber-400',   bg: 'bg-amber-500/10' },
    attention: { label: 'Needs Attention', text: 'text-red-400',     bg: 'bg-red-500/10' },
  };
  const hm = HEALTH_META[stats.health];

  const subLabel = tenant.subscription_tier === 'trial'
    ? (stats.trialDaysLeft != null ? `${stats.trialDaysLeft}d left` : 'Trial')
    : (tenant as { lifecycle_status?: string }).lifecycle_status ?? 'Active';

  const row1Cards: KpiCardProps[] = [
    { icon: Users,       label: 'Team Members', value: stats.totalUsers,    iconBg: 'bg-slate-500/10',    iconColor: 'text-slate-300' },
    { icon: Building2,   label: 'Vendors',      value: stats.vendors,       iconBg: 'bg-violet-500/10',   iconColor: 'text-violet-400' },
    { icon: Truck,       label: 'Drivers',      value: stats.drivers,       iconBg: 'bg-sky-500/10',      iconColor: 'text-sky-400' },
    { icon: ShoppingBag, label: 'Customers',    value: stats.customers,     iconBg: 'bg-emerald-500/10',  iconColor: 'text-emerald-400' },
    { icon: Package,     label: 'Shipments',    value: stats.totalShipments, iconBg: 'bg-blue-500/10',    iconColor: 'text-blue-400' },
  ];

  const row2Cards: KpiCardProps[] = [
    { icon: CreditCard, label: 'Subscription',    value: tenant.subscription_tier === 'trial' ? 'Trial' : tenant.subscription_tier, iconBg: 'bg-blue-500/10',     iconColor: 'text-blue-400',     sub: subLabel },
    { icon: HardDrive,  label: 'Storage Used',    value: stats.storageUsed,                    iconBg: 'bg-slate-500/10',    iconColor: 'text-slate-300' },
    { icon: Activity,   label: 'Last Login',      value: fmtRel(stats.lastLogin),              iconBg: 'bg-slate-500/10',    iconColor: 'text-slate-300' },
    { icon: Heart,      label: 'Company Health',  value: hm.label,                             iconBg: hm.bg,                iconColor: hm.text,             sub: stats.healthReasons[0] ?? undefined },
    { icon: DollarSign, label: 'Monthly Revenue', value: stats.monthlyRevenue.toLocaleString('en-US', { maximumFractionDigits: 0 }), iconBg: 'bg-emerald-500/10', iconColor: 'text-emerald-400' },
    { icon: Send,       label: 'Active Deliveries', value: stats.activeShipments,              iconBg: 'bg-blue-500/10',     iconColor: 'text-blue-400' },
  ];

  return (
    <div className="space-y-5">
      {/* ── Row 1: Company Info + 5 KPI cards (6 total) ──────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <CompanyInfoCard
          name={tenant.name}
          logoUrl={tenant.logo_url}
          primaryColor={tenant.primary_color}
          admin={stats.primaryAdmin}
          ownerFirstName={tenant.owner_first_name}
          ownerLastName={tenant.owner_last_name}
          tenantEmail={tenant.email}
          tenantPhone={(tenant as { phone?: string | null }).phone ?? null}
          invitedAdminEmail={(tenant as { invited_admin_email?: string | null }).invited_admin_email ?? null}
          createdAt={tenant.created_at}
          lifecycleStatus={(tenant as { lifecycle_status?: string }).lifecycle_status ?? 'active'}
          subscriptionStatus={tenant.subscription_status}
          subscriptionTier={tenant.subscription_tier}
          onEdit={() => setShowEdit(true)}
        />
        {row1Cards.map((c, i) => (
          <KpiCard key={`r1-${i}`} {...c} />
        ))}
      </div>

      {/* ── Row 2: 6 KPI cards ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {row2Cards.map((c, i) => (
          <KpiCard key={`r2-${i}`} {...c} />
        ))}
      </div>

      {/* ── Panels (Reports-page styling) ───────────────────────────────────── */}
      <div className="grid lg:grid-cols-2 gap-5">
        <InfoPanel title="Recent Activity" icon={Activity} iconBg="bg-blue-500/10" iconColor="text-blue-400">
          {activity.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No activity yet</p> : (
            <div className="divide-y divide-[#2a2a2a]">
              {activity.map(a => (
                <div key={a.id} className="px-4 py-3 flex items-start gap-3">
                  <div className="w-6 h-6 rounded-lg bg-white/5 flex items-center justify-center shrink-0 mt-0.5">
                    <Activity className="w-3 h-3 text-white/30" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white/80 truncate">{a.action}</p>
                    <p className="text-[11px] text-white/30 mt-0.5">{a.actor_name ?? 'System'} • {fmtRel(a.created_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </InfoPanel>

        <InfoPanel title="Recent Users" icon={Users} iconBg="bg-slate-500/10" iconColor="text-slate-300">
          {recentUsers.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No users yet</p> : (
            <div className="divide-y divide-[#2a2a2a]">
              {recentUsers.map(u => (
                <div key={u.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-xs font-bold text-white/50 shrink-0">
                    {u.first_name[0]}{u.last_name[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white/80 truncate">{u.first_name} {u.last_name}</p>
                    <p className="text-[11px] text-white/30 truncate">{u.email}</p>
                  </div>
                  <span className="text-[10px] text-white/40 capitalize shrink-0 px-2 py-0.5 rounded bg-white/5">{u.role}</span>
                </div>
              ))}
            </div>
          )}
        </InfoPanel>

        <InfoPanel title="Recent Shipments" icon={Package} iconBg="bg-blue-500/10" iconColor="text-blue-400">
          {recentShipments.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No shipments yet</p> : (
            <div className="divide-y divide-[#2a2a2a]">
              {recentShipments.map(s => (
                <div key={s.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="w-6 h-6 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                    <Package className="w-3 h-3 text-white/30" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono text-white/80 truncate">{s.shipment_number ?? s.order_number}</p>
                    <p className="text-[11px] text-white/30 truncate">{s.customer_name ?? '—'}</p>
                  </div>
                  <span className={cn('text-[9px] font-semibold px-2 py-0.5 rounded capitalize shrink-0', STATUS_BADGE[s.status] ?? 'bg-white/5 text-white/40')}>{s.status}</span>
                </div>
              ))}
            </div>
          )}
        </InfoPanel>

        <InfoPanel title="Recent Billing Events" icon={CreditCard} iconBg="bg-emerald-500/10" iconColor="text-emerald-400">
          {billingEvents.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No billing events yet</p> : (
            <div className="divide-y divide-[#2a2a2a]">
              {billingEvents.map(b => (
                <div key={b.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="w-6 h-6 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                    <CreditCard className="w-3 h-3 text-white/30" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white/80 truncate">{b.description ?? b.event_type}</p>
                    <p className="text-[11px] text-white/30 mt-0.5">{fmtRel(b.created_at)}</p>
                  </div>
                  {b.amount != null && <span className="text-sm font-semibold text-emerald-400 shrink-0">${b.amount.toFixed(2)}</span>}
                </div>
              ))}
            </div>
          )}
        </InfoPanel>

        <InfoPanel title="Login History" icon={Activity} iconBg="bg-slate-500/10" iconColor="text-slate-300" className="lg:col-span-2">
          {loginHistory.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No logins yet</p> : (
            <div className="grid sm:grid-cols-2 divide-[#2a2a2a]">
              {loginHistory.map(u => (
                <div key={u.id} className="px-4 py-3 flex items-center gap-3 border-b border-[#2a2a2a]">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-xs font-bold text-white/50 shrink-0">
                    {u.first_name[0]}{u.last_name[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white/80 truncate">{u.first_name} {u.last_name}</p>
                    <p className="text-[11px] text-white/30 truncate">{u.email}</p>
                  </div>
                  <span className="text-xs text-white/40 shrink-0">{fmtRel(u.last_login_at)}</span>
                </div>
              ))}
            </div>
          )}
        </InfoPanel>
      </div>

      {/* Edit company modal */}
      {showEdit && tenant && (
        <EditModal
          company={{
            id: tenant.id,
            name: tenant.name,
            slug: tenant.slug,
            email: tenant.email,
            lifecycle_status: (tenant as { lifecycle_status?: string }).lifecycle_status ?? 'active',
            is_test_company: (tenant as { is_test_company?: boolean }).is_test_company ?? false,
            is_own_tenant: tenant.is_own_tenant,
            owner_first_name: tenant.owner_first_name,
            owner_last_name: tenant.owner_last_name,
            phone: (tenant as { phone?: string | null }).phone ?? null,
          }}
          onClose={() => setShowEdit(false)}
          onDone={() => { setShowEdit(false); refreshTenant(); }}
          platformSettings={{} as Record<string, string>}
        />
      )}
    </div>
  );
}
