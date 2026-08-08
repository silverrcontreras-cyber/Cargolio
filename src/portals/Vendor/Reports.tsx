import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download, FileText, FileSpreadsheet, Table,
  TrendingUp, Truck, DollarSign, Package,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

type DatePreset = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'all';

const PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This Week' },
  { key: 'last_week', label: 'Last Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_quarter', label: 'This Quarter' },
  { key: 'this_year', label: 'This Year' },
  { key: 'all', label: 'All Time' },
];

function getDateRange(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString();
  let from = new Date();
  switch (preset) {
    case 'today': from.setHours(0, 0, 0, 0); break;
    case 'yesterday': from.setDate(now.getDate() - 1); from.setHours(0, 0, 0, 0); break;
    case 'this_week': from.setDate(now.getDate() - now.getDay()); from.setHours(0, 0, 0, 0); break;
    case 'last_week': from.setDate(now.getDate() - now.getDay() - 7); from.setHours(0, 0, 0, 0); break;
    case 'this_month': from.setDate(1); from.setHours(0, 0, 0, 0); break;
    case 'last_month': from.setMonth(now.getMonth() - 1); from.setDate(1); from.setHours(0, 0, 0, 0); break;
    case 'this_quarter': from.setMonth(Math.floor(now.getMonth() / 3) * 3); from.setDate(1); from.setHours(0, 0, 0, 0); break;
    case 'this_year': from.setMonth(0); from.setDate(1); from.setHours(0, 0, 0, 0); break;
    case 'all': from = new Date(2020, 0, 1); break;
  }
  return { from: from.toISOString(), to };
}

interface DeliveryRow {
  id: string;
  order_number: string;
  shipment_number: string | null;
  status: string;
  customer_name: string | null;
  delivery_address: string | null;
  revenue: number | null;
  created_at: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  status: string;
  total: number;
  balance_due: number;
  created_at: string;
}

function downloadCSV(rows: string[][], filename: string) {
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function VendorReports() {
  const { vendor } = useVendorProfile();
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showExport, setShowExport] = useState(false);

  const loadData = useCallback(async () => {
    if (!vendor?.id) return;
    const { from, to } = getDateRange(preset);
    const [delRes, invRes] = await Promise.all([
      supabase.from('delivery_orders')
        .select('id, order_number, shipment_number, status, customer_name, delivery_address, revenue, created_at')
        .eq('vendor_id', vendor.id).gte('created_at', from).lte('created_at', to).order('created_at', { ascending: false }).limit(500),
      supabase.from('invoices')
        .select('id, invoice_number, status, total, balance_due, created_at')
        .eq('vendor_id', vendor.id).gte('created_at', from).lte('created_at', to).order('created_at', { ascending: false }).limit(200),
    ]);
    setDeliveries((delRes.data ?? []) as DeliveryRow[]);
    setInvoices((invRes.data ?? []) as InvoiceRow[]);
    setLoading(false);
  }, [vendor?.id, preset]);

  useEffect(() => { loadData(); }, [loadData]);

  const stats = useMemo(() => {
    const total = deliveries.length;
    const delivered = deliveries.filter(d => ['delivered', 'completed'].includes(d.status)).length;
    const inTransit = deliveries.filter(d => ['active', 'in_transit', 'out_for_delivery'].includes(d.status)).length;
    const spending = invoices.reduce((s, i) => s + i.total, 0);
    const outstanding = invoices.reduce((s, i) => s + i.balance_due, 0);
    return { total, delivered, inTransit, spending, outstanding };
  }, [deliveries, invoices]);

  const volumeByDay = useMemo(() => {
    const map = new Map<string, { date: string; deliveries: number; spending: number }>();
    for (const d of deliveries) {
      const day = new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const entry = map.get(day) ?? { date: day, deliveries: 0, spending: 0 };
      entry.deliveries++;
      map.set(day, entry);
    }
    for (const i of invoices) {
      const day = new Date(i.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const entry = map.get(day) ?? { date: day, deliveries: 0, spending: 0 };
      entry.spending += i.total;
      map.set(day, entry);
    }
    return [...map.values()].slice(-14);
  }, [deliveries, invoices]);

  const monthlySummary = useMemo(() => {
    const map = new Map<string, { month: string; deliveries: number; spending: number; delivered: number }>();
    for (const d of deliveries) {
      const m = new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const entry = map.get(m) ?? { month: m, deliveries: 0, spending: 0, delivered: 0 };
      entry.deliveries++;
      if (['delivered', 'completed'].includes(d.status)) entry.delivered++;
      map.set(m, entry);
    }
    for (const i of invoices) {
      const m = new Date(i.created_at).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const entry = map.get(m) ?? { month: m, deliveries: 0, spending: 0, delivered: 0 };
      entry.spending += i.total;
      map.set(m, entry);
    }
    return [...map.values()].slice(-12);
  }, [deliveries, invoices]);

  function exportData(format: 'csv' | 'excel' | 'pdf' | 'sheets') {
    setShowExport(false);
    const deliveryRows: string[][] = [['Order #', 'Shipment #', 'Status', 'Customer', 'Address', 'Revenue', 'Date']];
    for (const d of deliveries) {
      deliveryRows.push([d.order_number, d.shipment_number ?? '', d.status, d.customer_name ?? '', d.delivery_address ?? '', String(d.revenue ?? 0), d.created_at]);
    }
    const invoiceRows: string[][] = [['Invoice #', 'Status', 'Total', 'Balance Due', 'Date']];
    for (const i of invoices) {
      invoiceRows.push([i.invoice_number, i.status, String(i.total), String(i.balance_due), i.created_at]);
    }

    if (format === 'csv' || format === 'sheets') {
      downloadCSV([...deliveryRows, [], ...invoiceRows], `vendor-report-${preset}.csv`);
    } else if (format === 'excel') {
      downloadCSV([...deliveryRows, [], ...invoiceRows], `vendor-report-${preset}.xls`);
    } else if (format === 'pdf') {
      const w = window.open('', '_blank', 'width=800,height=600');
      if (!w) return;
      w.document.write(`<html><head><title>Vendor Report - ${preset}</title><style>body{font-family:Inter,sans-serif;padding:40px}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{text-align:left;padding:6px;border-bottom:1px solid #eee}h1{font-size:20px}h2{font-size:16px;margin-top:30px}</style></head><body>
        <h1>Vendor Report - ${preset}</h1>
        <p>Total Deliveries: ${stats.total} | Delivered: ${stats.delivered} | Spending: $${stats.spending.toFixed(2)}</p>
        <h2>Delivery History</h2><table><tr><th>Order #</th><th>Status</th><th>Customer</th><th>Revenue</th><th>Date</th></tr>
        ${deliveries.map(d => `<tr><td>${d.order_number}</td><td>${d.status}</td><td>${d.customer_name ?? '—'}</td><td>$${(d.revenue ?? 0).toFixed(2)}</td><td>${new Date(d.created_at).toLocaleDateString()}</td></tr>`).join('')}
        </table>
        <h2>Invoice History</h2><table><tr><th>Invoice #</th><th>Status</th><th>Total</th><th>Balance</th><th>Date</th></tr>
        ${invoices.map(i => `<tr><td>${i.invoice_number}</td><td>${i.status}</td><td>$${i.total.toFixed(2)}</td><td>$${i.balance_due.toFixed(2)}</td><td>${new Date(i.created_at).toLocaleDateString()}</td></tr>`).join('')}
        </table><script>window.print();</script></body></html>`);
      w.document.close();
    }
  }

  const cards = [
    { label: 'Total Deliveries', value: stats.total, icon: Package, color: 'text-brand-400', bg: 'bg-brand-500/10' },
    { label: 'Delivered', value: stats.delivered, icon: Truck, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'In Transit', value: stats.inTransit, icon: TrendingUp, color: 'text-blue-400', bg: 'bg-blue-500/10' },
    { label: 'Total Spending', value: `$${stats.spending.toFixed(0)}`, icon: DollarSign, color: 'text-amber-400', bg: 'bg-amber-500/10' },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Reports</h1>
          <p className="text-white/40 text-sm mt-1">Your delivery history, volume, and spending analytics.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={preset} onChange={e => setPreset(e.target.value as DatePreset)}
            className="bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white/70 outline-none focus:border-brand-500/40">
            {PRESETS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <div className="relative">
            <button onClick={() => setShowExport(!showExport)}
              className="px-3 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 flex items-center gap-2 transition-colors">
              <Download className="w-4 h-4" /> Export
            </button>
            {showExport && (
              <div className="absolute right-0 top-full mt-1 w-52 bg-dark-900 border border-dark-700 rounded-xl shadow-2xl z-50 overflow-hidden">
                {[
                  { key: 'pdf', label: 'PDF', icon: FileText },
                  { key: 'excel', label: 'Excel', icon: FileSpreadsheet },
                  { key: 'csv', label: 'CSV', icon: Table },
                  { key: 'sheets', label: 'Google Sheets', icon: Table },
                ].map(f => {
                  const Icon = f.icon;
                  return (
                    <button key={f.key} onClick={() => exportData(f.key as 'csv' | 'excel' | 'pdf' | 'sheets')}
                      className="w-full px-3 py-2.5 text-sm text-white/70 hover:bg-white/5 hover:text-white flex items-center gap-2 text-left transition-colors">
                      <Icon className="w-3.5 h-3.5" /> {f.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-dark-900 border border-dark-700 rounded-xl p-4">
              <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center mb-3', c.bg)}><Icon className={cn('w-4.5 h-4.5', c.color)} /></div>
              <p className="text-xl font-bold text-white">{c.value}</p>
              <p className="text-[11px] text-white/40 mt-0.5">{c.label}</p>
            </div>
          );
        })}
      </div>

      {loading ? <div className="text-white/30 text-sm text-center py-12">Loading reports...</div> : (
        <>
          {/* Delivery Volume Chart */}
          <div className="bg-dark-900 border border-dark-700 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Delivery Volume & Spending</h2>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={volumeByDay}>
                <defs>
                  <linearGradient id="delGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2299e0" stopOpacity={0.3} /><stop offset="100%" stopColor="#2299e0" stopOpacity={0} /></linearGradient>
                  <linearGradient id="spendGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f59e0b" stopOpacity={0.3} /><stop offset="100%" stopColor="#f59e0b" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a2a" />
                <XAxis dataKey="date" stroke="#6e6e6e" fontSize={11} />
                <YAxis stroke="#6e6e6e" fontSize={11} />
                <Tooltip contentStyle={{ background: '#161616', border: '1px solid #2a2a2a', borderRadius: '8px', color: '#fff' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="deliveries" name="Deliveries" stroke="#2299e0" fill="url(#delGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="spending" name="Spending ($)" stroke="#f59e0b" fill="url(#spendGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Monthly Summary */}
          <div className="bg-dark-900 border border-dark-700 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Monthly Summary</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthlySummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a2a" />
                <XAxis dataKey="month" stroke="#6e6e6e" fontSize={11} />
                <YAxis stroke="#6e6e6e" fontSize={11} />
                <Tooltip contentStyle={{ background: '#161616', border: '1px solid #2a2a2a', borderRadius: '8px', color: '#fff' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="deliveries" name="Total Deliveries" fill="#2299e0" radius={[4, 4, 0, 0]} />
                <Bar dataKey="delivered" name="Delivered" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Tables */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-dark-900 border border-dark-700 rounded-xl">
              <h2 className="text-sm font-semibold text-white px-5 py-3.5 border-b border-dark-700">Delivery History</h2>
              <div className="max-h-64 overflow-y-auto scrollbar-thin">
                {deliveries.length === 0 ? <p className="text-sm text-white/30 text-center py-8">No deliveries in this period</p> :
                  <table className="w-full text-sm"><thead className="sticky top-0 bg-dark-900"><tr className="text-left text-white/40 text-xs">
                    <th className="px-4 py-2 font-semibold">Order #</th><th className="px-4 py-2 font-semibold">Status</th><th className="px-4 py-2 font-semibold">Date</th>
                  </tr></thead><tbody>
                    {deliveries.map(d => <tr key={d.id} className="border-t border-dark-700/50">
                      <td className="px-4 py-2 font-mono text-white/80">{d.shipment_number ?? d.order_number}</td>
                      <td className="px-4 py-2 text-white/50 capitalize">{d.status}</td>
                      <td className="px-4 py-2 text-white/40 text-xs">{new Date(d.created_at).toLocaleDateString()}</td>
                    </tr>)}
                  </tbody></table>}
              </div>
            </div>

            <div className="bg-dark-900 border border-dark-700 rounded-xl">
              <h2 className="text-sm font-semibold text-white px-5 py-3.5 border-b border-dark-700">Invoice History</h2>
              <div className="max-h-64 overflow-y-auto scrollbar-thin">
                {invoices.length === 0 ? <p className="text-sm text-white/30 text-center py-8">No invoices in this period</p> :
                  <table className="w-full text-sm"><thead className="sticky top-0 bg-dark-900"><tr className="text-left text-white/40 text-xs">
                    <th className="px-4 py-2 font-semibold">Invoice #</th><th className="px-4 py-2 font-semibold">Total</th><th className="px-4 py-2 font-semibold">Balance</th>
                  </tr></thead><tbody>
                    {invoices.map(i => <tr key={i.id} className="border-t border-dark-700/50">
                      <td className="px-4 py-2 font-mono text-white/80">{i.invoice_number}</td>
                      <td className="px-4 py-2 text-white/50">${i.total.toFixed(2)}</td>
                      <td className="px-4 py-2 text-white/40">${i.balance_due.toFixed(2)}</td>
                    </tr>)}
                  </tbody></table>}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
