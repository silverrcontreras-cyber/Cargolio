import { useEffect, useState } from 'react';
import { useOutletContext, useNavigate, useParams } from 'react-router-dom';
import { Search, MoveVertical as MoreVertical, ShieldCheck, Ban, KeyRound, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn, authRedirectUrl } from '../../lib/utils';
import type { TenantInfo } from './TenantWorkspaceLayout';

interface ProfileRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  permissions: string[] | null;
}

interface VendorRow {
  id: string;
  company_name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  is_active: boolean;
  created_at: string;
}

interface CustomerRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  is_active: boolean;
  created_at: string;
}

type Tab = 'dispatchers' | 'drivers' | 'vendors' | 'customers' | 'team-members';

const TAB_CONFIG: Record<Tab, { label: string; role?: string; type: 'profile' | 'vendor' | 'customer' }> = {
  'dispatchers':   { label: 'Dispatchers',  role: 'dispatcher', type: 'profile' },
  'drivers':       { label: 'Drivers',      role: 'driver',     type: 'profile' },
  'vendors':       { label: 'Vendors',      type: 'vendor' },
  'customers':     { label: 'Customers',    type: 'customer' },
  'team-members':  { label: 'Team Members', role: 'admin',      type: 'profile' },
};

const PER_PAGE = 20;

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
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

export default function TenantUsers() {
  const { tenant } = useOutletContext<{ tenant: TenantInfo }>();
  const { tab = 'dispatchers' } = useParams<{ tab: string }>();
  const navigate = useNavigate();
  const activeTab = (TAB_CONFIG[tab as Tab] ? tab : 'dispatchers') as Tab;
  const cfg = TAB_CONFIG[activeTab];

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'created' | 'last_login'>('name');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<(ProfileRow | VendorRow | CustomerRow)[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionMenu, setActionMenu] = useState<string | null>(null);
  const [toast, setToastState] = useState<string | null>(null);
  function setToast(msg: string) { setToastState(msg); setTimeout(() => setToastState(null), 3000); }
  useEffect(() => { setSearch(''); setStatusFilter('all'); setSortBy('name'); setPage(0); setActionMenu(null); }, [activeTab]);

  useEffect(() => {
    if (!tenant?.id) return;
    const tid = tenant.id;
    setLoading(true);

    async function load() {
      if (cfg.type === 'profile') {
        let q = supabase.from('user_profiles')
          .select('id, first_name, last_name, email, phone, role, is_active, last_login_at, created_at, permissions', { count: 'exact' })
          .eq('tenant_id', tid)
          .eq('role', cfg.role!);
        if (search.trim()) q = q.or(`first_name.ilike.%${search.trim()}%,last_name.ilike.%${search.trim()}%,email.ilike.%${search.trim()}%`);
        if (statusFilter === 'active') q = q.eq('is_active', true);
        if (statusFilter === 'inactive') q = q.eq('is_active', false);
        if (sortBy === 'name') q = q.order('first_name', { ascending: true });
        if (sortBy === 'created') q = q.order('created_at', { ascending: false });
        if (sortBy === 'last_login') q = q.order('last_login_at', { ascending: false, nullsFirst: false });
        q = q.range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
        const { data, count } = await q;
        setRows((data ?? []) as ProfileRow[]);
        setTotal(count ?? 0);
      } else if (cfg.type === 'vendor') {
        let q = supabase.from('vendor_profiles')
          .select('id, company_name, contact_name, contact_email, contact_phone, is_active, created_at', { count: 'exact' })
          .eq('tenant_id', tid);
        if (search.trim()) q = q.or(`company_name.ilike.%${search.trim()}%,contact_name.ilike.%${search.trim()}%,contact_email.ilike.%${search.trim()}%`);
        if (statusFilter === 'active') q = q.eq('is_active', true);
        if (statusFilter === 'inactive') q = q.eq('is_active', false);
        if (sortBy === 'name') q = q.order('company_name', { ascending: true });
        if (sortBy === 'created') q = q.order('created_at', { ascending: false });
        q = q.range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
        const { data, count } = await q;
        setRows((data ?? []) as VendorRow[]);
        setTotal(count ?? 0);
      } else if (cfg.type === 'customer') {
        let q = supabase.from('customers')
          .select('id, name, email, phone, address, is_active, created_at', { count: 'exact' })
          .eq('tenant_id', tid);
        if (search.trim()) q = q.or(`name.ilike.%${search.trim()}%,email.ilike.%${search.trim()}%`);
        if (statusFilter === 'active') q = q.eq('is_active', true);
        if (statusFilter === 'inactive') q = q.eq('is_active', false);
        if (sortBy === 'name') q = q.order('name', { ascending: true });
        if (sortBy === 'created') q = q.order('created_at', { ascending: false });
        q = q.range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
        const { data, count } = await q;
        setRows((data ?? []) as CustomerRow[]);
        setTotal(count ?? 0);
      }
      setLoading(false);
    }
    load();
  }, [tenant?.id, activeTab, search, statusFilter, sortBy, page, cfg.type, cfg.role]);

  const tabs: { key: Tab; label: string }[] = [
    { key: 'dispatchers', label: 'Dispatchers' },
    { key: 'drivers', label: 'Drivers' },
    { key: 'vendors', label: 'Vendors' },
    { key: 'customers', label: 'Customers' },
    { key: 'team-members', label: 'Team Members' },
  ];

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  async function toggleActive(id: string, current: boolean) {
    setActionMenu(null);
    const { error } = await supabase.from('user_profiles').update({ is_active: !current }).eq('id', id);
    if (!error) {
      setRows(prev => prev.map(r => 'role' in r && r.id === id ? { ...r, is_active: !current } : r));
    }
  }

  async function resetPassword(email: string) {
    setActionMenu(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectUrl('/reset-password'),
    });
    setToast(error ? `Failed: ${error.message}` : 'Password reset email sent');
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 border-b border-[#2a2a2a]">
        {tabs.map(t => (
          <button key={t.key} onClick={() => navigate(`/super-admin/tenants/${tenant.id}/${t.key}`)}
            className={cn('px-4 py-2.5 text-sm font-medium transition-colors relative',
              activeTab === t.key ? 'text-blue-400' : 'text-white/40 hover:text-white/70')}>
            {t.label}
            {activeTab === t.key && <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-blue-500 rounded-full" />}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
            placeholder={`Search ${cfg.label.toLowerCase()}...`}
            className="w-full pl-9 pr-3 py-2 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-blue-500/50" />
        </div>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value as typeof statusFilter); setPage(0); }}
          className="px-3 py-2 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
          <option value="all">All status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
          className="px-3 py-2 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
          <option value="name">Sort: Name</option>
          <option value="created">Sort: Created</option>
          {cfg.type === 'profile' && <option value="last_login">Sort: Last login</option>}
        </select>
        <span className="text-xs text-white/30 ml-auto">{total} total</span>
      </div>

      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-32"><div className="w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="text-center py-12 text-white/30 text-sm">No {cfg.label.toLowerCase()} found</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#2a2a2a] text-white/40 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {cfg.type === 'profile' && <th className="px-4 py-3 font-medium">Last Login</th>}
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a2a]">
              {rows.map(r => {
                const isProfile = 'first_name' in r;
                const isVendor = 'company_name' in r;
                const name = isProfile ? `${r.first_name} ${r.last_name}` : isVendor ? (r as VendorRow).company_name : (r as CustomerRow).name;
                const email = ('email' in r ? r.email : null) ?? ('contact_email' in r ? r.contact_email : null);
                const phone = ('phone' in r ? r.phone : null) ?? ('contact_phone' in r ? r.contact_phone : null);
                return (
                  <tr key={r.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-xs font-bold text-white/40 shrink-0">
                          {name.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-white/90 font-medium">{name}</span>
                        {isProfile && (r as ProfileRow).role === 'admin' && <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-white/50">{email ?? '—'}</td>
                    <td className="px-4 py-3 text-white/50">{phone ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full',
                        r.is_active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400')}>
                        {r.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    {cfg.type === 'profile' && <td className="px-4 py-3 text-white/40 text-xs">{fmtRel((r as ProfileRow).last_login_at)}</td>}
                    <td className="px-4 py-3 text-white/40 text-xs">{fmtDate(r.created_at)}</td>
                    <td className="px-4 py-3 text-right relative">
                      <button onClick={() => setActionMenu(actionMenu === r.id ? null : r.id)}
                        className="p-1.5 rounded-lg hover:bg-white/5 text-white/30 hover:text-white/70 transition-colors">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {actionMenu === r.id && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setActionMenu(null)} />
                          <div className="absolute right-4 top-10 z-20 w-44 bg-[#161b22] border border-[#2a2a2a] rounded-lg shadow-xl py-1 text-sm">
                            {isProfile && (
                              <>
                                <button onClick={() => toggleActive(r.id, r.is_active)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-white/70 hover:bg-white/5 transition-colors">
                                  <Ban className="w-3.5 h-3.5" /> {r.is_active ? 'Suspend' : 'Reactivate'}
                                </button>
                                {(r as ProfileRow).email && (
                                  <button onClick={() => resetPassword((r as ProfileRow).email!)}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-white/70 hover:bg-white/5 transition-colors">
                                    <KeyRound className="w-3.5 h-3.5" /> Reset Password
                                  </button>
                                )}
                              </>
                            )}
                            <button onClick={() => setActionMenu(null)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-white/50 hover:bg-white/5 transition-colors">
                              <X className="w-3.5 h-3.5" /> Close
                            </button>
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[#2a2a2a]">
            <span className="text-xs text-white/30">Page {page + 1} of {totalPages}</span>
            <div className="flex gap-2">
              <button disabled={page === 0} onClick={() => setPage(p => p - 1)}
                className="px-3 py-1.5 text-xs rounded-lg border border-[#2a2a2a] text-white/60 disabled:opacity-30 hover:bg-white/5 transition-colors">Prev</button>
              <button disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}
                className="px-3 py-1.5 text-xs rounded-lg border border-[#2a2a2a] text-white/60 disabled:opacity-30 hover:bg-white/5 transition-colors">Next</button>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-[#161616] border border-blue-500/30 text-sm text-white shadow-2xl animate-[dropdownIn_0.15s_ease-out]">
          {toast}
        </div>
      )}
    </div>
  );
}
