import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ChartBar as BarChart3, TrendingUp, Package, Users, DollarSign } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import type { TenantInfo } from './TenantWorkspaceLayout';

interface MonthlyData {
  month: string;
  shipments: number;
  revenue: number;
  completed: number;
}

export default function TenantReports() {
  const { tenant } = useOutletContext<{ tenant: TenantInfo }>();
  const [loading, setLoading] = useState(true);
  const [monthly, setMonthly] = useState<MonthlyData[]>([]);
  const [summary, setSummary] = useState({
    totalShipments: 0, totalRevenue: 0, totalCompleted: 0, avgRevenue: 0,
    activeUsers: 0, totalUsers: 0, drivers: 0, dispatchers: 0,
  });

  useEffect(() => {
    if (!tenant?.id) return;
    const tid = tenant.id;
    async function load() {
      const [orders, users] = await Promise.all([
        supabase.from('delivery_orders').select('status, revenue, created_at, completed_at').eq('tenant_id', tid),
        supabase.from('user_profiles').select('role, is_active').eq('tenant_id', tid),
      ]);

      const orderData = (orders.data ?? []) as { status: string; revenue: number | null; created_at: string; completed_at: string | null }[];
      const userData = (users.data ?? []) as { role: string; is_active: boolean }[];

      const now = new Date();
      const months: MonthlyData[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const monthOrders = orderData.filter(o => new Date(o.created_at) >= d && new Date(o.created_at) < next);
        months.push({
          month: d.toLocaleDateString('en-US', { month: 'short' }),
          shipments: monthOrders.length,
          revenue: monthOrders.reduce((s, o) => s + (Number(o.revenue) || 0), 0),
          completed: monthOrders.filter(o => o.status === 'delivered' || o.status === 'completed').length,
        });
      }
      setMonthly(months);

      const totalRev = orderData.reduce((s, o) => s + (Number(o.revenue) || 0), 0);
      const completed = orderData.filter(o => o.status === 'delivered' || o.status === 'completed').length;
      setSummary({
        totalShipments: orderData.length,
        totalRevenue: totalRev,
        totalCompleted: completed,
        avgRevenue: orderData.length > 0 ? totalRev / orderData.length : 0,
        totalUsers: userData.length,
        activeUsers: userData.filter(u => u.is_active).length,
        drivers: userData.filter(u => u.role === 'driver').length,
        dispatchers: userData.filter(u => u.role === 'dispatcher').length,
      });
      setLoading(false);
    }
    load();
  }, [tenant?.id]);

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  const maxRevenue = Math.max(...monthly.map(m => m.revenue), 1);
  const maxShipments = Math.max(...monthly.map(m => m.shipments), 1);

  const cards = [
    { label: 'Total Shipments', value: summary.totalShipments, icon: Package, color: 'text-blue-400', bg: 'bg-blue-500/10' },
    { label: 'Total Revenue', value: `$${summary.totalRevenue.toFixed(0)}`, icon: DollarSign, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Avg Revenue / Shipment', value: `$${summary.avgRevenue.toFixed(2)}`, icon: TrendingUp, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Completion Rate', value: summary.totalShipments > 0 ? `${((summary.totalCompleted / summary.totalShipments) * 100).toFixed(0)}%` : '—', icon: BarChart3, color: 'text-white', bg: 'bg-white/5' },
    { label: 'Active Users', value: `${summary.activeUsers} / ${summary.totalUsers}`, icon: Users, color: 'text-white', bg: 'bg-white/5' },
    { label: 'Drivers', value: summary.drivers, icon: Users, color: 'text-sky-400', bg: 'bg-sky-500/10' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4">
              <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center mb-3', c.bg)}>
                <Icon className={cn('w-4.5 h-4.5', c.color)} />
              </div>
              <p className="text-xl font-bold text-white truncate">{c.value}</p>
              <p className="text-[11px] text-white/40 mt-0.5">{c.label}</p>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Revenue (6 months)</h2>
          <div className="flex items-end justify-between gap-2 h-40">
            {monthly.map(m => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-2">
                <div className="w-full flex items-end justify-center h-32">
                  <div className="w-full max-w-[40px] bg-gradient-to-t from-emerald-600/40 to-emerald-500 rounded-t-md transition-all hover:from-emerald-600/60 hover:to-emerald-400"
                    style={{ height: `${(m.revenue / maxRevenue) * 100}%`, minHeight: m.revenue > 0 ? '4px' : '0' }}
                    title={`$${m.revenue.toFixed(0)}`} />
                </div>
                <span className="text-[10px] text-white/40">{m.month}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Shipment Volume (6 months)</h2>
          <div className="flex items-end justify-between gap-2 h-40">
            {monthly.map(m => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-2">
                <div className="w-full flex items-end justify-center h-32">
                  <div className="w-full max-w-[40px] bg-gradient-to-t from-blue-600/40 to-blue-500 rounded-t-md transition-all hover:from-blue-600/60 hover:to-blue-400"
                    style={{ height: `${(m.shipments / maxShipments) * 100}%`, minHeight: m.shipments > 0 ? '4px' : '0' }}
                    title={`${m.shipments} shipments`} />
                </div>
                <span className="text-[10px] text-white/40">{m.month}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#2a2a2a]"><h2 className="text-sm font-semibold text-white">Monthly Breakdown</h2></div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b border-[#2a2a2a] text-white/40 text-xs uppercase tracking-wide">
              <th className="px-4 py-3 font-medium">Month</th>
              <th className="px-4 py-3 font-medium text-right">Shipments</th>
              <th className="px-4 py-3 font-medium text-right">Completed</th>
              <th className="px-4 py-3 font-medium text-right">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2a2a2a]">
            {monthly.map(m => (
              <tr key={m.month} className="hover:bg-white/[0.02] transition-colors">
                <td className="px-4 py-3 text-white/90 font-medium">{m.month}</td>
                <td className="px-4 py-3 text-right text-white/60">{m.shipments}</td>
                <td className="px-4 py-3 text-right text-emerald-400">{m.completed}</td>
                <td className="px-4 py-3 text-right text-emerald-400 font-medium">${m.revenue.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
