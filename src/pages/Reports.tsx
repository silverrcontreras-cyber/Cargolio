import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import ReactDOM from 'react-dom';
import { DollarSign, Users, Truck, TrendingUp, TrendingDown, FileText, Download, Package, Receipt, Calendar, RefreshCw, ChevronDown, Search, ChartBar as BarChart2, CircleCheck as CheckCircle, Circle as XCircle, Clock, TriangleAlert as AlertTriangle, Building2, User, ArrowUpRight, Mail, TableProperties, Sheet, FileSpreadsheet, X } from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useSearchParams } from 'react-router-dom';

// ── Types ─────────────────────────────────────────────────────────────────────

type Tab = 'overview' | 'vendors' | 'drivers' | 'deliveries' | 'financial' | 'exports';
type DatePreset = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_quarter' | 'last_quarter' | 'this_year' | 'last_year' | 'custom';

interface DateRange { from: Date; to: Date }

interface DeliveryRow {
  id: string;
  order_number: string;
  status: string;
  customer_name: string;
  assigned_driver_name: string | null;
  vendor_name: string | null;
  revenue: number;
  created_at: string;
}

interface ReimbRow {
  id: string;
  driver_name?: string;
  amount: number;
  description?: string;
  status?: string;
  created_at: string;
  notes?: string;
}

interface DriverProfile {
  id: string;
  first_name: string;
  last_name: string;
  role: string;
}

// ── Date helpers ──────────────────────────────────────────────────────────────

function startOf(unit: 'day' | 'week' | 'month' | 'quarter' | 'year', d = new Date()): Date {
  const r = new Date(d);
  if (unit === 'day') { r.setHours(0, 0, 0, 0); return r; }
  if (unit === 'week') { r.setDate(r.getDate() - r.getDay()); r.setHours(0,0,0,0); return r; }
  if (unit === 'month') { r.setDate(1); r.setHours(0,0,0,0); return r; }
  if (unit === 'quarter') {
    const qm = Math.floor(r.getMonth() / 3) * 3;
    r.setMonth(qm, 1); r.setHours(0,0,0,0); return r;
  }
  r.setMonth(0, 1); r.setHours(0,0,0,0); return r;
}
function addDays(d: Date, n: number): Date { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
function addMonths(d: Date, n: number): Date { const r = new Date(d); r.setMonth(r.getMonth() + n); return r; }
function addYears(d: Date, n: number): Date { const r = new Date(d); r.setFullYear(r.getFullYear() + n); return r; }
function endOf(d: Date): Date { const r = new Date(d); r.setHours(23,59,59,999); return r; }

function getPresetRange(preset: DatePreset): DateRange {
  const now = new Date();
  switch (preset) {
    case 'today':          return { from: startOf('day'), to: endOf(now) };
    case 'yesterday':      return { from: startOf('day', addDays(now, -1)), to: endOf(addDays(now, -1)) };
    case 'this_week':      return { from: startOf('week'), to: endOf(now) };
    case 'last_week':      return { from: startOf('week', addDays(now, -7)), to: endOf(addDays(startOf('week'), -1)) };
    case 'this_month':     return { from: startOf('month'), to: endOf(now) };
    case 'last_month':     return { from: startOf('month', addMonths(now, -1)), to: endOf(addDays(startOf('month'), -1)) };
    case 'this_quarter':   return { from: startOf('quarter'), to: endOf(now) };
    case 'last_quarter':   return { from: startOf('quarter', addMonths(now, -3)), to: endOf(addDays(startOf('quarter'), -1)) };
    case 'this_year':      return { from: startOf('year'), to: endOf(now) };
    case 'last_year':      return { from: startOf('year', addYears(now, -1)), to: endOf(addDays(startOf('year'), -1)) };
    default:               return { from: startOf('year'), to: endOf(now) };
  }
}

const PRESET_LABELS: Record<DatePreset, string> = {
  today: 'Today', yesterday: 'Yesterday',
  this_week: 'This Week', last_week: 'Last Week',
  this_month: 'This Month', last_month: 'Last Month',
  this_quarter: 'This Quarter', last_quarter: 'Last Quarter',
  this_year: 'This Year', last_year: 'Last Year',
  custom: 'Custom Range',
};

// ── Formatting ────────────────────────────────────────────────────────────────

function fmt$(n: number) {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(d: Date) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtDateStr(s: string) {
  if (!s) return '—';
  return fmtDate(new Date(s));
}
function fmtShortDate(s: string) {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ── CSV download ──────────────────────────────────────────────────────────────

function downloadCSV(rows: string[][], filename: string) {
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ── Demo data ─────────────────────────────────────────────────────────────────

const DEMO_YEAR = new Date().getFullYear();

const DEMO_DELIVERIES: DeliveryRow[] = [
  { id: 'd1',  order_number: 'SL-10041', status: 'delivered',  customer_name: 'SSC Imported Auto Parts',     assigned_driver_name: 'Marcus Williams', vendor_name: 'SSC Imported Auto Parts',     revenue: 3850.00, created_at: `${DEMO_YEAR}-01-08T10:00:00Z` },
  { id: 'd2',  order_number: 'SL-10042', status: 'delivered',  customer_name: 'SNA Luggage Delivery',        assigned_driver_name: 'Carlos Rivera',   vendor_name: 'SNA Luggage Delivery',        revenue: 2960.00, created_at: `${DEMO_YEAR}-01-15T10:00:00Z` },
  { id: 'd3',  order_number: 'SL-10043', status: 'delivered',  customer_name: 'Ontario Luggage Delivery',    assigned_driver_name: 'Derek Johnson',   vendor_name: 'Ontario Luggage Delivery',    revenue: 2180.00, created_at: `${DEMO_YEAR}-02-03T10:00:00Z` },
  { id: 'd4',  order_number: 'SL-10044', status: 'delivered',  customer_name: 'SSC Imported Auto Parts',     assigned_driver_name: 'Marcus Williams', vendor_name: 'SSC Imported Auto Parts',     revenue: 4100.00, created_at: `${DEMO_YEAR}-02-18T10:00:00Z` },
  { id: 'd5',  order_number: 'SL-10045', status: 'delivered',  customer_name: 'Executive Delivery LLC',      assigned_driver_name: 'Tyrone Davis',    vendor_name: 'Executive Delivery LLC',      revenue: 2750.00, created_at: `${DEMO_YEAR}-02-25T10:00:00Z` },
  { id: 'd6',  order_number: 'SL-10046', status: 'delivered',  customer_name: 'Pharmacy Express',            assigned_driver_name: 'Carlos Rivera',   vendor_name: 'Pharmacy Express',            revenue: 1840.00, created_at: `${DEMO_YEAR}-03-07T10:00:00Z` },
  { id: 'd7',  order_number: 'SL-10047', status: 'delivered',  customer_name: 'SNA Luggage Delivery',        assigned_driver_name: 'Derek Johnson',   vendor_name: 'SNA Luggage Delivery',        revenue: 3120.00, created_at: `${DEMO_YEAR}-03-12T10:00:00Z` },
  { id: 'd8',  order_number: 'SL-10048', status: 'delivered',  customer_name: 'Plumbing Supplies Co.',       assigned_driver_name: 'James Thompson',  vendor_name: 'Plumbing Supplies Co.',       revenue: 1670.00, created_at: `${DEMO_YEAR}-03-20T10:00:00Z` },
  { id: 'd9',  order_number: 'SL-10049', status: 'delivered',  customer_name: 'Ontario Luggage Delivery',    assigned_driver_name: 'Tyrone Davis',    vendor_name: 'Ontario Luggage Delivery',    revenue: 2540.00, created_at: `${DEMO_YEAR}-04-02T10:00:00Z` },
  { id: 'd10', order_number: 'SL-10050', status: 'delivered',  customer_name: 'SSC Imported Auto Parts',     assigned_driver_name: 'Marcus Williams', vendor_name: 'SSC Imported Auto Parts',     revenue: 4500.00, created_at: `${DEMO_YEAR}-04-15T10:00:00Z` },
  { id: 'd11', order_number: 'SL-10051', status: 'delivered',  customer_name: 'HVAC Supply Warehouse',       assigned_driver_name: 'Carlos Rivera',   vendor_name: 'HVAC Supply Warehouse',       revenue: 2310.00, created_at: `${DEMO_YEAR}-04-22T10:00:00Z` },
  { id: 'd12', order_number: 'SL-10052', status: 'delivered',  customer_name: 'Medical Supply Distribution', assigned_driver_name: 'James Thompson',  vendor_name: 'Medical Supply Distribution', revenue: 3080.00, created_at: `${DEMO_YEAR}-05-05T10:00:00Z` },
  { id: 'd13', order_number: 'SL-10053', status: 'delivered',  customer_name: 'SSC Imported Auto Parts',     assigned_driver_name: 'Derek Johnson',   vendor_name: 'SSC Imported Auto Parts',     revenue: 4000.00, created_at: `${DEMO_YEAR}-05-18T10:00:00Z` },
  { id: 'd14', order_number: 'SL-10054', status: 'delivered',  customer_name: 'Executive Delivery LLC',      assigned_driver_name: 'Tyrone Davis',    vendor_name: 'Executive Delivery LLC',      revenue: 2920.00, created_at: `${DEMO_YEAR}-05-28T10:00:00Z` },
  { id: 'd15', order_number: 'SL-10055', status: 'delivered',  customer_name: 'Pharmacy Express',            assigned_driver_name: 'Marcus Williams', vendor_name: 'Pharmacy Express',            revenue: 3350.00, created_at: `${DEMO_YEAR}-06-10T10:00:00Z` },
  { id: 'd16', order_number: 'SL-10056', status: 'in_transit', customer_name: 'SNA Luggage Delivery',        assigned_driver_name: 'Carlos Rivera',   vendor_name: 'SNA Luggage Delivery',        revenue: 3240.00, created_at: `${DEMO_YEAR}-06-18T10:00:00Z` },
  { id: 'd17', order_number: 'SL-10057', status: 'delivered',  customer_name: 'Office Supply Solutions',     assigned_driver_name: 'James Thompson',  vendor_name: 'Office Supply Solutions',     revenue: 1980.00, created_at: `${DEMO_YEAR}-06-25T10:00:00Z` },
  { id: 'd18', order_number: 'SL-10058', status: 'delivered',  customer_name: 'Ontario Luggage Delivery',    assigned_driver_name: 'Derek Johnson',   vendor_name: 'Ontario Luggage Delivery',    revenue: 2170.00, created_at: `${DEMO_YEAR}-07-08T10:00:00Z` },
  { id: 'd19', order_number: 'SL-10059', status: 'cancelled',  customer_name: 'Plumbing Supplies Co.',       assigned_driver_name: null,              vendor_name: 'Plumbing Supplies Co.',       revenue: 0,       created_at: `${DEMO_YEAR}-07-14T10:00:00Z` },
  { id: 'd20', order_number: 'SL-10060', status: 'delivered',  customer_name: 'SSC Imported Auto Parts',     assigned_driver_name: 'Marcus Williams', vendor_name: 'SSC Imported Auto Parts',     revenue: 4600.00, created_at: `${DEMO_YEAR}-07-22T10:00:00Z` },
];

const DEMO_REIMBS: ReimbRow[] = [
  { id: 'r1', driver_name: 'Marcus Williams',  amount: 180.50, description: 'Fuel',               status: 'approved', created_at: `${DEMO_YEAR}-01-10T10:00:00Z`, notes: 'January fuel receipts' },
  { id: 'r2', driver_name: 'Carlos Rivera',    amount: 95.00,  description: 'Vehicle Maintenance', status: 'approved', created_at: `${DEMO_YEAR}-02-05T10:00:00Z`, notes: 'Oil change' },
  { id: 'r3', driver_name: 'Derek Johnson',    amount: 210.00, description: 'Fuel',               status: 'approved', created_at: `${DEMO_YEAR}-02-20T10:00:00Z`, notes: 'February fuel' },
  { id: 'r4', driver_name: 'Tyrone Davis',     amount: 150.00, description: 'Tolls',              status: 'approved', created_at: `${DEMO_YEAR}-03-15T10:00:00Z`, notes: '' },
  { id: 'r5', driver_name: 'James Thompson',   amount: 320.00, description: 'Vehicle Repair',     status: 'approved', created_at: `${DEMO_YEAR}-04-08T10:00:00Z`, notes: 'Tire replacement' },
  { id: 'r6', driver_name: 'Marcus Williams',  amount: 165.00, description: 'Fuel',               status: 'approved', created_at: `${DEMO_YEAR}-05-12T10:00:00Z`, notes: '' },
  { id: 'r7', driver_name: 'Carlos Rivera',    amount: 88.00,  description: 'Parking',            status: 'pending',  created_at: `${DEMO_YEAR}-06-18T10:00:00Z`, notes: 'Airport deliveries' },
  { id: 'r8', driver_name: 'Derek Johnson',    amount: 240.00, description: 'Fuel',               status: 'approved', created_at: `${DEMO_YEAR}-07-03T10:00:00Z`, notes: '' },
];

const DEMO_DRIVERS: DriverProfile[] = [
  { id: 'dr1', first_name: 'Marcus',  last_name: 'Williams', role: 'driver' },
  { id: 'dr2', first_name: 'Carlos',  last_name: 'Rivera',   role: 'driver' },
  { id: 'dr3', first_name: 'Derek',   last_name: 'Johnson',  role: 'driver' },
  { id: 'dr4', first_name: 'Tyrone',  last_name: 'Davis',    role: 'driver' },
  { id: 'dr5', first_name: 'James',   last_name: 'Thompson', role: 'driver' },
];

const DEMO_MONTHLY = [
  { month: 'Jan', revenue: 8030,  expenses: 1620, profit: 6410,  count: 2 },
  { month: 'Feb', revenue: 11440, expenses: 2380, profit: 9060,  count: 3 },
  { month: 'Mar', revenue: 9110,  expenses: 1950, profit: 7160,  count: 3 },
  { month: 'Apr', revenue: 11160, expenses: 2200, profit: 8960,  count: 3 },
  { month: 'May', revenue: 11120, expenses: 2410, profit: 8710,  count: 3 },
  { month: 'Jun', revenue: 10950, expenses: 2055, profit: 8895,  count: 3 },
  { month: 'Jul', revenue: 9150,  expenses: 1880, profit: 7270,  count: 2 },
];

// ── Chart config ──────────────────────────────────────────────────────────────

const CHART_COLORS = { brand: '#3b82f6', emerald: '#10b981', amber: '#f59e0b', red: '#ef4444' };

const tooltipStyle = {
  contentStyle: { background: '#0d1117', border: '1px solid rgba(59,130,246,0.3)', borderRadius: 10, fontSize: 11 },
  labelStyle: { color: '#6b7280' },
  itemStyle: { color: '#e5e7eb' },
};

// ── Shared sub-components ─────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub, iconBg, iconColor, valueColor, trend }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string; value: string; sub?: string;
  iconBg: string; iconColor: string; valueColor: string;
  trend?: 'up' | 'down' | 'neutral';
}) {
  return (
    <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-4 flex flex-col gap-3 shadow-[0_2px_12px_rgba(0,0,0,0.01)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.01)] hover:scale-[1.01] hover:-translate-y-0.5 transition-all duration-200">
      <div className="flex items-center justify-between">
        <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
          <Icon className={cn('w-[18px] h-[18px]', iconColor)} />
        </div>
        {trend && trend !== 'neutral' && (
          <span className={cn('text-[10px] font-bold flex items-center gap-0.5', trend === 'up' ? 'text-emerald-400' : 'text-red-400')}>
            {trend === 'up' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          </span>
        )}
      </div>
      <div>
        <p className="text-[11px] text-white/40 font-medium">{label}</p>
        <p className={cn('text-xl font-black mt-0.5 leading-none tabular-nums', valueColor)}>{value}</p>
        {sub && <p className="text-[10px] text-white/25 mt-1">{sub}</p>}
      </div>
    </div>
  );
}

function DateRangeSelector({ preset, onPreset, range, onCustom }: {
  preset: DatePreset; onPreset: (p: DatePreset) => void;
  range: DateRange; onCustom: (r: DateRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const label = preset === 'custom'
    ? `${fmtDate(range.from)} – ${fmtDate(range.to)}`
    : PRESET_LABELS[preset];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0d1117] border border-blue-500/25 text-sm text-white hover:border-blue-500/40 transition-colors"
      >
        <Calendar className="w-4 h-4 text-blue-400" />
        <span className="font-medium">{label}</span>
        <ChevronDown className={cn('w-3.5 h-3.5 text-white/40 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-[calc(100%+6px)] z-50 bg-[#0d1117] border border-blue-500/25 rounded-xl shadow-2xl shadow-black/50 py-1 min-w-[200px]">
            {(Object.keys(PRESET_LABELS) as DatePreset[]).filter(p => p !== 'custom').map(p => (
              <button key={p} onClick={() => { onPreset(p); setOpen(false); }}
                className={cn('w-full text-left px-4 py-2 text-xs transition-colors',
                  preset === p ? 'text-blue-400 font-semibold bg-blue-500/5' : 'text-white/50 hover:text-white hover:bg-white/5')}>
                {PRESET_LABELS[p]}
              </button>
            ))}
            <div className="border-t border-blue-500/15 mt-1 pt-2 px-3 pb-2 space-y-2">
              <p className="text-[10px] font-semibold text-white/30 uppercase tracking-wider">Custom Range</p>
              <div className="flex flex-col gap-1.5">
                <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded px-2 py-1 text-xs text-white outline-none focus:border-blue-500/40" />
                <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded px-2 py-1 text-xs text-white outline-none focus:border-blue-500/40" />
                <button
                  onClick={() => {
                    if (customFrom && customTo) {
                      onCustom({ from: new Date(customFrom), to: endOf(new Date(customTo)) });
                      setOpen(false);
                    }
                  }}
                  className="w-full py-1 rounded bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 transition-colors">
                  Apply
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { cls: string; label: string }> = {
    delivered:  { cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20', label: 'Delivered' },
    in_transit: { cls: 'bg-blue-500/15 text-blue-300 border-blue-500/20',          label: 'In Transit' },
    pending:    { cls: 'bg-amber-500/15 text-amber-300 border-amber-500/20',       label: 'Awaiting Acceptance' },
    cancelled:  { cls: 'bg-red-500/15 text-red-300 border-red-500/20',            label: 'Cancelled' },
    attempted:  { cls: 'bg-orange-500/15 text-orange-300 border-orange-500/20',   label: 'Attempted' },
  };
  const { cls, label } = cfg[status] ?? { cls: 'bg-white/10 text-white/50 border-white/10', label: status };
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border', cls)}>
      {label}
    </span>
  );
}

// ── Overview Tab ──────────────────────────────────────────────────────────────

function OverviewTab({ allDeliveries, monthlyData, totalRevenue, totalExpenses, grossProfit, uniqueVendors, uniqueDrivers, delivered }: {
  allDeliveries: DeliveryRow[];
  monthlyData: { month: string; revenue: number; expenses: number; profit: number; count: number }[];
  totalRevenue: number;
  totalExpenses: number;
  grossProfit: number;
  uniqueVendors: number;
  uniqueDrivers: number;
  delivered: DeliveryRow[];
}) {
  const totalOrders = allDeliveries.length;
  const cancelledCount = allDeliveries.filter(d => d.status === 'cancelled').length;
  const completionRate = totalOrders > 0 ? Math.round((delivered.length / totalOrders) * 100) : 0;
  const avgOrderValue = delivered.length > 0 ? totalRevenue / delivered.length : 0;

  const kpis = [
    { icon: DollarSign,   label: 'Total Revenue',     value: fmt$(totalRevenue),        sub: `${delivered.length} deliveries`,           iconBg: 'bg-blue-500/15',    iconColor: 'text-blue-400',    valueColor: 'text-white',         trend: 'up'      as const },
    { icon: TrendingUp,   label: 'Gross Profit',       value: fmt$(grossProfit),          sub: `${grossProfit >= 0 ? '+' : ''}${totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 100) : 0}% margin`, iconBg: grossProfit >= 0 ? 'bg-emerald-500/15' : 'bg-red-500/15', iconColor: grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400', valueColor: grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400', trend: grossProfit >= 0 ? 'up' as const : 'down' as const },
    { icon: TrendingDown, label: 'Total Expenses',     value: fmt$(totalExpenses),        sub: 'Driver pay + reimbursements',              iconBg: 'bg-red-500/15',     iconColor: 'text-red-400',     valueColor: 'text-white',         trend: 'down'    as const },
    { icon: Package,      label: 'Total Orders',       value: String(totalOrders),        sub: `${cancelledCount} cancelled`,              iconBg: 'bg-amber-500/15',   iconColor: 'text-amber-400',   valueColor: 'text-white',         trend: 'neutral' as const },
    { icon: CheckCircle,  label: 'Delivered',          value: String(delivered.length),   sub: `${completionRate}% completion rate`,        iconBg: 'bg-emerald-500/15', iconColor: 'text-emerald-400', valueColor: 'text-emerald-400',   trend: 'up'      as const },
    { icon: ArrowUpRight, label: 'Avg Order Value',    value: fmt$(avgOrderValue),        sub: 'Per completed delivery',                   iconBg: 'bg-blue-500/15',    iconColor: 'text-blue-400',    valueColor: 'text-white',         trend: 'neutral' as const },
    { icon: Building2,    label: 'Active Vendors',     value: String(uniqueVendors),      sub: 'Unique clients',                           iconBg: 'bg-purple-500/15',  iconColor: 'text-purple-400',  valueColor: 'text-white',         trend: 'neutral' as const },
    { icon: Users,        label: 'Active Drivers',     value: String(uniqueDrivers),      sub: 'Total drivers',                            iconBg: 'bg-amber-500/15',   iconColor: 'text-amber-400',   valueColor: 'text-white',         trend: 'neutral' as const },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {kpis.map(k => <KpiCard key={k.label} {...k} />)}
      </div>

      <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-5">
        <p className="text-sm font-semibold text-white mb-4">Revenue & Expenses</p>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={monthlyData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="grad-rev" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={CHART_COLORS.brand} stopOpacity={0.25} />
                <stop offset="95%" stopColor={CHART_COLORS.brand} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="grad-exp" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={CHART_COLORS.red} stopOpacity={0.2} />
                <stop offset="95%" stopColor={CHART_COLORS.red} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="month" tick={{ fill: '#6b7280', fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
            <Tooltip {...tooltipStyle} formatter={(v) => fmt$(Number(v))} />
            <Area type="monotone" dataKey="revenue" name="Revenue" stroke={CHART_COLORS.brand} fill="url(#grad-rev)" strokeWidth={2} dot={false} />
            <Area type="monotone" dataKey="expenses" name="Expenses" stroke={CHART_COLORS.red} fill="url(#grad-exp)" strokeWidth={2} dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-500/15">
          <p className="text-sm font-semibold text-white">Monthly Breakdown</p>
        </div>
        <div className="divide-y divide-blue-500/10">
          <div className="grid grid-cols-5 px-5 py-2.5">
            {['Month', 'Revenue', 'Expenses', 'Net Profit', 'Orders'].map((h, i) => (
              <span key={h} className={cn('text-[10px] font-semibold uppercase tracking-wider text-white/35', i > 0 && 'text-right')}>{h}</span>
            ))}
          </div>
          {monthlyData.map(m => (
            <div key={m.month} className="grid grid-cols-5 px-5 py-3 bg-white/[0.015] hover:bg-blue-500/[0.04] transition-colors">
              <span className="text-sm font-medium text-white">{m.month}</span>
              <span className="text-sm text-right text-emerald-400 font-semibold tabular-nums">{fmt$(m.revenue)}</span>
              <span className="text-sm text-right text-red-400 font-semibold tabular-nums">{fmt$(m.expenses)}</span>
              <span className={cn('text-sm text-right font-bold tabular-nums', m.profit >= 0 ? 'text-emerald-400' : 'text-red-400')}>{fmt$(m.profit)}</span>
              <span className="text-sm text-right text-white/50">{(m as { count?: number }).count ?? 0}</span>
            </div>
          ))}
          <div className="grid grid-cols-5 px-5 py-3 bg-blue-500/[0.04]">
            <span className="text-xs font-bold text-white/60 uppercase tracking-wide">Total</span>
            <span className="text-sm text-right text-emerald-400 font-black tabular-nums">{fmt$(monthlyData.reduce((s, m) => s + m.revenue, 0))}</span>
            <span className="text-sm text-right text-red-400 font-black tabular-nums">{fmt$(monthlyData.reduce((s, m) => s + m.expenses, 0))}</span>
            <span className="text-sm text-right font-black text-white tabular-nums">{fmt$(monthlyData.reduce((s, m) => s + m.profit, 0))}</span>
            <span className="text-sm text-right text-white/50 font-bold">{monthlyData.reduce((s, m) => s + ((m as { count?: number }).count ?? 0), 0)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Vendors Tab ───────────────────────────────────────────────────────────────

function VendorsTab({ vendorRows, activeDeliveries }: {
  vendorRows: { name: string; deliveries: number; revenue: number; lastDate: string }[];
  activeDeliveries: DeliveryRow[];
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [chartPage, setChartPage] = useState(0);

  const PAGE_SIZE = 10;
  const allChartData = vendorRows.map(v => ({ name: v.name.split(' ').slice(0, 2).join(' '), revenue: v.revenue }));
  const totalPages = Math.max(1, Math.ceil(allChartData.length / PAGE_SIZE));
  const chartData = allChartData.slice(chartPage * PAGE_SIZE, (chartPage + 1) * PAGE_SIZE);

  const filtered = vendorRows.filter(v => !search || v.name.toLowerCase().includes(search.toLowerCase()));
  const selectedVendor = vendorRows.find(v => v.name === selected);
  const vendorDeliveries = activeDeliveries.filter(d => (d.vendor_name || d.customer_name) === selected);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard icon={Building2} label="Total Vendors" value={String(vendorRows.length)} iconBg="bg-blue-500/15" iconColor="text-blue-400" valueColor="text-white" />
        <KpiCard icon={DollarSign} label="Top Vendor Revenue" value={vendorRows[0] ? fmt$(vendorRows[0].revenue) : '—'} sub={vendorRows[0]?.name} iconBg="bg-emerald-500/15" iconColor="text-emerald-400" valueColor="text-emerald-400" trend="up" />
        <KpiCard icon={Package} label="Top Vendor Deliveries" value={vendorRows[0] ? String(vendorRows[0].deliveries) : '—'} sub="Most orders in period" iconBg="bg-amber-500/15" iconColor="text-amber-400" valueColor="text-white" />
      </div>

      <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm font-semibold text-white">Top Vendors by Revenue</p>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setChartPage(p => Math.max(0, p - 1))}
                disabled={chartPage === 0}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-semibold text-white/50 hover:text-white hover:border-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                <ChevronDown className="w-3 h-3 rotate-90" /> Prev
              </button>
              <span className="text-[10px] text-white/30 tabular-nums">{chartPage + 1} / {totalPages}</span>
              <button
                onClick={() => setChartPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={chartPage === totalPages - 1}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-semibold text-white/50 hover:text-white hover:border-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                Next <ChevronDown className="w-3 h-3 -rotate-90" />
              </button>
            </div>
          )}
        </div>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
            <Tooltip {...tooltipStyle} formatter={(v) => fmt$(Number(v))} />
            <Bar dataKey="revenue" name="Revenue" fill={CHART_COLORS.brand} radius={[4,4,0,0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex gap-4">
        <div className="w-72 shrink-0 flex flex-col gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search vendors…"
              className="w-full bg-[#0d1117] border border-blue-500/20 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-white/30 outline-none focus:border-blue-500/40" />
          </div>
          <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden divide-y divide-blue-500/10">
            {filtered.length === 0 && (
              <div className="px-4 py-8 text-center text-xs text-white/30">No vendors found</div>
            )}
            {filtered.map(v => (
              <button key={v.name} onClick={() => setSelected(selected === v.name ? null : v.name)}
                className={cn('w-full text-left px-4 py-3 transition-all',
                  selected === v.name ? 'bg-blue-500/[0.08] border-l-2 border-blue-500' : 'bg-white/[0.015] hover:bg-blue-500/[0.04] border-l-2 border-transparent')}>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/12 border border-blue-500/25 flex items-center justify-center shrink-0">
                    <Building2 className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{v.name}</p>
                    <p className="text-[10px] text-white/40 mt-0.5">{v.deliveries} orders · {fmtShortDate(v.lastDate)}</p>
                  </div>
                  <span className="text-xs font-bold text-emerald-400 tabular-nums shrink-0">{fmt$(v.revenue)}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          {!selectedVendor ? (
            <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl flex items-center justify-center h-64">
              <div className="text-center">
                <Building2 className="w-8 h-8 text-white/15 mx-auto mb-2" />
                <p className="text-sm text-white/30">Select a vendor to view details</p>
              </div>
            </div>
          ) : (
            <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-blue-500/15 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center">
                    <Building2 className="w-4.5 h-4.5 w-[18px] h-[18px] text-blue-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">{selectedVendor.name}</p>
                    <p className="text-[10px] text-white/40">{selectedVendor.deliveries} deliveries · Last: {fmtShortDate(selectedVendor.lastDate)}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-white/40">Total Revenue</p>
                  <p className="text-lg font-black text-emerald-400 tabular-nums">{fmt$(selectedVendor.revenue)}</p>
                </div>
              </div>
              <div className="divide-y divide-blue-500/10">
                <div className="grid grid-cols-4 px-5 py-2.5">
                  {['Order #', 'Status', 'Driver', 'Revenue'].map((h, i) => (
                    <span key={h} className={cn('text-[10px] font-semibold uppercase tracking-wider text-white/35', i > 0 && 'text-right')}>{h}</span>
                  ))}
                </div>
                {vendorDeliveries.length === 0 && (
                  <div className="px-5 py-6 text-center text-xs text-white/30">No deliveries found in this period</div>
                )}
                {vendorDeliveries.map(d => (
                  <div key={d.id} className="grid grid-cols-4 px-5 py-3 bg-white/[0.015] hover:bg-blue-500/[0.04] transition-colors">
                    <span className="text-xs font-mono text-blue-300">{d.order_number}</span>
                    <div className="flex justify-end"><StatusBadge status={d.status} /></div>
                    <span className="text-xs text-right text-white/60">{d.assigned_driver_name ?? '—'}</span>
                    <span className="text-xs text-right font-semibold tabular-nums text-white">{d.revenue ? fmt$(d.revenue) : '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Drivers Tab ───────────────────────────────────────────────────────────────

function DriversTab({ driverRows, driverChartData, activeDeliveries, activeReimbursements }: {
  driverRows: { name: string; deliveries: number; revenue: number; reimbursements: number }[];
  driverChartData: { name: string; deliveries: number; earnings: number }[];
  activeDeliveries: DeliveryRow[];
  activeReimbursements: ReimbRow[];
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const filtered = driverRows.filter(d => !search || d.name.toLowerCase().includes(search.toLowerCase()));
  const sel = driverRows.find(d => d.name === selected);
  const driverDeliveries = activeDeliveries.filter(d => d.assigned_driver_name === selected);
  const driverReimbs = activeReimbursements.filter(r => r.driver_name === selected);
  const totalDriverPay = driverRows.reduce((s, d) => s + d.reimbursements, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard icon={Truck} label="Active Drivers" value={String(driverRows.length)} iconBg="bg-blue-500/15" iconColor="text-blue-400" valueColor="text-white" />
        <KpiCard icon={Package} label="Top Driver Orders" value={driverRows[0] ? String(driverRows[0].deliveries) : '—'} sub={driverRows[0]?.name} iconBg="bg-emerald-500/15" iconColor="text-emerald-400" valueColor="text-white" trend="up" />
        <KpiCard icon={Receipt} label="Total Reimbursements" value={fmt$(totalDriverPay)} sub="All drivers combined" iconBg="bg-amber-500/15" iconColor="text-amber-400" valueColor="text-white" />
      </div>

      <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-5">
        <p className="text-sm font-semibold text-white mb-4">Deliveries by Driver</p>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={driverChartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip {...tooltipStyle} />
            <Bar dataKey="deliveries" name="Deliveries" fill={CHART_COLORS.emerald} radius={[4,4,0,0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex gap-4">
        <div className="w-72 shrink-0 flex flex-col gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search drivers…"
              className="w-full bg-[#0d1117] border border-blue-500/20 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-white/30 outline-none focus:border-blue-500/40" />
          </div>
          <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden divide-y divide-blue-500/10">
            {filtered.length === 0 && (
              <div className="px-4 py-8 text-center text-xs text-white/30">No drivers found</div>
            )}
            {filtered.map(d => (
              <button key={d.name} onClick={() => setSelected(selected === d.name ? null : d.name)}
                className={cn('w-full text-left px-4 py-3 transition-all',
                  selected === d.name ? 'bg-blue-500/[0.08] border-l-2 border-blue-500' : 'bg-white/[0.015] hover:bg-blue-500/[0.04] border-l-2 border-transparent')}>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/12 border border-blue-500/25 flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{d.name}</p>
                    <p className="text-[10px] text-white/40 mt-0.5">{d.deliveries} deliveries</p>
                  </div>
                  <span className="text-[10px] font-bold text-white/50 tabular-nums shrink-0">{fmt$(d.reimbursements)}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          {!sel ? (
            <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl flex items-center justify-center h-64">
              <div className="text-center">
                <User className="w-8 h-8 text-white/15 mx-auto mb-2" />
                <p className="text-sm text-white/30">Select a driver to view details</p>
              </div>
            </div>
          ) : (
            <>
              <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-blue-500/15 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center">
                      <User className="w-[18px] h-[18px] text-blue-400" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">{sel.name}</p>
                      <p className="text-[10px] text-white/40">{sel.deliveries} deliveries · {fmt$(sel.reimbursements)} reimbursements</p>
                    </div>
                  </div>
                  <div className="flex gap-4 text-right">
                    <div>
                      <p className="text-[10px] text-white/40">Revenue Generated</p>
                      <p className="text-sm font-black text-emerald-400 tabular-nums">{fmt$(sel.revenue)}</p>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-blue-500/10">
                  <div className="grid grid-cols-4 px-5 py-2.5">
                    {['Order #', 'Date', 'Status', 'Revenue'].map((h, i) => (
                      <span key={h} className={cn('text-[10px] font-semibold uppercase tracking-wider text-white/35', i > 0 && 'text-right')}>{h}</span>
                    ))}
                  </div>
                  {driverDeliveries.length === 0 && (
                    <div className="px-5 py-6 text-center text-xs text-white/30">No deliveries in this period</div>
                  )}
                  {driverDeliveries.map(d => (
                    <div key={d.id} className="grid grid-cols-4 px-5 py-3 bg-white/[0.015] hover:bg-blue-500/[0.04] transition-colors">
                      <span className="text-xs font-mono text-blue-300">{d.order_number}</span>
                      <span className="text-xs text-right text-white/50">{fmtShortDate(d.created_at)}</span>
                      <div className="flex justify-end"><StatusBadge status={d.status} /></div>
                      <span className="text-xs text-right font-semibold tabular-nums text-white">{d.revenue ? fmt$(d.revenue) : '—'}</span>
                    </div>
                  ))}
                </div>
              </div>

              {driverReimbs.length > 0 && (
                <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-blue-500/15">
                    <p className="text-sm font-semibold text-white">Reimbursements</p>
                  </div>
                  <div className="divide-y divide-blue-500/10">
                    {driverReimbs.map(r => (
                      <div key={r.id} className="flex items-center gap-3 px-5 py-3 bg-white/[0.015] hover:bg-blue-500/[0.04] transition-colors">
                        <div className="flex-1">
                          <p className="text-xs font-medium text-white">{r.description ?? '—'}</p>
                          <p className="text-[10px] text-white/40">{fmtDateStr(r.created_at)}{r.notes ? ` · ${r.notes}` : ''}</p>
                        </div>
                        <span className={cn('text-xs font-bold px-2 py-0.5 rounded-full border',
                          r.status === 'approved' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20' : 'bg-amber-500/10 text-amber-300 border-amber-500/20')}>
                          {r.status ?? 'pending'}
                        </span>
                        <span className="text-sm font-bold text-white tabular-nums">{fmt$(r.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Deliveries Tab ────────────────────────────────────────────────────────────

function DeliveriesTab({ activeDeliveries }: {
  activeDeliveries: DeliveryRow[];
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const statuses = ['all', 'delivered', 'in_transit', 'pending', 'cancelled', 'attempted'];
  const statusCounts = Object.fromEntries(statuses.slice(1).map(s => [s, activeDeliveries.filter(d => d.status === s).length]));

  const filtered = activeDeliveries.filter(d => {
    const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
    const q = search.toLowerCase();
    const matchesSearch = !search || d.order_number.toLowerCase().includes(q) || d.customer_name.toLowerCase().includes(q) || (d.assigned_driver_name ?? '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const kpis = [
    { icon: Package,      label: 'Total Orders',   value: String(activeDeliveries.length),                                  iconBg: 'bg-blue-500/15',    iconColor: 'text-blue-400',    valueColor: 'text-white' },
    { icon: CheckCircle,  label: 'Delivered',       value: String(statusCounts['delivered'] ?? 0),                          iconBg: 'bg-emerald-500/15', iconColor: 'text-emerald-400', valueColor: 'text-emerald-400', trend: 'up' as const },
    { icon: Clock,        label: 'In Transit',      value: String(statusCounts['in_transit'] ?? 0),                        iconBg: 'bg-amber-500/15',   iconColor: 'text-amber-400',   valueColor: 'text-white' },
    { icon: XCircle,      label: 'Cancelled',       value: String(statusCounts['cancelled'] ?? 0),                         iconBg: 'bg-red-500/15',     iconColor: 'text-red-400',     valueColor: 'text-red-400',    trend: 'down' as const },
    { icon: AlertTriangle,label: 'Attempted',       value: String(statusCounts['attempted'] ?? 0),                         iconBg: 'bg-orange-500/15',  iconColor: 'text-orange-400',  valueColor: 'text-white' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-5 gap-3">
        {kpis.map(k => <KpiCard key={k.label} {...k} />)}
      </div>

      <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-500/15 flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="text-sm font-semibold text-white shrink-0">Delivery Log</p>
          <div className="flex items-center gap-2 flex-1 flex-wrap">
            <div className="relative flex-1 min-w-[140px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search orders…"
                className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-white/30 outline-none focus:border-blue-500/40" />
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {statuses.map(s => (
                <button key={s} onClick={() => setStatusFilter(s)}
                  className={cn('px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-colors capitalize',
                    statusFilter === s ? 'bg-blue-500 text-white' : 'bg-white/5 text-white/50 hover:text-white hover:bg-white/10')}>
                  {s === 'all' ? 'All' : s.replace('_', ' ')}
                  {s !== 'all' && statusCounts[s] != null && <span className="ml-1 opacity-60">({statusCounts[s]})</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="divide-y divide-blue-500/10">
          <div className="grid grid-cols-5 px-5 py-2.5">
            {['Order #', 'Date', 'Vendor/Customer', 'Driver', 'Status'].map((h, i) => (
              <span key={h} className={cn('text-[10px] font-semibold uppercase tracking-wider text-white/35', i > 0 && 'text-right')}>{h}</span>
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-white/30">No orders match your filter</div>
          )}
          {filtered.map(d => (
            <div key={d.id} className="grid grid-cols-5 px-5 py-3 bg-white/[0.015] hover:bg-blue-500/[0.04] transition-colors">
              <span className="text-xs font-mono text-blue-300">{d.order_number}</span>
              <span className="text-xs text-right text-white/50">{fmtShortDate(d.created_at)}</span>
              <span className="text-xs text-right text-white/70 truncate">{d.vendor_name ?? d.customer_name}</span>
              <span className="text-xs text-right text-white/50">{d.assigned_driver_name ?? '—'}</span>
              <div className="flex justify-end"><StatusBadge status={d.status} /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Financial Tab ─────────────────────────────────────────────────────────────

function FinancialTab({ totalRevenue, totalExpenses, grossProfit, totalDriverPay, totalReimb, monthlyData, activeReimbursements }: {
  totalRevenue: number;
  totalExpenses: number;
  grossProfit: number;
  totalDriverPay: number;
  totalReimb: number;
  monthlyData: { month: string; revenue: number; expenses: number; profit: number; count: number }[];
  activeReimbursements: ReimbRow[];
}) {
  const margin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
  const taxEst = grossProfit > 0 ? grossProfit * 0.21 : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard icon={DollarSign}   label="Gross Revenue"    value={fmt$(totalRevenue)}    iconBg="bg-blue-500/15"    iconColor="text-blue-400"    valueColor="text-white"         trend="up" />
        <KpiCard icon={TrendingDown} label="Total Expenses"   value={fmt$(totalExpenses)}   iconBg="bg-red-500/15"     iconColor="text-red-400"     valueColor="text-white"         trend="down" />
        <KpiCard icon={TrendingUp}   label="Net Profit"       value={fmt$(grossProfit)}     iconBg={grossProfit >= 0 ? 'bg-emerald-500/15' : 'bg-red-500/15'} iconColor={grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400'} valueColor={grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400'} sub={`${margin.toFixed(1)}% margin`} trend={grossProfit >= 0 ? 'up' : 'down'} />
        <KpiCard icon={FileText}     label="Est. Tax Liability" value={fmt$(taxEst)}        sub="@ 21% estimated rate"  iconBg="bg-amber-500/15"   iconColor="text-amber-400"   valueColor="text-white" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-5">
          <p className="text-sm font-semibold text-white mb-4">Monthly P&L</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={monthlyData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="month" tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
              <Tooltip {...tooltipStyle} formatter={(v) => fmt$(Number(v))} />
              <Bar dataKey="revenue"  name="Revenue"  fill={CHART_COLORS.brand}   radius={[3,3,0,0]} />
              <Bar dataKey="expenses" name="Expenses" fill={CHART_COLORS.red}     radius={[3,3,0,0]} />
              <Bar dataKey="profit"   name="Profit"   fill={CHART_COLORS.emerald} radius={[3,3,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-500/15">
            <p className="text-sm font-semibold text-white">P&L Statement</p>
          </div>
          <div className="divide-y divide-blue-500/10 px-5">
            {[
              { label: 'Gross Revenue',     value: totalRevenue,   color: 'text-emerald-400', bold: false },
              { label: 'Driver Pay',         value: -totalDriverPay, color: 'text-red-400',    bold: false },
              { label: 'Reimbursements',     value: -totalReimb,    color: 'text-red-400',    bold: false },
              { label: 'Total Expenses',     value: -totalExpenses,  color: 'text-red-400',    bold: true  },
              { label: 'Net Profit / Loss',  value: grossProfit,    color: grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400', bold: true },
              { label: 'Est. Tax (21%)',     value: -taxEst,        color: 'text-amber-400',  bold: false },
              { label: 'After-Tax Profit',   value: grossProfit - taxEst, color: grossProfit - taxEst >= 0 ? 'text-emerald-400' : 'text-red-400', bold: true },
            ].map(row => (
              <div key={row.label} className={cn('flex items-center justify-between py-3', row.bold && 'bg-white/[0.02]')}>
                <span className={cn('text-sm text-white/60', row.bold && 'font-bold text-white/80')}>{row.label}</span>
                <span className={cn('text-sm font-semibold tabular-nums', row.color, row.bold && 'font-black text-base')}>{fmt$(Math.abs(row.value))}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {activeReimbursements.length > 0 && (
        <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-500/15">
            <p className="text-sm font-semibold text-white">Reimbursements</p>
          </div>
          <div className="divide-y divide-blue-500/10">
            <div className="grid grid-cols-5 px-5 py-2.5">
              {['Driver', 'Date', 'Reason', 'Status', 'Amount'].map((h, i) => (
                <span key={h} className={cn('text-[10px] font-semibold uppercase tracking-wider text-white/35', i > 0 && 'text-right')}>{h}</span>
              ))}
            </div>
            {activeReimbursements.map(r => (
              <div key={r.id} className="grid grid-cols-5 px-5 py-3 bg-white/[0.015] hover:bg-blue-500/[0.04] transition-colors">
                <span className="text-xs text-white font-medium">{r.driver_name ?? '—'}</span>
                <span className="text-xs text-right text-white/50">{fmtShortDate(r.created_at)}</span>
                <span className="text-xs text-right text-white/60">{r.description ?? '—'}</span>
                <div className="flex justify-end">
                  <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                    r.status === 'approved' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20' : 'bg-amber-500/10 text-amber-300 border-amber-500/20')}>
                    {r.status ?? 'pending'}
                  </span>
                </div>
                <span className="text-xs text-right font-semibold tabular-nums text-white">{fmt$(r.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Email Report Modal ────────────────────────────────────────────────────────

type AttachFormat = 'pdf' | 'excel' | 'csv';

function EmailReportModal({ reportTitle, onClose, onSend }: {
  reportTitle: string;
  onClose: () => void;
  onSend: (to: string, cc: string, subject: string, message: string, format: AttachFormat) => void;
}) {
  const [to, setTo]           = useState('');
  const [cc, setCc]           = useState('');
  const [subject, setSubject] = useState(`${reportTitle} — Cargolio Report`);
  const [message, setMessage] = useState('Please find the attached report generated from Cargolio.');
  const [format, setFormat]   = useState<AttachFormat>('pdf');
  const [sending, setSending] = useState(false);
  const [sent, setSent]       = useState(false);

  async function handleSend() {
    if (!to.trim()) return;
    setSending(true);
    await new Promise(r => setTimeout(r, 900));
    setSending(false);
    setSent(true);
    setTimeout(() => { onSend(to, cc, subject, message, format); onClose(); }, 800);
  }

  const fmtLabels: Record<AttachFormat, string> = { pdf: 'PDF', excel: 'Excel (.xlsx)', csv: 'CSV' };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 bg-[#0d1117] border border-blue-500/25 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-500/15">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 flex items-center justify-center">
              <Mail className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Email Report</p>
              <p className="text-[10px] text-white/40">{reportTitle}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/5 text-white/40 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="text-[10px] font-semibold text-white/40 uppercase tracking-wider block mb-1.5">To <span className="text-red-400">*</span></label>
            <input value={to} onChange={e => setTo(e.target.value)} placeholder="recipient@example.com"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-blue-500/50 transition-colors" />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-white/40 uppercase tracking-wider block mb-1.5">CC <span className="text-white/20">(optional)</span></label>
            <input value={cc} onChange={e => setCc(e.target.value)} placeholder="cc@example.com"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-blue-500/50 transition-colors" />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-white/40 uppercase tracking-wider block mb-1.5">Subject</label>
            <input value={subject} onChange={e => setSubject(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-blue-500/50 transition-colors" />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-white/40 uppercase tracking-wider block mb-1.5">Message</label>
            <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-blue-500/50 transition-colors resize-none" />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-white/40 uppercase tracking-wider block mb-1.5">Attachment Format</label>
            <div className="flex gap-2">
              {(['pdf', 'excel', 'csv'] as AttachFormat[]).map(f => (
                <button key={f} onClick={() => setFormat(f)}
                  className={cn('flex-1 py-2 rounded-xl text-xs font-semibold border transition-all',
                    format === f
                      ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                      : 'bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/20')}>
                  {fmtLabels[f]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 pb-5 flex gap-3">
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-white/10 text-sm font-semibold text-white/50 hover:text-white hover:border-white/20 transition-colors">
            Cancel
          </button>
          <button onClick={handleSend} disabled={!to.trim() || sending || sent}
            className={cn('flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all',
              sent ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                   : 'bg-blue-500 hover:bg-blue-600 text-white disabled:opacity-40 disabled:cursor-not-allowed')}>
            {sent ? 'Sent!' : sending ? <><div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />Sending…</> : <><Mail className="w-4 h-4" />Send Report</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Export Dropdown Card ──────────────────────────────────────────────────────

function ExportCard({ icon: Icon, title, desc, color, iconBg, iconColor, onCsv, onEmailClick }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string; desc: string; color: string;
  iconBg: string; iconColor: string;
  onCsv: () => void;
  onEmailClick: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0, width: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  function openMenu() {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setDropPos({ top: r.bottom + 6, left: r.right - 180, width: 180 });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function handle(e: MouseEvent) {
      const target = e.target as Node;
      const inCard = cardRef.current?.contains(target);
      const inPortal = (document.getElementById('export-portal-root'))?.contains(target);
      if (!inCard && !inPortal) setOpen(false);
    }
    function onScroll() { setOpen(false); }
    document.addEventListener('mousedown', handle);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', handle);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const menuItems = [
    { icon: FileText,        label: 'PDF',          action: () => { onCsv(); setOpen(false); } },
    { icon: FileSpreadsheet, label: 'Excel (.xlsx)', action: () => { onCsv(); setOpen(false); } },
    { icon: TableProperties, label: 'CSV',           action: () => { onCsv(); setOpen(false); } },
    { icon: Sheet,           label: 'Google Sheets',  action: () => { onCsv(); setOpen(false); } },
    { icon: Mail,            label: 'Email Report',  action: () => { onEmailClick(); setOpen(false); } },
  ];

  const dropdown = open ? ReactDOM.createPortal(
    <div
      id="export-portal-root"
      style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, minWidth: dropPos.width, zIndex: 9999 }}
      className="bg-[#0d1117] border border-blue-500/25 rounded-xl shadow-2xl shadow-black/70 py-1 overflow-hidden"
    >
      <p className="text-[9px] font-bold uppercase tracking-widest text-white/25 px-3 pt-2 pb-1">Export as</p>
      {menuItems.map(({ icon: MIcon, label, action }) => (
        <button key={label} onClick={action}
          className={cn(
            'w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium transition-colors',
            label === 'Email Report'
              ? 'text-blue-300 hover:text-white hover:bg-blue-500/10 border-t border-white/5 mt-1'
              : 'text-white/60 hover:text-white hover:bg-white/5',
          )}>
          <MIcon className="w-3.5 h-3.5 shrink-0 text-white/30" />
          {label}
        </button>
      ))}
    </div>,
    document.body
  ) : null;

  return (
    <div ref={cardRef} className={cn('relative bg-[#0d1117] border rounded-2xl p-5 transition-all duration-200 shadow-[0_2px_12px_rgba(0,0,0,0.01)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.01)] hover:scale-[1.01] hover:-translate-y-0.5', color)}>
      <div className="flex items-start justify-between mb-4">
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', iconBg)}>
          <Icon className={cn('w-[18px] h-[18px]', iconColor)} />
        </div>
        <button
          ref={btnRef}
          onClick={openMenu}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-[10px] font-semibold text-white/60 hover:text-white hover:bg-white/10 hover:border-white/25 transition-all">
          <Download className="w-3 h-3" />
          Export
          <ChevronDown className={cn('w-2.5 h-2.5 transition-transform', open && 'rotate-180')} />
        </button>
      </div>
      <p className="text-sm font-bold text-white mb-1">{title}</p>
      <p className="text-[11px] text-white/40 leading-relaxed">{desc}</p>
      {dropdown}
    </div>
  );
}

// ── Exports Tab ───────────────────────────────────────────────────────────────

function ExportsTab({ onExportVendor, onExportDriver, onExportDeliveries, onExportReimb, onExportPL, preset, range }: {
  onExportVendor: () => void;
  onExportDriver: () => void;
  onExportDeliveries: () => void;
  onExportReimb: () => void;
  onExportPL: () => void;
  preset: DatePreset;
  range: DateRange;
}) {
  const periodLabel = preset === 'custom' ? `${fmtDate(range.from)} – ${fmtDate(range.to)}` : PRESET_LABELS[preset];
  const [emailModal, setEmailModal] = useState<string | null>(null);

  const exports = [
    { icon: Building2,  title: 'Vendor Revenue Report',  desc: 'Revenue by vendor with delivery counts and last activity', action: onExportVendor,     color: 'border-blue-500/25 hover:border-blue-500/40',    iconBg: 'bg-blue-500/15',   iconColor: 'text-blue-400'   },
    { icon: Truck,      title: 'Driver Earnings Report', desc: 'Driver delivery totals and reimbursement summary',         action: onExportDriver,     color: 'border-emerald-500/25 hover:border-emerald-500/40', iconBg: 'bg-emerald-500/15', iconColor: 'text-emerald-400' },
    { icon: Package,    title: 'Delivery Log',           desc: 'Complete order history with status, driver, and revenue',  action: onExportDeliveries, color: 'border-amber-500/25 hover:border-amber-500/40',   iconBg: 'bg-amber-500/15',  iconColor: 'text-amber-400'  },
    { icon: Receipt,    title: 'Reimbursements Report',  desc: 'All driver expense reimbursements with status',            action: onExportReimb,      color: 'border-orange-500/25 hover:border-orange-500/40', iconBg: 'bg-orange-500/15', iconColor: 'text-orange-400' },
    { icon: DollarSign, title: 'P&L Statement',          desc: 'Profit & loss statement with revenue and expense breakdown', action: onExportPL,        color: 'border-purple-500/25 hover:border-purple-500/40', iconBg: 'bg-purple-500/15', iconColor: 'text-purple-400' },
  ];

  return (
    <div className="space-y-5">
      {emailModal && (
        <EmailReportModal
          reportTitle={emailModal}
          onClose={() => setEmailModal(null)}
          onSend={() => setEmailModal(null)}
        />
      )}

      <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 flex items-center justify-center">
            <Download className="w-[18px] h-[18px] text-blue-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">Data Exports</p>
            <p className="text-[11px] text-white/40">Reporting period: {periodLabel}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {exports.map(exp => (
          <ExportCard
            key={exp.title}
            icon={exp.icon}
            title={exp.title}
            desc={exp.desc}
            color={exp.color}
            iconBg={exp.iconBg}
            iconColor={exp.iconColor}
            onCsv={exp.action}
            onEmailClick={() => setEmailModal(exp.title)}
          />
        ))}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function Reports() {
  const [searchParams] = useSearchParams();
  const initialPreset: DatePreset = searchParams.get('filter') === 'today' ? 'today' : 'this_month';
  const [tab, setTab]           = useState<Tab>('overview');
  const [preset, setPreset]     = useState<DatePreset>(initialPreset);
  const [range, setRange]       = useState<DateRange>(getPresetRange(initialPreset));
  const [loading, setLoading]   = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [deliveries, setDeliveries]   = useState<DeliveryRow[]>([]);
  const [reimbursements, setReimb]    = useState<ReimbRow[]>([]);
  const [drivers, setDrivers]         = useState<DriverProfile[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const from = range.from.toISOString();
    const to   = range.to.toISOString();

    const [delRes, reimbRes, driversRes] = await Promise.all([
      supabase.from('delivery_orders')
        .select('id,order_number,status,customer_name,assigned_driver_name,vendor_name,revenue,created_at')
        .gte('created_at', from).lte('created_at', to)
        .order('created_at', { ascending: false }),
      supabase.from('reimbursements')
        .select('id,driver_name,amount,description,status,created_at,notes')
        .gte('created_at', from).lte('created_at', to)
        .order('created_at', { ascending: false }),
      supabase.from('user_profiles')
        .select('id,first_name,last_name,role')
        .eq('role', 'driver'),
    ]);

    setDeliveries((delRes.data ?? []) as DeliveryRow[]);
    setReimb((reimbRes.data ?? []) as ReimbRow[]);
    setDrivers((driversRes.data ?? []) as DriverProfile[]);
    setLoading(false);
  }, [range]);

  useEffect(() => { load(); }, [load]);

  function applyPreset(p: DatePreset) {
    setPreset(p);
    if (p !== 'custom') setRange(getPresetRange(p));
  }

  useEffect(() => {
    if (preset !== 'today') return;
    const id = setInterval(() => setRange(getPresetRange('today')), 30_000);
    return () => clearInterval(id);
  }, [preset]);

  const activeDeliveries      = isDemoMode ? DEMO_DELIVERIES : deliveries;
  const activeReimbursements  = isDemoMode ? DEMO_REIMBS     : reimbursements;
  const activeDrivers         = isDemoMode ? DEMO_DRIVERS    : drivers;

  const delivered     = useMemo(() => activeDeliveries.filter(d => d.status === 'delivered'), [activeDeliveries]);
  const totalRevenue  = useMemo(() => delivered.reduce((s, d) => s + (d.revenue ?? 0), 0), [delivered]);
  const totalReimb    = useMemo(() => activeReimbursements.reduce((s, r) => s + (r.amount ?? 0), 0), [activeReimbursements]);
  const totalDriverPay = isDemoMode ? 41320 : 0;
  const totalExpenses  = totalDriverPay + totalReimb;
  const grossProfit    = totalRevenue - totalExpenses;
  const uniqueVendors  = useMemo(() => new Set(activeDeliveries.map(d => d.vendor_name).filter(Boolean)).size, [activeDeliveries]);
  const uniqueDrivers  = activeDrivers.length;

  const vendorRows = useMemo(() => {
    const map = new Map<string, { name: string; deliveries: number; revenue: number; lastDate: string }>();
    for (const d of activeDeliveries) {
      const key = d.vendor_name || d.customer_name || 'Unknown';
      const cur = map.get(key) ?? { name: key, deliveries: 0, revenue: 0, lastDate: '' };
      cur.deliveries++;
      cur.revenue += d.revenue ?? 0;
      if (!cur.lastDate || d.created_at > cur.lastDate) cur.lastDate = d.created_at;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue);
  }, [activeDeliveries]);

  const driverRows = useMemo(() => {
    const map = new Map<string, { name: string; deliveries: number; revenue: number; reimbursements: number }>();
    for (const d of activeDeliveries) {
      const key = d.assigned_driver_name || 'Unassigned';
      const cur = map.get(key) ?? { name: key, deliveries: 0, revenue: 0, reimbursements: 0 };
      cur.deliveries++;
      cur.revenue += d.revenue ?? 0;
      map.set(key, cur);
    }
    for (const r of activeReimbursements) {
      const key = r.driver_name || 'Unknown';
      const cur = map.get(key) ?? { name: key, deliveries: 0, revenue: 0, reimbursements: 0 };
      cur.reimbursements += r.amount ?? 0;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.deliveries - a.deliveries);
  }, [activeDeliveries, activeReimbursements]);

  const monthlyData = useMemo(() => {
    if (isDemoMode) return DEMO_MONTHLY;
    const map = new Map<string, { revenue: number; expenses: number; profit: number; count: number }>();
    for (const d of activeDeliveries) {
      const key = new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const cur = map.get(key) ?? { revenue: 0, expenses: 0, profit: 0, count: 0 };
      cur.revenue += d.revenue ?? 0;
      cur.count++;
      map.set(key, cur);
    }
    for (const [k, v] of map) { v.profit = v.revenue - v.expenses; map.set(k, v); }
    return [...map.entries()]
      .sort(([a], [b]) => new Date('01 ' + a).getTime() - new Date('01 ' + b).getTime())
      .map(([month, v]) => ({ month, ...v }));
  }, [activeDeliveries, isDemoMode]);


  const driverChartData = useMemo(() =>
    driverRows.slice(0, 8).map(d => ({ name: d.name.split(' ')[0] ?? d.name, deliveries: d.deliveries, earnings: d.reimbursements })),
  [driverRows]);

  function exportVendorCSV() {
    downloadCSV(
      [['Vendor / Customer', 'Total Deliveries', 'Total Revenue', 'Last Activity'],
       ...vendorRows.map(v => [v.name, String(v.deliveries), fmt$(v.revenue), fmtDateStr(v.lastDate)])],
      'vendor-revenue-report.csv'
    );
  }
  function exportDriverCSV() {
    downloadCSV(
      [['Driver', 'Total Deliveries', 'Revenue Generated', 'Reimbursements'],
       ...driverRows.map(d => [d.name, String(d.deliveries), fmt$(d.revenue), fmt$(d.reimbursements)])],
      'driver-earnings-report.csv'
    );
  }
  function exportDeliveriesCSV() {
    downloadCSV(
      [['Order #', 'Date', 'Status', 'Vendor/Customer', 'Driver', 'Revenue'],
       ...activeDeliveries.map(d => [d.order_number, fmtDateStr(d.created_at), d.status, d.vendor_name ?? d.customer_name, d.assigned_driver_name ?? '—', fmt$(d.revenue ?? 0)])],
      'delivery-log.csv'
    );
  }
  function exportReimbCSV() {
    downloadCSV(
      [['Driver', 'Date', 'Amount', 'Reason', 'Status'],
       ...activeReimbursements.map(r => [r.driver_name ?? '—', fmtDateStr(r.created_at), fmt$(r.amount), r.description ?? '—', r.status ?? '—'])],
      'reimbursements-report.csv'
    );
  }
  function exportPLCSV() {
    downloadCSV(
      [['Category', 'Amount'],
       ['Gross Revenue', fmt$(totalRevenue)],
       ['Driver Pay', fmt$(totalDriverPay)],
       ['Reimbursements', fmt$(totalReimb)],
       ['Total Expenses', fmt$(totalExpenses)],
       ['Net Profit / Loss', fmt$(grossProfit)],
       ['Est. Tax (21%)', fmt$(grossProfit > 0 ? grossProfit * 0.21 : 0)],
       ['After-Tax Profit', fmt$(grossProfit > 0 ? grossProfit * 0.79 : grossProfit)]],
      'profit-loss-report.csv'
    );
  }

  const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview',   label: 'Overview',   icon: BarChart2   },
    { id: 'vendors',    label: 'Vendors',    icon: Building2   },
    { id: 'drivers',    label: 'Drivers',    icon: Truck       },
    { id: 'deliveries', label: 'Deliveries', icon: Package     },
    { id: 'financial',  label: 'Financial',  icon: DollarSign  },
    { id: 'exports',    label: 'Exports',    icon: Download    },
  ];

  return (
    <div className="relative space-y-5">
      {isDemoMode && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 bg-amber-500 text-white text-[10px] font-black rounded uppercase tracking-wider">DEMO</span>
            <span className="text-sm text-amber-300 font-medium">Demo mode — sample data is displayed. Nothing is saved or sent.</span>
          </div>
          <button onClick={() => setIsDemoMode(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-semibold hover:bg-amber-500/30 transition-colors">
            Exit Demo
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Reports</h1>
          <p className="text-white/40 text-sm mt-0.5">Business intelligence & financial overview</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!isDemoMode && (
            <button onClick={() => setIsDemoMode(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-400 text-sm font-semibold hover:bg-amber-500/20 transition-colors">
              <FileText className="w-4 h-4" /> Demo Data
            </button>
          )}
          <DateRangeSelector preset={preset} onPreset={applyPreset} range={range} onCustom={r => { setPreset('custom'); setRange(r); }} />
          <button onClick={load} disabled={loading}
            className={cn('p-2 rounded-lg bg-[#0d1117] border border-blue-500/20 text-white/40 hover:text-white hover:border-blue-500/40 transition-colors', loading && 'animate-spin')}>
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-0 bg-[#0d1117] border border-blue-500/20 rounded-xl overflow-hidden w-fit">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-all',
              tab === id
                ? 'bg-blue-500/15 text-blue-300 border-b-2 border-blue-500'
                : 'text-white/40 hover:text-white hover:bg-white/5',
            )}>
            <Icon className="w-4 h-4" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {loading && !isDemoMode ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 rounded-full border-2 border-blue-500/30 border-t-blue-500 animate-spin" />
        </div>
      ) : (
        <>
          {tab === 'overview'   && <OverviewTab allDeliveries={activeDeliveries} monthlyData={monthlyData} totalRevenue={totalRevenue} totalExpenses={totalExpenses} grossProfit={grossProfit} uniqueVendors={uniqueVendors} uniqueDrivers={uniqueDrivers} delivered={delivered} />}
          {tab === 'vendors'    && <VendorsTab vendorRows={vendorRows} activeDeliveries={activeDeliveries} />}
          {tab === 'drivers'    && <DriversTab driverRows={driverRows} driverChartData={driverChartData} activeDeliveries={activeDeliveries} activeReimbursements={activeReimbursements} />}
          {tab === 'deliveries' && <DeliveriesTab activeDeliveries={activeDeliveries} />}
          {tab === 'financial'  && <FinancialTab totalRevenue={totalRevenue} totalExpenses={totalExpenses} grossProfit={grossProfit} totalDriverPay={totalDriverPay} totalReimb={totalReimb} monthlyData={monthlyData} activeReimbursements={activeReimbursements} />}
          {tab === 'exports'    && <ExportsTab onExportVendor={exportVendorCSV} onExportDriver={exportDriverCSV} onExportDeliveries={exportDeliveriesCSV} onExportReimb={exportReimbCSV} onExportPL={exportPLCSV} preset={preset} range={range} />}
        </>
      )}
    </div>
  );
}
