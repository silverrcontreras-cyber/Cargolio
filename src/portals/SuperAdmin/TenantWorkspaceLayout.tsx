import { useEffect, useState, useCallback } from 'react';
import { Outlet, useNavigate, useParams, Link } from 'react-router-dom';
import {
  LayoutDashboard, Users, Building2, Package, CreditCard, FileText,
  ScrollText, Settings, ChevronRight, ArrowLeft, Truck, ShoppingBag,
  ShieldAlert, Ban, Archive,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';

const SUB_NAV = [
  { label: 'Dashboard',     path: 'dashboard',       icon: LayoutDashboard },
  { label: 'Dispatchers',   path: 'dispatchers',     icon: Users },
  { label: 'Drivers',       path: 'drivers',         icon: Truck },
  { label: 'Vendors',       path: 'vendors',         icon: Building2 },
  { label: 'Customers',     path: 'customers',       icon: ShoppingBag },
  { label: 'Team Members',  path: 'team-members',    icon: Users },
  { label: 'Shipments',     path: 'shipments',       icon: Package },
  { label: 'Billing',       path: 'billing',         icon: CreditCard },
  { label: 'Reports',       path: 'reports',         icon: FileText },
  { label: 'Activity Logs', path: 'activity-logs',   icon: ScrollText },
  { label: 'Settings',      path: 'settings',        icon: Settings },
];

export interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  email: string | null;
  phone: string | null;
  owner_first_name: string | null;
  owner_last_name: string | null;
  subscription_status: string;
  subscription_tier: string;
  plan_id: string | null;
  trial_starts_at: string | null;
  trial_ends_at: string | null;
  trial_lifetime_access: boolean;
  is_own_tenant: boolean;
  created_at: string;
  lifecycle_status: string;
  is_test_company: boolean;
  api_enabled: boolean;
  suspended_reason: string | null;
  last_login_at: string | null;
  invited_admin_email: string | null;
}

export default function TenantWorkspaceLayout() {
  const { tenantId } = useParams<{ tenantId: string }>();
  const navigate = useNavigate();
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const loadTenant = useCallback(() => {
    if (!tenantId) return;
    return supabase
      .from('tenants')
      .select('id, name, slug, logo_url, primary_color, email, phone, owner_first_name, owner_last_name, subscription_status, subscription_tier, plan_id, trial_starts_at, trial_ends_at, trial_lifetime_access, is_own_tenant, created_at, lifecycle_status, is_test_company, api_enabled, suspension_reason, last_login_at, invited_admin_email')
      .eq('id', tenantId)
      .maybeSingle()
      .then(({ data }) => {
        setTenant(data as TenantInfo | null);
        setLoading(false);
      });
  }, [tenantId]);

  useEffect(() => { loadTenant(); }, [loadTenant]);

  // Determine active sub-nav from URL
  const pathSegments = window.location.pathname.split('/');
  const activeSub = pathSegments[pathSegments.length - 1] || 'dashboard';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!tenant) {
    return (
      <div className="text-center py-16">
        <p className="text-white/40">Company not found.</p>
        <Link to="/super-admin/tenants" className="text-red-400 text-sm mt-2 inline-block">← Back to Companies</Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Breadcrumb + tenant header */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs text-white/30">
          <Link to="/super-admin/tenants" className="hover:text-white/60 transition-colors">Companies</Link>
          <ChevronRight className="w-3 h-3" />
          <span className="text-white/60 font-medium">{tenant.name}</span>
        </div>

        <div className="flex items-center gap-4">
          <button onClick={() => navigate('/super-admin/tenants')}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
          {tenant.logo_url ? (
            <img src={tenant.logo_url} alt={tenant.name} className="w-12 h-12 rounded-xl object-cover" />
          ) : (
            <div className="w-12 h-12 rounded-xl flex items-center justify-center text-xl font-bold shrink-0"
              style={{ background: (tenant.primary_color || '#3b82f6') + '18', border: `1px solid ${tenant.primary_color || '#3b82f6'}30`, color: tenant.primary_color || '#3b82f6' }}>
              {tenant.name[0].toUpperCase()}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-white truncate">{tenant.name}</h1>
              {tenant.is_own_tenant && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 font-bold uppercase">Platform</span>}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-white/30 font-mono">{tenant.slug}</span>
              <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border capitalize',
                tenant.subscription_status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                tenant.subscription_status === 'trial' ? 'bg-blue-500/10 text-blue-300 border-blue-500/20' :
                tenant.subscription_status === 'expired' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
                'bg-white/5 text-white/40 border-white/10')}>
                {tenant.subscription_status}
              </span>
              {tenant.lifecycle_status && tenant.lifecycle_status !== 'active' && (
                <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wide',
                  tenant.lifecycle_status === 'suspended' ? 'bg-amber-500/10 text-amber-300 border-amber-500/20' :
                  tenant.lifecycle_status === 'archived' ? 'bg-white/5 text-white/40 border-white/10' :
                  tenant.lifecycle_status === 'deleted' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
                  'bg-white/5 text-white/40 border-white/10')}>
                  {tenant.lifecycle_status}
                </span>
              )}
              {tenant.is_test_company && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 font-bold uppercase">Test</span>
              )}
            </div>
          </div>
        </div>

        {/* Lifecycle warning banner */}
        {tenant.lifecycle_status === 'suspended' && (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-500/8 border border-amber-500/20">
            <Ban className="w-4 h-4 text-amber-400 shrink-0" />
            <p className="text-xs text-amber-300/80">This company is suspended. Users cannot log in and API access is disabled. {tenant.suspended_reason ? `Reason: ${tenant.suspended_reason}` : ''}</p>
          </div>
        )}
        {tenant.lifecycle_status === 'archived' && (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
            <Archive className="w-4 h-4 text-white/40 shrink-0" />
            <p className="text-xs text-white/40">This company is archived. All data is preserved but it is hidden from the default list.</p>
          </div>
        )}
        {tenant.lifecycle_status === 'deleted' && (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-red-500/8 border border-red-500/20">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <p className="text-xs text-red-300/80">This company is marked as deleted. It can be restored or permanently deleted.</p>
          </div>
        )}

        {/* Sub-navigation tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#2a2a2a] pb-px">
          {SUB_NAV.map(item => {
            const isActive = activeSub === item.path;
            const fullPath = `/super-admin/tenants/${tenantId}/${item.path}`;
            return (
              <button key={item.path} onClick={() => navigate(fullPath)}
                className={cn('flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-all relative',
                  isActive ? 'text-blue-400' : 'text-white/40 hover:text-white/70')}>
                <item.icon className="w-4 h-4" />
                {item.label}
                {isActive && <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-blue-500 rounded-full" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Page content */}
      <Outlet context={{ tenant, refreshTenant: loadTenant }} />
    </div>
  );
}
