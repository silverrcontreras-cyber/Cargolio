import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, Truck, CircleCheck as CheckCircle2, Clock, FileText, DollarSign, Tag, MessageSquare, ArrowRight, Circle as XCircle, Calendar, TrendingUp } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';
import { useRegionalSettings } from '../../lib/regionalSettings';

interface Stats {
  total: number;
  pending: number;
  active: number;
  delivered: number;
  cancelled: number;
  drafts: number;
  balance: number;
  today: number;
  scheduled: number;
  monthlySpend: number;
  onTimePct: number;
  failed: number;
  outstandingInvoices: number;
}

interface RecentShipment {
  id: string;
  order_number: string;
  shipment_number: string | null;
  status: string;
  customer_name: string | null;
  delivery_address: string | null;
  assigned_driver_name: string | null;
  created_at: string;
  revenue: number | null;
}

interface MonthBucket {
  month: string;
  count: number;
}

const STATUS_BADGE: Record<string, string> = {
  new: 'bg-teal-500/10 text-teal-400',
  pending: 'bg-amber-500/10 text-amber-400',
  scheduled: 'bg-sky-500/10 text-sky-400',
  active: 'bg-blue-500/10 text-blue-400',
  in_transit: 'bg-blue-500/10 text-blue-400',
  out_for_delivery: 'bg-amber-500/10 text-amber-400',
  delivered: 'bg-emerald-500/10 text-emerald-400',
  completed: 'bg-emerald-500/10 text-emerald-400',
  cancelled: 'bg-red-500/10 text-red-400',
  failed: 'bg-red-500/10 text-red-400',
  attempted: 'bg-orange-500/10 text-orange-400',
};

const STATUS_LABELS: Record<string, string> = {
  new: 'New', pending: 'Awaiting Acceptance', scheduled: 'Scheduled', active: 'In Transit',
  in_transit: 'In Transit', out_for_delivery: 'Out for Delivery', delivered: 'Delivered',
  completed: 'Completed', cancelled: 'Cancelled', failed: 'Failed', attempted: 'Attempted',
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function VendorDashboard() {
  const navigate = useNavigate();
  const { vendor, loading: vendorLoading } = useVendorProfile();
  const { formatCurrency } = useRegionalSettings();
  const [stats, setStats] = useState<Stats>({ total: 0, pending: 0, active: 0, delivered: 0, cancelled: 0, drafts: 0, balance: 0, today: 0, scheduled: 0, monthlySpend: 0, onTimePct: 0, failed: 0, outstandingInvoices: 0 });
  const [recent, setRecent] = useState<RecentShipment[]>([]);
  const [monthly, setMonthly] = useState<MonthBucket[]>([]);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    if (!vendor?.id) return;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const [total, pending, active, delivered, cancelled, drafts, balance, today, scheduled, monthlySpend, onTime, failed, outstandingInv] = await Promise.all([
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).in('status', ['new', 'pending', 'scheduled']),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).in('status', ['active', 'in_transit', 'out_for_delivery']),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).in('status', ['delivered', 'completed']),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).in('status', ['cancelled', 'failed']),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).eq('is_draft', true),
      supabase.from('invoices').select('balance_due').eq('vendor_id', vendor.id).neq('status', 'paid').neq('status', 'cancelled'),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).gte('created_at', todayStart),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).eq('status', 'scheduled'),
      supabase.from('delivery_orders').select('revenue').eq('vendor_id', vendor.id).gte('created_at', monthStart),
      supabase.from('delivery_orders').select('id, estimated_delivery, completed_at', { count: 'exact', head: false }).eq('vendor_id', vendor.id).in('status', ['delivered', 'completed']).limit(500),
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('vendor_id', vendor.id).eq('status', 'failed'),
      supabase.from('invoices').select('id, balance_due').eq('vendor_id', vendor.id).neq('status', 'paid').neq('status', 'cancelled'),
    ]);
    const bal = (balance.data ?? []).reduce((sum, r) => sum + (Number((r as { balance_due: number }).balance_due) || 0), 0);
    const spend = (monthlySpend.data ?? []).reduce((sum, r) => sum + (Number((r as { revenue: number }).revenue) || 0), 0);
    // On-time delivery %
    let onTimeCount = 0;
    let deliveredCount = 0;
    (onTime.data ?? []).forEach((r) => {
      const row = r as { estimated_delivery: string | null; completed_at: string | null };
      if (row.completed_at) {
        deliveredCount++;
        if (!row.estimated_delivery || new Date(row.completed_at) <= new Date(row.estimated_delivery)) onTimeCount++;
      }
    });
    const onTimePct = deliveredCount > 0 ? Math.round((onTimeCount / deliveredCount) * 100) : 0;
    const outstandingInvoices = (outstandingInv.data ?? []).length;
    setStats({
      total: total.count ?? 0, pending: pending.count ?? 0, active: active.count ?? 0,
      delivered: delivered.count ?? 0, cancelled: cancelled.count ?? 0, drafts: drafts.count ?? 0,
      balance: bal, today: today.count ?? 0, scheduled: scheduled.count ?? 0,
      monthlySpend: spend, onTimePct, failed: failed.count ?? 0, outstandingInvoices,
    });
  }, [vendor?.id]);

  const loadRecent = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('delivery_orders')
      .select('id, order_number, shipment_number, status, customer_name, delivery_address, assigned_driver_name, created_at, revenue')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(8);
    setRecent((data ?? []) as RecentShipment[]);
  }, [vendor?.id]);

  const loadMonthly = useCallback(async () => {
    if (!vendor?.id) return;
    const now = new Date();
    const buckets: MonthBucket[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const start = d.toISOString();
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).toISOString();
      const { count } = await supabase
        .from('delivery_orders')
        .select('id', { count: 'exact', head: true })
        .eq('vendor_id', vendor.id)
        .gte('created_at', start)
        .lt('created_at', end);
      buckets.push({ month: MONTH_NAMES[d.getMonth()], count: count ?? 0 });
    }
    setMonthly(buckets);
  }, [vendor?.id]);

  useEffect(() => {
    if (vendorLoading || !vendor?.id) return;
    Promise.all([loadStats(), loadRecent(), loadMonthly()]).finally(() => setLoading(false));
  }, [vendor?.id, vendorLoading, loadStats, loadRecent, loadMonthly]);

  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-dashboard-rt').on('postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_orders', filter: `vendor_id=eq.${vendor.id}` },
      () => { loadStats(); loadRecent(); loadMonthly(); }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, loadStats, loadRecent, loadMonthly]);

  const cards = [
    { label: "Today's Shipments", value: stats.today, icon: Package, color: 'text-teal-400', bg: 'bg-teal-500/10' },
    { label: 'Active Shipments', value: stats.active, icon: Truck, color: 'text-blue-400', bg: 'bg-blue-500/10' },
    { label: 'Scheduled', value: stats.scheduled, icon: Clock, color: 'text-sky-400', bg: 'bg-sky-500/10' },
    { label: 'Completed', value: stats.delivered, icon: CheckCircle2, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Monthly Spend', value: formatCurrency(stats.monthlySpend), icon: DollarSign, color: 'text-teal-400', bg: 'bg-teal-500/10' },
    { label: 'Outstanding Invoices', value: stats.outstandingInvoices, icon: FileText, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { label: 'Delivery Performance', value: `${stats.onTimePct}%`, icon: TrendingUp, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Failed Deliveries', value: stats.failed, icon: XCircle, color: 'text-red-400', bg: 'bg-red-500/10' },
  ];

  const quickActions = [
    { label: 'Create Delivery', icon: Package, path: '/vendor/create' },
    { label: 'Print Labels', icon: Tag, path: '/vendor/labels' },
    { label: 'View Invoices', icon: FileText, path: '/vendor/invoices' },
    { label: 'Contact Dispatcher', icon: MessageSquare, path: '/vendor/chat' },
  ];

  const maxMonthly = Math.max(...monthly.map(m => m.count), 1);

  if (vendorLoading) return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-white/40 text-sm mt-1">Welcome back, {vendor?.name?.split(' ')[0] ?? 'there'}.</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map(c => {
          const Icon = c.icon;
          return (
            <button key={c.label} onClick={() => navigate('/vendor/shipments')}
              className="bg-white/[0.02] border border-white/10 rounded-xl p-4 text-left hover:border-teal-400/30 transition-all group">
              <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center mb-3', c.bg)}>
                <Icon className={cn('w-4.5 h-4.5', c.color)} />
              </div>
              <p className="text-xl font-bold text-white">{c.value}</p>
              <p className="text-[11px] text-white/40 mt-0.5">{c.label}</p>
            </button>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent Shipments */}
        <div className="lg:col-span-2 bg-white/[0.02] border border-white/10 rounded-xl">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <h2 className="text-sm font-semibold text-white">Recent Shipments</h2>
            <button onClick={() => navigate('/vendor/shipments')} className="text-xs text-teal-400 hover:text-teal-300 flex items-center gap-1">
              View All <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {loading ? (
            <div className="p-8 text-center text-white/30 text-sm">Loading...</div>
          ) : recent.length === 0 ? (
            <div className="p-12 text-center">
              <Package className="w-10 h-10 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/40">No shipments yet</p>
              <button onClick={() => navigate('/vendor/create')} className="mt-4 px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 transition-colors">
                Create your first delivery
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {recent.map(s => (
                <button key={s.id} onClick={() => navigate(`/vendor/shipments?id=${s.id}`)}
                  className="w-full px-5 py-3 flex items-center gap-3 hover:bg-white/[0.02] transition-colors text-left">
                  <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                    <Package className="w-4 h-4 text-white/30" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-semibold text-white">{s.shipment_number ?? s.order_number}</p>
                    <p className="text-xs text-white/40 truncate">{s.customer_name ?? s.delivery_address ?? '—'}</p>
                  </div>
                  <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0', STATUS_BADGE[s.status] ?? 'bg-white/5 text-white/40')}>
                    {STATUS_LABELS[s.status] ?? s.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="space-y-6">
          <div className="bg-white/[0.02] border border-white/10 rounded-xl">
            <div className="px-5 py-3.5 border-b border-white/10">
              <h2 className="text-sm font-semibold text-white">Quick Actions</h2>
            </div>
            <div className="p-4 space-y-2">
              {quickActions.map(a => {
                const Icon = a.icon;
                return (
                  <button key={a.label} onClick={() => navigate(a.path)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-white/[0.02] hover:bg-white/5 border border-white/10 hover:border-teal-400/20 transition-all group">
                    <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-teal-400" />
                    </div>
                    <span className="text-sm font-medium text-white/80 group-hover:text-white">{a.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-white/20 group-hover:text-teal-400 ml-auto transition-colors" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Monthly Summary */}
          <div className="bg-white/[0.02] border border-white/10 rounded-xl">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-400" />
              <h2 className="text-sm font-semibold text-white">Monthly Shipments</h2>
            </div>
            <div className="p-4">
              {monthly.length === 0 ? (
                <p className="text-sm text-white/30 text-center py-6">No data yet</p>
              ) : (
                <div className="flex items-end justify-between gap-2 h-32">
                  {monthly.map(m => (
                    <div key={m.month} className="flex-1 flex flex-col items-center gap-2">
                      <div className="w-full flex items-end justify-center h-24">
                        <div
                          className="w-full max-w-[32px] bg-gradient-to-t from-teal-500/60 to-teal-400 rounded-t-md transition-all hover:from-teal-500 hover:to-teal-300"
                          style={{ height: `${(m.count / maxMonthly) * 100}%`, minHeight: m.count > 0 ? '4px' : '0' }}
                          title={`${m.count} shipments`}
                        />
                      </div>
                      <span className="text-[10px] text-white/40 font-medium">{m.month}</span>
                      <span className="text-[10px] text-white/60 font-bold">{m.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
