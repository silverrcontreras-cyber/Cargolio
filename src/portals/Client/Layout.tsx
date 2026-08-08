import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Package, LayoutDashboard, Headphones, LogOut, User } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../lib/auth';
import OfflineStatusBar from '../../components/OfflineStatusBar';
import { useOfflineSync } from '../../lib/offlineSync';

const NAV = [
  { label: 'Dashboard',  path: '/client',         icon: LayoutDashboard },
  { label: 'My Orders',  path: '/client/orders',  icon: Package },
  { label: 'Support',    path: '/client/support', icon: Headphones },
  { label: 'Profile',    path: '/client/profile', icon: User },
];

export default function ClientLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const { status: netStatus, pendingCount } = useOfflineSync(profile?.tenant_id);

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  const tenantColor = profile?.tenant?.primary_color ?? '#3b82f6';

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white flex flex-col">
      {/* Header */}
      <header className="h-14 border-b border-white/8 flex items-center px-5 gap-4 sticky top-0 z-40 bg-[#0a0d14]">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: tenantColor + '20', border: `1px solid ${tenantColor}40` }}>
            <Package className="w-4 h-4" style={{ color: tenantColor }} />
          </div>
          <span className="text-sm font-bold truncate">{profile?.tenant?.name ?? 'Cargolio'}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wider"
            style={{ background: tenantColor + '15', color: tenantColor }}>
            Client
          </span>
        </div>

        <nav className="flex items-center gap-1">
          <OfflineStatusBar status={netStatus} pendingCount={pendingCount} />
          {NAV.map(({ label, path, icon: Icon }) => {
            const active = location.pathname === path;
            return (
              <button key={path} onClick={() => navigate(path)}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                  active ? 'text-white' : 'text-white/40 hover:text-white hover:bg-white/5')}
                style={active ? { background: tenantColor + '15', color: tenantColor } : {}}>
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
          <button onClick={handleSignOut} className="p-2 rounded-lg text-white/30 hover:text-red-400 hover:bg-white/5 transition-colors ml-1">
            <LogOut className="w-4 h-4" />
          </button>
        </nav>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-5 py-6">
        <Outlet />
      </main>
    </div>
  );
}
