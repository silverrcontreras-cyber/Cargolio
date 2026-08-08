import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';

import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import type { TenantInfo } from './TenantWorkspaceLayout';

interface AuditEntry {
  id: string;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string | null;
  resource_name: string | null;
  ip_address: string | null;
  created_at: string;
}

const PER_PAGE = 25;

function fmtDate(d: string) {
  return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const ACTION_COLORS: Record<string, string> = {
  create: 'bg-emerald-500/10 text-emerald-400',
  update: 'bg-blue-500/10 text-blue-400',
  delete: 'bg-red-500/10 text-red-400',
  login: 'bg-violet-500/10 text-violet-400',
  logout: 'bg-white/5 text-white/40',
};

export default function TenantActivityLogs() {
  const { tenant } = useOutletContext<{ tenant: TenantInfo }>();
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState<string>('all');

  useEffect(() => {
    if (!tenant?.id) return;
    const tid = tenant.id;
    setLoading(true);
    async function load() {
      let q = supabase.from('company_audit_log')
        .select('id, actor_name, actor_email, action, resource_type, resource_name, ip_address, created_at', { count: 'exact' })
        .eq('tenant_id', tid);
      if (actionFilter !== 'all') q = q.ilike('action', `%${actionFilter}%`);
      q = q.order('created_at', { ascending: false }).range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
      const { data, count } = await q;
      setRows((data ?? []) as AuditEntry[]);
      setTotal(count ?? 0);
      setLoading(false);
    }
    load();
  }, [tenant?.id, actionFilter, page]);

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(0); }}
          className="px-3 py-2 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
          <option value="all">All actions</option>
          <option value="create">Create</option>
          <option value="update">Update</option>
          <option value="delete">Delete</option>
          <option value="login">Login</option>
          <option value="logout">Logout</option>
        </select>
        <span className="text-xs text-white/30 ml-auto">{total} entries</span>
      </div>

      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-32"><div className="w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="text-center py-12 text-white/30 text-sm">No activity logged</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#2a2a2a] text-white/40 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Resource</th>
                <th className="px-4 py-3 font-medium">IP Address</th>
                <th className="px-4 py-3 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a2a]">
              {rows.map(r => (
                <tr key={r.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center text-xs font-bold text-white/40 shrink-0">
                        {(r.actor_name ?? '?').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-white/90 truncate">{r.actor_name ?? 'Unknown'}</p>
                        <p className="text-[10px] text-white/30 truncate">{r.actor_email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded capitalize',
                      ACTION_COLORS[r.action.split('_')[0]] ?? 'bg-white/5 text-white/40')}>
                      {r.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-white/50">
                    {r.resource_type && <span className="text-white/40 capitalize">{r.resource_type}</span>}
                    {r.resource_name && <span className="text-white/60 ml-1">{r.resource_name}</span>}
                    {!r.resource_type && !r.resource_name && '—'}
                  </td>
                  <td className="px-4 py-3 text-white/40 font-mono text-xs">{r.ip_address ?? '—'}</td>
                  <td className="px-4 py-3 text-white/40 text-xs">{fmtDate(r.created_at)}</td>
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
