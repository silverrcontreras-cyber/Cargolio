import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Search, Package } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import type { TenantInfo } from './TenantWorkspaceLayout';

interface Shipment {
  id: string;
  order_number: string;
  shipment_number: string | null;
  status: string;
  customer_name: string | null;
  assigned_driver_name: string | null;
  revenue: number | null;
  created_at: string;
  completed_at: string | null;
}

const PER_PAGE = 20;
const STATUS_BADGE: Record<string, string> = {
  delivered: 'bg-emerald-500/10 text-emerald-400', completed: 'bg-emerald-500/10 text-emerald-400',
  in_transit: 'bg-blue-500/10 text-blue-400', active: 'bg-blue-500/10 text-blue-400',
  pending: 'bg-amber-500/10 text-amber-400', new: 'bg-sky-500/10 text-sky-400',
  cancelled: 'bg-red-500/10 text-red-400', out_for_delivery: 'bg-violet-500/10 text-violet-400',
};

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function TenantShipments() {
  const { tenant } = useOutletContext<{ tenant: TenantInfo }>();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Shipment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, active: 0, completed: 0, revenue: 0 });

  useEffect(() => {
    if (!tenant?.id) return;
    const tid = tenant.id;
    setLoading(true);
    async function load() {
      let q = supabase.from('delivery_orders')
        .select('id, order_number, shipment_number, status, customer_name, assigned_driver_name, revenue, created_at, completed_at', { count: 'exact' })
        .eq('tenant_id', tid);
      if (search.trim()) q = q.or(`order_number.ilike.%${search.trim()}%,shipment_number.ilike.%${search.trim()}%,customer_name.ilike.%${search.trim()}%`);
      if (statusFilter !== 'all') q = q.eq('status', statusFilter);
      q = q.order('created_at', { ascending: false }).range(page * PER_PAGE, page * PER_PAGE + PER_PAGE - 1);
      const { data, count } = await q;
      setRows((data ?? []) as Shipment[]);
      setTotal(count ?? 0);

      const [allShip, activeShip, completedShip, revShip] = await Promise.all([
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tid),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tid).in('status', ['new', 'pending', 'scheduled', 'active', 'in_transit', 'out_for_delivery']),
        supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tid).in('status', ['delivered', 'completed']),
        supabase.from('delivery_orders').select('revenue').eq('tenant_id', tid),
      ]);
      const revData = (revShip.data ?? []) as { revenue: number | null }[];
      setStats({
        total: allShip.count ?? 0,
        active: activeShip.count ?? 0,
        completed: completedShip.count ?? 0,
        revenue: revData.reduce((s, r) => s + (Number(r.revenue) || 0), 0),
      });
      setLoading(false);
    }
    load();
  }, [tenant?.id, search, statusFilter, page]);

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Shipments', value: stats.total, color: 'text-white' },
          { label: 'Active', value: stats.active, color: 'text-blue-400' },
          { label: 'Completed', value: stats.completed, color: 'text-emerald-400' },
          { label: 'Total Revenue', value: `$${stats.revenue.toFixed(0)}`, color: 'text-emerald-400' },
        ].map(s => (
          <div key={s.label} className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4">
            <p className={cn('text-2xl font-bold', s.color)}>{s.value}</p>
            <p className="text-[11px] text-white/40 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
            placeholder="Search shipments..."
            className="w-full pl-9 pr-3 py-2 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-blue-500/50" />
        </div>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(0); }}
          className="px-3 py-2 bg-[#161616] border border-[#2a2a2a] rounded-lg text-sm text-white focus:outline-none focus:border-blue-500/50">
          <option value="all">All statuses</option>
          <option value="new">New</option>
          <option value="pending">Pending</option>
          <option value="active">Active</option>
          <option value="in_transit">In Transit</option>
          <option value="out_for_delivery">Out for Delivery</option>
          <option value="delivered">Delivered</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <span className="text-xs text-white/30 ml-auto">{total} total</span>
      </div>

      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-32"><div className="w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="text-center py-12 text-white/30 text-sm">No shipments found</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#2a2a2a] text-white/40 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">Shipment #</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Driver</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Revenue</th>
                <th className="px-4 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a2a]">
              {rows.map(s => (
                <tr key={s.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Package className="w-3.5 h-3.5 text-white/30" />
                      <span className="font-mono text-white/90">{s.shipment_number ?? s.order_number}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-white/50">{s.customer_name ?? '—'}</td>
                  <td className="px-4 py-3 text-white/50">{s.assigned_driver_name ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded capitalize', STATUS_BADGE[s.status] ?? 'bg-white/5 text-white/40')}>
                      {s.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-400 font-medium">{s.revenue != null ? `$${Number(s.revenue).toFixed(2)}` : '—'}</td>
                  <td className="px-4 py-3 text-white/40 text-xs">{fmtDate(s.created_at)}</td>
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
