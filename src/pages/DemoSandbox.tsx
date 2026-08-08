import { useState, useEffect } from 'react';
import { FlaskConical, RefreshCw, Truck, Users, Package, MapPin, DollarSign, CircleCheck as CheckCircle2, ArrowLeft, Play, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

// ── Static demo data definitions ──────────────────────────────────────────────

const DEMO_DRIVERS = [
  { id: 'd1', name: 'Marcus Johnson', status: 'online',   vehicle: 'Transit Connect', plate: 'TRK-001', deliveries: 142, rating: 4.9, earnings: 187.50 },
  { id: 'd2', name: 'Sarah Chen',     status: 'busy',     vehicle: 'Van',             plate: 'TRK-002', deliveries: 98,  rating: 4.7, earnings: 210.00 },
  { id: 'd3', name: 'David Williams', status: 'offline',  vehicle: 'Sedan',           plate: 'TRK-003', deliveries: 63,  rating: 4.5, earnings: 0 },
  { id: 'd4', name: 'Aisha Patel',    status: 'on_break', vehicle: 'SUV',             plate: 'TRK-004', deliveries: 211, rating: 4.8, earnings: 95.00 },
];

const DEMO_CUSTOMERS = [
  { id: 'c1', name: 'Whole Foods Market',  email: 'orders@wfm.demo',    orders: 34, spent: 1842 },
  { id: 'c2', name: 'Metro Restaurant',    email: 'dispatch@metro.demo', orders: 18, spent: 612 },
  { id: 'c3', name: 'City Pharmacy',       email: 'rx@city.demo',       orders: 71, spent: 2150 },
  { id: 'c4', name: 'Tech Campus',         email: 'ops@techcampus.demo', orders: 9,  spent: 540 },
];

// Demo deliveries to be inserted into delivery_orders with is_demo=true
const DEMO_ORDER_TEMPLATES = [
  { order_number: 'ORD-DEMO-001', customer_name: 'Whole Foods Market', pickup_address: '123 Oak St, Chicago, IL', delivery_address: '456 Pine Ave, Chicago, IL', status: 'in_transit', assigned_driver_name: 'Marcus Johnson', revenue: 48.50 },
  { order_number: 'ORD-DEMO-002', customer_name: 'Metro Restaurant',   pickup_address: '789 Elm Rd, Chicago, IL', delivery_address: '321 Cedar Blvd, Chicago, IL', status: 'pending',   assigned_driver_name: null,             revenue: 32.00 },
  { order_number: 'ORD-DEMO-003', customer_name: 'City Pharmacy',      pickup_address: '55 Main St, Chicago, IL', delivery_address: '88 Park Ave, Chicago, IL',   status: 'delivered', assigned_driver_name: 'Sarah Chen',     revenue: 25.75 },
  { order_number: 'ORD-DEMO-004', customer_name: 'Tech Campus',        pickup_address: '200 Broad Way, Chicago, IL', delivery_address: '1 Summit Dr, Chicago, IL', status: 'new',      assigned_driver_name: null,             revenue: 65.00 },
  { order_number: 'ORD-DEMO-005', customer_name: 'Harbor Clinic',      pickup_address: '900 Bay Rd, Chicago, IL', delivery_address: '14 Harbor View, Chicago, IL', status: 'delivered', assigned_driver_name: 'Aisha Patel',   revenue: 40.00 },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

const STATUS_CFG: Record<string, { label: string; cls: string }> = {
  new:       { label: 'New',       cls: 'bg-blue-500/10 text-blue-400' },
  pending:   { label: 'Awaiting Acceptance',   cls: 'bg-amber-500/10 text-amber-400' },
  active:    { label: 'In Transit',    cls: 'bg-emerald-500/10 text-emerald-400' },
  in_transit:{ label: 'In Transit',cls: 'bg-brand-500/10 text-brand-400' },
  completed: { label: 'Completed', cls: 'bg-gray-500/10 text-gray-400' },
  delivered: { label: 'Delivered', cls: 'bg-blue-500/10 text-blue-400' },
  online:    { label: 'Online',    cls: 'bg-emerald-500/10 text-emerald-400' },
  busy:      { label: 'Busy',      cls: 'bg-blue-500/10 text-blue-400' },
  offline:   { label: 'Offline',   cls: 'bg-white/5 text-white/30' },
  on_break:  { label: 'On Break',  cls: 'bg-amber-500/10 text-amber-400' },
};

function Badge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status] ?? { label: status, cls: 'bg-white/5 text-white/40' };
  return <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full capitalize', cfg.cls)}>{cfg.label}</span>;
}

type TabId = 'overview' | 'orders' | 'drivers' | 'customers';

interface DbDemoOrder {
  id: string;
  order_number: string;
  shipment_number: string;
  customer_name: string;
  pickup_address: string;
  delivery_address: string;
  status: string;
  assigned_driver_name: string | null;
  revenue: number;
  created_at: string;
}

export default function DemoSandbox() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabId>('overview');
  const [dbOrders, setDbOrders] = useState<DbDemoOrder[]>([]);
  const [loadingDb, setLoadingDb] = useState(true);
  const [inserting, setInserting] = useState(false);
  const [clearing, setClearing] = useState(false);

  async function loadDbOrders() {
    setLoadingDb(true);
    const { data } = await supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, customer_name, pickup_address, delivery_address, status, assigned_driver_name, revenue, created_at')
      .eq('is_demo', true)
      .order('created_at', { ascending: false });
    setDbOrders((data ?? []) as DbDemoOrder[]);
    setLoadingDb(false);
  }

  useEffect(() => { void loadDbOrders(); }, []);

  async function handleLoadDemo() {
    setInserting(true);
    await supabase.from('delivery_orders').insert(
      DEMO_ORDER_TEMPLATES.map(t => ({ ...t, is_demo: true }))
    );
    await loadDbOrders();
    setInserting(false);
  }

  async function handleClearDemo() {
    setClearing(true);
    await supabase.from('delivery_orders').delete().eq('is_demo', true);
    setDbOrders([]);
    setClearing(false);
  }

  const hasDemoData = dbOrders.length > 0;
  const demoStats = {
    orders: dbOrders.length,
    drivers: DEMO_DRIVERS.length,
    customers: DEMO_CUSTOMERS.length,
    revenue: dbOrders.reduce((s, o) => s + (o.revenue ?? 0), 0),
    completed: dbOrders.filter(o => o.status === 'delivered' || o.status === 'completed').length,
    active: dbOrders.filter(o => o.status === 'in_transit' || o.status === 'active').length,
  };

  const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
    { id: 'overview',   label: 'Overview',   icon: FlaskConical },
    { id: 'orders',     label: 'Orders',     icon: Package },
    { id: 'drivers',    label: 'Drivers',    icon: Truck },
    { id: 'customers',  label: 'Customers',  icon: Users },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3">
          <button onClick={() => navigate(-1)}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors mt-0.5">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-white">Demo Sandbox</h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/20 uppercase tracking-wider">
                Test Mode
              </span>
            </div>
            <p className="text-white/40 text-sm mt-0.5">Load sample deliveries into your workspace to explore features. Clear them anytime — no real data is affected.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasDemoData ? (
            <button onClick={handleClearDemo} disabled={clearing}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 text-sm font-medium transition-colors border border-red-500/20 disabled:opacity-50">
              <Trash2 className={cn('w-4 h-4', clearing && 'animate-pulse')} />
              {clearing ? 'Clearing…' : 'Clear Demo Data'}
            </button>
          ) : (
            <button onClick={handleLoadDemo} disabled={inserting}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500/15 hover:bg-brand-500/25 text-brand-300 hover:text-brand-200 text-sm font-medium transition-colors border border-brand-500/25 disabled:opacity-50">
              <Play className={cn('w-4 h-4', inserting && 'animate-pulse')} />
              {inserting ? 'Loading…' : 'Load Demo Data'}
            </button>
          )}
          <button onClick={loadDbOrders} disabled={loadingDb}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/60 hover:text-white text-sm font-medium transition-colors border border-white/8 disabled:opacity-50">
            <RefreshCw className={cn('w-4 h-4', loadingDb && 'animate-spin')} />
            Refresh
          </button>
        </div>
      </div>

      {/* Isolation banner */}
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-500/5 border border-amber-500/15 text-amber-300/70 text-xs">
        <FlaskConical className="w-4 h-4 shrink-0 text-amber-400" />
        <span>Demo deliveries are tagged <strong className="text-amber-300">is_demo = true</strong> and appear alongside real data so you can explore every feature. Clearing demo data only removes rows with that tag.</span>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={cn('flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-r border-[#1e2836] last:border-r-0 transition-all',
              tab === id ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]')}>
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Orders', value: demoStats.orders,    icon: Package,    color: 'text-blue-400',    bg: 'bg-blue-500/10' },
              { label: 'Active',       value: demoStats.active,    icon: MapPin,     color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
              { label: 'Completed',    value: demoStats.completed, icon: CheckCircle2, color: 'text-gray-400', bg: 'bg-white/5' },
              { label: 'Drivers',      value: demoStats.drivers,   icon: Truck,      color: 'text-sky-400',     bg: 'bg-sky-500/10' },
              { label: 'Customers',    value: demoStats.customers, icon: Users,      color: 'text-violet-400',  bg: 'bg-violet-500/10' },
              { label: 'Revenue',      value: `$${demoStats.revenue.toFixed(2)}`, icon: DollarSign, color: 'text-amber-400', bg: 'bg-amber-500/10' },
            ].map(card => (
              <div key={card.label} className="bg-[#040507] border border-[#1e2836] rounded-xl px-3 py-3">
                <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center mb-2', card.bg)}>
                  <card.icon className={cn('w-3.5 h-3.5', card.color)} />
                </div>
                <p className="text-3xl font-bold leading-none text-white">{card.value}</p>
                <p className="text-[11px] text-dark-500 mt-1.5">{card.label}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Recent orders */}
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1e2836]">
                <h3 className="text-sm font-semibold text-white">Demo Orders</h3>
              </div>
              {!hasDemoData ? (
                <div className="px-4 py-8 text-center">
                  <Package className="w-8 h-8 text-white/10 mx-auto mb-2" />
                  <p className="text-xs text-white/30">No demo data loaded yet.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#141c28]">
                  {dbOrders.slice(0, 3).map(o => (
                    <div key={o.id} className="flex items-center gap-3 px-4 py-3 hover:bg-[#141c28] transition-colors">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono text-white/40">{o.order_number}</span>
                          <Badge status={o.status} />
                        </div>
                        <p className="text-xs text-white font-medium truncate mt-0.5">{o.customer_name}</p>
                        <p className="text-[10px] font-mono text-brand-400 mt-0.5">{o.shipment_number}</p>
                      </div>
                      <span className="text-xs font-bold text-emerald-400">${(o.revenue ?? 0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Driver roster */}
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1e2836]">
                <h3 className="text-sm font-semibold text-white">Driver Roster</h3>
              </div>
              <div className="divide-y divide-[#141c28]">
                {DEMO_DRIVERS.map(d => (
                  <div key={d.id} className="flex items-center gap-3 px-4 py-3 hover:bg-[#141c28] transition-colors">
                    <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-white/60 text-xs font-bold shrink-0">
                      {d.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{d.name}</p>
                      <p className="text-[10px] text-white/30">{d.vehicle} · {d.plate}</p>
                    </div>
                    <Badge status={d.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Orders */}
      {tab === 'orders' && (
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1e2836] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Demo Deliveries</h3>
            <span className="text-xs text-white/30">{dbOrders.length} records</span>
          </div>
          {loadingDb ? (
            <div className="px-4 py-8 text-center text-xs text-white/30">Loading…</div>
          ) : !hasDemoData ? (
            <div className="px-4 py-10 text-center">
              <Package className="w-10 h-10 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/30 mb-3">No demo deliveries loaded.</p>
              <button onClick={handleLoadDemo} disabled={inserting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500/15 text-brand-300 text-xs font-semibold hover:bg-brand-500/25 transition-colors border border-brand-500/25 disabled:opacity-50">
                <Play className="w-3.5 h-3.5" />
                {inserting ? 'Loading…' : 'Load Demo Data'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[10px] text-dark-500 uppercase tracking-wider border-b border-[#1e2836] bg-[#080c12]">
                    <th className="text-left px-4 py-2.5">Shipment #</th>
                    <th className="text-left px-4 py-2.5">Customer</th>
                    <th className="text-left px-4 py-2.5">Route</th>
                    <th className="text-left px-4 py-2.5">Status</th>
                    <th className="text-left px-4 py-2.5">Driver</th>
                    <th className="text-right px-4 py-2.5">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#141c28]">
                  {dbOrders.map(o => (
                    <tr key={o.id} className="hover:bg-[#141c28] transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-brand-400">{o.shipment_number}</div>
                        <div className="text-[10px] text-white/30 mt-0.5">{o.order_number}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-white">{o.customer_name}</td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-white/40">{o.pickup_address.split(',')[0]}</p>
                        <p className="text-[10px] text-white/20">→ {o.delivery_address.split(',')[0]}</p>
                      </td>
                      <td className="px-4 py-3"><Badge status={o.status} /></td>
                      <td className="px-4 py-3 text-xs text-white/40">{o.assigned_driver_name ?? '—'}</td>
                      <td className="px-4 py-3 text-right text-xs font-bold text-emerald-400">${(o.revenue ?? 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Drivers */}
      {tab === 'drivers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DEMO_DRIVERS.map(d => (
            <div key={d.id} className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-white font-bold text-sm shrink-0">
                  {d.name.split(' ').map(n => n[0]).join('')}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-white text-sm">{d.name}</p>
                    <Badge status={d.status} />
                  </div>
                  <p className="text-xs text-white/30 mt-0.5">{d.vehicle} · {d.plate}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[#1e2836]">
                <div className="text-center">
                  <p className="text-base font-bold text-white">{d.deliveries}</p>
                  <p className="text-[10px] text-white/30">Deliveries</p>
                </div>
                <div className="text-center">
                  <p className="text-base font-bold text-amber-400">{d.rating}</p>
                  <p className="text-[10px] text-white/30">Rating</p>
                </div>
                <div className="text-center">
                  <p className="text-base font-bold text-emerald-400">${d.earnings.toFixed(2)}</p>
                  <p className="text-[10px] text-white/30">Today</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Customers */}
      {tab === 'customers' && (
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1e2836] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Sample Customers</h3>
            <span className="text-xs text-white/30">{DEMO_CUSTOMERS.length} records</span>
          </div>
          <div className="divide-y divide-[#141c28]">
            {DEMO_CUSTOMERS.map(c => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3.5 hover:bg-[#141c28] transition-colors">
                <div className="w-9 h-9 rounded-full bg-brand-500/10 flex items-center justify-center text-brand-400 text-xs font-bold shrink-0">
                  {c.name.split(' ').map(n => n[0]).join('').slice(0,2)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white">{c.name}</p>
                  <p className="text-xs text-white/30">{c.email}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-white">{c.orders} orders</p>
                  <p className="text-[11px] text-emerald-400">${c.spent.toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
