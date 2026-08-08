import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { CreditCard, Truck, Store, Search, Download, Eye, Plus, Mail, X, Check, RefreshCw, ArrowUpRight, ChevronDown, ChevronRight, Zap, Shield, TriangleAlert as AlertTriangle, CircleCheck as CheckCircle2, Clock, TrendingUp, TrendingDown, Landmark, Banknote, FileText, Wallet, Repeat, Pause, Play, Trash2, ArrowDownLeft, ArrowUpRight as ArrowOut, ReceiptText, Activity, Sparkles, Printer, Share2, Copy } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

type MainTab = 'vendors' | 'payroll' | 'reimbursements' | 'transactions' | 'scheduled' | 'automation';
type PayStatus = 'pending' | 'processing' | 'completed' | 'paid' | 'failed' | 'cancelled' | 'refunded' | 'partial' | 'draft' | 'ready' | 'voided';
type PayMethod = 'ach' | 'credit_card' | 'debit_card' | 'check' | 'wire' | 'manual' | 'stripe' | 'cash' | 'direct_deposit' | 'bank_transfer';
type RevPeriod = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

interface VendorSummary {
  vendor_name: string;
  total_deliveries: number;
  total_revenue: number;
  amount_paid: number;
  balance: number;
  total_invoices: number;
  paid_invoices: number;
  avg_per_delivery: number;
  last_payment_date: string | null;
  last_invoice_number: string | null;
  invoices: InvoiceRow[];
  payments: TxRow[];
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  total: number;
  amount_paid: number;
  balance_due: number;
  status: string;
  due_date: string | null;
  paid_at: string | null;
  issue_date: string | null;
}

interface PayrollEntry {
  id: string;
  driver_id: string;
  driver_name: string;
  driver_email: string;
  pay_period_label: string;
  period_start: string;
  period_end: string;
  total_deliveries: number;
  total_miles: number;
  delivery_earnings: number;
  tips: number;
  bonuses: number;
  adjustments: number;
  gross_pay: number;
  payment_method: string;
  status: PayStatus;
  paid_at: string | null;
  payroll_number: string | null;
  stripe_account_id: string | null;
  notes: string | null;
  items: PayrollItem[];
  reimbursements: number;
  vendors_worked: string[];
}

interface PayrollItem {
  id: string;
  order_number: string;
  customer_name: string | null;
  pickup_address: string | null;
  delivery_address: string | null;
  service_type: string | null;
  distance_miles: number;
  completed_at: string | null;
  amount_earned: number;
  tip: number;
}

interface Reimbursement {
  id: string;
  driver_name: string;
  category: string;
  amount: number;
  submitted_at: string;
  status: 'pending' | 'approved' | 'rejected';
  description: string;
  receipt_url: string | null;
  notes: string;
}

interface TxRow {
  id: string;
  direction: 'incoming' | 'outgoing';
  category: string;
  entity_name: string;
  entity_type: string;
  invoice_number: string | null;
  amount: number;
  payment_method: string | null;
  payment_date: string | null;
  stripe_id: string | null;
  reference: string | null;
  status: PayStatus;
  notes: string | null;
  created_at: string;
}

interface ScheduledPayment {
  id: string;
  direction: 'incoming' | 'outgoing';
  entity_name: string;
  entity_type: string;
  amount: number;
  payment_method: string | null;
  scheduled_date: string;
  status: 'scheduled' | 'paused' | 'cancelled' | 'processing' | 'completed';
  description: string | null;
}

interface PayrollSettings {
  id: string;
  schedule: string;
  pay_day: string;
  auto_pay_enabled: boolean;
  payment_method: string;
  reminder_days_before: number;
  next_payroll_date: string | null;
}

type RecordCategory = 'invoice_payment' | 'payroll' | 'reimbursement' | 'vendor_refund' | 'manual' | 'stripe_payment';
type RecordDirection = 'incoming' | 'outgoing';

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt$ = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (s?: string | null) =>
  s ? new Date(s.includes('T') ? s : `${s}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const fmtShort = (s?: string | null) =>
  s ? new Date(s.includes('T') ? s : `${s}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

const TODAY = new Date().toISOString().slice(0, 10);
const FIRST_WEEK  = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().slice(0, 10); })();
const FIRST_MONTH = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
const FIRST_QTR   = (() => { const d = new Date(); const q = Math.floor(d.getMonth() / 3); return new Date(d.getFullYear(), q * 3, 1).toISOString().slice(0, 10); })();
const FIRST_YEAR  = `${new Date().getFullYear()}-01-01`;

const METHOD_LABELS: Record<string, string> = {
  ach: 'ACH', credit_card: 'Credit Card', debit_card: 'Debit Card',
  check: 'Check', wire: 'Wire', manual: 'Manual', stripe: 'Stripe',
  cash: 'Cash', direct_deposit: 'Direct Deposit', bank_transfer: 'Bank Transfer',
};

const REIMB_CATEGORY_LABELS: Record<string, string> = {
  gas: 'Gas/Fuel', fuel: 'Fuel', tolls: 'Tolls', parking: 'Parking',
  vehicle_rental: 'Vehicle Rental', maintenance: 'Maintenance',
  hotel: 'Hotel', meals: 'Meals', other: 'Other', miscellaneous: 'Miscellaneous',
};

const REV_PERIOD_LABELS: Record<RevPeriod, string> = {
  today: 'Today', week: 'This Week', month: 'This Month',
  quarter: 'This Quarter', year: 'This Year', custom: 'Custom',
};

function statusMeta(s: string) {
  const m: Record<string, { bg: string; text: string; dot: string; label: string }> = {
    pending:    { bg: 'bg-amber-500/10',   text: 'text-amber-400',   dot: 'bg-amber-400',   label: 'Pending'    },
    draft:      { bg: 'bg-white/8',        text: 'text-white/40',    dot: 'bg-white/30',    label: 'Draft'      },
    ready:      { bg: 'bg-blue-500/10',    text: 'text-blue-400',    dot: 'bg-blue-400',    label: 'Ready'      },
    processing: { bg: 'bg-blue-500/10',    text: 'text-blue-400',    dot: 'bg-blue-400',    label: 'Processing' },
    completed:  { bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Completed'  },
    paid:       { bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Paid'       },
    approved:   { bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Approved'   },
    failed:     { bg: 'bg-red-500/10',     text: 'text-red-400',     dot: 'bg-red-400',     label: 'Failed'     },
    cancelled:  { bg: 'bg-[#1e2836]/50',   text: 'text-slate-500',   dot: 'bg-slate-600',   label: 'Cancelled'  },
    voided:     { bg: 'bg-[#1e2836]/50',   text: 'text-slate-500',   dot: 'bg-slate-600',   label: 'Voided'     },
    refunded:   { bg: 'bg-cyan-500/10',    text: 'text-cyan-400',    dot: 'bg-cyan-400',    label: 'Refunded'   },
    partial:    { bg: 'bg-violet-500/10',  text: 'text-violet-400',  dot: 'bg-violet-400',  label: 'Partial'    },
    rejected:   { bg: 'bg-red-500/10',     text: 'text-red-400',     dot: 'bg-red-400',     label: 'Rejected'   },
    scheduled:  { bg: 'bg-blue-500/10',    text: 'text-blue-400',    dot: 'bg-blue-400',    label: 'Scheduled'  },
    paused:     { bg: 'bg-[#1e2836]/50',   text: 'text-slate-400',   dot: 'bg-slate-500',   label: 'Paused'     },
    overdue:    { bg: 'bg-red-500/10',     text: 'text-red-400',     dot: 'bg-red-400',     label: 'Overdue'    },
    sent:       { bg: 'bg-blue-500/10',    text: 'text-blue-400',    dot: 'bg-blue-400',    label: 'Sent'       },
  };
  return m[s] ?? m.pending;
}

// ── Mini KPI Card ─────────────────────────────────────────────────────────────

function MiniKpi({ icon: Icon, label, value, accent = 'blue', onClick }: {
  icon: React.ElementType; label: string; value: string;
  accent?: 'blue' | 'emerald' | 'amber' | 'red' | 'violet' | 'cyan'; onClick?: () => void;
}) {
  const c = {
    blue:    { bg: 'bg-blue-500/10',    border: 'border-blue-500/20',    icon: 'text-blue-400',    val: 'text-blue-300'    },
    emerald: { bg: 'bg-emerald-500/8',  border: 'border-emerald-500/15', icon: 'text-emerald-400', val: 'text-emerald-300' },
    amber:   { bg: 'bg-amber-500/8',    border: 'border-amber-500/15',   icon: 'text-amber-400',   val: 'text-amber-300'   },
    red:     { bg: 'bg-red-500/8',      border: 'border-red-500/15',     icon: 'text-red-400',     val: 'text-red-300'     },
    violet:  { bg: 'bg-violet-500/8',   border: 'border-violet-500/15',  icon: 'text-violet-400',  val: 'text-violet-300'  },
    cyan:    { bg: 'bg-cyan-500/8',     border: 'border-cyan-500/15',    icon: 'text-cyan-400',    val: 'text-cyan-300'    },
  }[accent];
  return (
    <button onClick={onClick}
      className={cn('flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-all min-w-0',
        c.bg, c.border, onClick ? 'hover:brightness-110 cursor-pointer' : 'cursor-default')}>
      <Icon className={cn('w-3.5 h-3.5 shrink-0', c.icon)} />
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-black leading-none tabular-nums truncate', c.val)}>{value}</p>
        <p className="text-[9px] text-white/35 mt-0.5 font-medium leading-tight truncate">{label}</p>
      </div>
      {onClick && <ArrowUpRight className={cn('w-2.5 h-2.5 opacity-30 shrink-0', c.icon)} />}
    </button>
  );
}

function PayStatusBadge({ status }: { status: string }) {
  const m = statusMeta(status);
  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap', m.bg, m.text)}>
      <span className={cn('w-1 h-1 rounded-full shrink-0', m.dot)} />
      {m.label}
    </span>
  );
}

function MethodIcon({ method }: { method: string | null }) {
  if (!method) return <Wallet className="w-3 h-3 text-white/25" />;
  if (method === 'credit_card' || method === 'debit_card') return <CreditCard className="w-3 h-3" />;
  if (['ach', 'wire', 'bank_transfer', 'direct_deposit'].includes(method)) return <Landmark className="w-3 h-3" />;
  if (method === 'cash') return <Banknote className="w-3 h-3" />;
  if (method === 'check') return <FileText className="w-3 h-3" />;
  if (method === 'stripe') return <Zap className="w-3 h-3" />;
  return <Wallet className="w-3 h-3" />;
}

// ── Revenue Summary Card (compact, with period dropdown) ──────────────────────

function RevenueSummaryCard({ transactions, onClick }: { transactions: TxRow[]; onClick: () => void }) {
  const [period, setPeriod] = useState<RevPeriod>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo,   setCustomTo]   = useState(TODAY);
  const [showCustom, setShowCustom] = useState(false);

  const cutoff = useMemo(() => {
    if (period === 'today')   return TODAY;
    if (period === 'week')    return FIRST_WEEK;
    if (period === 'month')   return FIRST_MONTH;
    if (period === 'quarter') return FIRST_QTR;
    if (period === 'year')    return FIRST_YEAR;
    return null;
  }, [period]);

  const revenue = useMemo(() => transactions.filter(t => {
    if (t.direction !== 'incoming' || t.status !== 'completed') return false;
    const d = t.payment_date ?? t.created_at.slice(0, 10);
    if (period === 'custom') {
      if (customFrom && d < customFrom) return false;
      if (customTo   && d > customTo)   return false;
      return true;
    }
    return cutoff ? d >= cutoff : true;
  }).reduce((s, t) => s + t.amount, 0), [transactions, period, cutoff, customFrom, customTo]);


  return (
    <div className="flex items-center gap-2">
      {showCustom && (
        <div className="flex items-center gap-1 shrink-0">
          <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-xl px-2.5 py-2 text-[10px] text-white outline-none focus:border-emerald-500/40 transition-colors" />
          <span className="text-white/20 text-xs">–</span>
          <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-xl px-2.5 py-2 text-[10px] text-white outline-none focus:border-emerald-500/40 transition-colors" />
        </div>
      )}

      {/* Revenue button — same height as Record Payment */}
      <button onClick={onClick}
        className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/25 hover:bg-emerald-500/22 text-white transition-all whitespace-nowrap">
        <ArrowDownLeft className="w-4 h-4 text-emerald-400 shrink-0" />
        <div className="text-left">
          <p className="text-sm font-black text-emerald-300 tabular-nums leading-none">{fmt$(revenue)}</p>
          <p className="text-[9px] text-white/35 mt-0.5 leading-none">{REV_PERIOD_LABELS[period]} Revenue</p>
        </div>

        {/* Period selector embedded */}
        <div className="relative ml-1 shrink-0" onClick={e => e.stopPropagation()}>
          <select value={period} onChange={e => { setPeriod(e.target.value as RevPeriod); setShowCustom(e.target.value === 'custom'); }}
            className="bg-white/8 border border-white/10 rounded-lg pl-2 pr-5 py-1 text-[10px] text-white/55 outline-none focus:border-emerald-500/40 appearance-none transition-colors cursor-pointer">
            {(Object.entries(REV_PERIOD_LABELS) as [RevPeriod, string][]).map(([v, l]) =>
              <option key={v} value={v} className="bg-[#0d1117]">{l}</option>
            )}
          </select>
          <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 w-2.5 h-2.5 text-white/25 pointer-events-none" />
        </div>
      </button>
    </div>
  );
}

// ── Pay Stub Modal ─────────────────────────────────────────────────────────────

function PayStubModal({ driver, tenantId, onClose, onPayComplete }: {
  driver: PayrollEntry; tenantId: string; onClose: () => void; onPayComplete: () => void;
}) {
  const [paying,    setPaying]    = useState(false);
  const [copied,    setCopied]    = useState(false);
  const [payError,  setPayError]  = useState('');
  const printRef = useRef<HTMLDivElement>(null);

  const netPay = driver.delivery_earnings + driver.tips + driver.bonuses + driver.adjustments + driver.reimbursements;
  const canPay = !['processing', 'paid', 'completed'].includes(driver.status);

  async function handlePay() {
    setPaying(true);
    setPayError('');
    const { error: e1 } = await supabase.from('payroll_entries')
      .update({ status: 'processing', updated_at: new Date().toISOString() })
      .eq('id', driver.id).eq('tenant_id', tenantId);
    if (e1) { setPayError(e1.message); setPaying(false); return; }

    await supabase.from('payment_transactions').insert({
      tenant_id: tenantId,
      direction: 'outgoing',
      category: 'payroll',
      entity_name: driver.driver_name,
      entity_type: 'driver',
      amount: netPay,
      method: driver.payment_method || 'manual',
      payment_date: TODAY,
      description: `Payroll: ${driver.pay_period_label}`,
      status: 'processing',
    });

    await supabase.from('driver_payouts').insert({
      tenant_id: tenantId,
      driver_id: driver.driver_id,
      driver_name: driver.driver_name,
      driver_email: driver.driver_email || null,
      payroll_period_label: driver.pay_period_label,
      period_start: driver.period_start,
      period_end: driver.period_end,
      gross_pay: driver.delivery_earnings,
      tips: driver.tips,
      bonuses: driver.bonuses,
      adjustments: driver.adjustments,
      net_pay: netPay,
      stripe_account_id: driver.stripe_account_id || null,
      payment_method: driver.payment_method || 'manual',
      status: 'processing',
    });

    setPaying(false);
    onPayComplete();
  }

  function handlePrint() {
    window.print();
  }

  async function handleCopyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/payroll/${driver.id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3">
      <div className="bg-[#0d1117] border border-white/10 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center text-emerald-400 text-[11px] font-bold">
              {driver.driver_name.split(' ').map(n => n[0]).join('')}
            </div>
            <div>
              <p className="text-sm font-black text-white leading-none">{driver.driver_name}</p>
              <p className="text-[10px] text-white/35 mt-0.5">Pay Stub · {driver.pay_period_label || `${fmtShort(driver.period_start)} – ${fmtShort(driver.period_end)}`}</p>
            </div>
            <PayStatusBadge status={driver.status} />
          </div>
          <div className="flex items-center gap-1.5">
            {/* Actions */}
            <button onClick={handlePrint} title="Print"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-[10px] font-medium transition-all">
              <Printer className="w-3 h-3" />Print
            </button>
            <button onClick={handlePrint} title="Download PDF"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-[10px] font-medium transition-all">
              <Download className="w-3 h-3" />PDF
            </button>
            <button onClick={handleCopyLink}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-[10px] font-medium transition-all">
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
            <button title="Email Driver"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-[10px] font-medium transition-all">
              <Mail className="w-3 h-3" />Email
            </button>
            <button title="Share"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-[10px] font-medium transition-all">
              <Share2 className="w-3 h-3" />Share
            </button>
            <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all ml-1">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div ref={printRef} className="flex-1 overflow-y-auto scrollbar-dark">

          {/* Summary header */}
          <div className="px-5 py-4 border-b border-white/5 bg-emerald-500/5">
            <div className="grid grid-cols-4 gap-3">
              {[
                { label: 'Deliveries',     value: String(driver.total_deliveries) },
                { label: 'Gross Pay',      value: fmt$(driver.delivery_earnings) },
                { label: 'Reimbursements', value: fmt$(driver.reimbursements) },
                { label: 'Net Pay',        value: fmt$(netPay), highlight: true },
              ].map(f => (
                <div key={f.label} className={cn('rounded-xl p-3', f.highlight ? 'bg-emerald-500/15 border border-emerald-500/20' : 'bg-white/4 border border-white/5')}>
                  <p className="text-[9px] text-white/30 uppercase tracking-wider">{f.label}</p>
                  <p className={cn('text-lg font-black mt-0.5', f.highlight ? 'text-emerald-300' : 'text-white/85')}>{f.value}</p>
                </div>
              ))}
            </div>
            {driver.vendors_worked.length > 0 && (
              <p className="text-[10px] text-white/25 mt-2">Vendors: {driver.vendors_worked.join(', ')}</p>
            )}
          </div>

          {/* Delivery line items */}
          <div className="px-5 py-3">
            <p className="text-[10px] text-white/30 uppercase tracking-widest font-semibold mb-2">Delivery Breakdown</p>

            {driver.items.length === 0 ? (
              <p className="text-xs text-white/20 py-6 text-center">No delivery items recorded for this pay period</p>
            ) : (
              <>
                {/* Column headers */}
                <div className="grid grid-cols-[1fr_80px_90px_80px_70px_70px_70px_80px] gap-2 px-2 mb-1">
                  {['Date / Order', 'Type', 'Pickup', 'Dropoff', 'Miles', 'Pay', 'Tip', 'Total'].map(h => (
                    <div key={h} className="text-[9px] text-white/25 uppercase tracking-wider font-semibold truncate">{h}</div>
                  ))}
                </div>

                <div className="space-y-0.5">
                  {driver.items.map((item, idx) => (
                    <div key={item.id}
                      className={cn('grid grid-cols-[1fr_80px_90px_80px_70px_70px_70px_80px] gap-2 px-2 py-2 rounded-lg text-xs transition-colors',
                        idx % 2 === 0 ? 'bg-white/2' : '')}>
                      <div className="min-w-0">
                        <p className="text-white/70 font-mono text-[10px] truncate">{item.order_number}</p>
                        <p className="text-white/30 text-[9px]">{fmtShort(item.completed_at)}</p>
                      </div>
                      <div className="text-[10px] text-white/40 truncate self-center">{item.service_type ?? '—'}</div>
                      <div className="text-[10px] text-white/40 truncate self-center" title={item.pickup_address ?? ''}>
                        {item.pickup_address ? item.pickup_address.split(',')[0] : '—'}
                      </div>
                      <div className="text-[10px] text-white/40 truncate self-center" title={item.delivery_address ?? ''}>
                        {item.delivery_address ? item.delivery_address.split(',')[0] : '—'}
                      </div>
                      <div className="text-[10px] text-white/50 self-center text-right">{item.distance_miles > 0 ? `${item.distance_miles.toFixed(1)}` : '—'}</div>
                      <div className="text-[10px] text-white/70 self-center text-right font-medium">{fmt$(item.amount_earned)}</div>
                      <div className="text-[10px] text-emerald-400/70 self-center text-right">{item.tip > 0 ? fmt$(item.tip) : '—'}</div>
                      <div className="text-[10px] text-white font-semibold self-center text-right">{fmt$(item.amount_earned + item.tip)}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Totals breakdown */}
          <div className="px-5 pb-5">
            <div className="bg-white/3 border border-white/5 rounded-xl p-4 space-y-2">
              <p className="text-[10px] text-white/30 uppercase tracking-widest font-semibold mb-3">Pay Summary</p>
              {[
                { label: 'Delivery Earnings',  value: driver.delivery_earnings, color: 'text-white/80' },
                { label: 'Tips',               value: driver.tips,              color: 'text-emerald-300', show: driver.tips > 0 },
                { label: 'Bonuses',            value: driver.bonuses,           color: 'text-blue-300',   show: driver.bonuses > 0 },
                { label: 'Reimbursements',     value: driver.reimbursements,    color: 'text-amber-300',  show: driver.reimbursements > 0 },
                { label: 'Adjustments',        value: driver.adjustments,       color: driver.adjustments >= 0 ? 'text-white/60' : 'text-red-300', show: driver.adjustments !== 0 },
              ].filter(r => r.show !== false).map(r => (
                <div key={r.label} className="flex justify-between items-center">
                  <p className="text-xs text-white/50">{r.label}</p>
                  <p className={cn('text-xs font-semibold', r.color)}>{r.value >= 0 ? fmt$(r.value) : `−${fmt$(Math.abs(r.value))}`}</p>
                </div>
              ))}
              <div className="flex justify-between items-center pt-2 border-t border-white/8 mt-2">
                <p className="text-sm font-bold text-white">Net Pay</p>
                <p className="text-xl font-black text-emerald-400">{fmt$(netPay)}</p>
              </div>
              {driver.paid_at && (
                <p className="text-[10px] text-white/25 text-right">Paid {fmtDate(driver.paid_at)} · {METHOD_LABELS[driver.payment_method] ?? driver.payment_method}</p>
              )}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3 border-t border-white/8 shrink-0 flex items-center gap-2">
          {driver.stripe_account_id ? (
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400/70 bg-emerald-500/8 rounded-lg px-3 py-1.5 border border-emerald-500/15 mr-auto">
              <Shield className="w-3 h-3 shrink-0" />
              Stripe connected
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[10px] text-amber-400/70 bg-amber-500/8 rounded-lg px-3 py-1.5 border border-amber-500/15 mr-auto">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              No Stripe — manual transfer required
            </div>
          )}

          {payError && <p className="text-[10px] text-red-400">{payError}</p>}

          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-xs font-semibold transition-all">
            Close
          </button>
          {canPay && (
            <button onClick={handlePay} disabled={paying}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/40 text-white text-xs font-bold transition-all">
              {paying ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              {paying ? 'Processing…' : `Pay ${fmt$(netPay)}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Record Payment Modal ──────────────────────────────────────────────────────

function RecordPaymentModal({ tenantId, onClose, onSaved }: {
  tenantId: string; onClose: () => void; onSaved: () => void;
}) {
  const [direction,    setDirection]    = useState<RecordDirection>('incoming');
  const [category,     setCategory]     = useState<RecordCategory>('invoice_payment');
  const [entityName,   setEntityName]   = useState('');
  const [entityType,   setEntityType]   = useState('vendor');
  const [amount,       setAmount]       = useState('');
  const [method,       setMethod]       = useState<PayMethod>('manual');
  const [paymentDate,  setPaymentDate]  = useState(TODAY);
  const [invoiceNumber,setInvoiceNumber]= useState('');
  const [notes,        setNotes]        = useState('');
  const [saving,       setSaving]       = useState(false);
  const [error,        setError]        = useState('');

  const OUTGOING_CATS: { v: RecordCategory; l: string }[] = [
    { v: 'payroll',       l: 'Driver Payroll' },
    { v: 'reimbursement', l: 'Driver Reimbursement' },
    { v: 'vendor_refund', l: 'Vendor Refund' },
    { v: 'manual',        l: 'Manual Expense' },
  ];
  const INCOMING_CATS: { v: RecordCategory; l: string }[] = [
    { v: 'invoice_payment', l: 'Invoice Payment' },
    { v: 'stripe_payment',  l: 'Stripe Payment' },
    { v: 'manual',          l: 'Other' },
  ];
  const cats = direction === 'incoming' ? INCOMING_CATS : OUTGOING_CATS;

  async function handleSave() {
    if (!entityName.trim() || !amount || parseFloat(amount) <= 0) {
      setError('Entity name and a valid amount are required.');
      return;
    }
    setSaving(true);
    setError('');
    const { error: err } = await supabase.from('payment_transactions').insert({
      tenant_id: tenantId,
      direction,
      category,
      entity_name: entityName.trim(),
      entity_type: entityType,
      amount: parseFloat(amount),
      method,
      payment_date: paymentDate || null,
      invoice_number: invoiceNumber.trim() || null,
      notes: notes.trim() || null,
      status: 'completed',
    });
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-white/10 rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-white/8">
          <h3 className="text-sm font-bold text-white">Record Payment</h3>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex rounded-xl overflow-hidden border border-white/10">
            {(['incoming', 'outgoing'] as const).map(d => (
              <button key={d} onClick={() => { setDirection(d); setCategory(d === 'incoming' ? 'invoice_payment' : 'payroll'); setEntityType(d === 'incoming' ? 'vendor' : 'driver'); }}
                className={cn('flex-1 py-2 text-xs font-semibold capitalize transition-all', direction === d ? 'bg-blue-500/20 text-blue-300' : 'text-white/35 hover:text-white/60')}>
                {d === 'incoming' ? '↓ Incoming' : '↑ Outgoing'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Category</label>
              <div className="relative">
                <select value={category} onChange={e => setCategory(e.target.value as RecordCategory)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 outline-none focus:border-blue-500/40 appearance-none pr-6 transition-colors">
                  {cats.map(c => <option key={c.v} value={c.v} className="bg-[#0d1117]">{c.l}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Entity Type</label>
              <div className="relative">
                <select value={entityType} onChange={e => setEntityType(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 outline-none focus:border-blue-500/40 appearance-none pr-6 transition-colors">
                  <option value="vendor" className="bg-[#0d1117]">Vendor</option>
                  <option value="driver" className="bg-[#0d1117]">Driver</option>
                  <option value="customer" className="bg-[#0d1117]">Customer</option>
                  <option value="manual" className="bg-[#0d1117]">Manual</option>
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25 pointer-events-none" />
              </div>
            </div>
          </div>

          <div>
            <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Name</label>
            <input value={entityName} onChange={e => setEntityName(e.target.value)} placeholder="Enter name…"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Amount</label>
              <input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
            </div>
            <div>
              <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Method</label>
              <div className="relative">
                <select value={method} onChange={e => setMethod(e.target.value as PayMethod)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 outline-none focus:border-blue-500/40 appearance-none pr-6 transition-colors">
                  {Object.entries(METHOD_LABELS).map(([v, l]) => <option key={v} value={v} className="bg-[#0d1117]">{l}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25 pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Payment Date</label>
              <input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-blue-500/40 transition-colors" />
            </div>
            <div>
              <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Invoice # (optional)</label>
              <input value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} placeholder="INV-0001"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
            </div>
          </div>

          <div>
            <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Notes (optional)</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Add notes…"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors resize-none" />
          </div>

          {error && <p className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2 border border-red-500/20">{error}</p>}
        </div>

        <div className="flex gap-2 p-4 border-t border-white/8">
          <button onClick={onClose} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-sm font-semibold transition-all">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:bg-blue-500/40 text-white text-sm font-bold transition-all flex items-center justify-center gap-2">
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {saving ? 'Saving…' : 'Record Payment'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Vendor Profile Panel ──────────────────────────────────────────────────────

function VendorProfilePanel({ vendor, onClose, onRecordPayment }: {
  vendor: VendorSummary; onClose: () => void; onRecordPayment: () => void;
}) {
  const [tab, setTab] = useState<'overview' | 'invoices' | 'payments'>('overview');

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-start justify-between p-4 border-b border-blue-500/40 shrink-0">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Store className="w-3.5 h-3.5 text-blue-400" />
            </div>
            <p className="text-sm font-black text-white">{vendor.vendor_name}</p>
          </div>
          <p className="text-[10px] text-white/35">{vendor.total_invoices} invoice{vendor.total_invoices !== 1 ? 's' : ''} · {vendor.paid_invoices} paid</p>
        </div>
        <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all shrink-0">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex border-b border-blue-500/40 shrink-0">
        {(['overview', 'invoices', 'payments'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={cn('flex-1 py-2 text-[11px] font-semibold capitalize transition-all', tab === t ? 'text-white border-b-2 border-blue-400' : 'text-white/35 hover:text-white/60')}>
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-dark">
        {tab === 'overview' && (
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Total Revenue',    value: fmt$(vendor.total_revenue),    color: 'text-white/80' },
              { label: 'Amount Paid',      value: fmt$(vendor.amount_paid),      color: 'text-emerald-300' },
              { label: 'Outstanding',      value: fmt$(vendor.balance),          color: vendor.balance > 0 ? 'text-amber-300' : 'text-white/40' },
              { label: 'Avg / Delivery',   value: fmt$(vendor.avg_per_delivery), color: 'text-white/60' },
              { label: 'Total Deliveries', value: String(vendor.total_deliveries), color: 'text-white/80' },
              { label: 'Last Payment',     value: fmtDate(vendor.last_payment_date), color: 'text-white/50' },
            ].map(f => (
              <div key={f.label} className="bg-white/3 rounded-lg px-3 py-2">
                <p className="text-[9px] text-white/30 uppercase tracking-wider">{f.label}</p>
                <p className={cn('text-xs font-semibold mt-0.5 truncate', f.color)}>{f.value}</p>
              </div>
            ))}
          </div>
        )}

        {tab === 'invoices' && (
          <div className="space-y-2">
            {vendor.invoices.length === 0
              ? <p className="text-xs text-white/20 text-center py-8">No invoices found</p>
              : vendor.invoices.map(inv => (
                  <div key={inv.id} className="flex items-center justify-between py-2 border-b border-blue-500/25 last:border-0">
                    <div>
                      <p className="text-xs font-mono text-white/80">{inv.invoice_number || '—'}</p>
                      <p className="text-[10px] text-white/30">{fmtDate(inv.due_date)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <p className="text-xs font-bold text-white">{fmt$(inv.total)}</p>
                        {inv.balance_due > 0 && <p className="text-[10px] text-amber-400">{fmt$(inv.balance_due)} due</p>}
                      </div>
                      <PayStatusBadge status={inv.status} />
                    </div>
                  </div>
                ))
            }
          </div>
        )}

        {tab === 'payments' && (
          <div className="space-y-2">
            {vendor.payments.length === 0
              ? <p className="text-xs text-white/20 text-center py-8">No payment history</p>
              : vendor.payments.map(tx => (
                  <div key={tx.id} className="flex items-center justify-between py-2 border-b border-blue-500/25 last:border-0">
                    <div>
                      <p className="text-xs text-emerald-400 font-semibold">{fmt$(tx.amount)}</p>
                      <p className="text-[10px] text-white/30">{METHOD_LABELS[tx.payment_method ?? ''] ?? '—'} · {fmtDate(tx.payment_date)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {tx.stripe_id && <p className="text-[10px] text-white/20 font-mono">{tx.stripe_id.slice(0, 10)}…</p>}
                      <PayStatusBadge status={tx.status} />
                    </div>
                  </div>
                ))
            }
          </div>
        )}
      </div>

      <div className="p-3 border-t border-white/8 shrink-0 grid grid-cols-2 gap-2">
        <button className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-xs font-semibold transition-all">
          <Download className="w-3.5 h-3.5" />Statement
        </button>
        <button onClick={onRecordPayment}
          className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/25 text-xs font-semibold transition-all">
          <CreditCard className="w-3.5 h-3.5" />Record Payment
        </button>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function Payments() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [tab,             setTab]             = useState<MainTab>('vendors');
  const [vendors,         setVendors]         = useState<VendorSummary[]>([]);
  const [payroll,         setPayroll]         = useState<PayrollEntry[]>([]);
  const [reimbursements,  setReimbursements]  = useState<Reimbursement[]>([]);
  const [transactions,    setTransactions]    = useState<TxRow[]>([]);
  const [scheduled,       setScheduled]       = useState<ScheduledPayment[]>([]);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings | null>(null);
  const [loading,         setLoading]         = useState(true);

  const [selectedVendor,    setSelectedVendor]    = useState<VendorSummary | null>(null);
  const [stubDriver,        setStubDriver]        = useState<PayrollEntry | null>(null);
  const [showRecordPayment, setShowRecordPayment] = useState(false);

  const [search,         setSearch]         = useState('');
  const [txDirFilter,    setTxDirFilter]    = useState('all');
  const [txStatusFilter, setTxStatusFilter] = useState('all');
  const [txMethodFilter, setTxMethodFilter] = useState('all');

  // ── Load ──────────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    if (!tenantId) { setLoading(false); return; }
    setLoading(true);

    const [invoicesRes, payrollRes, reimbRes, txRes, schRes, settingsRes] = await Promise.all([
      supabase.from('invoices').select('id,invoice_number,entity_name,entity_type,total,amount_paid,balance_due,status,due_date,paid_at,issue_date').eq('tenant_id', tenantId).order('created_at', { ascending: false }),
      supabase.from('payroll_entries').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(100),
      supabase.from('reimbursements').select('*').eq('tenant_id', tenantId).order('submitted_at', { ascending: false }),
      supabase.from('payment_transactions').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(300),
      supabase.from('scheduled_payments').select('*').eq('tenant_id', tenantId).order('scheduled_date'),
      supabase.from('payroll_settings').select('*').eq('tenant_id', tenantId).maybeSingle(),
    ]);

    // ── Vendor summaries from invoices ────────────────────────────────────
    const txRows: TxRow[] = (txRes.data ?? []).map(r => ({
      id: r.id,
      direction: r.direction as 'incoming' | 'outgoing',
      category: r.category ?? '',
      entity_name: r.entity_name ?? '',
      entity_type: r.entity_type ?? '',
      invoice_number: r.invoice_number ?? null,
      amount: parseFloat(r.amount) || 0,
      payment_method: r.method ?? null,
      payment_date: r.payment_date ?? null,
      stripe_id: r.stripe_transfer_id ?? r.stripe_payment_intent_id ?? null,
      reference: r.reference_number ?? null,
      status: (r.status ?? 'pending') as PayStatus,
      notes: r.notes ?? null,
      created_at: r.created_at,
    }));

    const vendorInvoices = (invoicesRes.data ?? []).filter(inv => inv.entity_type === 'vendor' && inv.entity_name);
    const vendorMap = new Map<string, VendorSummary>();
    for (const inv of vendorInvoices) {
      const name = inv.entity_name as string;
      if (!vendorMap.has(name)) {
        vendorMap.set(name, {
          vendor_name: name,
          total_deliveries: 0,
          total_revenue: 0,
          amount_paid: 0,
          balance: 0,
          total_invoices: 0,
          paid_invoices: 0,
          avg_per_delivery: 0,
          last_payment_date: null,
          last_invoice_number: null,
          invoices: [],
          payments: [],
        });
      }
      const v = vendorMap.get(name)!;
      v.total_revenue  += parseFloat(String(inv.total)) || 0;
      v.amount_paid    += parseFloat(String(inv.amount_paid)) || 0;
      v.balance        += parseFloat(String(inv.balance_due)) || 0;
      v.total_invoices++;
      if (inv.status === 'paid') v.paid_invoices++;
      v.last_invoice_number = inv.invoice_number || null;
      v.invoices.push({
        id: inv.id,
        invoice_number: inv.invoice_number || '',
        total: parseFloat(String(inv.total)) || 0,
        amount_paid: parseFloat(String(inv.amount_paid)) || 0,
        balance_due: parseFloat(String(inv.balance_due)) || 0,
        status: inv.status,
        due_date: inv.due_date,
        paid_at: inv.paid_at,
        issue_date: inv.issue_date,
      });
    }
    for (const [name, v] of vendorMap) {
      v.payments = txRows.filter(t => t.entity_name === name && t.direction === 'incoming');
      v.last_payment_date = v.payments.find(p => p.status === 'completed')?.payment_date ?? null;
      v.total_deliveries = v.total_invoices;
      v.avg_per_delivery = v.total_deliveries > 0 ? v.total_revenue / v.total_deliveries : 0;
    }
    setVendors(Array.from(vendorMap.values()).sort((a, b) => b.balance - a.balance || b.total_revenue - a.total_revenue));

    // ── Payroll ───────────────────────────────────────────────────────────
    const entryIds = (payrollRes.data ?? []).map(e => e.id);
    const itemsMap = new Map<string, PayrollItem[]>();
    if (entryIds.length > 0) {
      const itemsRes = await supabase.from('payroll_delivery_items').select('*').eq('tenant_id', tenantId).in('entry_id', entryIds);
      for (const item of itemsRes.data ?? []) {
        if (!itemsMap.has(item.entry_id)) itemsMap.set(item.entry_id, []);
        itemsMap.get(item.entry_id)!.push({
          id: item.id,
          order_number: item.order_number,
          customer_name: item.customer_name,
          pickup_address: item.pickup_address,
          delivery_address: item.delivery_address,
          service_type: item.service_type,
          distance_miles: parseFloat(item.distance_miles) || 0,
          completed_at: item.completed_at,
          amount_earned: parseFloat(item.amount_earned) || 0,
          tip: parseFloat(item.tip) || 0,
        });
      }
    }

    const driverIds = [...new Set((payrollRes.data ?? []).map(e => e.driver_id).filter(Boolean))];
    const stripeMap = new Map<string, string>();
    if (driverIds.length > 0) {
      const stripeRes = await supabase.from('driver_stripe_accounts').select('driver_id,stripe_account_id').eq('tenant_id', tenantId).in('driver_id', driverIds);
      for (const row of stripeRes.data ?? []) {
        if (row.stripe_account_id) stripeMap.set(row.driver_id, row.stripe_account_id);
      }
    }

    // Build approved reimb totals by driver name
    const reimbData = (reimbRes.data ?? []);
    const approvedReimbByDriver = new Map<string, number>();
    for (const r of reimbData) {
      if (r.status === 'approved') {
        const k = r.driver_name ?? '';
        approvedReimbByDriver.set(k, (approvedReimbByDriver.get(k) ?? 0) + (parseFloat(r.amount) || 0));
      }
    }

    // Build vendors-worked per driver from invoice entity names (rough approach using delivery items order numbers)
    // Use delivery_orders assigned_driver_name to get vendors for driver
    const driverDeliveries = await supabase.from('delivery_orders')
      .select('assigned_driver_name,assigned_driver_id,customer_name')
      .eq('tenant_id', tenantId)
      .eq('status', 'completed')
      .not('assigned_driver_id', 'is', null);

    // Map driver_id -> set of customer names (as proxy for vendor names when no vendor link)
    const driverVendorMap = new Map<string, Set<string>>();
    for (const row of driverDeliveries.data ?? []) {
      if (!row.assigned_driver_id) continue;
      if (!driverVendorMap.has(row.assigned_driver_id)) driverVendorMap.set(row.assigned_driver_id, new Set());
      if (row.customer_name) driverVendorMap.get(row.assigned_driver_id)!.add(row.customer_name);
    }

    setPayroll((payrollRes.data ?? []).map(e => ({
      id: e.id,
      driver_id: e.driver_id ?? '',
      driver_name: e.driver_name ?? '',
      driver_email: e.driver_email ?? '',
      pay_period_label: e.pay_period_label ?? '',
      period_start: e.period_start ?? '',
      period_end: e.period_end ?? '',
      total_deliveries: e.total_deliveries ?? 0,
      total_miles: parseFloat(e.total_miles) || 0,
      delivery_earnings: parseFloat(e.delivery_earnings) || 0,
      tips: parseFloat(e.tips) || 0,
      bonuses: parseFloat(e.bonuses) || 0,
      adjustments: parseFloat(e.adjustments) || 0,
      gross_pay: parseFloat(e.gross_pay) || 0,
      payment_method: e.payment_method ?? 'manual',
      status: (e.status ?? 'draft') as PayStatus,
      paid_at: e.paid_at ?? null,
      payroll_number: e.payroll_number ?? null,
      stripe_account_id: stripeMap.get(e.driver_id ?? '') ?? null,
      notes: e.notes ?? null,
      items: itemsMap.get(e.id) ?? [],
      reimbursements: approvedReimbByDriver.get(e.driver_name ?? '') ?? 0,
      vendors_worked: [...(driverVendorMap.get(e.driver_id ?? '') ?? [])].slice(0, 3),
    })));

    setReimbursements(reimbData.map(r => ({
      id: r.id,
      driver_name: r.driver_name ?? '',
      category: r.category ?? 'other',
      amount: parseFloat(r.amount) || 0,
      submitted_at: r.submitted_at ?? r.created_at,
      status: (r.status ?? 'pending') as 'pending' | 'approved' | 'rejected',
      description: r.description ?? '',
      receipt_url: r.receipt_url ?? null,
      notes: r.notes ?? '',
    })));

    setTransactions(txRows);

    setScheduled((schRes.data ?? []).map(r => ({
      id: r.id,
      direction: r.direction as 'incoming' | 'outgoing',
      entity_name: r.entity_name ?? '',
      entity_type: r.entity_type ?? 'manual',
      amount: parseFloat(r.amount) || 0,
      payment_method: r.payment_method ?? null,
      scheduled_date: r.scheduled_date,
      status: (r.status ?? 'scheduled') as ScheduledPayment['status'],
      description: r.description ?? null,
    })));

    if (settingsRes.data) {
      setPayrollSettings({
        id: settingsRes.data.id,
        schedule: settingsRes.data.schedule ?? 'weekly',
        pay_day: settingsRes.data.pay_day ?? 'friday',
        auto_pay_enabled: settingsRes.data.auto_pay_enabled ?? false,
        payment_method: settingsRes.data.payment_method ?? 'manual',
        reminder_days_before: settingsRes.data.reminder_days_before ?? 2,
        next_payroll_date: settingsRes.data.next_payroll_date ?? null,
      });
    }

    setLoading(false);
  }, [tenantId]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── KPIs ──────────────────────────────────────────────────────────────────

  const payrollDue    = payroll.filter(d => !['completed','paid','processing'].includes(d.status))
    .reduce((s, d) => s + d.delivery_earnings + d.tips + d.bonuses + d.adjustments + d.reimbursements, 0);
  const payrollPaid   = payroll.filter(d => ['completed','paid'].includes(d.status)).reduce((s, d) => s + d.gross_pay, 0);
  const reimbDue      = reimbursements.filter(r => r.status === 'approved').reduce((s, r) => s + r.amount, 0);
  const totalExpenses = transactions.filter(t => t.direction === 'outgoing' && t.status === 'completed' && (t.payment_date ?? t.created_at.slice(0,10)) >= FIRST_MONTH).reduce((s, t) => s + t.amount, 0);
  const totalRevMonth = transactions.filter(t => t.direction === 'incoming' && t.status === 'completed' && (t.payment_date ?? t.created_at.slice(0,10)) >= FIRST_MONTH).reduce((s, t) => s + t.amount, 0);
  const outstandingBal= vendors.reduce((s, v) => s + v.balance, 0);
  const failedCount   = transactions.filter(t => t.status === 'failed').length;
  const netCashFlow   = totalRevMonth - totalExpenses;

  // ── Actions ───────────────────────────────────────────────────────────────

  async function approveReimb(id: string) {
    if (!tenantId) return;
    await supabase.from('reimbursements').update({ status: 'approved', updated_at: new Date().toISOString() }).eq('id', id).eq('tenant_id', tenantId);
    setReimbursements(prev => prev.map(r => r.id === id ? { ...r, status: 'approved' as const } : r));
  }

  async function rejectReimb(id: string) {
    if (!tenantId) return;
    await supabase.from('reimbursements').update({ status: 'rejected', updated_at: new Date().toISOString() }).eq('id', id).eq('tenant_id', tenantId);
    setReimbursements(prev => prev.map(r => r.id === id ? { ...r, status: 'rejected' as const } : r));
  }

  async function toggleScheduled(id: string) {
    if (!tenantId) return;
    const item = scheduled.find(s => s.id === id);
    if (!item) return;
    const next = item.status === 'paused' ? 'scheduled' : 'paused';
    await supabase.from('scheduled_payments').update({ status: next, updated_at: new Date().toISOString() }).eq('id', id).eq('tenant_id', tenantId);
    setScheduled(prev => prev.map(s => s.id === id ? { ...s, status: next } : s));
  }

  async function cancelScheduled(id: string) {
    if (!tenantId) return;
    await supabase.from('scheduled_payments').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', id).eq('tenant_id', tenantId);
    setScheduled(prev => prev.map(s => s.id === id ? { ...s, status: 'cancelled' as const } : s));
  }

  async function toggleAutoPayEnabled() {
    if (!tenantId || !payrollSettings) return;
    const next = !payrollSettings.auto_pay_enabled;
    await supabase.from('payroll_settings').update({ auto_pay_enabled: next, updated_at: new Date().toISOString() }).eq('id', payrollSettings.id).eq('tenant_id', tenantId);
    setPayrollSettings(prev => prev ? { ...prev, auto_pay_enabled: next } : prev);
  }

  async function savePayrollSettings(field: Partial<PayrollSettings>) {
    if (!tenantId || !payrollSettings) return;
    await supabase.from('payroll_settings').update({ ...field, updated_at: new Date().toISOString() }).eq('id', payrollSettings.id).eq('tenant_id', tenantId);
    setPayrollSettings(prev => prev ? { ...prev, ...field } : prev);
  }

  // ── Filtered transactions ─────────────────────────────────────────────────

  const filteredTxs = useMemo(() => transactions.filter(t => {
    const q = search.toLowerCase();
    return (txDirFilter === 'all' || t.direction === txDirFilter)
      && (txStatusFilter === 'all' || t.status === txStatusFilter)
      && (txMethodFilter === 'all' || t.payment_method === txMethodFilter)
      && (!q || t.entity_name.toLowerCase().includes(q)
             || (t.invoice_number ?? '').toLowerCase().includes(q)
             || (t.reference ?? '').toLowerCase().includes(q)
             || (t.stripe_id ?? '').toLowerCase().includes(q));
  }), [transactions, search, txDirFilter, txStatusFilter, txMethodFilter]);

  const pendingReimbCount   = reimbursements.filter(r => r.status === 'pending').length;
  const pendingPayrollCount = payroll.filter(d => ['draft','ready','pending'].includes(d.status)).length;

  const TABS: { id: MainTab; label: string; count?: number; accent?: string }[] = [
    { id: 'vendors',        label: 'Vendors',       count: vendors.filter(v => v.balance > 0).length,    accent: 'text-emerald-400' },
    { id: 'payroll',        label: 'Payroll',        count: pendingPayrollCount },
    { id: 'reimbursements', label: 'Reimbursements', count: pendingReimbCount,                             accent: 'text-amber-400' },
    { id: 'transactions',   label: 'Transactions',   count: transactions.length },
    { id: 'scheduled',      label: 'Scheduled',      count: scheduled.filter(s => s.status === 'scheduled').length },
    { id: 'automation',     label: 'Auto Pay' },
  ];

  const panelOpen = !!selectedVendor;

  if (!tenantId && !loading) {
    return (
      <div className="flex flex-col h-full overflow-hidden bg-[#070a0f] items-center justify-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
          <CreditCard className="w-7 h-7 text-blue-400" />
        </div>
        <p className="text-sm text-white/30">Sign in to access the Payment Center</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[#070a0f]">

      {/* Modals */}
      {stubDriver && tenantId && (
        <PayStubModal
          driver={stubDriver}
          tenantId={tenantId}
          onClose={() => setStubDriver(null)}
          onPayComplete={() => { setStubDriver(null); loadData(); }}
        />
      )}
      {showRecordPayment && tenantId && (
        <RecordPaymentModal
          tenantId={tenantId}
          onClose={() => setShowRecordPayment(false)}
          onSaved={() => { setShowRecordPayment(false); loadData(); }}
        />
      )}

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-6 pt-4 pb-0">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h1 className="text-xl font-black text-white tracking-tight">Payment Center</h1>
            <p className="text-xs text-white/30 mt-0.5">Track every dollar entering and leaving your business</p>
          </div>
          <div className="flex items-center gap-2">
            <RevenueSummaryCard transactions={transactions} onClick={() => { setTab('transactions'); setSelectedVendor(null); }} />
            <button onClick={() => setShowRecordPayment(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all shadow-[0_0_20px_rgba(59,130,246,0.01)] whitespace-nowrap">
              <Plus className="w-4 h-4" />Record Payment
            </button>
          </div>
        </div>

        {/* Mini KPI strip */}
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 mt-2 mb-3">
          <MiniKpi icon={Truck}         label="Payroll Due"    value={fmt$(payrollDue)}    accent="amber"   onClick={() => { setTab('payroll'); setSelectedVendor(null); }} />
          <MiniKpi icon={CheckCircle2}  label="Payroll Paid"  value={fmt$(payrollPaid)}   accent="emerald" />
          <MiniKpi icon={ReceiptText}   label="Reimb Due"     value={fmt$(reimbDue)}      accent="amber"   onClick={() => { setTab('reimbursements'); setSelectedVendor(null); }} />
          <MiniKpi icon={TrendingDown}  label="Expenses"      value={fmt$(totalExpenses)} accent="red"     />
          <MiniKpi icon={Store}         label="Vendor Bal."   value={fmt$(outstandingBal)} accent="violet"  onClick={() => { setTab('vendors'); setSelectedVendor(null); }} />
          <MiniKpi icon={Clock}         label="Pending"       value={fmt$(payrollDue)}    accent="amber"   onClick={() => { setTab('payroll'); setSelectedVendor(null); }} />
          <MiniKpi icon={TrendingUp}    label="Net Flow"      value={fmt$(netCashFlow)}   accent={netCashFlow >= 0 ? 'emerald' : 'red'} />
          <MiniKpi icon={AlertTriangle} label="Failed"        value={String(failedCount)} accent={failedCount > 0 ? 'red' : 'blue'} />
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-0.5 overflow-x-auto scrollbar-none border-b border-blue-500/40 pb-px">
          {TABS.map(t => (
            <button key={t.id} onClick={() => { setTab(t.id); setSelectedVendor(null); setSearch(''); }}
              className={cn('flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px',
                tab === t.id ? 'border-blue-400 text-white' : 'border-transparent text-white/35 hover:text-white/60')}>
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums',
                  tab === t.id ? 'bg-blue-500/20 text-blue-300' : 'bg-white/8 text-white/30',
                  t.accent && tab !== t.id && t.accent)}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex">

        {/* Main content */}
        <div className={cn('flex-1 min-w-0 flex flex-col overflow-hidden', panelOpen ? 'hidden xl:flex' : '')}>

          {/* ── Vendor Payments ─────────────────────────────────────────── */}
          {tab === 'vendors' && (
            <>
              <div className="flex items-center gap-3 px-5 py-2.5 border-b border-blue-500/40 shrink-0">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search vendors…"
                    className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-white/25 ml-auto">
                  <span>{vendors.length} vendor{vendors.length !== 1 ? 's' : ''}</span>
                  {vendors.filter(v => v.balance > 0).length > 0 && (
                    <>
                      <span className="text-white/10">·</span>
                      <span className="text-amber-400/60">{fmt$(outstandingBal)} outstanding</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto scrollbar-dark px-3 py-2 space-y-1.5">
                {loading
                  ? Array.from({length: 6}).map((_, i) => <div key={i} className="h-16 rounded-xl bg-white/3 animate-pulse" />)
                  : vendors.length === 0
                    ? (
                      <div className="flex flex-col items-center justify-center h-40 gap-3">
                        <Store className="w-8 h-8 text-white/10" />
                        <p className="text-sm text-white/20">No vendor invoices found</p>
                      </div>
                    )
                    : vendors.filter(v => !search || v.vendor_name.toLowerCase().includes(search.toLowerCase())).map(v => (
                        <div key={v.vendor_name}
                          className={cn('group flex items-center gap-4 px-4 py-3 rounded-xl border transition-all cursor-pointer',
                            selectedVendor?.vendor_name === v.vendor_name
                              ? 'bg-blue-500/8 border-blue-500/55 shadow-[0_0_0_1px_rgba(59,130,246,0.04)]'
                              : 'bg-white/[0.025] border-blue-500/40 hover:bg-blue-500/[0.04] hover:border-blue-500/55')}
                          onClick={() => setSelectedVendor(selectedVendor?.vendor_name === v.vendor_name ? null : v)}>

                          {/* Vendor avatar */}
                          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all',
                            selectedVendor?.vendor_name === v.vendor_name
                              ? 'bg-blue-500/20 border border-blue-500/35'
                              : 'bg-blue-500/10 border border-blue-500/18 group-hover:bg-blue-500/18')}>
                            <Store className="w-4 h-4 text-blue-400" />
                          </div>

                          {/* Name + meta */}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white leading-tight truncate">{v.vendor_name}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] text-white/35">{v.total_invoices} invoice{v.total_invoices !== 1 ? 's' : ''}</span>
                              <span className="text-white/15 text-[10px]">·</span>
                              <span className="text-[10px] text-white/30">Avg {fmt$(v.avg_per_delivery)}/inv</span>
                            </div>
                          </div>

                          {/* Financial metrics */}
                          <div className="hidden sm:flex items-center gap-5 shrink-0">
                            <div className="text-right">
                              <p className="text-[9px] text-white/25 uppercase tracking-wider">Revenue</p>
                              <p className="text-xs font-semibold text-white/65 tabular-nums">{fmt$(v.total_revenue)}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-[9px] text-white/25 uppercase tracking-wider">Paid</p>
                              <p className="text-xs font-semibold text-emerald-400 tabular-nums">{fmt$(v.amount_paid)}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-[9px] text-white/25 uppercase tracking-wider">Balance</p>
                              <p className={cn('text-base font-black tabular-nums', v.balance > 0 ? 'text-amber-400' : 'text-white/20')}>
                                {v.balance > 0 ? fmt$(v.balance) : '—'}
                              </p>
                            </div>
                          </div>

                          {/* Last payment */}
                          <div className="hidden lg:block text-right shrink-0 w-20">
                            <p className="text-[9px] text-white/25 uppercase tracking-wider">Last Paid</p>
                            <p className="text-[11px] text-white/40 mt-0.5">{fmtShort(v.last_payment_date)}</p>
                          </div>

                          {/* Status + chevron */}
                          <div className="flex items-center gap-2 shrink-0">
                            <PayStatusBadge status={v.balance > 0 ? 'pending' : 'paid'} />
                            <ChevronRight className={cn('w-3.5 h-3.5 transition-all',
                              selectedVendor?.vendor_name === v.vendor_name ? 'text-blue-400 rotate-90' : 'text-white/15 group-hover:text-white/40')} />
                          </div>
                        </div>
                      ))
                }
              </div>
            </>
          )}

          {/* ── Driver Payroll ───────────────────────────────────────────── */}
          {tab === 'payroll' && (
            <>
              <div className="flex items-center gap-3 px-5 py-2.5 border-b border-blue-500/40 shrink-0">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search drivers…"
                    className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-white/25 ml-auto">
                  <span>{pendingPayrollCount} pending</span>
                  <span className="text-white/10">·</span>
                  <span className="text-emerald-400/60">{fmt$(payrollDue)} due</span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto scrollbar-dark px-3 py-2 space-y-1.5">
                {loading
                  ? Array.from({length: 6}).map((_, i) => <div key={i} className="h-16 rounded-xl bg-white/3 animate-pulse" />)
                  : payroll.length === 0
                    ? (
                      <div className="flex flex-col items-center justify-center h-40 gap-3">
                        <Truck className="w-8 h-8 text-white/10" />
                        <p className="text-sm text-white/20">No payroll entries found</p>
                      </div>
                    )
                    : payroll
                        .filter(d => !search || d.driver_name.toLowerCase().includes(search.toLowerCase()))
                        .map(driver => {
                          const netPay = driver.delivery_earnings + driver.tips + driver.bonuses + driver.adjustments + driver.reimbursements;
                          const canPay = !['processing', 'paid', 'completed'].includes(driver.status);
                          const initials = driver.driver_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                          return (
                            <div key={driver.id}
                              className="group flex items-center gap-4 px-4 py-3 rounded-xl bg-white/[0.025] border border-blue-500/40 hover:bg-blue-500/[0.04] hover:border-blue-500/55 transition-all cursor-pointer"
                              onClick={() => setStubDriver(driver)}>

                              {/* Avatar */}
                              <div className="w-10 h-10 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center text-blue-400 text-xs font-black shrink-0 group-hover:bg-blue-500/18 transition-all">
                                {initials}
                              </div>

                              {/* Name + period */}
                              <div className="min-w-0 w-36 shrink-0">
                                <p className="text-sm font-semibold text-white leading-tight truncate">{driver.driver_name}</p>
                                <p className="text-[10px] text-white/35 mt-0.5 truncate">{driver.pay_period_label || fmtShort(driver.period_start)}</p>
                              </div>

                              {/* Deliveries + vendors chips */}
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <span className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] text-white/45 shrink-0 whitespace-nowrap">
                                  <Truck className="w-2.5 h-2.5" />
                                  {driver.total_deliveries} del.
                                </span>
                                {driver.vendors_worked.length > 0 && (
                                  <div className="hidden md:flex items-center gap-1 min-w-0 overflow-hidden">
                                    {driver.vendors_worked.slice(0, 2).map(v => (
                                      <span key={v} className="px-2 py-0.5 rounded-md bg-blue-500/8 border border-blue-500/15 text-[9px] text-blue-300/55 truncate max-w-[80px]">{v}</span>
                                    ))}
                                    {driver.vendors_worked.length > 2 && (
                                      <span className="text-[9px] text-white/20">+{driver.vendors_worked.length - 2}</span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Financial breakdown */}
                              <div className="hidden sm:flex items-center gap-5 shrink-0">
                                <div className="text-right">
                                  <p className="text-[9px] text-white/25 uppercase tracking-wider">Gross</p>
                                  <p className="text-xs font-semibold text-white/60 tabular-nums">{fmt$(driver.delivery_earnings)}</p>
                                </div>
                                {driver.tips > 0 && (
                                  <div className="hidden lg:block text-right">
                                    <p className="text-[9px] text-white/25 uppercase tracking-wider">Tips</p>
                                    <p className="text-xs font-semibold text-emerald-400/75 tabular-nums">{fmt$(driver.tips)}</p>
                                  </div>
                                )}
                                {driver.reimbursements > 0 && (
                                  <div className="hidden xl:block text-right">
                                    <p className="text-[9px] text-white/25 uppercase tracking-wider">Reimb</p>
                                    <p className="text-xs font-semibold text-amber-400/70 tabular-nums">{fmt$(driver.reimbursements)}</p>
                                  </div>
                                )}
                                <div className="text-right">
                                  <p className="text-[9px] text-white/25 uppercase tracking-wider">Net Pay</p>
                                  <p className="text-base font-black text-white tabular-nums">{fmt$(netPay)}</p>
                                </div>
                              </div>

                              {/* Status + action */}
                              <div className="flex items-center gap-2 shrink-0">
                                <PayStatusBadge status={driver.status} />
                                {canPay ? (
                                  <button onClick={e => { e.stopPropagation(); setStubDriver(driver); }}
                                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/25 text-[10px] font-bold transition-all whitespace-nowrap">
                                    <Zap className="w-2.5 h-2.5" />Pay
                                  </button>
                                ) : (
                                  <button onClick={e => { e.stopPropagation(); setStubDriver(driver); }}
                                    className="p-1.5 rounded-lg bg-white/4 border border-white/8 text-white/25 hover:bg-white/8 hover:text-white/50 transition-all">
                                    <Eye className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                }
              </div>
            </>
          )}

          {/* ── Reimbursements ──────────────────────────────────────────── */}
          {tab === 'reimbursements' && (
            <>
              <div className="flex items-center gap-3 px-5 py-2.5 border-b border-blue-500/40 shrink-0">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search reimbursements…"
                    className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
                </div>
                <span className="text-[10px] text-amber-400/60 ml-auto">{pendingReimbCount} pending approval</span>
              </div>

              <div className="grid grid-cols-[140px_90px_80px_80px_1fr_80px_90px] gap-2 px-5 py-1.5 border-b border-blue-500/40 shrink-0">
                {['Driver', 'Category', 'Amount', 'Date', 'Description', 'Status', 'Actions'].map(h => (
                  <div key={h} className={cn('text-[9px] text-white/20 uppercase tracking-wider font-semibold',
                    h === 'Driver' ? '' : h === 'Description' ? '' : h === 'Actions' ? 'text-right' : 'text-right')}>{h}</div>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto scrollbar-dark">
                {loading
                  ? Array.from({length: 6}).map((_, i) => <div key={i} className="h-9 mx-5 my-0.5 rounded-lg bg-white/3 animate-pulse" />)
                  : reimbursements.length === 0
                    ? (
                      <div className="flex flex-col items-center justify-center h-40 gap-3">
                        <ReceiptText className="w-8 h-8 text-white/10" />
                        <p className="text-sm text-white/20">No reimbursements found</p>
                      </div>
                    )
                    : reimbursements
                        .filter(r => !search || r.driver_name.toLowerCase().includes(search.toLowerCase()) || r.description.toLowerCase().includes(search.toLowerCase()))
                        .map(r => (
                          <div key={r.id} className="group grid grid-cols-[140px_90px_80px_80px_1fr_80px_90px] gap-2 items-center px-5 py-2 border-b border-blue-500/25 hover:bg-white/3 transition-all">
                            <div className="text-xs text-white/75 font-medium truncate">{r.driver_name}</div>
                            <div className="text-right">
                              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/8 text-white/45 font-medium">
                                {REIMB_CATEGORY_LABELS[r.category] ?? r.category}
                              </span>
                            </div>
                            <div className="text-[10px] font-bold text-white/80 text-right">{fmt$(r.amount)}</div>
                            <div className="text-[9px] text-white/30 text-right">{fmtShort(r.submitted_at)}</div>
                            <div className="text-[10px] text-white/40 truncate">{r.description}</div>
                            <div className="flex justify-end"><PayStatusBadge status={r.status} /></div>
                            <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              {r.status === 'pending' && (
                                <>
                                  <button onClick={() => approveReimb(r.id)} className="p-1 rounded-md bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 transition-all">
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button onClick={() => rejectReimb(r.id)} className="p-1 rounded-md bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-all">
                                    <X className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                              <button className="p-1 rounded-md bg-white/5 text-white/30 hover:bg-white/10 hover:text-white transition-all">
                                <Eye className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))
                }
              </div>
              {reimbDue > 0 && (
                <div className="mx-5 my-2 flex items-center gap-2 text-[10px] text-emerald-400/70 bg-emerald-500/6 rounded-lg px-3 py-2 border border-emerald-500/12 shrink-0">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  {reimbursements.filter(r => r.status === 'approved').length} approved · {fmt$(reimbDue)} will be included in the next payroll run.
                </div>
              )}
            </>
          )}

          {/* ── Transactions ──────────────────────────────────────────── */}
          {tab === 'transactions' && (
            <>
              <div className="flex items-center gap-2 px-5 py-2.5 border-b border-blue-500/40 shrink-0 flex-wrap">
                <div className="relative flex-1 min-w-36">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, invoice, Stripe ID…"
                    className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors" />
                </div>
                {[
                  { val: txDirFilter,    set: setTxDirFilter,    opts: [{v:'all',l:'All'},{v:'incoming',l:'In'},{v:'outgoing',l:'Out'}] },
                  { val: txStatusFilter, set: setTxStatusFilter, opts: [{v:'all',l:'Status'},{v:'completed',l:'Completed'},{v:'pending',l:'Pending'},{v:'processing',l:'Processing'},{v:'failed',l:'Failed'}] },
                  { val: txMethodFilter, set: setTxMethodFilter, opts: [{v:'all',l:'Method'},{v:'stripe',l:'Stripe'},{v:'ach',l:'ACH'},{v:'wire',l:'Wire'},{v:'credit_card',l:'Card'},{v:'check',l:'Check'},{v:'manual',l:'Manual'}] },
                ].map((f, i) => (
                  <div key={i} className="relative">
                    <select value={f.val} onChange={e => f.set(e.target.value)}
                      className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-[10px] text-white/55 outline-none focus:border-blue-500/40 appearance-none pr-5 transition-colors">
                      {f.opts.map(o => <option key={o.v} value={o.v} className="bg-[#0d1117]">{o.l}</option>)}
                    </select>
                    <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 w-2.5 h-2.5 text-white/25 pointer-events-none" />
                  </div>
                ))}
                <span className="text-[10px] text-white/20 ml-auto">{filteredTxs.length}</span>
              </div>

              <div className="grid grid-cols-[50px_1fr_90px_90px_80px_80px_90px_80px_24px] gap-2 px-5 py-1.5 border-b border-blue-500/40 shrink-0">
                {['Dir', 'Entity', 'Category', 'Amount', 'Method', 'Date', 'Reference', 'Status', ''].map(h => (
                  <div key={h} className={cn('text-[9px] text-white/20 uppercase tracking-wider font-semibold',
                    h === 'Entity' ? '' : h === 'Dir' ? '' : h === '' ? '' : 'text-right')}>{h}</div>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto scrollbar-dark">
                {loading
                  ? Array.from({length: 10}).map((_, i) => <div key={i} className="h-9 mx-5 my-0.5 rounded-lg bg-white/3 animate-pulse" />)
                  : filteredTxs.length === 0
                    ? (
                      <div className="flex flex-col items-center justify-center h-40 gap-2">
                        <Activity className="w-7 h-7 text-white/8" />
                        <p className="text-sm text-white/15">{transactions.length === 0 ? 'No transactions recorded yet' : 'No transactions match your filters'}</p>
                      </div>
                    )
                    : filteredTxs.map(tx => (
                        <div key={tx.id} className="group grid grid-cols-[50px_1fr_90px_90px_80px_80px_90px_80px_24px] gap-2 items-center px-5 py-2 border-b border-blue-500/25 hover:bg-white/3 transition-all">
                          <div>
                            <span className={cn('text-[10px] font-semibold flex items-center gap-0.5', tx.direction === 'incoming' ? 'text-emerald-400' : 'text-red-400')}>
                              {tx.direction === 'incoming' ? <ArrowDownLeft className="w-2.5 h-2.5" /> : <ArrowOut className="w-2.5 h-2.5" />}
                              {tx.direction === 'incoming' ? 'In' : 'Out'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white/75 truncate">{tx.entity_name || '—'}</p>
                            <p className="text-[9px] text-white/25 capitalize">{tx.entity_type}</p>
                          </div>
                          <div className="text-[9px] text-white/35 text-right capitalize">{(tx.category ?? '').replace(/_/g, ' ')}</div>
                          <div className={cn('text-[10px] font-bold text-right', tx.direction === 'incoming' ? 'text-emerald-400' : 'text-red-400')}>
                            {tx.direction === 'incoming' ? '+' : '−'}{fmt$(tx.amount)}
                          </div>
                          <div className="flex items-center justify-end gap-1 text-[9px] text-white/35">
                            <MethodIcon method={tx.payment_method} />
                            {tx.payment_method ? (METHOD_LABELS[tx.payment_method] ?? tx.payment_method).slice(0, 6) : '—'}
                          </div>
                          <div className="text-[9px] text-white/30 text-right">{fmtShort(tx.payment_date ?? tx.created_at)}</div>
                          <div className="text-[9px] font-mono text-white/20 text-right truncate">{tx.stripe_id ? tx.stripe_id.slice(0, 10) + '…' : (tx.reference?.slice(-8) ?? '—')}</div>
                          <div className="flex justify-end"><PayStatusBadge status={tx.status} /></div>
                          <div className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                            <button className="w-5 h-5 rounded-md bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
                              <Eye className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        </div>
                      ))
                }
              </div>
            </>
          )}

          {/* ── Scheduled ─────────────────────────────────────────────── */}
          {tab === 'scheduled' && (
            <div className="flex-1 overflow-y-auto scrollbar-dark px-5 py-3 space-y-2">
              <div className="flex items-center justify-between mb-1">
                <div>
                  <p className="text-sm font-bold text-white">Scheduled Payments</p>
                  <p className="text-[10px] text-white/30 mt-0.5">
                    {scheduled.filter(s => s.status === 'scheduled').length} upcoming · {fmt$(scheduled.filter(s => s.status === 'scheduled').reduce((sum, s) => sum + s.amount, 0))} total
                  </p>
                </div>
                <button onClick={() => setShowRecordPayment(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/15 border border-blue-500/25 text-blue-400 hover:bg-blue-500/25 text-[10px] font-semibold transition-all">
                  <Plus className="w-3 h-3" />Schedule
                </button>
              </div>
              {loading
                ? Array.from({length: 3}).map((_, i) => <div key={i} className="h-16 rounded-xl bg-white/3 animate-pulse" />)
                : scheduled.filter(s => s.status !== 'cancelled').length === 0
                  ? (
                    <div className="flex flex-col items-center justify-center h-40 gap-3">
                      <Clock className="w-8 h-8 text-white/10" />
                      <p className="text-sm text-white/20">No scheduled payments</p>
                    </div>
                  )
                  : scheduled.filter(s => s.status !== 'cancelled').map(s => (
                      <div key={s.id} className="bg-[#0d1117] border border-white/8 rounded-xl p-3 flex items-center gap-3 hover:border-white/15 transition-all">
                        <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                          s.direction === 'incoming' ? 'bg-emerald-500/15 border border-emerald-500/20' : 'bg-blue-500/15 border border-blue-500/20')}>
                          {s.direction === 'incoming'
                            ? <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                            : <ArrowOut className="w-4 h-4 text-blue-400" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-white truncate">{s.entity_name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            {s.description && <span className="text-[10px] text-white/35 truncate">{s.description}</span>}
                            <span className="text-[10px] text-white/30">{fmtDate(s.scheduled_date)}</span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={cn('text-sm font-black', s.direction === 'incoming' ? 'text-emerald-400' : 'text-white')}>{fmt$(s.amount)}</p>
                          <p className="text-[9px] text-white/25">{s.payment_method ? METHOD_LABELS[s.payment_method] : '—'}</p>
                        </div>
                        <PayStatusBadge status={s.status} />
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => toggleScheduled(s.id)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/30 hover:text-white transition-all">
                            {s.status === 'paused' ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                          </button>
                          <button onClick={() => cancelScheduled(s.id)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/15 text-white/30 hover:text-red-400 transition-all">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
              }
            </div>
          )}

          {/* ── Auto Pay ─────────────────────────────────────────────── */}
          {tab === 'automation' && (
            <div className="flex-1 overflow-y-auto scrollbar-dark px-5 py-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-white">Payroll Settings</p>
                  <p className="text-xs text-white/30 mt-0.5">Configure automatic payroll scheduling</p>
                </div>
              </div>

              {payrollSettings ? (
                <>
                  <div className={cn('bg-[#0d1117] border rounded-2xl p-4 transition-all', payrollSettings.auto_pay_enabled ? 'border-emerald-500/20' : 'border-white/8')}>
                    <div className="flex items-start gap-3">
                      <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                        payrollSettings.auto_pay_enabled ? 'bg-emerald-500/15 border border-emerald-500/20' : 'bg-white/5 border border-white/10')}>
                        <Zap className={cn('w-4 h-4', payrollSettings.auto_pay_enabled ? 'text-emerald-400' : 'text-white/25')} />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-white">Auto Pay</p>
                        <p className="text-xs text-white/35 mt-0.5">Automatically run payroll on schedule</p>
                        {payrollSettings.next_payroll_date && (
                          <p className="text-[11px] text-blue-400/70 mt-1">Next run: {fmtDate(payrollSettings.next_payroll_date)}</p>
                        )}
                      </div>
                      <button onClick={toggleAutoPayEnabled}
                        className={cn('w-10 h-6 rounded-full border transition-all relative shrink-0', payrollSettings.auto_pay_enabled ? 'bg-emerald-500 border-emerald-400' : 'bg-white/10 border-white/20')}>
                        <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', payrollSettings.auto_pay_enabled ? 'left-4' : 'left-0.5')} />
                      </button>
                    </div>
                  </div>

                  <div className="bg-[#0d1117] border border-white/8 rounded-2xl p-4 space-y-4">
                    <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider">Schedule</p>
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { label: 'Frequency', field: 'schedule' as const, opts: [['weekly','Weekly'],['biweekly','Bi-weekly'],['semimonthly','Semi-monthly'],['monthly','Monthly']] },
                        { label: 'Pay Day',   field: 'pay_day' as const,  opts: [['monday','Mon'],['tuesday','Tue'],['wednesday','Wed'],['thursday','Thu'],['friday','Fri']] },
                      ].map(({ label, field, opts }) => (
                        <div key={field}>
                          <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">{label}</label>
                          <div className="relative">
                            <select value={payrollSettings[field]} onChange={e => savePayrollSettings({ [field]: e.target.value })}
                              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 outline-none focus:border-blue-500/40 appearance-none pr-6 transition-colors">
                              {opts.map(([v, l]) => <option key={v} value={v} className="bg-[#0d1117]">{l}</option>)}
                            </select>
                            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25 pointer-events-none" />
                          </div>
                        </div>
                      ))}
                      <div>
                        <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Payment Method</label>
                        <div className="relative">
                          <select value={payrollSettings.payment_method} onChange={e => savePayrollSettings({ payment_method: e.target.value })}
                            className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 outline-none focus:border-blue-500/40 appearance-none pr-6 transition-colors">
                            {[['stripe','Stripe'],['ach','ACH'],['direct_deposit','Direct Deposit'],['manual','Manual']].map(([v,l]) => (
                              <option key={v} value={v} className="bg-[#0d1117]">{l}</option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25 pointer-events-none" />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] text-white/35 uppercase tracking-wider block mb-1">Reminder (days before)</label>
                        <input type="number" min={0} max={7} value={payrollSettings.reminder_days_before}
                          onChange={e => savePayrollSettings({ reminder_days_before: parseInt(e.target.value) || 0 })}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-blue-500/40 transition-colors" />
                      </div>
                    </div>
                  </div>

                  <div className="bg-blue-500/6 border border-blue-500/20 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                      <p className="text-[10px] text-blue-400 font-bold uppercase tracking-wider">How Auto Pay Works</p>
                    </div>
                    <div className="space-y-1.5 text-[10px] text-blue-300/50">
                      <p>· "Ready" payroll entries are processed automatically on the scheduled pay day</p>
                      <p>· Approved reimbursements are included in the next payroll run automatically</p>
                      <p>· Each driver receives a PDF pay stub by email when payment is processed</p>
                      <p>· All payments are recorded in Transactions with Stripe IDs</p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-40 gap-3">
                  <Repeat className="w-8 h-8 text-white/10" />
                  <p className="text-sm text-white/20">No payroll settings configured</p>
                  <p className="text-[10px] text-white/12 text-center max-w-48">Set up payroll settings through Driver Compensation</p>
                </div>
              )}
            </div>
          )}

        </div>

        {/* ── Vendor Detail Panel ───────────────────────────────────────────── */}
        {panelOpen && (
          <div className="w-72 xl:w-80 border-l border-white/8 shrink-0 flex flex-col overflow-hidden">
            {selectedVendor && (
              <VendorProfilePanel
                vendor={selectedVendor}
                onClose={() => setSelectedVendor(null)}
                onRecordPayment={() => { setSelectedVendor(null); setShowRecordPayment(true); }}
              />
            )}
          </div>
        )}

      </div>
    </div>
  );
}
