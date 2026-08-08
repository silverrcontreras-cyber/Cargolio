import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Truck, Package, MapPin, User, LogOut, Menu } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../lib/auth';
import OfflineStatusBar from '../../components/OfflineStatusBar';
import { useOfflineSync } from '../../lib/offlineSync';
import { useDriverGPS } from '../../lib/useDriverGPS';

const NAV = [
  { label: 'My Deliveries', path: '/driver',         icon: Package },
  { label: 'Live Map',      path: '/driver/map',      icon: MapPin },
  { label: 'Profile',       path: '/driver/profile',  icon: User },
];

export default function DriverLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const [mobileNav, setMobileNav] = useState(false);
  const { status: netStatus, pendingCount } = useOfflineSync(profile?.tenant_id);
  useDriverGPS();

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  const tenantColor = profile?.tenant?.primary_color ?? '#3b82f6';

  return (
    <div className="flex flex-col min-h-screen bg-[#0a0d14] text-white">
      {/* Top bar */}
      <header className="h-14 border-b border-white/8 flex items-center px-4 gap-3 shrink-0 sticky top-0 z-40 bg-[#0a0d14]">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: tenantColor + '20', border: `1px solid ${tenantColor}40` }}>
            <Truck className="w-4 h-4" style={{ color: tenantColor }} />
          </div>
          <span className="text-sm font-bold text-white truncate">
            {profile?.tenant?.name ?? 'Cargolio'}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wider ml-1"
            style={{ background: tenantColor + '15', color: tenantColor }}>
            Driver
          </span>
        </div>

        <OfflineStatusBar status={netStatus} pendingCount={pendingCount} />

        <button onClick={() => setMobileNav(v => !v)} className="p-2 rounded-lg text-white/40 hover:bg-white/8 hover:text-white transition-colors sm:hidden">
          <Menu className="w-5 h-5" />
        </button>

        {/* Desktop nav */}
        <nav className="hidden sm:flex items-center gap-1">
          {NAV.map(({ label, path, icon: Icon }) => {
            const active = location.pathname === path;
            return (
              <button key={path} onClick={() => navigate(path)}
                className={cn('flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                  active ? 'text-white' : 'text-white/40 hover:text-white hover:bg-white/5')}
                style={active ? { background: tenantColor + '15', color: tenantColor } : {}}>
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
          <button onClick={handleSignOut} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-white/30 hover:text-red-400 hover:bg-white/5 transition-colors ml-2">
            <LogOut className="w-4 h-4" />
          </button>
        </nav>
      </header>

      {/* Mobile nav */}
      {mobileNav && (
        <div className="sm:hidden border-b border-white/8 bg-[#0d1017] px-4 py-3 space-y-1">
          {NAV.map(({ label, path, icon: Icon }) => {
            const active = location.pathname === path;
            return (
              <button key={path} onClick={() => { navigate(path); setMobileNav(false); }}
                className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
                  active ? 'text-white' : 'text-white/40 hover:text-white hover:bg-white/5')}
                style={active ? { background: tenantColor + '15', color: tenantColor } : {}}>
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
          <button onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-red-400/60 hover:text-red-400 hover:bg-white/5 transition-colors">
            <LogOut className="w-4 h-4" /> Log Out
          </button>
        </div>
      )}

      <main className="flex-1 p-4 max-w-2xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
}
