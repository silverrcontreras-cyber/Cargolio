import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import PrintPortal from '../components/PrintPortal';
import { downloadElementAsPDF, pdfFilename, pdfDate } from '../lib/pdfDownload';
import { DollarSign, Truck, Users, Clock, CircleCheck as CheckCircle2, Download, Printer, Mail, Eye, CreditCard, ChevronDown, Search, RefreshCw, Plus, Trash2, ChartBar as BarChart3, History, Settings2, Save, Check, X, ArrowLeft, TrendingUp, CircleAlert as AlertCircle, Route, Tag, Percent, Calendar, Bell, ToggleRight } from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { recordPayment as serviceRecordPayment } from '../lib/invoicePaymentService';

// ── Types ─────────────────────────────────────────────────────────────────────

type MainTab = 'dashboard' | 'analytics' | 'history' | 'pay_rules' | 'settings';
type PayStatus = 'draft' | 'ready' | 'processing' | 'paid' | 'failed' | 'voided';
type PaymentMethod = 'direct_deposit' | 'ach' | 'stripe' | 'manual' | 'check' | 'cash';

interface DeliveryItem {
  id: string;
  order_number: string;
  customer_name: string;
  pickup_address: string;
  delivery_address: string;
  service_type: string;
  distance_miles: number;
  completed_at: string;
  amount_earned: number;
  tip: number;
}

interface PayrollEntry {
  id: string;
  driver_id: string;
  driver_name: string;
  driver_email: string;
  pay_period_label: string;
  period_start: string;
  period_end: string;
  pay_method: string;
  total_deliveries: number;
  total_miles: number;
  delivery_earnings: number;
  tips: number;
  bonuses: number;
  adjustments: number;
  gross_pay: number;
  payment_method: PaymentMethod;
  status: PayStatus;
  paid_at: string | null;
  payroll_number: string;
  invoice_number: string;
  items?: DeliveryItem[];
}

interface PaymentHistoryRow {
  id: string;
  driver_name: string;
  amount: number;
  method: string;
  reference_number: string | null;
  status: string;
  pay_period_label: string | null;
  paid_at: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function fmt$(n: number) {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtTs(s: string) {
  return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function initials(name: string) {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
}

const STATUS_META: Record<PayStatus, { label: string; color: string; bg: string; border: string }> = {
  draft:      { label: 'Draft',      color: 'text-white/40',    bg: 'bg-white/5',        border: 'border-white/10' },
  ready:      { label: 'Ready',      color: 'text-blue-400',    bg: 'bg-blue-500/10',    border: 'border-blue-500/20' },
  processing: { label: 'Processing', color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/20' },
  paid:       { label: 'Paid',       color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  failed:     { label: 'Failed',     color: 'text-red-400',     bg: 'bg-red-500/10',     border: 'border-red-500/20' },
  voided:     { label: 'Voided',     color: 'text-dark-500',    bg: 'bg-dark-800/50',    border: 'border-dark-600/30' },
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  direct_deposit: 'Direct Deposit', ach: 'ACH Transfer', stripe: 'Stripe Connect',
  manual: 'Manual', check: 'Check', cash: 'Cash',
};

// ── Sub-components ────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, icon: Icon, color, bg }: {
  label: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; bg: string;
}) {
  return (
    <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-4">
      <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center border mb-3', bg)}>
        <Icon className={cn('w-4 h-4', color)} />
      </div>
      <p className="text-2xl font-black text-white">{value}</p>
      <p className="text-xs text-dark-400 mt-0.5">{label}</p>
      {sub && <p className="text-[10px] text-dark-600 mt-0.5">{sub}</p>}
    </div>
  );
}

function StatusBadge({ status }: { status: PayStatus }) {
  const s = STATUS_META[status];
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border', s.color, s.bg, s.border)}>
      {s.label}
    </span>
  );
}

// ── Payroll Print Page (shared between Print preview and silent PDF download) ─

function PayrollPrintPage({ entry }: { entry: PayrollEntry }) {
  return (
    <div className="print-page bg-white mx-auto shadow-md" style={{ width: '816px', minHeight: '1056px', padding: '64px 80px', position: 'relative' }}>
      {/* Header */}
      <div className="flex items-start justify-between pb-5 border-b-2 border-[#1a3a5c] mb-5">
        <div>
          <p className="text-[18px] font-black text-[#1a3a5c]">Cargolio</p>
          <p className="text-[11px] text-gray-500">Driver Payroll Statement</p>
          <p className="text-[10px] text-gray-400 mt-1">payroll@cargolio.com</p>
        </div>
        <div className="text-right">
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Invoice #</p>
          <p className="text-[16px] font-black text-gray-900 font-mono">{entry.invoice_number}</p>
          <p className="text-[9px] text-gray-400 mt-1">Payroll # {entry.payroll_number}</p>
          <p className="text-[9px] text-gray-400">Generated {new Date().toLocaleDateString()}</p>
        </div>
      </div>

      {/* Driver + Period */}
      <div className="grid grid-cols-2 gap-8 mb-5">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-2">Driver</p>
          <p className="text-[13px] font-bold text-gray-900">{entry.driver_name}</p>
          <p className="text-[11px] text-gray-500">{entry.driver_email}</p>
          <p className="text-[10px] text-gray-400 capitalize mt-0.5">{entry.pay_method.replace(/_/g, ' ')}</p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-2">Pay Period</p>
          <p className="text-[13px] font-bold text-gray-900">{entry.pay_period_label}</p>
          <p className="text-[11px] text-gray-500">{fmtDate(entry.period_start)} – {fmtDate(entry.period_end)}</p>
          <p className="text-[10px] text-gray-400 mt-0.5">Method: {PAYMENT_METHOD_LABELS[entry.payment_method]}</p>
          {entry.paid_at && <p className="text-[10px] text-emerald-600 mt-0.5">Paid {fmtTs(entry.paid_at)}</p>}
        </div>
      </div>

      {/* Deliveries table */}
      {entry.items && entry.items.length > 0 && (
        <div className="mb-5">
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-2">Itemized Deliveries</p>
          <table className="w-full text-[10px]">
            <thead>
              <tr className="bg-[#1a3a5c] text-white">
                {['Order', 'Customer', 'Type', 'Miles', 'Date', 'Earned', 'Tip'].map(h => (
                  <th key={h} className="px-2 py-1.5 text-left font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entry.items.map((item, i) => (
                <tr key={item.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-2 py-1.5 font-mono text-gray-800">{item.order_number}</td>
                  <td className="px-2 py-1.5 text-gray-600 max-w-[100px] truncate">{item.customer_name}</td>
                  <td className="px-2 py-1.5 text-gray-600">{item.service_type}</td>
                  <td className="px-2 py-1.5 text-gray-600">{item.distance_miles} mi</td>
                  <td className="px-2 py-1.5 text-gray-500">{fmtTs(item.completed_at)}</td>
                  <td className="px-2 py-1.5 font-semibold text-gray-900">{fmt$(item.amount_earned)}</td>
                  <td className="px-2 py-1.5 text-emerald-600">{item.tip > 0 ? fmt$(item.tip) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment Breakdown */}
      <div className="flex justify-end mb-5">
        <div className="w-56 text-[11px] space-y-1.5">
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-2">Payment Breakdown</p>
          {[
            { label: 'Delivery Earnings', value: entry.delivery_earnings, cls: 'text-gray-900' },
            { label: 'Tips',              value: entry.tips,              cls: 'text-emerald-700' },
            { label: 'Bonuses',           value: entry.bonuses,           cls: 'text-blue-700' },
            { label: 'Adjustments',       value: entry.adjustments,       cls: entry.adjustments < 0 ? 'text-red-700' : 'text-gray-900' },
          ].map(row => (
            <div key={row.label} className="flex justify-between border-b border-gray-100 pb-1">
              <span className="text-gray-600">{row.label}</span>
              <span className={`font-semibold ${row.cls}`}>{fmt$(row.value)}</span>
            </div>
          ))}
          <div className="flex justify-between font-black text-[14px] pt-1 border-t border-gray-300 text-[#1a3a5c]">
            <span>Gross Pay</span>
            <span>{fmt$(entry.gross_pay)}</span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{ position: 'absolute', bottom: '0.75in', left: '80px', right: '80px', borderTop: '1px solid #e5e7eb', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: '#9ca3af' }}>
        <span>Cargolio · Driver Payroll Statement</span>
        <span>{entry.invoice_number}</span>
        <span>Powered by Cargolio</span>
      </div>
    </div>
  );
}

// ── Payroll Detail / Invoice view ─────────────────────────────────────────────

function PayrollDetail({
  entry, onBack, onMarkPaid, onEmail,
}: {
  entry: PayrollEntry;
  onBack: () => void;
  onMarkPaid: (id: string) => void;
  onEmail: (entry: PayrollEntry) => void;
}) {
  const printRef = useRef<HTMLDivElement>(null);
  const [showPrint, setShowPrint] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const downloadRef = useRef<HTMLDivElement>(null);

  // Silent PDF download: capture hidden div after it renders, then clean up
  useEffect(() => {
    if (!isDownloading || !downloadRef.current) return;
    const el = downloadRef.current;
    const filename = pdfFilename('Payroll', entry.driver_name, pdfDate());
    downloadElementAsPDF(el, filename).finally(() => setIsDownloading(false));
  }, [isDownloading, entry.driver_name]);

  return (
    <>
    {/* Hidden off-screen render used for silent PDF capture */}
    {isDownloading && (
      <div
        ref={downloadRef}
        aria-hidden="true"
        style={{ position: 'fixed', left: '-9999px', top: 0, zIndex: -1, width: '816px' }}
      >
        <PayrollPrintPage entry={entry} />
      </div>
    )}

    {/* Print preview modal */}
    {showPrint && (
      <PrintPortal
        onClose={() => setShowPrint(false)}
        title={`Payroll Statement · ${entry.driver_name}`}
        subtitle={`${entry.pay_period_label} · ${entry.invoice_number}`}
      >
        <PayrollPrintPage entry={entry} />
      </PrintPortal>
    )}

    <div className="space-y-5">
      {/* Back + actions */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <button onClick={onBack} className="flex items-center gap-2 text-dark-400 hover:text-white text-sm font-medium transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Payroll
        </button>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => onEmail(entry)} className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dark-700 bg-dark-800 text-dark-300 hover:text-white text-sm font-semibold transition-colors">
            <Mail className="w-4 h-4" /> Email Driver
          </button>
          <button onClick={() => setShowPrint(true)} className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dark-700 bg-dark-800 text-dark-300 hover:text-white text-sm font-semibold transition-colors">
            <Printer className="w-4 h-4" /> Print
          </button>
          <button
            onClick={() => setIsDownloading(true)}
            disabled={isDownloading}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dark-700 bg-dark-800 text-dark-300 hover:text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> {isDownloading ? 'Generating…' : 'Download PDF'}
          </button>
          {entry.status !== 'paid' && (
            <button onClick={() => onMarkPaid(entry.id)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-colors">
              <Check className="w-4 h-4" /> Mark as Paid
            </button>
          )}
        </div>
      </div>

      {/* Invoice preview card (on-screen dark version) */}
      <div ref={printRef} className="bg-dark-800/50 border border-dark-700/50 rounded-2xl overflow-hidden">

        {/* Header */}
        <div className="bg-gradient-to-r from-brand-500/15 to-transparent px-8 py-6 border-b border-dark-700/50">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-brand-500/20 border border-brand-500/30 flex items-center justify-center">
                  <Truck className="w-5 h-5 text-brand-400" />
                </div>
                <div>
                  <p className="text-lg font-black text-white">Cargolio</p>
                  <p className="text-xs text-dark-400">Driver Payroll Statement</p>
                </div>
              </div>
              <p className="text-xs text-dark-500">123 Commerce Street, Suite 100</p>
              <p className="text-xs text-dark-500">payroll@cargolio.com</p>
            </div>
            <div className="text-right">
              <div className="mb-2">
                <StatusBadge status={entry.status} />
              </div>
              <p className="text-xs text-dark-500">Invoice # <span className="text-white font-mono">{entry.invoice_number}</span></p>
              <p className="text-xs text-dark-500">Payroll # <span className="text-white font-mono">{entry.payroll_number}</span></p>
              <p className="text-xs text-dark-500 mt-1">Generated {new Date().toLocaleDateString()}</p>
            </div>
          </div>
        </div>

        {/* Driver + period */}
        <div className="px-8 py-5 grid grid-cols-2 gap-6 border-b border-dark-700/50">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-2">Driver</p>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-500/15 border border-brand-500/20 flex items-center justify-center text-brand-400 text-sm font-bold shrink-0">
                {initials(entry.driver_name)}
              </div>
              <div>
                <p className="text-sm font-bold text-white">{entry.driver_name}</p>
                <p className="text-xs text-dark-400">{entry.driver_email}</p>
                <p className="text-xs text-dark-500 mt-0.5 capitalize">{entry.pay_method.replace(/_/g, ' ')}</p>
              </div>
            </div>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-2">Pay Period</p>
            <p className="text-sm font-bold text-white">{entry.pay_period_label}</p>
            <p className="text-xs text-dark-400 mt-0.5">{fmtDate(entry.period_start)} – {fmtDate(entry.period_end)}</p>
            <p className="text-xs text-dark-500 mt-1">
              Payment: <span className="text-white font-medium">{PAYMENT_METHOD_LABELS[entry.payment_method]}</span>
            </p>
            {entry.paid_at && (
              <p className="text-xs text-emerald-400 mt-0.5">Paid {fmtTs(entry.paid_at)}</p>
            )}
          </div>
        </div>

        {/* Deliveries table */}
        {entry.items && entry.items.length > 0 && (
          <div className="px-8 py-5 border-b border-dark-700/50">
            <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-3">Itemized Deliveries</p>
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-dark-700/30">
                    {['Order', 'Customer', 'Pickup', 'Delivery', 'Type', 'Miles', 'Date/Time', 'Earned', 'Tip'].map(h => (
                      <th key={h} className="px-3 py-2 text-left font-semibold uppercase tracking-wider text-dark-500 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entry.items.map(item => (
                    <tr key={item.id} className="border-b border-dark-700/20 hover:bg-white/2 transition-colors">
                      <td className="px-3 py-2.5 font-mono text-white whitespace-nowrap">{item.order_number}</td>
                      <td className="px-3 py-2.5 text-dark-300 max-w-[120px] truncate">{item.customer_name}</td>
                      <td className="px-3 py-2.5 text-dark-400 max-w-[120px] truncate">{item.pickup_address}</td>
                      <td className="px-3 py-2.5 text-dark-400 max-w-[120px] truncate">{item.delivery_address}</td>
                      <td className="px-3 py-2.5 text-dark-400 whitespace-nowrap">{item.service_type}</td>
                      <td className="px-3 py-2.5 text-dark-300 whitespace-nowrap">{item.distance_miles} mi</td>
                      <td className="px-3 py-2.5 text-dark-400 whitespace-nowrap">{fmtTs(item.completed_at)}</td>
                      <td className="px-3 py-2.5 text-white font-semibold whitespace-nowrap">{fmt$(item.amount_earned)}</td>
                      <td className="px-3 py-2.5 text-emerald-400 whitespace-nowrap">{item.tip > 0 ? fmt$(item.tip) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Totals */}
        <div className="px-8 py-5 grid grid-cols-2 gap-8">
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-3">Summary</p>
            <div className="flex justify-between text-sm">
              <span className="text-dark-400">Total Deliveries</span>
              <span className="text-white font-semibold">{entry.total_deliveries}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-dark-400">Total Miles</span>
              <span className="text-white font-semibold">{entry.total_miles} mi</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-dark-400">Pay Method</span>
              <span className="text-white font-semibold capitalize">{entry.pay_method.replace(/_/g, ' ')}</span>
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-3">Payment Breakdown</p>
            {[
              { label: 'Delivery Earnings', value: entry.delivery_earnings, color: 'text-white' },
              { label: 'Tips',              value: entry.tips,              color: 'text-emerald-400' },
              { label: 'Bonuses',           value: entry.bonuses,           color: 'text-brand-400' },
              { label: 'Adjustments',       value: entry.adjustments,       color: entry.adjustments < 0 ? 'text-red-400' : 'text-white' },
            ].map(row => (
              <div key={row.label} className="flex justify-between text-sm border-b border-dark-700/20 pb-2">
                <span className="text-dark-400">{row.label}</span>
                <span className={cn('font-semibold', row.color)}>{fmt$(row.value)}</span>
              </div>
            ))}
            <div className="flex justify-between text-base font-black pt-1">
              <span className="text-white">Gross Pay</span>
              <span className="text-brand-400">{fmt$(entry.gross_pay)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

// ── Pay Rules (preserved from original) ──────────────────────────────────────

type OldPayMethod = 'per_mile' | 'flat_rate' | 'percentage' | 'hourly' | 'contract';
interface FlatRate { id: string; service: string; amount: number }
interface Contract { id: string; route: string; amount: number; period: string }
interface PerMileConf {
  basePickupPay: number; payPerMile: number; waitingTime: number;
  fuelBonus: number; airportBonus: number; heavyPackageBonus: number;
  returnTripBonus: number; minimumPay: number; tollReimbursement: boolean;
}

function MoneyInput({ value, onChange, suffix, disabled, prefix = '$' }: {
  value: number; onChange: (v: number) => void; suffix?: string; disabled?: boolean; prefix?: string;
}) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-400 text-sm">{prefix}</span>
      <input type="number" min={0} step={0.01} value={value || ''}
        onChange={e => onChange(parseFloat(e.target.value) || 0)} disabled={disabled}
        className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 pl-7 pr-3 text-sm text-white outline-none focus:border-brand-500/50 transition-all disabled:opacity-40" />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-dark-500">{suffix}</span>}
    </div>
  );
}

function FieldLabel({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-dark-400 block mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-[10px] text-dark-500 mt-1">{hint}</p>}
    </div>
  );
}

function SToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors', on ? 'bg-brand-500' : 'bg-dark-700')}>
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0')} />
    </button>
  );
}

const METHOD_OPTIONS: { value: OldPayMethod; label: string; icon: React.ElementType; desc: string }[] = [
  { value: 'per_mile',    label: 'Per Mile',        icon: Route,    desc: 'Pay based on mileage driven' },
  { value: 'flat_rate',   label: 'Flat Rate',       icon: Tag,      desc: 'Fixed amount per delivery type' },
  { value: 'percentage',  label: 'Percentage',      icon: Percent,  desc: 'Share of delivery revenue' },
  { value: 'hourly',      label: 'Hourly',          icon: Clock,    desc: 'Hourly wage + overtime' },
  { value: 'contract',    label: 'Contract Route',  icon: Route,    desc: 'Fixed daily / weekly contracts' },
];

function PayRulesTab() {
  const [method, setMethod] = useState<OldPayMethod>('per_mile');
  const [perMile, setPerMile] = useState<PerMileConf>({
    basePickupPay: 5, payPerMile: 1.25, waitingTime: 0.25, fuelBonus: 0.10,
    airportBonus: 5, heavyPackageBonus: 3, returnTripBonus: 8, minimumPay: 10, tollReimbursement: true,
  });
  const [flatRates, setFlatRates] = useState<FlatRate[]>([
    { id: '1', service: 'Airport Delivery', amount: 18 },
    { id: '2', service: 'Medical Delivery', amount: 24 },
    { id: '3', service: 'Rush Delivery',    amount: 20 },
    { id: '4', service: 'Local Delivery',   amount: 12 },
  ]);
  const [percentage, setPercentage] = useState(65);
  const [hourlyRate, setHourlyRate] = useState(18);
  const [overtimeRate, setOvertimeRate] = useState(27);
  const [contracts, setContracts] = useState<Contract[]>([
    { id: '1', route: 'Airport Route',   amount: 175, period: 'day' },
    { id: '2', route: 'Warehouse Route', amount: 900, period: 'week' },
  ]);
  const [saved, setSaved] = useState(false);

  const [addingRate, setAddingRate] = useState(false);
  const [rateName, setRateName]     = useState('');
  const [rateAmt, setRateAmt]       = useState('');

  const [addingContract, setAddingContract]     = useState(false);
  const [contractRoute, setContractRoute]       = useState('');
  const [contractAmt, setContractAmt]           = useState('');
  const [contractPeriod, setContractPeriod]     = useState<'day'|'week'>('day');

  function handleSave() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  const pmFields: { key: keyof PerMileConf; label: string; hint?: string; suffix?: string }[] = [
    { key: 'basePickupPay',       label: 'Base Pickup Pay',       hint: 'Fixed amount when driver accepts a job' },
    { key: 'payPerMile',          label: 'Pay Per Mile',          suffix: '/ mi' },
    { key: 'waitingTime',         label: 'Waiting Time Rate',     suffix: '/ min' },
    { key: 'fuelBonus',           label: 'Fuel Bonus',            suffix: '/ mi' },
    { key: 'airportBonus',        label: 'Airport Bonus' },
    { key: 'heavyPackageBonus',   label: 'Heavy Package Bonus',   hint: 'Packages over 50 lbs' },
    { key: 'returnTripBonus',     label: 'Return Trip Bonus' },
    { key: 'minimumPay',          label: 'Minimum Driver Pay',    hint: 'Floor pay per delivery' },
  ];

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white">Pay Rules</h2>
          <p className="text-xs text-dark-400 mt-0.5">Configure the company-wide default pay structure</p>
        </div>
        <button onClick={handleSave} className={cn('flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all',
          saved ? 'bg-emerald-500 text-white' : 'bg-brand-500 hover:bg-brand-600 text-white')}>
          <Save className="w-4 h-4" />
          {saved ? 'Saved!' : 'Save Rules'}
        </button>
      </div>

      {/* Method selector */}
      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-5">
        <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-4">Payment Method</p>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {METHOD_OPTIONS.map(({ value, label, icon: Icon, desc }) => (
            <button key={value} onClick={() => setMethod(value)}
              className={cn('flex flex-col items-start gap-2 px-4 py-3.5 rounded-xl border text-left transition-all',
                method === value ? 'bg-brand-500/10 border-brand-500/40 ring-1 ring-brand-500/20' : 'bg-dark-900/60 border-dark-700/50 hover:bg-dark-800 hover:border-dark-600')}>
              <div className="flex items-center justify-between w-full">
                <Icon className={cn('w-5 h-5', method === value ? 'text-brand-400' : 'text-dark-400')} />
                {method === value && <CheckCircle2 className="w-4 h-4 text-brand-400" />}
              </div>
              <div>
                <p className={cn('text-sm font-semibold', method === value ? 'text-white' : 'text-dark-200')}>{label}</p>
                <p className="text-[10px] text-dark-500 mt-0.5 leading-tight">{desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Config */}
      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-5">
        <p className="text-sm font-bold text-white mb-4">{METHOD_OPTIONS.find(o => o.value === method)?.label} Configuration</p>

        {method === 'per_mile' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {pmFields.map(({ key, label, hint, suffix }) => (
                <FieldLabel key={String(key)} label={label} hint={hint}>
                  <MoneyInput value={perMile[key] as number} onChange={v => setPerMile(c => ({ ...c, [key]: v }))} suffix={suffix} />
                </FieldLabel>
              ))}
            </div>
            <div className="flex items-center justify-between px-4 py-3 bg-dark-900/60 rounded-xl border border-dark-700/50">
              <div>
                <p className="text-sm font-medium text-white">Toll Reimbursement</p>
                <p className="text-xs text-dark-500">Auto-reimburse drivers for tolls</p>
              </div>
              <SToggle on={perMile.tollReimbursement} onToggle={() => setPerMile(c => ({ ...c, tollReimbursement: !c.tollReimbursement }))} />
            </div>
          </div>
        )}

        {method === 'flat_rate' && (
          <div className="space-y-2">
            {flatRates.map(r => (
              <div key={r.id} className="flex items-center justify-between px-4 py-3 bg-dark-900/60 rounded-xl border border-dark-700/50 group">
                <span className="text-sm text-dark-200">{r.service}</span>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-white">${r.amount.toFixed(2)}</span>
                  <button onClick={() => setFlatRates(flatRates.filter(x => x.id !== r.id))} className="opacity-0 group-hover:opacity-100 text-dark-600 hover:text-red-400 transition-all">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {addingRate ? (
              <div className="flex items-center gap-2 bg-dark-900/60 rounded-xl px-3 py-2 border border-dark-700/50">
                <input autoFocus placeholder="Service type" value={rateName} onChange={e => setRateName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { if (rateName) { setFlatRates([...flatRates, { id: Date.now().toString(), service: rateName, amount: parseFloat(rateAmt) || 0 }]); setRateName(''); setRateAmt(''); setAddingRate(false); } } }}
                  className="flex-1 bg-transparent outline-none text-sm text-white placeholder-dark-500" />
                <div className="relative w-28 shrink-0">
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-dark-400 text-sm">$</span>
                  <input type="number" placeholder="0.00" value={rateAmt} onChange={e => setRateAmt(e.target.value)}
                    className="w-full bg-dark-700 border border-dark-600/50 rounded-lg py-1.5 pl-6 pr-2 text-sm text-white outline-none" />
                </div>
                <button onClick={() => { if (rateName) { setFlatRates([...flatRates, { id: Date.now().toString(), service: rateName, amount: parseFloat(rateAmt) || 0 }]); setRateName(''); setRateAmt(''); setAddingRate(false); } }} className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium">Add</button>
                <button onClick={() => setAddingRate(false)} className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-300 text-xs">Cancel</button>
              </div>
            ) : (
              <button onClick={() => setAddingRate(true)} className="flex items-center gap-2 text-xs text-brand-400 hover:text-brand-300 transition-colors mt-1">
                <Plus className="w-3.5 h-3.5" /> Add Rate
              </button>
            )}
          </div>
        )}

        {method === 'percentage' && (
          <div className="max-w-sm space-y-4">
            <FieldLabel label="Revenue Share %">
              <div className="relative">
                <input type="number" min={1} max={100} value={percentage} onChange={e => setPercentage(Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 pl-4 pr-10 text-sm text-white outline-none focus:border-brand-500/50" />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 text-sm font-medium">%</span>
              </div>
            </FieldLabel>
            <div className="grid grid-cols-4 gap-2">
              {[55,60,65,70,75,80].map(p => (
                <button key={p} onClick={() => setPercentage(p)} className={cn('py-2 rounded-lg text-sm font-medium border transition-all', percentage === p ? 'bg-brand-500/10 border-brand-500/40 text-brand-400' : 'bg-dark-800 border-dark-700/50 text-dark-300 hover:bg-dark-700')}>
                  {p}%
                </button>
              ))}
            </div>
            <div className="px-4 py-3 bg-dark-900/60 rounded-xl text-xs text-dark-400">
              $50 delivery → driver earns <span className="text-white font-semibold">${(50 * percentage / 100).toFixed(2)}</span>
            </div>
          </div>
        )}

        {method === 'hourly' && (
          <div className="max-w-sm space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FieldLabel label="Hourly Rate" hint="Standard hourly pay">
                <MoneyInput value={hourlyRate} onChange={setHourlyRate} suffix="/ hr" />
              </FieldLabel>
              <FieldLabel label="Overtime Rate" hint="After 8 hrs / day">
                <MoneyInput value={overtimeRate} onChange={setOvertimeRate} suffix="/ hr" />
              </FieldLabel>
            </div>
            <div className="px-4 py-3 bg-dark-900/60 rounded-xl text-xs text-dark-400">
              8-hr shift: <span className="text-white font-semibold">${(hourlyRate * 8).toFixed(2)}</span> · OT ×<span className="text-white font-semibold">{(overtimeRate / hourlyRate).toFixed(2)}</span>
            </div>
          </div>
        )}

        {method === 'contract' && (
          <div className="space-y-2">
            {contracts.map(c => (
              <div key={c.id} className="flex items-center justify-between px-4 py-3 bg-dark-900/60 rounded-xl border border-dark-700/50 group">
                <span className="text-sm text-dark-200">{c.route}</span>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-white">${c.amount.toFixed(0)}/{c.period}</span>
                  <button onClick={() => setContracts(contracts.filter(x => x.id !== c.id))} className="opacity-0 group-hover:opacity-100 text-dark-600 hover:text-red-400 transition-all">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {addingContract ? (
              <div className="bg-dark-900/60 rounded-xl p-3 border border-dark-700/50 space-y-2">
                <input autoFocus placeholder="Route name" value={contractRoute} onChange={e => setContractRoute(e.target.value)}
                  className="w-full bg-dark-700 border border-dark-600/50 rounded-lg py-1.5 px-3 text-sm text-white placeholder-dark-500 outline-none" />
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-400 text-sm">$</span>
                    <input type="number" placeholder="Amount" value={contractAmt} onChange={e => setContractAmt(e.target.value)}
                      className="w-full bg-dark-700 border border-dark-600/50 rounded-lg py-1.5 pl-7 pr-3 text-sm text-white outline-none" />
                  </div>
                  <select value={contractPeriod} onChange={e => setContractPeriod(e.target.value as 'day'|'week')}
                    className="appearance-none bg-dark-700 border border-dark-600/60 rounded-lg py-1.5 px-3 text-sm text-white outline-none focus:border-brand-500/50 hover:border-dark-500 transition-colors cursor-pointer"
                    style={{ colorScheme: 'dark' }}>
                    <option value="day">per day</option>
                    <option value="week">per week</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => { if (contractRoute) { setContracts([...contracts, { id: Date.now().toString(), route: contractRoute, amount: parseFloat(contractAmt)||0, period: contractPeriod }]); setContractRoute(''); setContractAmt(''); setAddingContract(false); } }} className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium">Add Contract</button>
                  <button onClick={() => setAddingContract(false)} className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-300 text-xs">Cancel</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setAddingContract(true)} className="flex items-center gap-2 text-xs text-brand-400 hover:text-brand-300 transition-colors mt-1">
                <Plus className="w-3.5 h-3.5" /> Add Contract
              </button>
            )}
          </div>
        )}
      </div>

      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-5 flex items-start gap-3">
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-sm text-dark-400">
          These are company defaults. Individual drivers can have their own rule configured from the{' '}
          <span className="text-brand-400 font-medium">Drivers</span> page → open a driver → Compensation tab.
        </p>
      </div>
    </div>
  );
}

// ── Payroll Settings tab ──────────────────────────────────────────────────────

function PayrollSettingsTab() {
  const [schedule, setSchedule]     = useState('weekly');
  const [payDay, setPayDay]         = useState('friday');
  const [autoPay, setAutoPay]       = useState(false);
  const [payMethod, setPayMethod]   = useState<PaymentMethod>('manual');
  const [reminderDays, setReminderDays] = useState(2);
  const [saved, setSaved]           = useState(false);

  // Next payroll date calculation
  const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const targetDay = days.indexOf(payDay);
  const now = new Date();
  const diff = (targetDay - now.getDay() + 7) % 7 || 7;
  const nextDate = new Date(now);
  nextDate.setDate(now.getDate() + diff);

  function handleSave() { setSaved(true); setTimeout(() => setSaved(false), 2000); }

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white">Payroll Settings</h2>
          <p className="text-xs text-dark-400 mt-0.5">Schedule, reminders, and automatic payment configuration</p>
        </div>
        <button onClick={handleSave} className={cn('flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all',
          saved ? 'bg-emerald-500 text-white' : 'bg-brand-500 hover:bg-brand-600 text-white')}>
          <Save className="w-4 h-4" /> {saved ? 'Saved!' : 'Save Settings'}
        </button>
      </div>

      {/* Next payroll banner */}
      <div className="flex items-center gap-4 px-5 py-4 bg-brand-500/8 border border-brand-500/20 rounded-xl">
        <Calendar className="w-5 h-5 text-brand-400 shrink-0" />
        <div>
          <p className="text-sm font-bold text-white">
            Next Payroll: {nextDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
          <p className="text-xs text-brand-300/60 mt-0.5">Based on your {schedule} {payDay.charAt(0).toUpperCase() + payDay.slice(1)} schedule</p>
        </div>
      </div>

      {/* Schedule */}
      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-dark-700/50 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-brand-400" />
          <p className="text-sm font-bold text-white">Pay Schedule</p>
        </div>
        <div className="p-5 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <FieldLabel label="Pay Frequency">
              <select value={schedule} onChange={e => setSchedule(e.target.value)}
                className="w-full appearance-none bg-dark-800 border border-dark-700/60 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-brand-500/50 hover:border-dark-600 transition-colors cursor-pointer"
                style={{ colorScheme: 'dark' }}>
                <option value="weekly">Weekly</option>
                <option value="biweekly">Every Other Week</option>
                <option value="semimonthly">Semi-Monthly (1st &amp; 15th)</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Custom</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Pay Day">
              <select value={payDay} onChange={e => setPayDay(e.target.value)}
                className="w-full appearance-none bg-dark-800 border border-dark-700/60 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-brand-500/50 hover:border-dark-600 transition-colors cursor-pointer"
                style={{ colorScheme: 'dark' }}>
                {days.map(d => <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>)}
              </select>
            </FieldLabel>
          </div>
        </div>
      </div>

      {/* Reminders */}
      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-dark-700/50 flex items-center gap-2">
          <Bell className="w-4 h-4 text-amber-400" />
          <p className="text-sm font-bold text-white">Payroll Reminders</p>
        </div>
        <div className="p-5">
          <FieldLabel label="Send reminder this many days before payroll is due">
            <div className="flex items-center gap-3">
              <input type="number" min={0} max={7} value={reminderDays} onChange={e => setReminderDays(Number(e.target.value))}
                className="w-24 bg-dark-900/60 border border-dark-700/50 rounded-xl px-3 py-2 text-sm text-white text-center outline-none focus:border-brand-500/40" />
              <span className="text-sm text-dark-400">day{reminderDays !== 1 ? 's' : ''} before</span>
            </div>
          </FieldLabel>
          <p className="text-xs text-dark-500 mt-2">
            Reminder will be sent on: <span className="text-white font-medium">
              {new Date(nextDate.getTime() - reminderDays * 86400000).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
            </span>
          </p>
        </div>
      </div>

      {/* Auto-pay */}
      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-dark-700/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ToggleRight className="w-4 h-4 text-emerald-400" />
            <p className="text-sm font-bold text-white">Automatic Payments</p>
          </div>
          <SToggle on={autoPay} onToggle={() => setAutoPay(v => !v)} />
        </div>
        <div className="p-5 space-y-4">
          {!autoPay ? (
            <p className="text-xs text-dark-400">
              When enabled, payroll will be calculated and payments sent automatically on the scheduled pay date.
              Drivers will receive their payroll statements and payment notifications automatically.
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2.5 px-4 py-3 bg-emerald-500/8 border border-emerald-500/20 rounded-xl">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <p className="text-xs text-emerald-300 font-medium">Automatic payments are enabled. Payroll runs every {payDay.charAt(0).toUpperCase() + payDay.slice(1)}.</p>
              </div>
              <FieldLabel label="Default Payment Method">
                <select value={payMethod} onChange={e => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full appearance-none bg-dark-800 border border-dark-700/60 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-brand-500/50 hover:border-dark-600 transition-colors cursor-pointer"
                  style={{ colorScheme: 'dark' }}>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </FieldLabel>
              <div className="text-xs text-dark-400 space-y-1">
                <p className="font-semibold text-white text-sm">On payroll day, Cargolio will:</p>
                {['Calculate payroll for all drivers','Generate payroll statements','Send payments automatically','Email each driver their statement','Mark payroll as Paid','Record in Payment History'].map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-brand-500/15 border border-brand-500/20 flex items-center justify-center text-brand-400 text-[9px] font-bold shrink-0">{i+1}</span>
                    <span>{s}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Supported methods */}
      <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-dark-500 mb-3">Supported Payment Methods</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Object.entries(PAYMENT_METHOD_LABELS).map(([v, l]) => (
            <div key={v} className="flex items-center gap-2.5 px-3 py-2.5 bg-dark-900/60 rounded-xl border border-dark-700/50">
              <CreditCard className="w-3.5 h-3.5 text-brand-400 shrink-0" />
              <span className="text-xs text-dark-300 font-medium">{l}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function DriverCompensation() {
  const { profile } = useAuth();
  const tenantId  = profile?.tenant_id ?? '';

  const [activeTab, setActiveTab]       = useState<MainTab>('dashboard');
  const [entries, setEntries]           = useState<PayrollEntry[]>([]);
  const [history, setHistory]           = useState<PaymentHistoryRow[]>([]);
  const [loading, setLoading]           = useState(false);
  const [search, setSearch]             = useState('');
  const [statusFilter, setStatusFilter] = useState<PayStatus | 'all'>('all');
  const [viewEntry, setViewEntry]       = useState<PayrollEntry | null>(null);
  const [toast, setToast]               = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [entriesRes, histRes] = await Promise.all([
      supabase.from('payroll_entries').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('payment_history').select('*').order('paid_at', { ascending: false }).limit(200),
    ]);
    setEntries((entriesRes.data ?? []) as PayrollEntry[]);
    setHistory((histRes.data ?? []) as PaymentHistoryRow[]);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  async function markPaid(id: string) {
    const entry = entries.find(e => e.id === id);
    if (!entry) return;
    const now = new Date().toISOString();

    await supabase.from('payroll_entries').update({ status: 'paid', paid_at: now }).eq('id', id);
    const ref = `REF-${Date.now()}`;
    await supabase.from('payment_history').insert({
      driver_id: entry.driver_id, driver_name: entry.driver_name, amount: entry.gross_pay,
      method: entry.payment_method, reference_number: ref,
      status: 'completed', pay_period_label: entry.pay_period_label, paid_at: now,
    });

    // Sync the linked invoice in the Invoices module
    if (tenantId) {
      const { data: linkedInv } = await supabase
        .from('invoices')
        .select('id, invoice_number, total, balance_due')
        .eq('tenant_id', tenantId)
        .eq('linked_payroll_id', id)
        .maybeSingle();
      if (linkedInv) {
        await serviceRecordPayment({
          tenantId,
          invoiceId: linkedInv.id,
          invoiceNumber: linkedInv.invoice_number,
          entityName: entry.driver_name,
          entityType: 'driver',
          amount: entry.gross_pay,
          paymentMethod: entry.payment_method,
          referenceNumber: ref,
          periodLabel: entry.pay_period_label,
          actorName: 'Admin',
        });
      }
    }

    setEntries(prev => prev.map(e => e.id === id ? { ...e, status: 'paid' as PayStatus, paid_at: now } : e));
    if (viewEntry?.id === id) setViewEntry(prev => prev ? { ...prev, status: 'paid', paid_at: now } : null);
    const newHistRow: PaymentHistoryRow = {
      id: `hist-new-${Date.now()}`, driver_name: entry.driver_name, amount: entry.gross_pay,
      method: entry.payment_method, reference_number: `REF-${Date.now()}`,
      status: 'completed', pay_period_label: entry.pay_period_label, paid_at: now,
    };
    setHistory(prev => [newHistRow, ...prev]);
    showToast(`${entry.driver_name} marked as paid.`);
  }

  function handleEmail(entry: PayrollEntry) {
    showToast(`Payroll statement emailed to ${entry.driver_email}`);
  }

  const filtered = entries.filter(e => {
    const q = search.toLowerCase();
    const matchQ = !q || e.driver_name.toLowerCase().includes(q) || e.payroll_number.toLowerCase().includes(q);
    const matchS = statusFilter === 'all' || e.status === statusFilter;
    return matchQ && matchS;
  });

  // Stats
  const totalDrivers      = new Set(entries.map(e => e.driver_id)).size;
  const pendingEntries    = entries.filter(e => e.status === 'draft' || e.status === 'ready');
  const pendingPayroll    = pendingEntries.reduce((s, e) => s + e.gross_pay, 0);
  const readyToPay        = entries.filter(e => e.status === 'ready').length;
  const paidThisPeriod    = entries.filter(e => e.status === 'paid').length;
  const totalDriverExpense = entries.reduce((s, e) => s + e.gross_pay, 0);
  const estimatedRevenue  = totalDriverExpense / 0.62;
  const estProfit         = estimatedRevenue - totalDriverExpense;

  const now_ = new Date();
  const diff_ = (4 - now_.getDay() + 7) % 7 || 7; // Friday = 5
  const nextFri = new Date(now_); nextFri.setDate(now_.getDate() + diff_);

  // Analytics data
  const chart = useMemo(() => {
    const months = MONTHS.slice(1, 7);
    return months.map((m, i) => {
      const monthEntries = entries.filter(e => {
        const d = new Date(e.period_start);
        return !isNaN(d.getTime()) && d.getMonth() === i;
      });
      const revenue = monthEntries.reduce((s, e) => s + (e.gross_pay / 0.62), 0);
      const driverPay = monthEntries.reduce((s, e) => s + e.gross_pay, 0);
      return { month: m, revenue: Math.round(revenue * 100) / 100, driverPay: Math.round(driverPay * 100) / 100, profit: Math.round((revenue - driverPay) * 100) / 100 };
    });
  }, [entries]);

  const hasData = entries.length > 0;

  const TABS: { id: MainTab; label: string; icon: React.ElementType }[] = [
    { id: 'dashboard',  label: 'Payroll Dashboard',    icon: DollarSign },
    { id: 'analytics',  label: 'Profit Analytics',      icon: BarChart3  },
    { id: 'history',    label: 'Payment History',        icon: History    },
    { id: 'pay_rules',  label: 'Pay Rules',              icon: Tag        },
    { id: 'settings',   label: 'Settings',               icon: Settings2  },
  ];

  if (viewEntry) {
    return (
      <PayrollDetail
        entry={viewEntry}
        onBack={() => setViewEntry(null)}
        onMarkPaid={markPaid}
        onEmail={handleEmail}
      />
    );
  }

  return (
    <div className="space-y-6">

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-[300] flex items-center gap-2 px-4 py-2.5 rounded-xl bg-dark-800 border border-dark-700/60 text-sm text-white shadow-2xl">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" /> {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-white">Driver Pay</h1>
          <p className="text-sm text-dark-400 mt-0.5">Manage payroll, pay rules, profit analytics, and payment history.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadData} className="p-2.5 rounded-xl bg-dark-800 border border-dark-700 text-dark-400 hover:text-white transition-colors">
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
          {hasData && (
            <button onClick={() => { setEntries([]); setHistory([]); }} className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dark-700 bg-dark-800 text-dark-400 hover:text-white text-sm font-semibold transition-colors">
              <X className="w-4 h-4" /> Clear Demo
            </button>
          )}
        </div>
      </div>

      {/* Tab nav */}
      <div className="flex gap-0.5 bg-dark-800/50 border border-dark-700/50 rounded-xl p-1 overflow-x-auto scrollbar-thin">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={cn('flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all',
              activeTab === tab.id ? 'bg-brand-500/15 text-brand-400 border border-brand-500/20' : 'text-dark-400 hover:text-white hover:bg-white/5')}>
            <tab.icon className="w-3.5 h-3.5 shrink-0" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Dashboard ── */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">

          {/* No data state */}
          {!hasData && !loading && (
            <div className="bg-dark-800/50 border border-dark-700/50 rounded-2xl py-20 flex flex-col items-center gap-5">
              <div className="w-16 h-16 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center">
                <DollarSign className="w-8 h-8 text-brand-400" />
              </div>
              <div className="text-center max-w-sm">
                <p className="text-lg font-bold text-white">No Payroll Data Yet</p>
                <p className="text-sm text-dark-400 mt-2">
                  Payroll entries will appear here once drivers complete deliveries and payroll is generated.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('history')}
                className="flex items-center gap-3 px-6 py-3.5 rounded-xl bg-brand-500/15 border border-brand-500/20 hover:bg-brand-500/20 text-brand-400 font-bold text-sm transition-all"
              >
                <History className="w-5 h-5" /> View Payment History
              </button>
            </div>
          )}

          {hasData && (
            <>
              {/* Widgets */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Total Drivers"       value={totalDrivers}       icon={Users}        color="text-brand-400"   bg="bg-brand-500/10 border-brand-500/20" />
                <StatCard label="Pending Payroll"     value={fmt$(pendingPayroll)} icon={Clock}       color="text-amber-400"  bg="bg-amber-500/10 border-amber-500/20" />
                <StatCard label="Ready to Pay"        value={readyToPay}         icon={CreditCard}   color="text-blue-400"   bg="bg-blue-500/10 border-blue-500/20" sub={`${readyToPay} driver${readyToPay !== 1 ? 's' : ''} waiting`} />
                <StatCard label="Paid This Period"    value={paidThisPeriod}     icon={CheckCircle2} color="text-emerald-400" bg="bg-emerald-500/10 border-emerald-500/20" />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <StatCard label="Total Driver Expenses" value={fmt$(totalDriverExpense)} icon={DollarSign} color="text-red-400"    bg="bg-red-500/10 border-red-500/20" />
                <StatCard label="Est. Company Profit"   value={fmt$(estProfit)}          icon={TrendingUp} color="text-emerald-400" bg="bg-emerald-500/10 border-emerald-500/20" />
                <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-4">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-3">
                    <Calendar className="w-4 h-4 text-sky-400" />
                  </div>
                  <p className="text-sm font-black text-white">
                    {nextFri.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
                  </p>
                  <p className="text-xs text-dark-400 mt-0.5">Upcoming Payment Date</p>
                </div>
              </div>

              {/* Search + filter */}
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-2 bg-dark-800/50 border border-dark-700/50 rounded-xl px-3 py-2.5 flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-dark-500 shrink-0" />
                  <input type="text" placeholder="Search driver or payroll #..."
                    value={search} onChange={e => setSearch(e.target.value)}
                    className="bg-transparent border-none outline-none text-sm text-white placeholder-dark-500 w-full" />
                </div>
                <div className="relative">
                  <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as PayStatus | 'all')}
                    className="appearance-none bg-dark-800 border border-dark-700/60 rounded-xl pl-3 pr-8 py-2.5 text-sm text-white outline-none focus:border-brand-500/50 hover:border-dark-600 transition-colors cursor-pointer"
                    style={{ colorScheme: 'dark' }}>
                    <option value="all">All Statuses</option>
                    {Object.entries(STATUS_META).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-400 pointer-events-none" />
                </div>
                <span className="text-xs text-dark-500">{filtered.length} entries</span>
              </div>

              {/* Payroll table */}
              <div className="bg-dark-800/50 border border-dark-700/50 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-dark-700/30">
                        {['Driver', 'Pay Period', 'Deliveries', 'Miles', 'Earned', 'Tips', 'Bonuses', 'Adj.', 'Gross Pay', 'Method', 'Status', 'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-dark-500 whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map(entry => (
                        <tr key={entry.id} className="border-b border-dark-700/20 hover:bg-white/2 transition-colors">
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-brand-500/15 border border-brand-500/20 flex items-center justify-center text-brand-400 text-[10px] font-bold shrink-0">
                                {initials(entry.driver_name)}
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-white whitespace-nowrap">{entry.driver_name}</p>
                                <p className="text-[10px] text-dark-500">{entry.payroll_number}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-dark-400 whitespace-nowrap">{entry.pay_period_label}</td>
                          <td className="px-4 py-3.5 text-sm text-dark-300 text-center">{entry.total_deliveries}</td>
                          <td className="px-4 py-3.5 text-sm text-dark-400 whitespace-nowrap">{entry.total_miles} mi</td>
                          <td className="px-4 py-3.5 text-sm font-semibold text-white whitespace-nowrap">{fmt$(entry.delivery_earnings)}</td>
                          <td className="px-4 py-3.5 text-sm text-emerald-400 whitespace-nowrap">{entry.tips > 0 ? fmt$(entry.tips) : '—'}</td>
                          <td className="px-4 py-3.5 text-sm text-brand-400 whitespace-nowrap">{entry.bonuses > 0 ? fmt$(entry.bonuses) : '—'}</td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap" style={{ color: entry.adjustments < 0 ? '#f87171' : '#9ca3af' }}>
                            {entry.adjustments !== 0 ? fmt$(entry.adjustments) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-sm font-black text-white whitespace-nowrap">{fmt$(entry.gross_pay)}</td>
                          <td className="px-4 py-3.5 text-xs text-dark-400 whitespace-nowrap">{PAYMENT_METHOD_LABELS[entry.payment_method] ?? entry.payment_method}</td>
                          <td className="px-4 py-3.5"><StatusBadge status={entry.status} /></td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1">
                              <button onClick={() => setViewEntry(entry)} title="View Payroll"
                                className="p-1.5 rounded-lg hover:bg-white/8 text-dark-400 hover:text-white transition-colors">
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => handleEmail(entry)} title="Email Driver"
                                className="p-1.5 rounded-lg hover:bg-white/8 text-dark-400 hover:text-white transition-colors">
                                <Mail className="w-3.5 h-3.5" />
                              </button>
                              <button title="Download PDF"
                                className="p-1.5 rounded-lg hover:bg-white/8 text-dark-400 hover:text-white transition-colors">
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              {entry.status !== 'paid' && (
                                <button onClick={() => markPaid(entry.id)} title="Mark as Paid"
                                  className="p-1.5 rounded-lg hover:bg-emerald-500/15 text-dark-400 hover:text-emerald-400 transition-colors">
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Footer totals */}
                <div className="px-5 py-3.5 border-t border-dark-700/30 bg-dark-900/30 flex items-center justify-between flex-wrap gap-3">
                  <span className="text-xs text-dark-500">{filtered.length} entries</span>
                  <div className="flex items-center gap-6 text-sm flex-wrap">
                    <span className="text-dark-400">Earnings: <span className="text-white font-bold">{fmt$(filtered.reduce((s,e)=>s+e.delivery_earnings,0))}</span></span>
                    <span className="text-dark-400">Tips: <span className="text-emerald-400 font-bold">{fmt$(filtered.reduce((s,e)=>s+e.tips,0))}</span></span>
                    <span className="text-dark-400">Bonuses: <span className="text-brand-400 font-bold">{fmt$(filtered.reduce((s,e)=>s+e.bonuses,0))}</span></span>
                    <span className="text-dark-400">Total Gross: <span className="text-white font-black">{fmt$(filtered.reduce((s,e)=>s+e.gross_pay,0))}</span></span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Analytics ── */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div>
            <h2 className="text-base font-bold text-white">Profit Analytics</h2>
            <p className="text-xs text-dark-400 mt-0.5">Gross revenue, driver payroll expense, and net profit over time.</p>
          </div>

          {!hasData ? (
            <div className="bg-dark-800/50 border border-dark-700/50 rounded-2xl py-16 text-center">
              <BarChart3 className="w-10 h-10 text-dark-600 mx-auto mb-3" />
              <p className="text-sm text-dark-400">No payroll entries yet. Analytics will appear once payroll data is available.</p>
              <button onClick={() => setActiveTab('dashboard')} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500/15 border border-brand-500/20 text-brand-400 text-sm font-semibold hover:bg-brand-500/20 transition-colors">
                <DollarSign className="w-4 h-4" /> Go to Payroll Dashboard
              </button>
            </div>
          ) : (
            <>
              {/* Period summary */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Gross Revenue',   value: fmt$(estimatedRevenue),             color: 'text-emerald-400' },
                  { label: 'Driver Payroll',  value: fmt$(totalDriverExpense),           color: 'text-amber-400' },
                  { label: 'Net Profit',      value: fmt$(estProfit),                    color: 'text-brand-400' },
                  { label: 'Profit Margin',   value: `${((estProfit/estimatedRevenue)*100).toFixed(1)}%`, color: 'text-sky-400' },
                  { label: 'Payroll Ratio',   value: `${((totalDriverExpense/estimatedRevenue)*100).toFixed(1)}%`, color: 'text-white' },
                ].map(s => (
                  <div key={s.label} className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-4 text-center">
                    <p className={cn('text-2xl font-black', s.color)}>{s.value}</p>
                    <p className="text-xs text-dark-400 mt-1">{s.label}</p>
                  </div>
                ))}
              </div>

              {/* Revenue vs payroll chart */}
              <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-5">
                <h3 className="text-sm font-bold text-white mb-4">Revenue vs. Driver Payroll (6 Months)</h3>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={chart} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2836" />
                    <XAxis dataKey="month" tick={{ fill: '#4a5568', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#4a5568', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
                    <Tooltip contentStyle={{ background: '#0d1117', border: '1px solid #1e2836', borderRadius: 10, color: '#fff', fontSize: 12 }} formatter={(v) => fmt$(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 12, color: '#9ca3af' }} />
                    <Bar dataKey="revenue"   name="Revenue"      fill="#3b82f6" radius={[4,4,0,0]} />
                    <Bar dataKey="driverPay" name="Driver Pay"   fill="#f59e0b" radius={[4,4,0,0]} />
                    <Bar dataKey="profit"    name="Net Profit"   fill="#10b981" radius={[4,4,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Profit trend */}
              <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl p-5">
                <h3 className="text-sm font-bold text-white mb-4">Net Profit Trend</h3>
                <ResponsiveContainer width="100%" height={180}>
                  <AreaChart data={chart} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#10b981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2836" />
                    <XAxis dataKey="month" tick={{ fill: '#4a5568', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#4a5568', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
                    <Tooltip contentStyle={{ background: '#0d1117', border: '1px solid #1e2836', borderRadius: 10, color: '#fff', fontSize: 12 }} formatter={(v) => fmt$(Number(v))} />
                    <Area type="monotone" dataKey="profit" name="Net Profit" stroke="#10b981" fill="url(#profitGrad)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Per-driver table */}
              <div className="bg-dark-800/50 border border-dark-700/50 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-dark-700/50">
                  <p className="text-sm font-bold text-white">Payroll by Driver</p>
                </div>
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-dark-700/30">
                      {['Driver', 'Deliveries', 'Gross Pay', 'Tips', 'Bonuses', 'Est. Revenue Generated', 'Driver Cost %'].map(h => (
                        <th key={h} className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-dark-500 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map(e => {
                      const rev = e.gross_pay / 0.62;
                      return (
                        <tr key={e.id} className="border-b border-dark-700/20 hover:bg-white/2 transition-colors">
                          <td className="px-5 py-3.5 text-sm font-medium text-white">{e.driver_name}</td>
                          <td className="px-5 py-3.5 text-sm text-dark-300">{e.total_deliveries}</td>
                          <td className="px-5 py-3.5 text-sm font-bold text-white">{fmt$(e.gross_pay)}</td>
                          <td className="px-5 py-3.5 text-sm text-emerald-400">{e.tips > 0 ? fmt$(e.tips) : '—'}</td>
                          <td className="px-5 py-3.5 text-sm text-brand-400">{e.bonuses > 0 ? fmt$(e.bonuses) : '—'}</td>
                          <td className="px-5 py-3.5 text-sm text-dark-300">{fmt$(rev)}</td>
                          <td className="px-5 py-3.5 text-sm font-semibold text-amber-400">{((e.gross_pay/rev)*100).toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Payment History ── */}
      {activeTab === 'history' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-base font-bold text-white">Payment History</h2>
            <p className="text-xs text-dark-400 mt-0.5">Record of every payroll payment made to drivers.</p>
          </div>

          {history.length === 0 ? (
            <div className="bg-dark-800/50 border border-dark-700/50 rounded-2xl py-16 text-center">
              <History className="w-10 h-10 text-dark-600 mx-auto mb-3" />
              <p className="text-sm text-dark-400">No payments recorded yet. Mark payroll entries as paid to see them here.</p>
            </div>
          ) : (
            <div className="bg-dark-800/50 border border-dark-700/50 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-dark-700/30">
                      {['Driver', 'Pay Period', 'Amount', 'Method', 'Reference #', 'Status', 'Date', 'Actions'].map(h => (
                        <th key={h} className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-dark-500 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {history.map(row => (
                      <tr key={row.id} className="border-b border-dark-700/20 hover:bg-white/2 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-dark-700/60 flex items-center justify-center text-dark-300 text-[10px] font-bold shrink-0">
                              {initials(row.driver_name)}
                            </div>
                            <span className="text-sm font-medium text-white whitespace-nowrap">{row.driver_name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-dark-400 whitespace-nowrap">{row.pay_period_label ?? '—'}</td>
                        <td className="px-5 py-3.5 text-sm font-bold text-white whitespace-nowrap">{fmt$(row.amount)}</td>
                        <td className="px-5 py-3.5 text-xs text-dark-400 whitespace-nowrap">{PAYMENT_METHOD_LABELS[row.method] ?? row.method}</td>
                        <td className="px-5 py-3.5 text-xs font-mono text-dark-500">{row.reference_number ?? '—'}</td>
                        <td className="px-5 py-3.5">
                          <span className={cn('text-xs font-bold px-2 py-0.5 rounded-full border',
                            row.status === 'completed' ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' :
                            row.status === 'failed'    ? 'text-red-400 bg-red-500/10 border-red-500/20' :
                            'text-white/40 bg-white/5 border-white/10')}>
                            {row.status.charAt(0).toUpperCase() + row.status.slice(1)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-dark-400 whitespace-nowrap">{fmtTs(row.paid_at)}</td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-1">
                            <button title="View" className="p-1.5 rounded-lg hover:bg-white/8 text-dark-400 hover:text-white transition-colors"><Eye className="w-3.5 h-3.5" /></button>
                            <button title="Download" className="p-1.5 rounded-lg hover:bg-white/8 text-dark-400 hover:text-white transition-colors"><Download className="w-3.5 h-3.5" /></button>
                            <button title="Email" className="p-1.5 rounded-lg hover:bg-white/8 text-dark-400 hover:text-white transition-colors"><Mail className="w-3.5 h-3.5" /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3.5 border-t border-dark-700/30 bg-dark-900/30 flex items-center justify-between">
                <span className="text-xs text-dark-500">{history.length} payments</span>
                <span className="text-sm text-dark-400">Total Paid: <span className="text-white font-black">{fmt$(history.filter(h => h.status === 'completed').reduce((s,h) => s+h.amount, 0))}</span></span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Pay Rules ── */}
      {activeTab === 'pay_rules' && <PayRulesTab />}

      {/* ── Settings ── */}
      {activeTab === 'settings' && <PayrollSettingsTab />}
    </div>
  );
}
