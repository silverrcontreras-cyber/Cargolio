import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Truck, Package, Store, CircleUser as UserCircle,
  FileText, CreditCard, ChartBar as BarChart3, ChartBar as FileBarChart,
  Bell, Circle as HelpCircle, Menu, X,
  ChevronDown, LogOut, Search, Zap, DollarSign, MessageSquare,
  Sun, Moon, SunDim, Map, CalendarDays, Bot, FlaskConical,
  Navigation, Landmark, Building2, Users, ShieldCheck, Plug, BookUser, ArrowLeftRight,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { useAuth, hasPermission, type Permission } from '../lib/auth';
import TrialBanner from './TrialBanner';
import TrialExpiredScreen from './TrialExpiredScreen';
import OfflineStatusBar from './OfflineStatusBar';
import { useOfflineSync } from '../lib/offlineSync';
import OnboardingTour from './OnboardingTour';
import type { Delivery } from '../data/mockData';
import { supabase } from '../lib/supabase';
import { useHeaderBadges } from '../lib/useHeaderBadges';

const navSections = [
  {
    title: 'Operations',
    collapsible: false,
    items: [
      { label: 'Dashboard',       path: '/',             icon: LayoutDashboard },
      { label: 'Live Dispatch',   path: '/dispatch',     icon: Zap },
      { label: 'Route Dispatch',  path: '/routes',       icon: Map },
      { label: 'Create Delivery', path: '/deliveries',   icon: Package },
      { label: 'Address Book',    path: '/address-book', icon: BookUser },
      { label: 'Drivers',         path: '/drivers',      icon: Truck },
      { label: 'Vendors',         path: '/vendors',      icon: Store },
      { label: 'Recipients',      path: '/customers',    icon: UserCircle },
      { label: 'Calendar',        path: '/calendar',     icon: CalendarDays },
    ],
  },
  {
    title: 'Communication',
    collapsible: false,
    items: [
      { label: 'Live Chat',     path: '/live-chat',     icon: MessageSquare },
      { label: 'AI Assistant',  path: '/ai-assistant',  icon: Bot },
      { label: 'Notifications', path: '/notifications', icon: Bell },
      { label: 'Support',       path: '/support',       icon: HelpCircle },
    ],
  },
  {
    title: 'Finance',
    collapsible: false,
    items: [
      { label: 'Invoices',  path: '/invoices',  icon: FileText },
      { label: 'Payments',  path: '/payments',  icon: CreditCard, permission: 'payments' as Permission },
      { label: 'Rates',     path: '/pricing',   icon: DollarSign, permission: 'rates' as Permission },
    ],
  },
  {
    title: 'Hub & Transfer',
    collapsible: false,
    items: [
      { label: 'Hubs',            path: '/hubs',       icon: Building2 },
      { label: 'Transfers',       path: '/transfers',  icon: ArrowLeftRight },
      { label: 'Automation Rules', path: '/automation', icon: Zap },
    ],
  },
  {
    title: 'Insights',
    collapsible: true,
    items: [
      { label: 'Analytics',  path: '/analytics',  icon: BarChart3 },
      { label: 'Reports',    path: '/reports',    icon: FileBarChart, permission: 'reports' as Permission },
      { label: 'Tax Center', path: '/tax-center', icon: Landmark, permission: 'tax_center' as Permission },
    ],
  },
];

const allNavItems = navSections.flatMap((s) => s.items);

// Items that also appear in page-title lookup but live in the dropdown
const dropdownNavItems = [
  { label: 'Company Settings',       path: '/settings',      permission: 'company_settings' as Permission },
  { label: 'Security Center',        path: '/security-center', permission: 'company_settings' as Permission },
  { label: 'Users & Permissions',    path: '/team-members',  permission: 'user_management' as Permission },
  { label: 'Roles & Permissions',    path: '/roles-permissions' },
  { label: 'Subscription & Billing', path: '/subscription',  permission: 'billing' as Permission },
  { label: 'Integrations',           path: '/integrations'  },
  { label: 'AI Agents',              path: '/ai-agents'     },
  { label: 'Demo Sandbox',           path: '/demo'          },
  { label: 'Online Order Forms',     path: '/online-orders' },
  { label: 'User Roles',             path: '/user-roles'    },
];

export default function Layout() {
  const [collapsed, setCollapsed]     = useState(false);
  const [mobileOpen, setMobileOpen]   = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    Insights: false,
  });
  const [theme, setTheme] = useState<'dark' | 'medium' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('theme');
      if (saved === 'dark' || saved === 'medium' || saved === 'light') return saved;
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
  });
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef                     = useRef<HTMLDivElement>(null);
  const mainRef                         = useRef<HTMLElement>(null);

  // Track shipment search
  const [trackQuery, setTrackQuery]   = useState('');
  const [trackResults, setTrackResults] = useState<Delivery[]>([]);
  const [trackOpen, setTrackOpen]     = useState(false);
  const [trackFocused, setTrackFocused] = useState(false);
  const trackRef                      = useRef<HTMLDivElement>(null);
  const trackDebounce                 = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live clock — updates every second on the dashboard
  const [liveDateTime, setLiveDateTime] = useState('');
  useEffect(() => {
    function format() {
      const d = new Date();
      const date = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      return `${date} • ${time}`;
    }
    setLiveDateTime(format());
    const id = setInterval(() => setLiveDateTime(format()), 1000);
    return () => clearInterval(id);
  }, []);

  const location  = useLocation();
  const navigate  = useNavigate();
  const { signOut, profile } = useAuth();
  const { status: netStatus, pendingCount } = useOfflineSync(profile?.tenant_id);
  const { unreadNotifications, unreadChats } = useHeaderBadges();

  // Role helpers available for conditional rendering

  // Company management menu item

  // Computed user display
  const initials = [profile?.first_name, profile?.last_name]
    .filter(Boolean)
    .map(n => n![0].toUpperCase())
    .join('') || 'U';
  const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'My Account';

  async function handleSignOut() {
    setDropdownOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  }

  function handleDropdownNav(path: string) {
    setDropdownOpen(false);
    navigate(path);
  }

  // Close dropdown on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    if (dropdownOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  // Close dropdown on route change
  useEffect(() => { setDropdownOpen(false); }, [location.pathname]);

  // Scroll main content to top on every route change
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [location.pathname]);

  function scrollToTop() {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }

  useEffect(() => {
    document.documentElement.classList.remove('light', 'medium');
    if (theme === 'light') document.documentElement.classList.add('light');
    else if (theme === 'medium') document.documentElement.classList.add('medium');
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const handler = (e: MediaQueryListEvent) => {
      if (localStorage.getItem('theme') === null) setTheme(e.matches ? 'light' : 'dark');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  function toggleTheme() {
    document.documentElement.classList.add('theme-switching');
    setTheme(t => t === 'dark' ? 'medium' : t === 'medium' ? 'light' : 'dark');
    setTimeout(() => document.documentElement.classList.remove('theme-switching'), 350);
  }

  useEffect(() => {
    navSections.forEach(section => {
      if (section.collapsible && section.items.some(i => location.pathname === i.path)) {
        setOpenSections(s => ({ ...s, [section.title]: true }));
      }
    });
  }, [location.pathname]);

  function NavItem({ label, path, icon: Icon }: { label: string; path: string; icon: React.ElementType }) {
    const active = location.pathname === path;
    if (collapsed) {
      return (
        <button
          data-tour={path}
          onClick={() => { navigate(path); setMobileOpen(false); scrollToTop(); }}
          title={label}
          className={cn(
            'w-10 h-10 mx-auto flex items-center justify-center rounded-lg transition-all',
            active
              ? 'bg-blue-500/20 text-white'
              : 'text-white/70 hover:bg-white/5 hover:text-white'
          )}
        >
          <Icon className="w-5 h-5 shrink-0" />
        </button>
      );
    }
    return (
      <div className="relative">
        {active && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-blue-500 rounded-r-full" />
        )}
        <button
          data-tour={path}
          onClick={() => { navigate(path); setMobileOpen(false); scrollToTop(); }}
          className={cn(
            'w-full flex items-center gap-3 pl-5 pr-3 py-2 rounded-lg text-sm font-medium transition-all',
            active
              ? 'bg-blue-500/15 text-white'
              : 'text-white/70 hover:bg-white/5 hover:text-white'
          )}
        >
          <Icon className="w-4.5 h-4.5 shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      </div>
    );
  }

  function getPageTitle(path: string) {
    const exact = [...allNavItems, ...dropdownNavItems].find(n => n.path === path);
    if (exact) return exact.label;
    if (path.startsWith('/drivers/')) return 'Driver Profile';
    return 'Cargolio';
  }

  // ── Track shipment search ────────────────────────────────────────────────────

  function searchDeliveries(q: string) {
    if (q.length < 2) { setTrackResults([]); setTrackOpen(false); return; }
    // Search Supabase delivery_orders (tenant-scoped via RLS)
    supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, status, customer_name, delivery_address, assigned_driver_name, revenue, estimated_delivery')
      .or(`order_number.ilike.%${q}%,customer_name.ilike.%${q}%,shipment_number.ilike.%${q}%`)
      .limit(6)
      .then(({ data }) => {
        const dbRows: Delivery[] = (data ?? []).map(r => ({
          id: r.id,
          trackingNumber: r.order_number,
          shipmentNumber: r.shipment_number ?? undefined,
          customerName: r.customer_name ?? '',
          deliveryAddress: r.delivery_address ?? '',
          status: r.status as Delivery['status'],
          driverName: r.assigned_driver_name ?? undefined,
          driverId: undefined as string | undefined,
          amount: r.revenue ?? 0,
          estimatedDelivery: r.estimated_delivery ?? '',
          customerPhone: '', pickupAddress: '', pickupCoords: { lat: 0, lng: 0 },
          vendorId: '', vendorName: '', weight: 0, createdAt: '',
        }));
        setTrackResults(dbRows);
        setTrackOpen(true);
      });
  }

  function handleTrackInput(e: React.ChangeEvent<HTMLInputElement>) {
    const q = e.target.value;
    setTrackQuery(q);
    if (trackDebounce.current) clearTimeout(trackDebounce.current);
    trackDebounce.current = setTimeout(() => searchDeliveries(q), 220);
  }

  function handleTrackSelect(trackingNumber: string) {
    setTrackQuery('');
    setTrackOpen(false);
    setTrackFocused(false);
    navigate(`/?track=${encodeURIComponent(trackingNumber)}`);
  }

  function handleTrackKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && trackResults.length > 0) {
      handleTrackSelect(trackResults[0].trackingNumber);
    }
    if (e.key === 'Escape') { setTrackOpen(false); setTrackFocused(false); }
  }

  // Close tracking dropdown on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (trackRef.current && !trackRef.current.contains(e.target as Node)) {
        setTrackOpen(false);
        setTrackFocused(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const STATUS_COLORS: Record<string, string> = {
    in_transit:       'text-blue-400',
    out_for_delivery: 'text-amber-400',
    delivered:        'text-emerald-400',
    picked_up:        'text-sky-400',
    pending:          'text-white/40',
    failed:           'text-red-400',
    cancelled:        'text-red-400',
    new:              'text-brand-400',
    active:           'text-blue-400',
    completed:        'text-emerald-400',
  };
  const STATUS_LABELS: Record<string, string> = {
    in_transit: 'In Transit', out_for_delivery: 'Out for Delivery',
    delivered: 'Delivered', picked_up: 'Picked Up',
    pending: 'Awaiting Acceptance', failed: 'Failed', cancelled: 'Cancelled',
    new: 'New', active: 'In Transit', completed: 'Completed',
  };

  const currentPageTitle = getPageTitle(location.pathname);

  // Company management menu item
  function CompanyMenuItem({ icon: Icon, label, path }: { icon: React.ElementType; label: string; path: string }) {
    const active = location.pathname === path;
    return (
      <button
        onClick={() => handleDropdownNav(path)}
        className={cn(
          'w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all group',
          active
            ? 'bg-brand-500/10 text-brand-400'
            : 'text-white/70 hover:bg-white/6 hover:text-white'
        )}
      >
        <div className={cn(
          'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors',
          active ? 'bg-blue-500/20' : 'bg-dark-700/80 group-hover:bg-dark-700'
        )}>
          <Icon className={cn('w-3.5 h-3.5', active ? 'text-white' : 'text-dark-400 group-hover:text-white')} />
        </div>
        <span className="flex-1 text-left">{label}</span>
        {active && <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />}
      </button>
    );
  }

  return (
    <div className="flex h-screen bg-dark-950 text-dark-100 overflow-hidden">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed lg:static inset-y-0 left-0 z-50 bg-dark-900 border-r border-dark-700 flex flex-col transition-all duration-300',
          collapsed ? 'w-[68px]' : 'w-60',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Logo / Branding ─ centered, always visible */}
        <div className={cn(
          'relative border-b border-dark-700 shrink-0 flex flex-col items-center',
          collapsed ? 'pt-2.5 pb-2 px-2' : 'pt-3 pb-2.5 px-4'
        )}>
          {/* Desktop collapse / expand toggle */}
          <button
            onClick={() => setCollapsed(v => !v)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex absolute top-2 right-2 w-5 h-5 items-center justify-center rounded text-white/30 hover:text-white/70 hover:bg-white/8 transition-colors"
          >
            <ChevronDown className={cn(
              'w-3 h-3 transition-transform duration-300',
              collapsed ? 'rotate-90' : '-rotate-90'
            )} />
          </button>

          {/* Mobile close */}
          <button
            onClick={() => setMobileOpen(false)}
            className="absolute right-2 top-2 lg:hidden text-dark-400 hover:text-white p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Logo image */}
          {profile?.tenant?.logo_url ? (
            <img
              src={profile.tenant.logo_url}
              alt={profile.tenant.name}
              className={cn('object-contain mx-auto', collapsed ? 'h-8 w-8 rounded' : 'h-10 w-auto max-w-[160px]')}
            />
          ) : (
            <img
              src="/Cargolio_FINISHED_LOGO.png"
              alt="Cargolio"
              className={cn('object-contain mx-auto', collapsed ? 'h-7 w-auto max-w-[46px]' : 'h-9 w-auto max-w-[164px]')}
            />
          )}

        </div>

        {/* Nav sections */}
        <nav className="flex-1 overflow-y-auto py-3 scrollbar-dark">
          {navSections.map((section, si) => {
            const isOpen = !section.collapsible || openSections[section.title];
            const hasActive = section.items.some(i => location.pathname === i.path);

            return (
              <div key={section.title} className={cn('px-2', si > 0 && 'mt-1')}>
                {!collapsed && (
                  section.collapsible ? (
                    <button
                      onClick={() => setOpenSections(s => ({ ...s, [section.title]: !s[section.title] }))}
                      className="w-full flex items-center justify-between px-3 pt-3 pb-1.5 rounded-lg group transition-colors hover:bg-white/5"
                    >
                      <span className={cn(
                        'text-[10px] font-semibold uppercase tracking-widest transition-colors',
                        hasActive ? 'text-brand-400' : 'text-white/40 group-hover:text-white/70'
                      )}>
                        {section.title}
                      </span>
                      <ChevronDown className={cn(
                        'w-3 h-3 transition-all duration-200',
                        hasActive ? 'text-brand-400' : 'text-white/30 group-hover:text-white/50',
                        isOpen ? 'rotate-0' : '-rotate-90'
                      )} />
                    </button>
                  ) : (
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-white/40 px-3 pt-3 pb-1.5">
                      {section.title}
                    </p>
                  )
                )}
                {collapsed && si > 0 && (
                  <div className="my-2 mx-auto w-6 border-t border-dark-700/50" />
                )}
                {(collapsed || isOpen) && (
                  <div className={cn('space-y-0.5', collapsed && 'flex flex-col items-center gap-0.5')}>
                    {section.items.filter(item => !('permission' in item) || !item.permission || hasPermission(profile, item.permission)).map((item) => (
                      <NavItem key={item.path} {...item} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="relative h-[60px] bg-dark-900 border-b border-dark-700 flex items-center px-4 lg:px-6 shrink-0 gap-4">

          {/* Left */}
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-dark-400 hover:bg-dark-800 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-white/70 shrink-0">{currentPageTitle}</span>
              {location.pathname === '/' && (
                <>
                  <span className="text-dark-600 text-sm shrink-0">•</span>
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shrink-0" />
                  <span className="text-xs text-white/60 font-medium truncate">{liveDateTime}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex-1" />

          {/* Right */}
          <div className="flex items-center gap-1.5 shrink-0">
            <OfflineStatusBar status={netStatus} pendingCount={pendingCount} />

            {/* Track Shipment */}
            <div ref={trackRef} className="relative">
              <div className={cn(
                'flex items-center rounded-lg px-3 py-1.5 border gap-2 transition-all duration-200',
                trackFocused
                  ? 'bg-dark-800 border-dark-700 w-64'
                  : 'bg-dark-800 border-dark-700 w-48',
              )}>
                <Navigation className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <input
                  type="text"
                  value={trackQuery}
                  onChange={handleTrackInput}
                  onFocus={() => { setTrackFocused(true); if (trackQuery.length >= 2) setTrackOpen(true); }}
                  onKeyDown={handleTrackKey}
                  placeholder="Track Shipment"
                  className="bg-transparent border-none outline-none text-sm text-white placeholder-gray-500 w-full"
                />
                {trackQuery && (
                  <button onClick={() => { setTrackQuery(''); setTrackResults([]); setTrackOpen(false); }}
                    className="text-white/30 hover:text-white transition-colors shrink-0">
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Dropdown */}
              {trackOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-80 bg-dark-900 border border-dark-700 rounded-xl shadow-2xl z-50 overflow-hidden">
                  {trackResults.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-white/30">
                      <Search className="w-5 h-5 mx-auto mb-2 opacity-40" />
                      No shipments found for "{trackQuery}"
                    </div>
                  ) : (
                    <>
                      <div className="px-3 py-2 border-b border-dark-700 flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-white/30 uppercase tracking-wider">
                          {trackResults.length} result{trackResults.length !== 1 ? 's' : ''}
                        </span>
                        <span className="text-[10px] text-white/20">Enter to select first</span>
                      </div>
                      {trackResults.map(r => {
                        const eta = r.estimatedDelivery
                          ? Math.max(0, Math.round((new Date(r.estimatedDelivery).getTime() - Date.now()) / 60000))
                          : null;
                        return (
                          <button key={r.id}
                            onClick={() => handleTrackSelect(r.trackingNumber)}
                            className="w-full px-3 py-3 hover:bg-white/4 transition-colors text-left border-b border-dark-700 last:border-0">
                            <div className="flex items-center justify-between mb-1">
                              <div>
                                <span className="text-xs font-bold text-white font-mono">{r.trackingNumber}</span>
                                {r.shipmentNumber && (
                                  <span className="ml-2 text-[10px] font-mono text-brand-400">{r.shipmentNumber}</span>
                                )}
                              </div>
                              <span className={cn('text-[10px] font-semibold', STATUS_COLORS[r.status] ?? 'text-white/40')}>
                                {STATUS_LABELS[r.status] ?? r.status}
                              </span>
                            </div>
                            <p className="text-xs text-white/70 font-medium truncate">{r.customerName}</p>
                            {r.deliveryAddress && (
                              <p className="text-[10px] text-white/30 truncate mt-0.5">{r.deliveryAddress}</p>
                            )}
                            <div className="flex items-center gap-3 mt-1.5">
                              {r.driverName && (
                                <span className="flex items-center gap-1 text-[10px] text-white/40">
                                  <Truck className="w-2.5 h-2.5" />
                                  {r.driverName}
                                </span>
                              )}
                              {eta !== null && eta > 0 && (
                                <span className="flex items-center gap-1 text-[10px] text-emerald-400/70">
                                  <Navigation className="w-2.5 h-2.5" />
                                  ETA {eta} min
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to dim mode' : theme === 'medium' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-dark-400 hover:bg-dark-800 hover:text-white transition-colors"
            >
              {theme === 'dark' ? <SunDim className="w-4.5 h-4.5" /> : theme === 'medium' ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>

            {/* Chat */}
            <button
              onClick={() => navigate('/live-chat')}
              className="relative p-2 rounded-lg text-dark-400 hover:bg-dark-800 hover:text-white transition-colors"
              title="Live Chat"
            >
              <MessageSquare className="w-5 h-5" />
              {unreadChats > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-dark-900">
                  {unreadChats > 99 ? '99+' : unreadChats}
                </span>
              )}
            </button>

            {/* Bell */}
            <button
              onClick={() => navigate('/notifications')}
              className="relative p-2 rounded-lg text-dark-400 hover:bg-dark-800 hover:text-white transition-colors"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-dark-900">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>

            {/* ── Company Management Dropdown ── */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setDropdownOpen(v => !v)}
                className={cn(
                  'flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl transition-all duration-150',
                  dropdownOpen
                    ? 'bg-dark-800 ring-1 ring-brand-500/30'
                    : 'hover:bg-dark-800/60'
                )}
              >
                {/* Avatar */}
                <div className="w-7 h-7 rounded-lg bg-brand-500/15 border border-brand-500/25 flex items-center justify-center text-brand-400 text-[11px] font-bold select-none">
                  {initials}
                </div>
                <ChevronDown className={cn(
                  'w-3.5 h-3.5 text-dark-400 transition-transform duration-200',
                  dropdownOpen && 'rotate-180'
                )} />
              </button>

              {/* Dropdown panel */}
              {dropdownOpen && (
                <div className={cn(
                  'absolute right-0 top-[calc(100%+8px)] w-72 z-50',
                  'bg-[#161616] border border-blue-500/40 rounded-2xl shadow-2xl shadow-black/70',
                  'origin-top-right',
                  'animate-[dropdownIn_0.15s_ease-out]'
                )}>

                  {/* Company header */}
                  <div className="p-4 border-b border-blue-500/40">
                    {/* Logo + company name + plan */}
                    <div className="flex items-center gap-3 mb-3">
                      {profile?.tenant?.logo_url ? (
                        <img src={profile.tenant.logo_url} alt={profile.tenant.name} className="h-8 w-8 rounded-lg object-contain bg-dark-700" />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-brand-500/15 border border-brand-500/20 flex items-center justify-center">
                          <Building2 className="w-4 h-4 text-brand-400" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-white truncate">{profile?.tenant?.name ?? 'Your Company'}</p>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-brand-500/10 text-brand-400 border border-brand-500/20 mt-0.5">
                          <Zap className="w-2.5 h-2.5" />
                          {profile?.tenant?.subscription_tier ?? 'Free'} Plan
                        </span>
                      </div>
                    </div>

                    {/* Admin user info */}
                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-dark-800/60">
                      <div className="w-8 h-8 rounded-lg bg-brand-500/15 border border-brand-500/25 flex items-center justify-center text-brand-400 text-xs font-bold shrink-0 select-none">
                        {initials}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{displayName}</p>
                        {profile?.email && (
                          <p className="text-[10px] text-dark-400 truncate">{profile.email}</p>
                        )}
                      </div>
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-dark-500 shrink-0">
                        {profile?.role?.replace(/_/g, ' ') ?? 'User'}
                      </span>
                    </div>
                  </div>

                  {/* Company section */}
                  <div className="p-2">
                    <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-dark-600">Company</p>
                    <div className="space-y-0.5">
                      {dropdownNavItems.filter(item => !item.permission || hasPermission(profile, item.permission)).map(item => {
                        const iconMap: Record<string, React.ElementType> = {
                          '/settings': Building2, '/security-center': ShieldCheck, '/team-members': Users, '/roles-permissions': ShieldCheck,
                          '/subscription': CreditCard, '/integrations': Plug, '/ai-agents': Bot,
                          '/demo': FlaskConical, '/online-orders': FileText, '/user-roles': Users,
                        };
                        const Icon = iconMap[item.path] ?? Building2;
                        const labelMap: Record<string, string> = { '/team-members': 'Users & Permissions' };
                        return <CompanyMenuItem key={item.path} icon={Icon} label={labelMap[item.path] ?? item.label} path={item.path} />;
                      })}
                    </div>
                  </div>

                  {/* Log out */}
                  <div className="border-t border-blue-500/40 p-2">
                    <button
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all text-white/60 hover:bg-red-500/10 hover:text-red-400 group"
                    >
                      <LogOut className="w-4 h-4 shrink-0 group-hover:text-red-400 transition-colors" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <TrialBanner />

        <main ref={mainRef} className="flex-1 overflow-y-auto scrollbar-thin p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
      <TrialExpiredScreen />
      <OnboardingTour />
    </div>
  );
}
