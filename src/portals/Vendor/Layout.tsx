import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Package, Truck, Users, MapPin, FileText, ChartBar as BarChart3, Bell, CircleUser as UserCircle, Menu, X, ChevronDown, LogOut, Building2, Zap, Navigation, ClipboardList, MessageSquare } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

const NAV_ITEMS = [
  { label: 'Dashboard',       path: '/vendor',              icon: LayoutDashboard },
  { label: 'Create Delivery', path: '/vendor/create',       icon: Package },
  { label: 'Shipments',       path: '/vendor/shipments',    icon: Truck },
  { label: 'Live Tracking',   path: '/vendor/tracking',     icon: Navigation },
  { label: 'Manifests',       path: '/vendor/manifests',    icon: ClipboardList },
  { label: 'Drivers',         path: '/vendor/drivers',      icon: Users },
  { label: 'Recipients',      path: '/vendor/recipients',   icon: Users },
  { label: 'Address Book',    path: '/vendor/locations',    icon: MapPin },
  { label: 'Invoices',        path: '/vendor/invoices',     icon: FileText },
  { label: 'Reports',         path: '/vendor/reports',      icon: BarChart3 },
  { label: 'Messages',        path: '/vendor/chat',         icon: MessageSquare },
  { label: 'Notifications',   path: '/vendor/notifications', icon: Bell },
  { label: 'Account',         path: '/vendor/account',      icon: UserCircle },
];

interface VendorProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  address: string | null;
  status: string;
}

export function useVendorProfile() {
  const { user } = useAuth();
  const [vendor, setVendor] = useState<VendorProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    supabase
      .from('vendor_profiles')
      .select('id, name, email, phone, company, address, status')
      .eq('auth_user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        setVendor(data as VendorProfile | null);
        setLoading(false);
      });
    return () => { active = false; };
  }, [user?.id]);

  return { vendor, loading };
}

export default function VendorLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const { vendor } = useVendorProfile();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const initials = [profile?.first_name, profile?.last_name].filter(Boolean).map(n => n![0].toUpperCase()).join('') || 'V';
  const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'Vendor';
  const companyName = vendor?.company ?? vendor?.name ?? 'Vendor Account';

  useEffect(() => {
    if (!vendor?.id) return;
    supabase
      .from('system_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('vendor_id', vendor.id)
      .eq('is_read', false)
      .then(({ count }) => setUnreadCount(count ?? 0));
  }, [vendor?.id, location.pathname]);

  async function handleSignOut() {
    setDropdownOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  }

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setDropdownOpen(false);
    }
    if (dropdownOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  useEffect(() => { setDropdownOpen(false); }, [location.pathname]);
  useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0; }, [location.pathname]);

  function NavItem({ label, path, icon: Icon }: { label: string; path: string; icon: React.ElementType }) {
    const active = location.pathname === path || (path !== '/vendor' && location.pathname.startsWith(path));
    if (collapsed) {
      return (
        <button onClick={() => { navigate(path); setMobileOpen(false); }}
          title={label}
          className={cn('w-10 h-10 mx-auto flex items-center justify-center rounded-lg transition-all relative', active ? 'bg-teal-500/20 text-teal-300' : 'text-white/60 hover:bg-white/5 hover:text-white')}>
          <Icon className="w-5 h-5 shrink-0" />
          {path === '/vendor/notifications' && unreadCount > 0 && (
            <span className="absolute top-1 right-1 w-2 h-2 bg-teal-400 rounded-full" />
          )}
        </button>
      );
    }
    return (
      <div className="relative">
        {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-teal-400 rounded-r-full" />}
        <button onClick={() => { navigate(path); setMobileOpen(false); }}
          className={cn('w-full flex items-center gap-3 pl-5 pr-3 py-2 rounded-lg text-sm font-medium transition-all', active ? 'bg-teal-500/12 text-teal-300' : 'text-white/60 hover:bg-white/5 hover:text-white')}>
          <Icon className="w-4.5 h-4.5 shrink-0" />
          <span className="truncate flex-1 text-left">{label}</span>
          {path === '/vendor/notifications' && unreadCount > 0 && (
            <span className="text-[10px] font-bold bg-teal-400 text-[#0e1410] rounded-full px-1.5 py-0.5 min-w-[18px] text-center">{unreadCount}</span>
          )}
        </button>
      </div>
    );
  }

  const currentPageTitle = NAV_ITEMS.find(n => location.pathname === n.path || (n.path !== '/vendor' && location.pathname.startsWith(n.path)))?.label ?? 'Cargolio';

  return (
    <div className="flex h-screen bg-[#0a0f0d] text-dark-100 overflow-hidden">
      {mobileOpen && <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />}

      {/* Sidebar — sage/charcoal palette to distinguish from dispatcher */}
      <aside className={cn('fixed lg:static inset-y-0 left-0 z-50 bg-[#0e1410] border-r border-teal-950/40 flex flex-col transition-all duration-300', collapsed ? 'w-[68px]' : 'w-60', mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}>
        <div className={cn('relative border-b border-teal-950/30 shrink-0 flex flex-col items-center', collapsed ? 'pt-2.5 pb-2 px-2' : 'pt-3 pb-2.5 px-4')}>
          <button onClick={() => setCollapsed(v => !v)} title={collapsed ? 'Expand' : 'Collapse'}
            className="hidden lg:flex absolute top-2 right-2 w-5 h-5 items-center justify-center rounded text-white/30 hover:text-white/70 hover:bg-white/8 transition-colors">
            <ChevronDown className={cn('w-3 h-3 transition-transform duration-300', collapsed ? 'rotate-90' : '-rotate-90')} />
          </button>
          <button onClick={() => setMobileOpen(false)} className="absolute right-2 top-2 lg:hidden text-white/40 hover:text-white p-1 rounded">
            <X className="w-4 h-4" />
          </button>
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio"
            className={cn('object-contain mx-auto', collapsed ? 'h-7 w-auto max-w-[46px]' : 'h-9 w-auto max-w-[164px]')} />
          {!collapsed && (
            <span className="mt-1.5 text-[9px] font-semibold uppercase tracking-widest text-teal-400/60">Vendor Portal</span>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto py-3 scrollbar-dark px-2">
          <div className="space-y-0.5">
            {NAV_ITEMS.map(item => <NavItem key={item.path} {...item} />)}
          </div>
        </nav>

        {!collapsed && vendor && (
          <div className="px-4 py-3 border-t border-teal-950/30 shrink-0">
            <p className="text-[10px] text-white/30 font-medium uppercase tracking-wider mb-1">Vendor Status</p>
            <div className="flex items-center gap-2">
              <span className={cn('w-2 h-2 rounded-full', vendor.status === 'active' ? 'bg-teal-400' : 'bg-amber-400')} />
              <span className="text-xs text-white/60 capitalize">{vendor.status}</span>
            </div>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="relative h-[60px] bg-[#0e1410] border-b border-teal-950/40 flex items-center px-4 lg:px-6 shrink-0 gap-4">
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 -ml-1 rounded-lg text-white/40 hover:bg-white/5 hover:text-white">
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-bold text-white/70 hidden sm:block">{currentPageTitle}</span>
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={() => navigate('/vendor/notifications')} className="relative p-2 rounded-lg text-white/40 hover:bg-white/5 hover:text-white transition-colors">
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-teal-400 rounded-full" />}
            </button>

            <div className="relative" ref={dropdownRef}>
              <button onClick={() => setDropdownOpen(v => !v)}
                className={cn('flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl transition-all duration-150', dropdownOpen ? 'bg-white/5 ring-1 ring-teal-400/30' : 'hover:bg-white/5')}>
                <div className="w-7 h-7 rounded-lg bg-teal-500/15 border border-teal-500/25 flex items-center justify-center text-teal-300 text-[11px] font-bold select-none">{initials}</div>
                <ChevronDown className={cn('w-3.5 h-3.5 text-white/40 transition-transform duration-200', dropdownOpen && 'rotate-180')} />
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] w-72 z-50 bg-[#131617] border border-teal-500/20 rounded-2xl shadow-2xl shadow-black/70 animate-[dropdownIn_0.15s_ease-out]">
                  <div className="p-4 border-b border-teal-500/20">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/20 flex items-center justify-center">
                        <Building2 className="w-4 h-4 text-teal-300" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-white truncate">{companyName}</p>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-teal-500/10 text-teal-300 border border-teal-500/20 mt-0.5">
                          <Zap className="w-2.5 h-2.5" /> Vendor
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.02]">
                      <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/25 flex items-center justify-center text-teal-300 text-xs font-bold shrink-0 select-none">{initials}</div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{displayName}</p>
                        {profile?.email && <p className="text-[10px] text-white/40 truncate">{profile.email}</p>}
                      </div>
                    </div>
                  </div>
                  <div className="p-2 space-y-0.5">
                    <button onClick={() => { setDropdownOpen(false); navigate('/vendor/account'); }}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all text-white/60 hover:bg-white/5 hover:text-white">
                      <UserCircle className="w-4 h-4 shrink-0" /> Account Settings
                    </button>
                    <button onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all text-white/60 hover:bg-red-500/10 hover:text-red-400 group">
                      <LogOut className="w-4 h-4 shrink-0 group-hover:text-red-400 transition-colors" /><span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 overflow-y-auto scrollbar-thin p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
