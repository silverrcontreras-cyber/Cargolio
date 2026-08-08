import { useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Building2, Users, Settings, LogOut, ChevronRight, Shield,
  Menu, X, CreditCard, ReceiptText, ChartBar as BarChart3, FileText, MessageSquare,
  ScrollText, Wallet, Headphones, Activity, Clock, Package, Search, Bell,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../lib/auth';
import OfflineStatusBar from '../../components/OfflineStatusBar';
import { useOfflineSync } from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard',           path: '/super-admin',                 icon: LayoutDashboard },
      { label: 'Companies',           path: '/super-admin/tenants',         icon: Building2 },
      { label: 'Global User Search',  path: '/super-admin/user-search',     icon: Search },
    ],
  },
  {
    label: 'Management',
    items: [
      { label: 'Plans',          path: '/super-admin/plans',              icon: CreditCard },
      { label: 'Subscriptions',  path: '/super-admin/subscriptions',      icon: ReceiptText },
      { label: 'Billing',        path: '/super-admin/billing',            icon: Wallet },
    ],
  },
  {
    label: 'Insights',
    items: [
      { label: 'Analytics',      path: '/super-admin/analytics',          icon: BarChart3 },
      { label: 'Reports',        path: '/super-admin/reports',            icon: FileText },
      { label: 'Activity Logs',  path: '/super-admin/audit-logs',         icon: ScrollText },
    ],
  },
  {
    label: 'Platform',
    items: [
      { label: 'Support',        path: '/super-admin/support',            icon: Headphones },
      { label: 'Messaging',      path: '/super-admin/messaging',          icon: MessageSquare },
      { label: 'Platform Health',path: '/super-admin/platform-health',    icon: Activity },
      { label: 'Trial Settings', path: '/super-admin/trial-settings',     icon: Clock },
      { label: 'Tax Packages',   path: '/super-admin/tax-packages',       icon: Package },
      { label: 'Settings',       path: '/super-admin/settings',           icon: Settings },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap(g => g.items);

const TENANT_WORKSPACE_NAV = [
  { label: 'Dashboard',     path: 'dashboard',       icon: LayoutDashboard },
  { label: 'Dispatchers',   path: 'dispatchers',     icon: Users },
  { label: 'Drivers',       path: 'drivers',         icon: Users },
  { label: 'Vendors',       path: 'vendors',         icon: Building2 },
  { label: 'Customers',     path: 'customers',       icon: Users },
  { label: 'Team Members',  path: 'team-members',    icon: Users },
  { label: 'Shipments',     path: 'shipments',       icon: Package },
  { label: 'Billing',       path: 'billing',         icon: CreditCard },
  { label: 'Reports',       path: 'reports',         icon: FileText },
  { label: 'Activity Logs', path: 'activity-logs',   icon: ScrollText },
  { label: 'Settings',      path: 'settings',        icon: Settings },
];

export { TENANT_WORKSPACE_NAV };

export default function SuperAdminLayout() {
  const location  = useLocation();
  const navigate  = useNavigate();
  const { signOut, profile } = useAuth();
  const [mobile, setMobile] = useState(false);
  const { status: netStatus, pendingCount } = useOfflineSync(null);
  const [newSupportCount, setNewSupportCount] = useState(0);

  useEffect(() => {
    async function loadNewCount() {
      const { count } = await supabase
        .from('support_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'new');
      setNewSupportCount(count ?? 0);
    }
    loadNewCount();

    const channel = supabase
      .channel('support_requests_inserts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_requests' }, () => { loadNewCount(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'support_requests' }, () => { loadNewCount(); })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  const isTenantWorkspace = location.pathname.startsWith('/super-admin/tenants/');
  const navItem = ALL_NAV.find(n => n.path === location.pathname);
  const breadcrumb = navItem?.label ?? (isTenantWorkspace ? 'Company Workspace' : 'Super Admin');

  return (
    <div className="flex h-screen text-white overflow-hidden" style={{ background: '#0c0c0c' }}>
      {mobile && (
        <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setMobile(false)} />
      )}

      {/* ── Sidebar ── */}
      <aside className={cn(
        'fixed lg:static inset-y-0 left-0 z-50 w-60 flex flex-col transition-transform duration-300 sa-sidebar',
        'border-r',
        mobile ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      )} style={{ borderColor: '#2a2a2a' }}>

        {/* Logo */}
        <div className="h-[60px] flex items-center gap-3 px-5 shrink-0" style={{ borderBottom: '1px solid #2a2a2a' }}>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 sa-icon-glow-blue"
               style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #7c3aed 100%)' }}>
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate leading-tight">CARGOLIO</p>
            <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: '#60a5fa' }}>Super Admin</p>
          </div>
          <button onClick={() => setMobile(false)} className="ml-auto lg:hidden text-white/40 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-3 px-2.5 overflow-y-auto space-y-5">
          {NAV_GROUPS.map(group => (
            <div key={group.label}>
              <p className="px-3 mb-2 text-[9px] font-bold uppercase tracking-widest" style={{ color: '#666666' }}>
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ label, path, icon: Icon }) => {
                  const active = location.pathname === path;
                  const isSupport = path === '/super-admin/support';
                  return (
                    <button
                      key={path}
                      onClick={() => { navigate(path); setMobile(false); }}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all relative',
                        active
                          ? 'text-white sa-nav-active'
                          : 'text-white/40 hover:text-white/80 hover:bg-white/5'
                      )}
                    >
                      <Icon className={cn('w-4 h-4 shrink-0 transition-all', active && 'sa-nav-active-icon text-blue-400')} />
                      <span className="flex-1 text-left text-[13px]">{label}</span>
                      {isSupport && newSupportCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 text-white text-[10px] font-bold rounded-full flex items-center justify-center sa-btn-glow-red"
                              style={{ background: '#ef4444' }}>
                          {newSupportCount > 99 ? '99+' : newSupportCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer: status widget + sign out */}
        <div className="shrink-0 p-3 space-y-2" style={{ borderTop: '1px solid #2a2a2a' }}>
          <div className="px-3 py-3 rounded-xl space-y-1" style={{ background: '#1e1e1e', border: '1px solid #2a2a2a' }}>
            <p className="text-xs font-bold text-white leading-tight">Super Admin Portal</p>
            <p className="text-[10px]" style={{ color: '#888888' }}>Full platform control</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 sa-status-dot-active" />
              <span className="text-[10px] text-emerald-400 font-medium">All systems operational</span>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all"
            style={{ color: '#888888' }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#f87171'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#888888'; }}
          >
            <LogOut className="w-4 h-4" />
            <span className="text-[13px] font-medium">Log Out</span>
          </button>
        </div>
      </aside>

      {/* ── Main ── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="h-[60px] flex items-center px-5 gap-4 shrink-0 sa-header-bg" style={{ borderBottom: '1px solid #2a2a2a' }}>
          <button onClick={() => setMobile(true)} className="lg:hidden p-2 -ml-1 rounded-lg text-white/40 hover:text-white hover:bg-white/5">
            <Menu className="w-5 h-5" />
          </button>

          {/* Search bar (decorative — breadcrumb on mobile) */}
          <div className="hidden md:flex flex-1 max-w-lg items-center gap-3 px-4 py-2 rounded-xl"
               style={{ background: '#1e1e1e', border: '1px solid #2a2a2a' }}>
            <Search className="w-4 h-4 shrink-0" style={{ color: '#666666' }} />
            <span className="text-sm" style={{ color: '#999999' }}>
              {breadcrumb}
            </span>
          </div>
          <div className="flex md:hidden items-center gap-2">
            <span className="text-xs" style={{ color: '#666666' }}>Platform</span>
            <ChevronRight className="w-3 h-3" style={{ color: '#2a2a2a' }} />
            <span className="text-sm font-semibold text-white">{breadcrumb}</span>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <OfflineStatusBar status={netStatus} pendingCount={pendingCount} />

            {/* Notification bell */}
            <button
              className="relative p-2 rounded-xl transition-all"
              style={{ background: '#1e1e1e', border: '1px solid #2a2a2a' }}
              onClick={() => navigate('/super-admin/support')}
            >
              <Bell className="w-4 h-4 text-white/60" />
              {newSupportCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-white text-[9px] font-bold flex items-center justify-center sa-btn-glow-blue"
                      style={{ background: '#3b82f6' }}>
                  {newSupportCount > 9 ? '9+' : newSupportCount}
                </span>
              )}
            </button>

            {/* User badge */}
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl"
                 style={{ background: '#1e1e1e', border: '1px solid #2a2a2a' }}>
              <div className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white sa-icon-glow-blue"
                   style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #7c3aed 100%)' }}>
                {(profile?.first_name?.[0] ?? 'S').toUpperCase()}
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-semibold text-white leading-tight">
                  {profile?.first_name ?? 'Super'} {profile?.last_name ?? 'Admin'}
                </p>
                <p className="text-[10px]" style={{ color: '#888888' }}>Super Admin</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto scrollbar-thin p-6">
          <div className="max-w-[1400px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
