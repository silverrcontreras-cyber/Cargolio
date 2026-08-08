import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface UserResult {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  tenant_id: string | null;
  tenant_name: string | null;
}

const PER_PAGE = 25;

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

const ROLE_BADGE: Record<string, string> = {
  super_admin: 'bg-red-500/10 text-red-400',
  admin: 'bg-amber-500/10 text-amber-400',
  dispatcher: 'bg-blue-500/10 text-blue-400',
  driver: 'bg-sky-500/10 text-sky-400',
  vendor: 'bg-violet-500/10 text-violet-400',
};

export default function UserSearch() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [results, setResults] = useState<UserResult[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    if (!search.trim() && roleFilter === 'all' && statusFilter === 'all') {
      setResults([]);
      setTotal(0);
      setHasSearched(false);
      return;
    }
    setLoading(true);
    setHasSearched(true);
    const debounce = setTimeout(async () => {
      let q = supabase.from('user_profiles')
        .select(`
          id, first_name, last_name, email, phone, role, is_active, last_login_at, created_at, tenant_id,
          tenants!inner(name)
        `, { count: 'exact' });

      if (search.trim()) {
        q = q.or(`first_name.ilike.%${search.trim()}%,last_name.ilike.%${search.trim()}%,email.ilike.%${search.trim()}%,phone.ilike.%${search.trim()}%`);
      }
      if (roleFilter !== 'all') q = q.eq('role', roleFilter);
      if (statusFilter === 'active') q = q.eq('is_active', true);
      if (statusFilter === 'inactive') q = q.eq('is_active', false);

      q = q.order('created_at', { ascending: false }).range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
      const { data, count, error } = await q;

      if (error) {
        const q2 = supabase.from('user_profiles')
          .select('id, first_name, last_name, email, phone, role, is_active, last_login_at, created_at, tenant_id', { count: 'exact' });
        if (search.trim()) q2.or(`first_name.ilike.%${search.trim()}%,last_name.ilike.%${search.trim()}%,email.ilike.%${search.trim()}%,phone.ilike.%${search.trim()}%`);
        if (roleFilter !== 'all') q2.eq('role', roleFilter);
        if (statusFilter === 'active') q2.eq('is_active', true);
        if (statusFilter === 'inactive') q2.eq('is_active', false);
        q2.order('created_at', { ascending: false }).range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
        const r2 = await q2;
        const basicRows = (r2.data ?? []) as Omit<UserResult, 'tenant_name'>[];
        if (basicRows.length > 0) {
          const tenantIds = [...new Set(basicRows.map(r => r.tenant_id).filter(Boolean))] as string[];
          const { data: tenants } = await supabase.from('tenants').select('id, name').in('id', tenantIds);
          const tenantMap = new Map((tenants ?? []).map(t => [t.id, t.name]));
          setResults(basicRows.map(r => ({ ...r, tenant_name: r.tenant_id ? tenantMap.get(r.tenant_id) ?? null : null })));
        } else {
          setResults([]);
        }
        setTotal(r2.count ?? 0);
      } else {
        const rows = (data ?? []) as unknown as (UserResult & { tenants?: { name: string }[] })[];
        setResults(rows.map(r => ({ ...r, tenant_name: r.tenants?.[0]?.name ?? null })));
        setTotal(count ?? 0);
      }
      setLoading(false);
    }, 300);
    return () => clearTimeout(debounce);
  }, [search, roleFilter, statusFilter, page]);

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-white">Global User Search</h1>
        <p className="text-sm text-white/40 mt-1">Search across all companies and roles in the platform.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
            placeholder="Search by name, email, or phone..."
            className="w-full pl-9 pr-3 py-2.5 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-blue-500/50" />
        </div>
        <select value={roleFilter} onChange={e => { setRoleFilter(e.target.value); setPage(0); }}
          className="px-3 py-2.5 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
          <option value="all">All roles</option>
          <option value="super_admin">Super Admin</option>
          <option value="admin">Admin</option>
          <option value="dispatcher">Dispatcher</option>
          <option value="driver">Driver</option>
          <option value="vendor">Vendor</option>
        </select>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value as typeof statusFilter); setPage(0); }}
          className="px-3 py-2.5 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
          <option value="all">All status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <span className="text-xs text-white/30 ml-auto">{total} results</span>
      </div>

      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        {!hasSearched ? (
          <div className="text-center py-16">
            <Search className="w-8 h-8 text-white/10 mx-auto mb-3" />
            <p className="text-white/30 text-sm">Start searching to find users across all companies</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center h-32"><div className="w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : results.length === 0 ? (
          <div className="text-center py-12 text-white/30 text-sm">No users found</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#2a2a2a] text-white/40 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Last Login</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium text-right">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a2a]">
              {results.map(u => (
                <tr key={u.id} className="hover:bg-white/[0.02] transition-colors cursor-pointer"
                  onClick={() => u.tenant_id && navigate(`/super-admin/tenants/${u.tenant_id}/team-members`)}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-xs font-bold text-white/40 shrink-0">
                        {u.first_name.charAt(0).toUpperCase()}{u.last_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-white/90 font-medium truncate">{u.first_name} {u.last_name}</p>
                        <p className="text-[10px] text-white/30 truncate">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-white/60">{u.tenant_name ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded capitalize', ROLE_BADGE[u.role] ?? 'bg-white/5 text-white/40')}>
                      {u.role.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full',
                      u.is_active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400')}>
                      {u.is_active ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-white/40 text-xs">{fmtRel(u.last_login_at)}</td>
                  <td className="px-4 py-3 text-white/40 text-xs">{fmtDate(u.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      {u.tenant_id && <ArrowRight className="w-4 h-4 text-white/20 inline" />}
                    </td>
                </tr>
              ))}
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
    </div>
  );
}
