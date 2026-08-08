import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, CircleCheck as CheckCircle2, CircleAlert as AlertCircle, Search, Download, Eye, Plus, Printer, Mail, CreditCard, Store, Truck, X, Repeat, Check, Building2, Zap, Send, ArrowUpRight, Package, MoveHorizontal as MoreHorizontal, CreditCard as Edit, RefreshCw, Ban, Sparkles, Bell, CircleCheck as CheckCircle, TriangleAlert as AlertTriangle, ChevronRight, ChevronDown } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useRegionalSettings, type RegionalSettings } from '../lib/regionalSettings';
import { useAuth } from '../lib/auth';
import {
  recordPayment, getActivityTimeline, buildDemoActivity,
  type ActivityEvent,
} from '../lib/invoicePaymentService';
import PrintPortal from '../components/PrintPortal';
import { downloadElementAsPDF, pdfFilename, pdfDate } from '../lib/pdfDownload';

// ── Types ─────────────────────────────────────────────────────────────────────

type InvoiceType = 'customer' | 'driver_payroll' | 'vendor' | 'expense' | 'credit_memo' | 'estimate';
type InvoiceStatus = 'draft' | 'pending' | 'outstanding' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled' | 'refunded';
type MainTab = 'all' | 'ready' | 'outstanding' | 'paid' | 'drafts' | 'estimates' | 'recurring' | 'automation';

interface LineItem { id: string; description: string; quantity: number; unit_price: number; total: number; }
interface PaymentRecord { id: string; amount: number; payment_date: string; payment_method: string; reference_number?: string; }

interface Invoice {
  id: string; invoice_number: string; reference_number?: string;
  inv_type: InvoiceType; status: InvoiceStatus;
  entity_name: string; entity_email?: string; entity_type: string;
  service_date?: string; issue_date: string; due_date?: string;
  paid_date?: string; subtotal: number; tax_amount: number;
  discount_amount: number; total: number; amount_paid: number;
  balance_due: number; payment_terms?: string; notes?: string;
  line_items: LineItem[]; payments?: PaymentRecord[];
}

interface ReadyGroup {
  vendor_company: string;
  delivery_count: number;
  total_amount: number;
  date_range: string;
  deliveries: ReadyDelivery[];
}

interface ReadyDelivery {
  id: string; order_number: string; shipment_number?: string;
  customer_name: string; delivery_address: string;
  created_at: string; revenue: number;
}

interface RecurringInvoice {
  id: string; name: string; entity_name: string; entity_type: string;
  frequency: string; next_run_date: string; last_run_date?: string;
  total: number; auto_action: string; status: 'active' | 'paused' | 'cancelled';
}

interface AutomationRule {
  id: string; name: string; trigger_event: string; action: string;
  group_by: string; send_immediately: boolean; send_schedule?: string;
  reminder_enabled: boolean; reminder_days_before: number;
  reminder_on_due_date: boolean; reminder_after_due_date: boolean;
  reminder_interval_days: number; payment_terms: string;
  default_tax_rate: number; is_active: boolean;
  // Enhanced fields
  apply_to: 'all_vendors' | 'specific_vendor' | 'vendor_group';
  vendor_names: string[];
  schedule_time: string;
  schedule_day_of_week: number;
  schedule_day_of_month: number;
  auto_discount_enabled: boolean;
  auto_discount_type: 'percentage' | 'fixed';
  auto_discount_value: number;
  late_fee_enabled: boolean;
  late_fee_grace_days: number;
  late_fee_type: 'percentage' | 'fixed';
  late_fee_value: number;
  rule_status: 'active' | 'paused' | 'disabled';
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function ago(n: number) { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
function future(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
const Y = new Date().getFullYear();

// Module-level formatting functions that use the regional settings context.
// These are updated by the RegionalSettingsProvider via setModuleRegionalSettings.
let _regional: RegionalSettings | null = null;
export function setModuleRegionalSettings(s: RegionalSettings) { _regional = s; }

const fmt$ = (n: number) => {
  if (_regional) {
    try {
      return new Intl.NumberFormat(_regional.locale, {
        style: 'currency', currency: _regional.currency,
        minimumFractionDigits: _regional.currencyDecimals,
        maximumFractionDigits: _regional.currencyDecimals,
      }).format(n || 0);
    } catch { /* fall through */ }
  }
  return `${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const fmtDate = (s?: string) => {
  if (!s) return '—';
  const d = new Date(s + 'T12:00:00');
  if (isNaN(d.getTime())) return '—';
  if (_regional) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = String(d.getFullYear());
    const f = _regional.dateFormat;
    if (f === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
    if (f === 'DD/MM/YYYY') return `${dd}/${mm}/${yyyy}`;
    return `${mm}/${dd}/${yyyy}`;
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
const fmtShort = (s?: string) => {
  if (!s) return '—';
  const d = new Date(s + 'T12:00:00');
  if (isNaN(d.getTime())) return '—';
  if (_regional) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = String(d.getFullYear());
    const f = _regional.dateFormat;
    if (f === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
    if (f === 'DD/MM/YYYY') return `${dd}/${mm}/${yyyy}`;
    return `${mm}/${dd}/${yyyy}`;
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function statusMeta(s: InvoiceStatus) {
  const m: Record<string, { bg: string; text: string; dot: string; label: string }> = {
    draft:          { bg: 'bg-[#1e2836]/80',         text: 'text-slate-400',   dot: 'bg-slate-500',   label: 'Draft'         },
    pending:        { bg: 'bg-amber-500/10',          text: 'text-amber-400',   dot: 'bg-amber-400',   label: 'Pending'       },
    outstanding:    { bg: 'bg-blue-500/10',           text: 'text-blue-400',    dot: 'bg-blue-400',    label: 'Outstanding'   },
    partially_paid: { bg: 'bg-violet-500/10',         text: 'text-violet-400',  dot: 'bg-violet-400',  label: 'Partial'       },
    paid:           { bg: 'bg-emerald-500/10',        text: 'text-emerald-400', dot: 'bg-emerald-400', label: 'Paid'          },
    overdue:        { bg: 'bg-red-500/10',            text: 'text-red-400',     dot: 'bg-red-400',     label: 'Overdue'       },
    cancelled:      { bg: 'bg-[#1e2836]/50',          text: 'text-slate-500',   dot: 'bg-slate-600',   label: 'Cancelled'     },
    refunded:       { bg: 'bg-cyan-500/10',           text: 'text-cyan-400',    dot: 'bg-cyan-400',    label: 'Refunded'      },
  };
  return m[s] ?? m.pending;
}

function typeLabel(t: InvoiceType) {
  const m: Record<string, string> = {
    customer: 'Customer', driver_payroll: 'Payroll', vendor: 'Vendor',
    expense: 'Expense', credit_memo: 'Credit Memo', estimate: 'Estimate',
  };
  return m[t] ?? t;
}
function freqLabel(f: string) {
  const m: Record<string, string> = {
    daily: 'Daily', weekly: 'Weekly', biweekly: 'Bi-Weekly',
    monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly',
  };
  return m[f] ?? f;
}

// ── Demo data ─────────────────────────────────────────────────────────────────

function buildDemoInvoices(): Invoice[] {
  return [
    { id: 'i1', invoice_number: `INV-${Y}-001`, inv_type: 'customer', status: 'paid', entity_name: 'City Medical Center', entity_email: 'billing@citymed.com', entity_type: 'customer', issue_date: ago(30), due_date: ago(16), paid_date: ago(18), service_date: ago(31), subtotal: 1150, tax_amount: 103.50, discount_amount: 0, total: 1253.50, amount_paid: 1253.50, balance_due: 0, payment_terms: 'net_30', notes: 'Monthly medical courier service', line_items: [{ id: 'l1a', description: 'Medical Delivery × 18', quantity: 18, unit_price: 45, total: 810 }, { id: 'l1b', description: 'Priority Handling', quantity: 8, unit_price: 20, total: 160 }, { id: 'l1c', description: 'After-Hours Surcharge', quantity: 6, unit_price: 30, total: 180 }], payments: [{ id: 'p1', amount: 1253.50, payment_date: ago(18), payment_method: 'ach', reference_number: 'ACH-4421' }] },
    { id: 'i2', invoice_number: `INV-${Y}-002`, inv_type: 'customer', status: 'outstanding', entity_name: 'Riverside Hotel', entity_email: 'ops@riverside.com', entity_type: 'customer', issue_date: ago(14), due_date: future(16), service_date: ago(15), subtotal: 640, tax_amount: 57.60, discount_amount: 32, total: 665.60, amount_paid: 0, balance_due: 665.60, payment_terms: 'net_30', notes: 'Airport transfer & luggage services', line_items: [{ id: 'l2a', description: 'Airport Transfer × 4', quantity: 4, unit_price: 75, total: 300 }, { id: 'l2b', description: 'Luggage Handling × 8', quantity: 8, unit_price: 35, total: 280 }, { id: 'l2c', description: 'Loyalty Discount', quantity: 1, unit_price: -32, total: -32 }], payments: [] },
    { id: 'i3', invoice_number: `INV-${Y}-003`, inv_type: 'customer', status: 'overdue', entity_name: 'TechCorp Inc', entity_email: 'ap@techcorp.com', entity_type: 'customer', issue_date: ago(45), due_date: ago(15), subtotal: 380, tax_amount: 34.20, discount_amount: 0, total: 414.20, amount_paid: 0, balance_due: 414.20, payment_terms: 'net_30', notes: 'Office supply deliveries Q2', line_items: [{ id: 'l3a', description: 'Standard Delivery × 4', quantity: 4, unit_price: 65, total: 260 }, { id: 'l3b', description: 'Signature Required', quantity: 4, unit_price: 30, total: 120 }], payments: [] },
    { id: 'i4', invoice_number: `INV-${Y}-004`, inv_type: 'customer', status: 'partially_paid', entity_name: 'Metro Logistics', entity_email: 'billing@metro.com', entity_type: 'customer', issue_date: ago(10), due_date: future(20), service_date: ago(11), subtotal: 3400, tax_amount: 306, discount_amount: 170, total: 3536, amount_paid: 1500, balance_due: 2036, payment_terms: 'net_30', notes: 'Monthly freight contract', line_items: [{ id: 'l4a', description: 'Freight Delivery × 40', quantity: 40, unit_price: 55, total: 2200 }, { id: 'l4b', description: 'Warehouse Handling', quantity: 20, unit_price: 30, total: 600 }, { id: 'l4c', description: 'Fuel Surcharge', quantity: 1, unit_price: 600, total: 600 }, { id: 'l4d', description: 'Volume Discount', quantity: 1, unit_price: -170, total: -170 }], payments: [{ id: 'p4', amount: 1500, payment_date: ago(3), payment_method: 'bank_transfer' }] },
    { id: 'i5', invoice_number: `PAY-${Y}-001`, inv_type: 'driver_payroll', status: 'paid', entity_name: 'Marcus Williams', entity_email: 'm.williams@drv.com', entity_type: 'driver', issue_date: ago(14), due_date: ago(7), paid_date: ago(7), service_date: ago(14), subtotal: 1840, tax_amount: 0, discount_amount: 0, total: 1840, amount_paid: 1840, balance_due: 0, reference_number: `PP-${Y}-014`, payment_terms: 'immediate', notes: 'Pay period 2 weeks', line_items: [{ id: 'l5a', description: 'Deliveries × 42 @ $28', quantity: 42, unit_price: 28, total: 1176 }, { id: 'l5b', description: 'Tips', quantity: 1, unit_price: 380, total: 380 }, { id: 'l5c', description: 'Performance Bonus', quantity: 1, unit_price: 150, total: 150 }, { id: 'l5d', description: 'Fuel Reimbursement', quantity: 1, unit_price: 134, total: 134 }], payments: [{ id: 'p5', amount: 1840, payment_date: ago(7), payment_method: 'direct_deposit', reference_number: 'DD-1044' }] },
    { id: 'i6', invoice_number: `PAY-${Y}-002`, inv_type: 'driver_payroll', status: 'outstanding', entity_name: 'James Chen', entity_email: 'j.chen@drv.com', entity_type: 'driver', issue_date: ago(3), due_date: future(0), service_date: ago(3), subtotal: 2100, tax_amount: 0, discount_amount: 0, total: 2100, amount_paid: 0, balance_due: 2100, reference_number: `PP-${Y}-015`, payment_terms: 'immediate', notes: 'Pay period 2 weeks', line_items: [{ id: 'l6a', description: 'Deliveries × 48 @ $30', quantity: 48, unit_price: 30, total: 1440 }, { id: 'l6b', description: 'Tips', quantity: 1, unit_price: 460, total: 460 }, { id: 'l6c', description: 'Mileage', quantity: 1, unit_price: 200, total: 200 }], payments: [] },
    { id: 'i7', invoice_number: `VEN-${Y}-001`, inv_type: 'vendor', status: 'outstanding', entity_name: 'Fleet Maintenance LLC', entity_email: 'billing@fleetmaint.com', entity_type: 'vendor', issue_date: ago(7), due_date: future(23), subtotal: 890, tax_amount: 80.10, discount_amount: 0, total: 970.10, amount_paid: 0, balance_due: 970.10, payment_terms: 'net_30', notes: 'Vehicle inspections & oil change', line_items: [{ id: 'l7a', description: 'Oil Change × 3 vehicles', quantity: 3, unit_price: 120, total: 360 }, { id: 'l7b', description: 'Tire Rotation × 3 vehicles', quantity: 3, unit_price: 65, total: 195 }, { id: 'l7c', description: 'Brake Inspection × 3 vehicles', quantity: 3, unit_price: 45, total: 135 }, { id: 'l7d', description: 'DOT Compliance Inspection', quantity: 2, unit_price: 100, total: 200 }], payments: [] },
    { id: 'i8', invoice_number: `EST-${Y}-001`, inv_type: 'estimate', status: 'draft', entity_name: 'Global Freight Partners', entity_email: 'quotes@globalfreight.com', entity_type: 'customer', issue_date: ago(2), due_date: future(30), subtotal: 4800, tax_amount: 432, discount_amount: 240, total: 4992, amount_paid: 0, balance_due: 4992, payment_terms: 'net_30', notes: 'Quote for Q3 freight contract', line_items: [{ id: 'l8a', description: 'Freight Delivery × 60/mo', quantity: 60, unit_price: 55, total: 3300 }, { id: 'l8b', description: 'Warehousing', quantity: 15, unit_price: 60, total: 900 }, { id: 'l8c', description: 'Fuel Surcharge 8%', quantity: 1, unit_price: 600, total: 600 }, { id: 'l8d', description: 'Volume Discount 5%', quantity: 1, unit_price: -240, total: -240 }], payments: [] },
    { id: 'i9', invoice_number: `INV-${Y}-005`, inv_type: 'customer', status: 'draft', entity_name: 'Anna Kim', entity_email: 'anna.kim@email.com', entity_type: 'customer', issue_date: ago(1), subtotal: 220, tax_amount: 19.80, discount_amount: 0, total: 239.80, amount_paid: 0, balance_due: 239.80, payment_terms: 'net_15', notes: '', line_items: [{ id: 'l9a', description: 'Same-Day Delivery × 2', quantity: 2, unit_price: 95, total: 190 }, { id: 'l9b', description: 'Evening Surcharge', quantity: 1, unit_price: 30, total: 30 }], payments: [] },
  ];
}

function buildDemoReadyGroups(): ReadyGroup[] {
  return [
    { vendor_company: 'City Medical Center', delivery_count: 14, total_amount: 1067.50, date_range: `${fmtShort(ago(7))} – ${fmtShort(ago(1))}`, deliveries: Array.from({ length: 14 }, (_, i) => ({ id: `d${i}`, order_number: `ORD-${1000 + i}`, customer_name: 'Patient Delivery', delivery_address: '123 Medical Dr', created_at: ago(i % 7), revenue: 76.25 })) },
    { vendor_company: 'Metro Logistics Corp', delivery_count: 8, total_amount: 620.00, date_range: `${fmtShort(ago(5))} – ${fmtShort(ago(1))}`, deliveries: Array.from({ length: 8 }, (_, i) => ({ id: `e${i}`, order_number: `ORD-${2000 + i}`, customer_name: 'Freight Client', delivery_address: '456 Commerce Blvd', created_at: ago(i % 5), revenue: 77.50 })) },
    { vendor_company: 'Riverside Hotel', delivery_count: 5, total_amount: 375.00, date_range: `${fmtShort(ago(3))} – ${fmtShort(ago(1))}`, deliveries: Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, order_number: `ORD-${3000 + i}`, customer_name: 'Hotel Guest', delivery_address: '789 Riverside Dr', created_at: ago(i % 3), revenue: 75.00 })) },
    { vendor_company: 'TechCorp Inc', delivery_count: 3, total_amount: 195.00, date_range: `${fmtShort(ago(2))} – ${fmtShort(ago(1))}`, deliveries: Array.from({ length: 3 }, (_, i) => ({ id: `g${i}`, order_number: `ORD-${4000 + i}`, customer_name: 'Tech Office', delivery_address: '321 Tech Ave', created_at: ago(i % 2), revenue: 65.00 })) },
  ];
}

function buildDemoRecurring(): RecurringInvoice[] {
  return [
    { id: 'r1', name: 'City Medical Center — Monthly', entity_name: 'City Medical Center', entity_type: 'customer', frequency: 'monthly', next_run_date: future(16), last_run_date: ago(14), total: 1253.50, auto_action: 'generate_email', status: 'active' },
    { id: 'r2', name: 'Marcus Williams — Bi-Weekly Payroll', entity_name: 'Marcus Williams', entity_type: 'driver', frequency: 'biweekly', next_run_date: future(7), last_run_date: ago(7), total: 1840, auto_action: 'generate', status: 'active' },
    { id: 'r3', name: 'Fleet Maintenance — Monthly', entity_name: 'Fleet Maintenance LLC', entity_type: 'vendor', frequency: 'monthly', next_run_date: future(10), last_run_date: ago(20), total: 970.10, auto_action: 'generate_email', status: 'active' },
    { id: 'r4', name: 'Riverside Hotel — Retainer', entity_name: 'Riverside Hotel', entity_type: 'customer', frequency: 'monthly', next_run_date: future(21), last_run_date: ago(9), total: 500, auto_action: 'generate_email_charge', status: 'active' },
    { id: 'r5', name: 'DataPlan Mobile — Monthly', entity_name: 'DataPlan Mobile', entity_type: 'vendor', frequency: 'monthly', next_run_date: future(25), last_run_date: ago(5), total: 320, auto_action: 'generate', status: 'paused' },
  ];
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, sub, accent = 'blue', onClick }: {
  icon: React.ElementType; label: string; value: string; sub?: string;
  accent?: 'blue' | 'emerald' | 'amber' | 'red' | 'violet'; onClick?: () => void;
}) {
  const colors = {
    blue:    { bg: 'bg-blue-500/15',    border: 'border-blue-500/30',    icon: 'text-blue-400',    val: 'text-blue-300'    },
    emerald: { bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', icon: 'text-emerald-400', val: 'text-emerald-300' },
    amber:   { bg: 'bg-amber-500/10',   border: 'border-amber-500/20',   icon: 'text-amber-400',   val: 'text-amber-300'   },
    red:     { bg: 'bg-red-500/10',     border: 'border-red-500/20',     icon: 'text-red-400',     val: 'text-red-300'     },
    violet:  { bg: 'bg-violet-500/10',  border: 'border-violet-500/20',  icon: 'text-violet-400',  val: 'text-violet-300'  },
  };
  const c = colors[accent];
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex flex-col gap-2 p-4 rounded-xl border text-left transition-all',
        c.bg, c.border,
        onClick ? 'hover:brightness-110 cursor-pointer' : 'cursor-default',
      )}
    >
      <div className="flex items-center justify-between">
        <Icon className={cn('w-4 h-4', c.icon)} />
        {onClick && <ArrowUpRight className={cn('w-3 h-3 opacity-40', c.icon)} />}
      </div>
      <div>
        <p className={cn('text-xl font-black leading-none', c.val)}>{value}</p>
        <p className="text-xs text-white/40 mt-0.5 font-medium">{label}</p>
        {sub && <p className="text-[10px] text-white/25 mt-0.5">{sub}</p>}
      </div>
    </button>
  );
}

// ── Status Badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: InvoiceStatus }) {
  const m = statusMeta(status);
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full font-semibold', m.bg, m.text)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', m.dot)} />
      {m.label}
    </span>
  );
}

// ── Invoice Print Page ────────────────────────────────────────────────────────

function InvoicePrintPage({ inv }: { inv: Invoice }) {
  return (
    <div className="print-page bg-white mx-auto shadow-md" style={{ width: '816px', minHeight: '1056px', padding: '72px 80px', position: 'relative' }}>
      <div className="flex items-start justify-between pb-6 border-b-2 border-[#1a3a5c] mb-6">
        <div>
          <p className="text-[18px] font-black text-[#1a3a5c]">Cargolio</p>
          <p className="text-[10px] text-gray-400 mt-2">billing@cargolio.com</p>
        </div>
        <div className="text-right">
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Invoice</p>
          <p className="text-[20px] font-black text-gray-900 mt-0.5">{inv.invoice_number}</p>
          <div className="mt-2 inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
            style={{ background: inv.status === 'paid' ? '#d1fae5' : '#fee2e2', color: inv.status === 'paid' ? '#065f46' : '#991b1b' }}>
            {inv.status}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-8 mb-6">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-2">From</p>
          <p className="text-[12px] font-bold text-gray-900">Cargolio</p>
          <p className="text-[10px] text-gray-500">Delivery Management Platform</p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-2">{inv.entity_type === 'driver' ? 'Driver' : inv.entity_type === 'vendor' ? 'Vendor' : 'Bill To'}</p>
          <p className="text-[12px] font-bold text-gray-900">{inv.entity_name}</p>
          {inv.entity_email && <p className="text-[10px] text-gray-500">{inv.entity_email}</p>}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4 mb-6 p-4 bg-gray-50 rounded-lg border border-gray-100">
        {[{ label: 'Issue Date', value: fmtDate(inv.issue_date) }, { label: 'Due Date', value: fmtDate(inv.due_date) }, { label: 'Terms', value: (inv.payment_terms ?? 'NET_30').replace('_', ' ').toUpperCase() }].map(f => (
          <div key={f.label}><p className="text-[9px] text-gray-400 uppercase tracking-widest">{f.label}</p><p className="text-[11px] font-semibold text-gray-800 mt-0.5">{f.value}</p></div>
        ))}
      </div>
      <table className="w-full text-[11px] mb-6">
        <thead><tr className="bg-[#1a3a5c] text-white"><th className="px-4 py-2 text-left font-semibold">Description</th><th className="px-4 py-2 text-right font-semibold">Qty</th><th className="px-4 py-2 text-right font-semibold">Rate</th><th className="px-4 py-2 text-right font-semibold">Total</th></tr></thead>
        <tbody>{inv.line_items.map((li, i) => (<tr key={li.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}><td className="px-4 py-2.5 text-gray-700">{li.description}</td><td className="px-4 py-2.5 text-right text-gray-600">{li.quantity}</td><td className="px-4 py-2.5 text-right text-gray-600">{fmt$(li.unit_price)}</td><td className="px-4 py-2.5 text-right font-semibold text-gray-900">{fmt$(li.total)}</td></tr>))}</tbody>
      </table>
      <div className="flex justify-end mb-6">
        <div className="w-56 space-y-1.5 text-[11px]">
          <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{fmt$(inv.subtotal)}</span></div>
          {inv.discount_amount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>-{fmt$(inv.discount_amount)}</span></div>}
          {inv.tax_amount > 0 && <div className="flex justify-between text-gray-600"><span>Tax</span><span>{fmt$(inv.tax_amount)}</span></div>}
          <div className="flex justify-between font-bold text-gray-900 border-t border-gray-300 pt-1.5 text-[13px]"><span>Total</span><span>{fmt$(inv.total)}</span></div>
          {inv.amount_paid > 0 && <div className="flex justify-between text-emerald-700"><span>Paid</span><span>-{fmt$(inv.amount_paid)}</span></div>}
          {inv.balance_due > 0 && <div className="flex justify-between font-black text-red-700 border-t border-gray-300 pt-1.5 text-[14px]"><span>Balance Due</span><span>{fmt$(inv.balance_due)}</span></div>}
        </div>
      </div>
      {inv.notes && <div className="border-t border-gray-200 pt-4 text-[10px] text-gray-500"><p className="font-semibold text-gray-700 mb-1">Notes</p><p>{inv.notes}</p></div>}
    </div>
  );
}

// ── Invoice Row ───────────────────────────────────────────────────────────────

function InvoiceRow({ inv, onSelect, onEdit, onPay, onPrint, onDownload, onSend, selected }: {
  inv: Invoice; onSelect: () => void; onEdit: () => void;
  onPay: () => void; onPrint: () => void; onDownload: () => void;
  onSend: () => void; selected: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isOverdue = inv.status === 'overdue';
  return (
    <div
      className={cn(
        'group flex items-center gap-3 px-4 py-3 border-b border-white/5 hover:bg-white/3 transition-all cursor-pointer',
        selected && 'bg-blue-500/8 border-l-2 border-l-blue-400',
        isOverdue && 'border-l-2 border-l-red-500/60',
      )}
      onClick={onSelect}
    >
      {/* Invoice number + type */}
      <div className="w-36 shrink-0">
        <p className="text-xs font-bold text-white/90 font-mono tracking-wide">{inv.invoice_number}</p>
        <p className="text-[10px] text-white/35 mt-0.5">{typeLabel(inv.inv_type)}</p>
      </div>

      {/* Entity */}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold text-white/80 truncate">{inv.entity_name}</p>
        {inv.entity_email && <p className="text-[10px] text-white/30 truncate">{inv.entity_email}</p>}
      </div>

      {/* Status */}
      <div className="w-28 shrink-0 hidden sm:block">
        <StatusBadge status={inv.status} />
      </div>

      {/* Dates */}
      <div className="w-24 shrink-0 hidden lg:block">
        <p className="text-[10px] text-white/50">{fmtShort(inv.issue_date)}</p>
        {inv.due_date && <p className={cn('text-[10px]', isOverdue ? 'text-red-400 font-semibold' : 'text-white/30')}>Due {fmtShort(inv.due_date)}</p>}
      </div>

      {/* Amount */}
      <div className="w-28 shrink-0 text-right">
        <p className="text-sm font-bold text-white/90">{fmt$(inv.total)}</p>
        {inv.balance_due > 0 && inv.balance_due < inv.total && (
          <p className="text-[10px] text-amber-400">Bal {fmt$(inv.balance_due)}</p>
        )}
      </div>

      {/* Actions */}
      <div className="w-8 shrink-0 flex justify-end relative">
        <button
          onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all opacity-0 group-hover:opacity-100"
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={e => { e.stopPropagation(); setMenuOpen(false); }} />
            <div className="absolute right-0 top-8 z-20 w-44 bg-[#0d1117] border border-white/10 rounded-xl shadow-xl overflow-hidden">
              {[
                { icon: Edit, label: 'Edit Invoice', fn: onEdit },
                { icon: Eye, label: 'View / Print', fn: onPrint },
                { icon: Download, label: 'Download PDF', fn: onDownload },
                { icon: Send, label: 'Send Email', fn: onSend },
                { icon: CreditCard, label: 'Record Payment', fn: onPay },
              ].map(a => (
                <button key={a.label} onClick={e => { e.stopPropagation(); setMenuOpen(false); a.fn(); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-white/60 hover:bg-white/5 hover:text-white transition-all text-left">
                  <a.icon className="w-3.5 h-3.5" />{a.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Detail Panel ──────────────────────────────────────────────────────────────

function InvoiceDetailPanel({ inv, onClose, onPay, onEdit, demoMode, tenantId }: {
  inv: Invoice; onClose: () => void;
  onPay: (inv: Invoice) => void; onEdit: (id: string) => void;
  demoMode?: boolean; tenantId?: string | null;
}) {
  const [tab, setTab] = useState<'overview' | 'activity'>('overview');
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [actLoading, setActLoading] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const downloadRef = useRef<HTMLDivElement>(null);
  const m = statusMeta(inv.status);

  useEffect(() => {
    if (!isDownloading || !downloadRef.current) return;
    const el = downloadRef.current;
    downloadElementAsPDF(el, pdfFilename('Invoice', inv.invoice_number, pdfDate())).finally(() => setIsDownloading(false));
  }, [isDownloading, inv.invoice_number]);

  useEffect(() => {
    if (tab !== 'activity') return;
    setActLoading(true);
    if (demoMode || !tenantId) {
      setActivity(buildDemoActivity(inv.id, inv.inv_type, inv.status));
      setActLoading(false);
      return;
    }
    getActivityTimeline(inv.id, tenantId).then(e => { setActivity(e); setActLoading(false); });
  }, [tab, inv.id, inv.inv_type, inv.status, demoMode, tenantId]);

  const canPay = ['pending', 'outstanding', 'overdue', 'partially_paid'].includes(inv.status);
  const paidPct = inv.total > 0 ? Math.min(100, (inv.amount_paid / inv.total) * 100) : 0;

  return (
    <>
      {showPrint && (
        <PrintPortal onClose={() => setShowPrint(false)}>
          <InvoicePrintPage inv={inv} />
        </PrintPortal>
      )}
      {isDownloading && (
        <div className="fixed opacity-0 pointer-events-none" style={{ top: '-9999px', left: '-9999px' }}>
          <div ref={downloadRef}><InvoicePrintPage inv={inv} /></div>
        </div>
      )}

      <div className="flex flex-col h-full">
        {/* Header */}
        <div className="flex items-start justify-between p-4 border-b border-white/8 shrink-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <p className="text-sm font-black text-white font-mono">{inv.invoice_number}</p>
              <StatusBadge status={inv.status} />
            </div>
            <p className="text-xs text-white/50 truncate">{inv.entity_name}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all shrink-0 ml-2">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/8 shrink-0">
          {(['overview', 'activity'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={cn('flex-1 py-2 text-[11px] font-semibold capitalize transition-all', tab === t ? 'text-white border-b-2 border-blue-400' : 'text-white/35 hover:text-white/60')}>
              {t}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'overview' ? (
            <>
              {/* Amount Summary */}
              <div className={cn('rounded-xl p-4 border', m.bg, 'border-white/8')}>
                <p className="text-[10px] text-white/40 uppercase tracking-wider mb-1">Total Amount</p>
                <p className="text-3xl font-black text-white leading-none">{fmt$(inv.total)}</p>
                {inv.balance_due > 0 && (
                  <p className={cn('text-xs mt-1 font-semibold', m.text)}>Balance Due: {fmt$(inv.balance_due)}</p>
                )}
                {inv.amount_paid > 0 && inv.balance_due > 0 && (
                  <div className="mt-2">
                    <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${paidPct}%` }} />
                    </div>
                    <p className="text-[10px] text-white/30 mt-1">{paidPct.toFixed(0)}% paid</p>
                  </div>
                )}
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Type', value: typeLabel(inv.inv_type) },
                  { label: 'Terms', value: (inv.payment_terms ?? 'NET_30').replace('_', ' ').toUpperCase() },
                  { label: 'Issued', value: fmtDate(inv.issue_date) },
                  { label: 'Due', value: fmtDate(inv.due_date) },
                  { label: 'Subtotal', value: fmt$(inv.subtotal) },
                  { label: 'Tax', value: fmt$(inv.tax_amount) },
                  inv.discount_amount > 0 ? { label: 'Discount', value: `–${fmt$(inv.discount_amount)}` } : null,
                  inv.paid_date ? { label: 'Paid On', value: fmtDate(inv.paid_date) } : null,
                ].filter(Boolean).map(f => (
                  <div key={f!.label} className="bg-white/3 rounded-lg px-3 py-2">
                    <p className="text-[9px] text-white/30 uppercase tracking-wider">{f!.label}</p>
                    <p className="text-xs text-white/75 font-semibold mt-0.5">{f!.value}</p>
                  </div>
                ))}
              </div>

              {/* Line Items */}
              <div>
                <p className="text-[10px] text-white/30 uppercase tracking-wider mb-2">Line Items</p>
                <div className="space-y-1">
                  {inv.line_items.map(li => (
                    <div key={li.id} className="flex items-center justify-between py-1.5 border-b border-white/5 last:border-0">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-white/70 truncate">{li.description}</p>
                        <p className="text-[10px] text-white/30">{li.quantity} × {fmt$(li.unit_price)}</p>
                      </div>
                      <p className="text-xs font-semibold text-white/70 shrink-0 ml-2">{fmt$(li.total)}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment History */}
              {inv.payments && inv.payments.length > 0 && (
                <div>
                  <p className="text-[10px] text-white/30 uppercase tracking-wider mb-2">Payments</p>
                  {inv.payments.map(p => (
                    <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-white/5 last:border-0">
                      <div>
                        <p className="text-xs text-emerald-400 font-semibold">{fmt$(p.amount)}</p>
                        <p className="text-[10px] text-white/30">{p.payment_method} · {fmtDate(p.payment_date)}</p>
                      </div>
                      {p.reference_number && <p className="text-[10px] text-white/25 font-mono">{p.reference_number}</p>}
                    </div>
                  ))}
                </div>
              )}

              {inv.notes && (
                <div>
                  <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1">Notes</p>
                  <p className="text-xs text-white/50 bg-white/3 rounded-lg p-3">{inv.notes}</p>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2">
              {actLoading ? (
                Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 rounded-lg bg-white/5 animate-pulse" />)
              ) : activity.length === 0 ? (
                <p className="text-xs text-white/25 text-center py-8">No activity recorded</p>
              ) : activity.map(ev => (
                <div key={ev.id} className="flex gap-3 py-2 border-b border-white/5 last:border-0">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0" />
                  <div>
                    <p className="text-xs text-white/70 font-medium">{ev.description}</p>
                    <p className="text-[10px] text-white/30 mt-0.5">{ev.actor_name} · {new Date(ev.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="p-3 border-t border-white/8 shrink-0 grid grid-cols-2 gap-2">
          <button onClick={() => onEdit(inv.id)}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400 hover:bg-blue-500/25 text-xs font-semibold transition-all">
            <Edit className="w-3.5 h-3.5" />Edit
          </button>
          {canPay ? (
            <button onClick={() => onPay(inv)}
              className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/25 text-xs font-semibold transition-all">
              <CreditCard className="w-3.5 h-3.5" />Record Payment
            </button>
          ) : (
            <button onClick={() => setShowPrint(true)}
              className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-xs font-semibold transition-all">
              <Printer className="w-3.5 h-3.5" />Print
            </button>
          )}
          <button onClick={() => setIsDownloading(true)}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-xs font-semibold transition-all">
            <Download className="w-3.5 h-3.5" />Download
          </button>
          <button onClick={() => { if (inv.entity_email) window.open(`mailto:${inv.entity_email}?subject=Invoice ${inv.invoice_number}`, '_blank'); }}
            disabled={!inv.entity_email}
            className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-xs font-semibold transition-all disabled:opacity-30 disabled:cursor-not-allowed">
            <Mail className="w-3.5 h-3.5" />Send Email
          </button>
        </div>
      </div>
    </>
  );
}

// ── Record Payment Modal ──────────────────────────────────────────────────────

function RecordPaymentModal({ inv, onClose, onSave }: {
  inv: Invoice; onClose: () => void;
  onSave: (invoiceId: string, amount: number, method: string, ref: string, date: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(inv.balance_due.toFixed(2));
  const [method, setMethod] = useState('bank_transfer');
  const [ref, setRef] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  async function submit() {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    setSaving(true);
    await onSave(inv.id, amt, method, ref, date);
    setSaving(false);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-white/10 rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-white/8">
          <div>
            <h3 className="text-sm font-bold text-white">Record Payment</h3>
            <p className="text-xs text-white/40 mt-0.5">{inv.invoice_number} · Balance {fmt$(inv.balance_due)}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-[10px] text-white/40 uppercase tracking-wider mb-1.5">Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-sm">$</span>
              <input type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl pl-7 pr-3 py-2.5 text-sm text-white placeholder-white/20 outline-none focus:border-blue-500/50 transition-colors" />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-white/40 uppercase tracking-wider mb-1.5">Payment Method</label>
            <select value={method} onChange={e => setMethod(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-blue-500/50 transition-colors">
              {['bank_transfer', 'credit_card', 'cash', 'check', 'zelle', 'paypal', 'stripe', 'ach', 'direct_deposit', 'other'].map(m => (
                <option key={m} value={m} className="bg-[#0d1117]">{m.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-white/40 uppercase tracking-wider mb-1.5">Reference / Transaction #</label>
            <input type="text" value={ref} onChange={e => setRef(e.target.value)} placeholder="Optional"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/20 outline-none focus:border-blue-500/50 transition-colors" />
          </div>
          <div>
            <label className="block text-[10px] text-white/40 uppercase tracking-wider mb-1.5">Payment Date</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-blue-500/50 transition-colors" />
          </div>
        </div>
        <div className="flex gap-2 p-4 border-t border-white/8">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-sm font-semibold transition-all">Cancel</button>
          <button onClick={submit} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/40 text-white text-sm font-bold transition-all flex items-center justify-center gap-2">
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {saving ? 'Saving…' : 'Save Payment'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Ready To Invoice Group Card ───────────────────────────────────────────────

function ReadyGroupCard({ group, onBuild }: { group: ReadyGroup; onBuild: (g: ReadyGroup) => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="bg-[#0d1117] border border-emerald-500/20 rounded-2xl overflow-hidden transition-all hover:border-emerald-500/40">
      <div className="flex items-center gap-4 p-4">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center shrink-0">
          <Package className="w-5 h-5 text-emerald-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-white truncate">{group.vendor_company}</p>
          <div className="flex items-center gap-3 mt-0.5">
            <span className="text-[11px] text-white/40">{group.delivery_count} deliveries</span>
            <span className="text-[10px] text-white/20">·</span>
            <span className="text-[11px] text-white/40">{group.date_range}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-base font-black text-emerald-400">{fmt$(group.total_amount)}</p>
          <button onClick={e => { e.stopPropagation(); setExpanded(v => !v); }}
            className="text-[10px] text-white/30 hover:text-white/60 transition-colors flex items-center gap-1 mt-0.5 ml-auto">
            {expanded ? 'Hide' : 'Preview'} <ChevronDown className={cn('w-3 h-3 transition-transform', expanded && 'rotate-180')} />
          </button>
        </div>
        <button
          onClick={() => onBuild(group)}
          className="shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold transition-all shadow-[0_0_16px_rgba(52,211,153,0.01)]"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Invoice
        </button>
      </div>

      {expanded && (
        <div className="border-t border-white/5 mx-4 mb-3">
          {group.deliveries.slice(0, 8).map(d => (
            <div key={d.id} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
              <div>
                <p className="text-xs text-white/60 font-mono">{d.order_number}</p>
                <p className="text-[10px] text-white/30 truncate max-w-[220px]">{d.delivery_address}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-white/50 font-semibold">{fmt$(d.revenue)}</p>
                <p className="text-[10px] text-white/25">{fmtShort(d.created_at)}</p>
              </div>
            </div>
          ))}
          {group.deliveries.length > 8 && (
            <p className="text-[10px] text-white/25 text-center py-2">+{group.deliveries.length - 8} more deliveries</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Automation Rule Card ──────────────────────────────────────────────────────

function AutomationRuleCard({ rule, onToggle, onEdit, onDelete }: {
  rule: AutomationRule;
  onToggle: (id: string, active: boolean) => void;
  onEdit: (rule: AutomationRule) => void;
  onDelete: (id: string) => void;
}) {
  const triggerLabels: Record<string, string> = {
    delivery_completed: 'After delivery completed',
    daily: 'Daily batch',
    weekly: 'Weekly batch',
    monthly: 'Monthly batch',
    manual: 'Manual only',
  };
  const actionLabels: Record<string, string> = {
    create_draft: 'Create draft',
    create_and_send: 'Create & send',
    create_and_review: 'Create & save for review',
  };
  const groupLabels: Record<string, string> = {
    vendor: 'Group by vendor',
    delivery_date: 'Group by date',
    route: 'Group by route',
    shipment: 'One per shipment',
    none: 'One per delivery',
  };
  const applyLabels: Record<string, string> = {
    all_vendors: 'All Vendors',
    specific_vendor: rule.vendor_names?.length ? rule.vendor_names.join(', ') : 'Specific Vendor',
    vendor_group: 'Vendor Group',
  };

  const statusColor = rule.rule_status === 'active'
    ? 'bg-emerald-500/15 text-emerald-400'
    : rule.rule_status === 'paused'
    ? 'bg-amber-500/15 text-amber-400'
    : 'bg-white/8 text-white/30';
  const statusLabel = rule.rule_status === 'active' ? 'Active' : rule.rule_status === 'paused' ? 'Paused' : 'Disabled';
  const isActive = rule.rule_status === 'active';

  return (
    <div className={cn(
      'bg-[#0d1117] border rounded-2xl p-4 transition-all',
      isActive ? 'border-blue-500/20' : 'border-white/8 opacity-60',
    )}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <Zap className={cn('w-4 h-4 shrink-0', isActive ? 'text-blue-400' : 'text-white/30')} />
            <p className="text-sm font-bold text-white truncate">{rule.name}</p>
            <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-bold', statusColor)}>{statusLabel}</span>
            {rule.apply_to && rule.apply_to !== 'all_vendors' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-violet-500/15 text-violet-400">
                {applyLabels[rule.apply_to]}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
            {[
              { icon: Zap, label: 'Trigger', value: triggerLabels[rule.trigger_event] ?? rule.trigger_event },
              { icon: FileText, label: 'Action', value: actionLabels[rule.action] ?? rule.action },
              { icon: Package, label: 'Group By', value: groupLabels[rule.group_by] ?? rule.group_by },
            ].map(f => (
              <div key={f.label} className="bg-white/3 rounded-lg px-3 py-2">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <f.icon className="w-3 h-3 text-white/25" />
                  <p className="text-[9px] text-white/30 uppercase tracking-wider">{f.label}</p>
                </div>
                <p className="text-xs text-white/65">{f.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 mt-2">
            {rule.reminder_enabled && rule.reminder_days_before > 0 && (
              <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Bell className="w-2.5 h-2.5" />Remind {rule.reminder_days_before}d before due
              </span>
            )}
            {rule.reminder_enabled && rule.reminder_on_due_date && (
              <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <Bell className="w-2.5 h-2.5" />Due date reminder
              </span>
            )}
            {rule.auto_discount_enabled && rule.auto_discount_value > 0 && (
              <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <CheckCircle className="w-2.5 h-2.5" />
                {rule.auto_discount_type === 'percentage' ? `${rule.auto_discount_value}% discount` : `$${rule.auto_discount_value} discount`}
              </span>
            )}
            {rule.late_fee_enabled && rule.late_fee_value > 0 && (
              <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20">
                <AlertTriangle className="w-2.5 h-2.5" />
                Late fee: {rule.late_fee_type === 'percentage' ? `${rule.late_fee_value}%` : `$${rule.late_fee_value}`}
                {rule.late_fee_grace_days > 0 ? ` after ${rule.late_fee_grace_days}d` : ''}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          <button
            onClick={() => onToggle(rule.id, !isActive)}
            className={cn(
              'w-10 h-6 rounded-full border transition-all relative',
              isActive ? 'bg-blue-500 border-blue-400' : 'bg-white/10 border-white/20',
            )}
          >
            <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', isActive ? 'left-4' : 'left-0.5')} />
          </button>
          <button onClick={() => onEdit(rule)} className="text-[10px] text-white/30 hover:text-white/60 transition-colors">Edit</button>
          <button onClick={() => onDelete(rule.id)} className="text-[10px] text-red-400/40 hover:text-red-400 transition-colors">Delete</button>
        </div>
      </div>
    </div>
  );
}

// ── Automation Rule Form ──────────────────────────────────────────────────────

function AutomationRuleForm({ initial, onSave, onClose }: {
  initial?: Partial<AutomationRule>;
  onSave: (rule: Partial<AutomationRule>) => Promise<void>;
  onClose: () => void;
}) {
  const defaultForm: Partial<AutomationRule> = {
    name: '',
    trigger_event: 'delivery_completed',
    action: 'create_draft',
    group_by: 'vendor',
    send_immediately: false,
    reminder_enabled: true,
    reminder_days_before: 3,
    reminder_on_due_date: true,
    reminder_after_due_date: true,
    reminder_interval_days: 3,
    payment_terms: 'net_30',
    default_tax_rate: 0,
    is_active: true,
    apply_to: 'all_vendors',
    vendor_names: [],
    schedule_time: '17:00',
    schedule_day_of_week: 5,
    schedule_day_of_month: 1,
    auto_discount_enabled: false,
    auto_discount_type: 'percentage',
    auto_discount_value: 0,
    late_fee_enabled: false,
    late_fee_grace_days: 0,
    late_fee_type: 'percentage',
    late_fee_value: 0,
    rule_status: 'active',
  };

  const [form, setForm] = useState<Partial<AutomationRule>>({ ...defaultForm, ...initial });
  const [saving, setSaving] = useState(false);

  function set<K extends keyof AutomationRule>(key: K, value: AutomationRule[K]) {
    setForm(f => ({ ...f, [key]: value }));
  }

  // Auto-generate rule name
  useEffect(() => {
    if (initial?.name) return;
    const triggerMap: Record<string, string> = {
      delivery_completed: 'Post-Delivery',
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
      manual: 'Manual',
    };
    const actionMap: Record<string, string> = {
      create_draft: 'Draft',
      create_and_send: 'Auto-Send',
      create_and_review: 'Review Queue',
    };
    const applyMap: Record<string, string> = {
      all_vendors: 'All Vendors',
      specific_vendor: form.vendor_names?.[0] ?? 'Vendor',
      vendor_group: 'Vendor Group',
    };
    const parts = [
      triggerMap[form.trigger_event ?? 'delivery_completed'],
      actionMap[form.action ?? 'create_draft'],
      '—',
      applyMap[form.apply_to ?? 'all_vendors'],
    ];
    set('name', parts.join(' '));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.trigger_event, form.action, form.apply_to, form.vendor_names]);

  // Smart summary
  const summary = (() => {
    const parts: string[] = [];
    const triggerMap: Record<string, string> = {
      delivery_completed: 'after a delivery is completed',
      daily: `every day at ${form.schedule_time ?? '17:00'}`,
      weekly: `every ${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][form.schedule_day_of_week ?? 5]} at ${form.schedule_time ?? '17:00'}`,
      monthly: `on day ${form.schedule_day_of_month ?? 1} of each month at ${form.schedule_time ?? '17:00'}`,
      manual: 'only when triggered manually',
    };
    const actionMap: Record<string, string> = {
      create_draft: 'a draft invoice is created',
      create_and_send: 'an invoice is created and sent immediately',
      create_and_review: 'an invoice is created and placed in the review queue',
    };
    const groupMap: Record<string, string> = {
      vendor: 'grouped by vendor',
      delivery_date: 'grouped by delivery date',
      route: 'grouped by route',
      shipment: 'one invoice per shipment',
      none: 'one invoice per delivery',
    };
    const applyMap: Record<string, string> = {
      all_vendors: 'all vendors',
      specific_vendor: form.vendor_names?.length ? form.vendor_names.join(', ') : 'specific vendor',
      vendor_group: 'vendor group',
    };

    parts.push(`When ${triggerMap[form.trigger_event ?? 'delivery_completed']}, ${actionMap[form.action ?? 'create_draft']} for ${applyMap[form.apply_to ?? 'all_vendors']}, ${groupMap[form.group_by ?? 'vendor']}.`);

    const terms = (form.payment_terms ?? 'net_30').replace('_', ' ').toUpperCase();
    parts.push(`Payment terms: ${terms}.`);

    if (form.auto_discount_enabled && (form.auto_discount_value ?? 0) > 0) {
      parts.push(`A ${form.auto_discount_type === 'percentage' ? `${form.auto_discount_value}%` : `$${form.auto_discount_value}`} discount is auto-applied.`);
    }
    if (form.late_fee_enabled && (form.late_fee_value ?? 0) > 0) {
      const grace = (form.late_fee_grace_days ?? 0) > 0 ? ` after a ${form.late_fee_grace_days}-day grace period` : '';
      parts.push(`A ${form.late_fee_type === 'percentage' ? `${form.late_fee_value}%` : `$${form.late_fee_value}`} late fee applies${grace}.`);
    }
    if (form.reminder_enabled) {
      const reminders: string[] = [];
      if ((form.reminder_days_before ?? 0) > 0) reminders.push(`${form.reminder_days_before} days before due`);
      if (form.reminder_on_due_date) reminders.push('on due date');
      if (form.reminder_after_due_date) reminders.push(`every ${form.reminder_interval_days ?? 3} days after`);
      if (reminders.length > 0) parts.push(`Payment reminders: ${reminders.join(', ')}.`);
    }

    return parts.join(' ');
  })();

  async function submit() {
    setSaving(true);
    await onSave({ ...form, is_active: form.rule_status === 'active' });
    setSaving(false);
    onClose();
  }

  const inputCls = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-blue-500/50 transition-colors';
  const labelCls = 'block text-[10px] text-white/40 uppercase tracking-wider mb-1.5';
  const sectionCls = 'bg-white/3 rounded-xl p-4 border border-white/8 space-y-3';

  const showScheduleOptions = ['daily', 'weekly', 'monthly'].includes(form.trigger_event ?? '');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-white/10 rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-white/8 shrink-0">
          <div>
            <h3 className="text-sm font-bold text-white">{initial?.id ? 'Edit' : 'New'} Automation Rule</h3>
            <p className="text-xs text-white/40 mt-0.5">Automate your invoicing workflow</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all"><X className="w-3.5 h-3.5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Rule Name */}
          <div>
            <label className={labelCls}>Rule Name</label>
            <input value={form.name ?? ''} onChange={e => set('name', e.target.value)}
              placeholder="Auto-generated from settings below"
              className={inputCls} />
          </div>

          {/* Apply To */}
          <div className={sectionCls}>
            <p className="text-xs font-bold text-white">Apply To</p>
            <div className="flex gap-2 flex-wrap">
              {([
                { v: 'all_vendors',     label: 'All Vendors'    },
                { v: 'specific_vendor', label: 'Specific Vendor' },
                { v: 'vendor_group',    label: 'Vendor Group'   },
              ] as const).map(o => (
                <button
                  key={o.v}
                  onClick={() => set('apply_to', o.v)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all',
                    form.apply_to === o.v
                      ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                      : 'bg-white/5 border-white/10 text-white/40 hover:text-white/70',
                  )}
                >{o.label}</button>
              ))}
            </div>
            {(form.apply_to === 'specific_vendor' || form.apply_to === 'vendor_group') && (
              <div>
                <label className={labelCls}>Vendor name(s) — comma separated</label>
                <input
                  value={(form.vendor_names ?? []).join(', ')}
                  onChange={e => set('vendor_names', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                  placeholder="e.g. City Medical Center, Metro Logistics"
                  className={inputCls}
                />
              </div>
            )}
          </div>

          {/* Billing Schedule */}
          <div className={sectionCls}>
            <p className="text-xs font-bold text-white">Billing Schedule</p>
            <div>
              <label className={labelCls}>Trigger</label>
              <select value={form.trigger_event ?? 'delivery_completed'} onChange={e => set('trigger_event', e.target.value)} className={inputCls}>
                <option value="delivery_completed" className="bg-[#0d1117]">After Every Completed Delivery</option>
                <option value="daily"              className="bg-[#0d1117]">Daily</option>
                <option value="weekly"             className="bg-[#0d1117]">Weekly</option>
                <option value="monthly"            className="bg-[#0d1117]">Monthly</option>
                <option value="manual"             className="bg-[#0d1117]">Manual Only</option>
              </select>
            </div>
            {showScheduleOptions && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className={labelCls}>Time of Day</label>
                  <input type="time" value={form.schedule_time ?? '17:00'} onChange={e => set('schedule_time', e.target.value)} className={inputCls} />
                </div>
                {form.trigger_event === 'weekly' && (
                  <div>
                    <label className={labelCls}>Day of Week</label>
                    <select value={form.schedule_day_of_week ?? 5} onChange={e => set('schedule_day_of_week', parseInt(e.target.value))} className={inputCls}>
                      {['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((d, i) => (
                        <option key={d} value={i} className="bg-[#0d1117]">{d}</option>
                      ))}
                    </select>
                  </div>
                )}
                {form.trigger_event === 'monthly' && (
                  <div>
                    <label className={labelCls}>Day of Month</label>
                    <select value={form.schedule_day_of_month ?? 1} onChange={e => set('schedule_day_of_month', parseInt(e.target.value))} className={inputCls}>
                      {Array.from({ length: 28 }, (_, i) => i + 1).map(d => (
                        <option key={d} value={d} className="bg-[#0d1117]">{d === 1 ? '1st' : d === 2 ? '2nd' : d === 3 ? '3rd' : `${d}th`}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action + Group By */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Action</label>
              <select value={form.action ?? 'create_draft'} onChange={e => set('action', e.target.value)} className={inputCls}>
                <option value="create_draft"       className="bg-[#0d1117]">Create Draft</option>
                <option value="create_and_send"    className="bg-[#0d1117]">Create & Send</option>
                <option value="create_and_review"  className="bg-[#0d1117]">Create & Save for Review</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Group By</label>
              <select value={form.group_by ?? 'vendor'} onChange={e => set('group_by', e.target.value)} className={inputCls}>
                <option value="vendor"         className="bg-[#0d1117]">Vendor</option>
                <option value="delivery_date"  className="bg-[#0d1117]">Delivery Date</option>
                <option value="route"          className="bg-[#0d1117]">Route</option>
                <option value="shipment"       className="bg-[#0d1117]">Shipment</option>
                <option value="none"           className="bg-[#0d1117]">None (one per delivery)</option>
              </select>
            </div>
          </div>

          {/* Payment Terms + Tax */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Payment Terms</label>
              <select value={form.payment_terms ?? 'net_30'} onChange={e => set('payment_terms', e.target.value)} className={inputCls}>
                <option value="immediate" className="bg-[#0d1117]">Due on Receipt</option>
                <option value="net_7"     className="bg-[#0d1117]">NET 7</option>
                <option value="net_15"    className="bg-[#0d1117]">NET 15</option>
                <option value="net_30"    className="bg-[#0d1117]">NET 30</option>
                <option value="net_45"    className="bg-[#0d1117]">NET 45</option>
                <option value="net_60"    className="bg-[#0d1117]">NET 60</option>
                <option value="net_90"    className="bg-[#0d1117]">NET 90</option>
                <option value="custom"    className="bg-[#0d1117]">Custom</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Default Tax Rate (%)</label>
              <input type="number" step="0.01" min="0" max="100" value={form.default_tax_rate ?? 0} onChange={e => set('default_tax_rate', parseFloat(e.target.value) || 0)} className={inputCls} />
            </div>
          </div>

          {/* Automatic Discounts */}
          <div className={sectionCls}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">Automatic Discounts</p>
                <p className="text-[10px] text-white/35 mt-0.5">Auto-applied to each invoice, editable before sending</p>
              </div>
              <button onClick={() => set('auto_discount_enabled', !form.auto_discount_enabled)}
                className={cn('w-10 h-6 rounded-full border transition-all relative', form.auto_discount_enabled ? 'bg-blue-500 border-blue-400' : 'bg-white/10 border-white/20')}>
                <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', form.auto_discount_enabled ? 'left-4' : 'left-0.5')} />
              </button>
            </div>
            {form.auto_discount_enabled && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/8">
                <div>
                  <label className={labelCls}>Discount Type</label>
                  <select value={form.auto_discount_type ?? 'percentage'} onChange={e => set('auto_discount_type', e.target.value as 'percentage' | 'fixed')} className={inputCls}>
                    <option value="percentage" className="bg-[#0d1117]">Percentage (%)</option>
                    <option value="fixed"      className="bg-[#0d1117]">Fixed Amount ($)</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>{form.auto_discount_type === 'fixed' ? 'Amount ($)' : 'Rate (%)'}</label>
                  <input type="number" step="0.01" min="0" value={form.auto_discount_value ?? 0} onChange={e => set('auto_discount_value', parseFloat(e.target.value) || 0)} className={inputCls} />
                </div>
              </div>
            )}
          </div>

          {/* Late Payment Options */}
          <div className={sectionCls}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">Late Payment Fee</p>
                <p className="text-[10px] text-white/35 mt-0.5">Charge a fee on overdue invoices</p>
              </div>
              <button onClick={() => set('late_fee_enabled', !form.late_fee_enabled)}
                className={cn('w-10 h-6 rounded-full border transition-all relative', form.late_fee_enabled ? 'bg-blue-500 border-blue-400' : 'bg-white/10 border-white/20')}>
                <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', form.late_fee_enabled ? 'left-4' : 'left-0.5')} />
              </button>
            </div>
            {form.late_fee_enabled && (
              <div className="space-y-3 pt-2 border-t border-white/8">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>Grace Period (days)</label>
                    <input type="number" min="0" max="30" value={form.late_fee_grace_days ?? 0} onChange={e => set('late_fee_grace_days', parseInt(e.target.value) || 0)} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Fee Type</label>
                    <select value={form.late_fee_type ?? 'percentage'} onChange={e => set('late_fee_type', e.target.value as 'percentage' | 'fixed')} className={inputCls}>
                      <option value="percentage" className="bg-[#0d1117]">Percentage</option>
                      <option value="fixed"      className="bg-[#0d1117]">Fixed ($)</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>{form.late_fee_type === 'fixed' ? 'Amount ($)' : 'Rate (%)'}</label>
                    <input type="number" step="0.01" min="0" value={form.late_fee_value ?? 0} onChange={e => set('late_fee_value', parseFloat(e.target.value) || 0)} className={inputCls} />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Payment Reminders */}
          <div className={sectionCls}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">Payment Reminders</p>
                <p className="text-[10px] text-white/35 mt-0.5">Automatically remind vendors until payment is received</p>
              </div>
              <button onClick={() => set('reminder_enabled', !form.reminder_enabled)}
                className={cn('w-10 h-6 rounded-full border transition-all relative', form.reminder_enabled ? 'bg-blue-500 border-blue-400' : 'bg-white/10 border-white/20')}>
                <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', form.reminder_enabled ? 'left-4' : 'left-0.5')} />
              </button>
            </div>
            {form.reminder_enabled && (
              <div className="space-y-3 pt-3 border-t border-white/8">
                <div className="flex items-center gap-3">
                  <input type="checkbox" checked={(form.reminder_days_before ?? 0) > 0}
                    onChange={e => set('reminder_days_before', e.target.checked ? 3 : 0)} className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/60">Send reminder</span>
                  <input type="number" value={form.reminder_days_before ?? 3} onChange={e => set('reminder_days_before', parseInt(e.target.value) || 0)} min={1} max={30}
                    className="w-14 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white text-center outline-none focus:border-blue-500/50" />
                  <span className="text-xs text-white/60">days before due date</span>
                </div>
                <div className="flex items-center gap-3">
                  <input type="checkbox" checked={form.reminder_on_due_date ?? true}
                    onChange={e => set('reminder_on_due_date', e.target.checked)} className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/60">Send reminder on the due date</span>
                </div>
                <div className="flex items-center gap-3">
                  <input type="checkbox" checked={form.reminder_after_due_date ?? true}
                    onChange={e => set('reminder_after_due_date', e.target.checked)} className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/60">Continue reminders every</span>
                  <input type="number" value={form.reminder_interval_days ?? 3} onChange={e => set('reminder_interval_days', parseInt(e.target.value) || 3)} min={1} max={30}
                    className="w-14 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white text-center outline-none focus:border-blue-500/50" />
                  <span className="text-xs text-white/60">days until paid</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-emerald-400/80 bg-emerald-500/8 rounded-lg px-3 py-2 border border-emerald-500/15">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                  Reminders stop automatically when payment is received
                </div>
              </div>
            )}
          </div>

          {/* Rule Status */}
          <div>
            <label className={labelCls}>Rule Status</label>
            <div className="flex gap-2">
              {([
                { v: 'active',   label: 'Active',   cls: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' },
                { v: 'paused',   label: 'Paused',   cls: 'bg-amber-500/20 border-amber-500/40 text-amber-300'       },
                { v: 'disabled', label: 'Disabled', cls: 'bg-white/8 border-white/15 text-white/40'                 },
              ] as const).map(o => (
                <button
                  key={o.v}
                  onClick={() => set('rule_status', o.v)}
                  className={cn(
                    'flex-1 py-2 rounded-xl text-xs font-bold border transition-all',
                    form.rule_status === o.v ? o.cls : 'bg-white/3 border-white/8 text-white/30 hover:text-white/60',
                  )}
                >{o.label}</button>
              ))}
            </div>
          </div>

          {/* Smart Summary */}
          <div className="bg-blue-500/6 border border-blue-500/20 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <p className="text-[10px] text-blue-400 font-bold uppercase tracking-wider">Smart Rule Summary</p>
            </div>
            <p className="text-xs text-white/60 leading-relaxed">{summary}</p>
          </div>

        </div>

        <div className="flex gap-2 p-4 border-t border-white/8 shrink-0">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-sm font-semibold transition-all">Cancel</button>
          <button onClick={submit} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:bg-blue-500/40 text-white text-sm font-bold transition-all flex items-center justify-center gap-2">
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {saving ? 'Saving…' : 'Save Rule'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Invoice Center ───────────────────────────────────────────────────────

export default function Invoices() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const { settings: regionalSettings } = useRegionalSettings();

  useEffect(() => {
    setModuleRegionalSettings(regionalSettings);
  }, [regionalSettings]);

  const [tab, setTab] = useState<MainTab>('all');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [readyGroups, setReadyGroups] = useState<ReadyGroup[]>([]);
  const [recurring, setRecurring] = useState<RecurringInvoice[]>([]);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [demoMode, setDemoMode] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [showAutomationForm, setShowAutomationForm] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | undefined>(undefined);

  // ── Load data ────────────────────────────────────────────────────────────────

  const loadInvoices = useCallback(async () => {
    if (!tenantId) return;
    const { data, error } = await supabase
      .from('invoices')
      .select(`id, invoice_number, reference_number, inv_type, status, entity_name, entity_email, entity_type, service_date, issue_date, due_date, paid_date, subtotal, tax_amount, discount_amount, total, amount_paid, balance_due, payment_terms, notes, line_items`)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !data) return;
    setInvoices(data.map(r => ({ ...r, line_items: (r.line_items as LineItem[]) ?? [], payments: [] })));
  }, [tenantId]);

  const loadReadyGroups = useCallback(async () => {
    if (!tenantId) return;
    const { data } = await supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, vendor_company, customer_name, delivery_address, created_at, revenue')
      .eq('status', 'completed')
      .eq('invoice_status', 'not_invoiced')
      .order('vendor_company');
    if (!data) return;

    const grouped: Record<string, ReadyDelivery[]> = {};
    for (const d of data) {
      const vendor = d.vendor_company || 'Unknown Vendor';
      if (!grouped[vendor]) grouped[vendor] = [];
      grouped[vendor].push({
        id: d.id, order_number: d.order_number, shipment_number: d.shipment_number ?? undefined,
        customer_name: d.customer_name, delivery_address: d.delivery_address,
        created_at: d.created_at, revenue: d.revenue ?? 0,
      });
    }

    const groups: ReadyGroup[] = Object.entries(grouped).map(([vendor, deliveries]) => {
      const dates = deliveries.map(d => d.created_at).sort();
      const total = deliveries.reduce((s, d) => s + d.revenue, 0);
      return {
        vendor_company: vendor,
        delivery_count: deliveries.length,
        total_amount: total,
        date_range: dates.length > 0 ? `${fmtShort(dates[0])} – ${fmtShort(dates[dates.length - 1])}` : '—',
        deliveries,
      };
    });
    setReadyGroups(groups);
  }, [tenantId]);

  const loadAutomationRules = useCallback(async () => {
    if (!tenantId) return;
    const { data } = await supabase.from('invoice_automation_rules').select('*').order('created_at');
    if (data) setAutomationRules(data as AutomationRule[]);
  }, [tenantId]);

  const loadRecurring = useCallback(async () => {
    if (!tenantId) return;
    const { data } = await supabase.from('recurring_invoices').select('*').order('next_run_date');
    if (data) setRecurring(data as RecurringInvoice[]);
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId) {
      setInvoices(buildDemoInvoices());
      setReadyGroups(buildDemoReadyGroups());
      setRecurring(buildDemoRecurring());
      setDemoMode(true);
      setLoading(false);
      return;
    }
    Promise.all([loadInvoices(), loadReadyGroups(), loadRecurring(), loadAutomationRules()])
      .finally(() => setLoading(false));
  }, [tenantId, loadInvoices, loadReadyGroups, loadRecurring, loadAutomationRules]);

  // ── Filter invoices by tab ────────────────────────────────────────────────

  function filterByTab(inv: Invoice[]): Invoice[] {
    const q = search.toLowerCase();
    const filtered = q ? inv.filter(i =>
      i.invoice_number.toLowerCase().includes(q) ||
      i.entity_name.toLowerCase().includes(q) ||
      (i.entity_email ?? '').toLowerCase().includes(q)
    ) : inv;

    switch (tab) {
      case 'outstanding': return filtered.filter(i => ['outstanding', 'overdue', 'partially_paid', 'pending'].includes(i.status));
      case 'paid':        return filtered.filter(i => i.status === 'paid');
      case 'drafts':      return filtered.filter(i => i.status === 'draft' && i.inv_type !== 'estimate');
      case 'estimates':   return filtered.filter(i => i.inv_type === 'estimate');
      case 'recurring':
      case 'ready':
      case 'automation':  return [];
      default:            return filtered;
    }
  }

  // ── KPIs ──────────────────────────────────────────────────────────────────

  const totalOutstanding = invoices.filter(i => ['outstanding', 'overdue', 'partially_paid'].includes(i.status)).reduce((s, i) => s + i.balance_due, 0);
  const totalOverdue = invoices.filter(i => i.status === 'overdue').reduce((s, i) => s + i.balance_due, 0);
  const totalPaid = invoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.total, 0);
  const totalDrafts = invoices.filter(i => i.status === 'draft').length;
  const readyCount = demoMode ? buildDemoReadyGroups().reduce((s, g) => s + g.delivery_count, 0) : readyGroups.reduce((s, g) => s + g.delivery_count, 0);
  const readyAmount = demoMode ? buildDemoReadyGroups().reduce((s, g) => s + g.total_amount, 0) : readyGroups.reduce((s, g) => s + g.total_amount, 0);

  // ── Actions ───────────────────────────────────────────────────────────────

  async function handleRecordPayment(invoiceId: string, amount: number, method: string, ref: string, _date: string) {
    if (demoMode) { setInvoices(prev => prev.map(i => i.id === invoiceId ? { ...i, amount_paid: i.amount_paid + amount, balance_due: Math.max(0, i.balance_due - amount), status: (i.balance_due - amount) <= 0 ? 'paid' : 'partially_paid' } : i)); return; }
    if (!tenantId) return;
    const inv = invoices.find(i => i.id === invoiceId);
    await recordPayment({ invoiceId, tenantId, amount, paymentMethod: method, referenceNumber: ref, invoiceNumber: inv?.invoice_number ?? '', entityName: inv?.entity_name ?? '', entityType: inv?.entity_type ?? 'customer', actorName: user?.email ?? 'Admin' });
    await loadInvoices();
  }

  async function handleBuildInvoice(group: ReadyGroup) {
    const params = new URLSearchParams({
      vendor: group.vendor_company,
      deliveries: group.deliveries.map(d => d.id).join(','),
      amount: group.total_amount.toFixed(2),
    });
    navigate(`/invoices/new?${params.toString()}`);
  }

  async function handleSaveRule(rule: Partial<AutomationRule>) {
    if (demoMode || !tenantId) {
      setAutomationRules(prev => rule.id
        ? prev.map(r => r.id === rule.id ? { ...r, ...rule } as AutomationRule : r)
        : [...prev, { id: `rule-${Date.now()}`, ...rule } as AutomationRule]
      );
      return;
    }
    if (rule.id) {
      await supabase.from('invoice_automation_rules').update({ ...rule, updated_at: new Date().toISOString() }).eq('id', rule.id);
    } else {
      await supabase.from('invoice_automation_rules').insert({ ...rule, tenant_id: tenantId });
    }
    await loadAutomationRules();
  }

  async function handleToggleRule(id: string, active: boolean) {
    if (demoMode) { setAutomationRules(prev => prev.map(r => r.id === id ? { ...r, is_active: active } : r)); return; }
    if (!tenantId) return;
    await supabase.from('invoice_automation_rules').update({ is_active: active, updated_at: new Date().toISOString() }).eq('id', id);
    await loadAutomationRules();
  }

  async function handleDeleteRule(id: string) {
    if (demoMode) { setAutomationRules(prev => prev.filter(r => r.id !== id)); return; }
    if (!tenantId) return;
    await supabase.from('invoice_automation_rules').delete().eq('id', id);
    await loadAutomationRules();
  }

  async function handleToggleRecurring(id: string, active: boolean) {
    if (demoMode) { setRecurring(prev => prev.map(r => r.id === id ? { ...r, status: active ? 'active' : 'paused' } : r)); return; }
    if (!tenantId) return;
    await supabase.from('recurring_invoices').update({ status: active ? 'active' : 'paused' }).eq('id', id);
    await loadRecurring();
  }

  // ── Tabs config ───────────────────────────────────────────────────────────

  const TABS: { id: MainTab; label: string; count?: number; accent?: string }[] = [
    { id: 'all',        label: 'All Invoices',       count: invoices.length },
    { id: 'ready',      label: 'Ready to Invoice',   count: demoMode ? buildDemoReadyGroups().length : readyGroups.length, accent: 'text-emerald-400' },
    { id: 'outstanding',label: 'Outstanding',        count: invoices.filter(i => ['outstanding', 'overdue', 'partially_paid', 'pending'].includes(i.status)).length },
    { id: 'paid',       label: 'Paid',               count: invoices.filter(i => i.status === 'paid').length },
    { id: 'drafts',     label: 'Drafts',             count: totalDrafts },
    { id: 'estimates',  label: 'Estimates',          count: invoices.filter(i => i.inv_type === 'estimate').length },
    { id: 'recurring',  label: 'Recurring',          count: demoMode ? buildDemoRecurring().length : recurring.length },
    { id: 'automation', label: 'Automation',         count: automationRules.length, accent: 'text-blue-400' },
  ];

  const visibleInvoices = filterByTab(invoices);
  const readyData = demoMode ? buildDemoReadyGroups() : readyGroups;
  const recurringData = demoMode ? buildDemoRecurring() : recurring;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[#070a0f]">

      {/* Modals */}
      {payTarget && (
        <RecordPaymentModal
          inv={payTarget}
          onClose={() => setPayTarget(null)}
          onSave={handleRecordPayment}
        />
      )}
      {showAutomationForm && (
        <AutomationRuleForm
          initial={editingRule}
          onSave={handleSaveRule}
          onClose={() => { setShowAutomationForm(false); setEditingRule(undefined); }}
        />
      )}

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-6 pt-6 pb-0">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="text-xl font-black text-white tracking-tight">Invoice Center</h1>
            <p className="text-xs text-white/35 mt-0.5">Billing, payments & automation for your delivery business</p>
          </div>
          <button
            onClick={() => navigate('/invoices/new')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all shadow-[0_0_20px_rgba(59,130,246,0.01)]"
          >
            <Plus className="w-4 h-4" />New Invoice
          </button>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-3 mb-5">
          <StatCard icon={Sparkles} label="Ready to Invoice" value={fmt$(readyAmount)} sub={`${readyCount} deliveries awaiting`} accent="emerald" onClick={() => setTab('ready')} />
          <StatCard icon={AlertCircle} label="Outstanding" value={fmt$(totalOutstanding)} sub="Awaiting payment" accent="amber" onClick={() => setTab('outstanding')} />
          <StatCard icon={AlertTriangle} label="Overdue" value={fmt$(totalOverdue)} sub="Past due date" accent="red" onClick={() => setTab('outstanding')} />
          <StatCard icon={CheckCircle2} label="Paid (YTD)" value={fmt$(totalPaid)} accent="blue" />
          <StatCard icon={FileText} label="Drafts" value={String(totalDrafts)} sub="Unsent invoices" accent="violet" onClick={() => setTab('drafts')} />
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none border-b border-white/8 pb-px">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px',
                tab === t.id
                  ? 'border-blue-400 text-white'
                  : 'border-transparent text-white/35 hover:text-white/60',
              )}
            >
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums',
                  tab === t.id ? 'bg-blue-500/20 text-blue-300' : 'bg-white/8 text-white/30',
                  t.accent && tab !== t.id && t.accent,
                )}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex">

        {/* Main Content */}
        <div className={cn('flex-1 min-w-0 flex flex-col overflow-hidden', selectedInv ? 'hidden xl:flex' : '')}>

          {/* ── All / Outstanding / Paid / Drafts / Estimates ─── */}
          {['all', 'outstanding', 'paid', 'drafts', 'estimates'].includes(tab) && (
            <>
              {/* Search + Filter Bar */}
              <div className="flex items-center gap-3 px-6 py-3 border-b border-white/5 shrink-0">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search invoices…"
                    className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-white/25 outline-none focus:border-blue-500/40 transition-colors"
                  />
                </div>
                <div className="flex items-center gap-1 ml-auto text-xs text-white/30">
                  {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <span>{visibleInvoices.length} invoices</span>}
                </div>
              </div>

              {/* Table Header */}
              <div className="flex items-center gap-3 px-4 py-2 border-b border-white/5 shrink-0">
                <div className="w-36 text-[10px] text-white/25 uppercase tracking-wider font-semibold shrink-0">Invoice #</div>
                <div className="flex-1 text-[10px] text-white/25 uppercase tracking-wider font-semibold">Entity</div>
                <div className="w-28 text-[10px] text-white/25 uppercase tracking-wider font-semibold hidden sm:block">Status</div>
                <div className="w-24 text-[10px] text-white/25 uppercase tracking-wider font-semibold hidden lg:block">Date</div>
                <div className="w-28 text-[10px] text-white/25 uppercase tracking-wider font-semibold text-right">Amount</div>
                <div className="w-8 shrink-0" />
              </div>

              {/* Invoice List */}
              <div className="flex-1 overflow-y-auto scrollbar-dark">
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-14 mx-4 my-1 rounded-xl bg-white/3 animate-pulse" />)
                ) : visibleInvoices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 gap-2">
                    <FileText className="w-8 h-8 text-white/10" />
                    <p className="text-sm text-white/20">No invoices found</p>
                    {tab === 'all' && (
                      <button onClick={() => navigate('/invoices/new')} className="text-xs text-blue-400 hover:text-blue-300 transition-colors mt-1">Create your first invoice →</button>
                    )}
                  </div>
                ) : visibleInvoices.map(inv => (
                  <InvoiceRow
                    key={inv.id}
                    inv={inv}
                    selected={selectedInv?.id === inv.id}
                    onSelect={() => setSelectedInv(selectedInv?.id === inv.id ? null : inv)}
                    onEdit={() => navigate(`/invoices/${inv.id}/edit`)}
                    onPay={() => setPayTarget(inv)}
                    onPrint={() => {/* handled in detail panel */}}
                    onDownload={() => {/* handled in detail panel */}}
                    onSend={() => { if (inv.entity_email) window.open(`mailto:${inv.entity_email}?subject=Invoice ${inv.invoice_number}`, '_blank'); }}
                  />
                ))}
              </div>
            </>
          )}

          {/* ── Ready to Invoice ─────────────────────────────────────────────── */}
          {tab === 'ready' && (
            <div className="flex-1 overflow-y-auto scrollbar-dark px-6 py-4 space-y-3">
              {readyData.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                    <Sparkles className="w-6 h-6 text-emerald-400" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-semibold text-white/50">No deliveries ready to invoice</p>
                    <p className="text-xs text-white/25 mt-1">Completed deliveries will appear here automatically</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-1">
                    <div>
                      <p className="text-sm font-bold text-white">Ready to Invoice</p>
                      <p className="text-xs text-white/35 mt-0.5">{readyData.reduce((s, g) => s + g.delivery_count, 0)} completed deliveries across {readyData.length} vendors — {fmt$(readyData.reduce((s, g) => s + g.total_amount, 0))} total</p>
                    </div>
                    <button
                      onClick={() => { readyData.forEach(g => handleBuildInvoice(g)); }}
                      className="text-xs text-blue-400 hover:text-blue-300 transition-colors font-semibold flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />Invoice All
                    </button>
                  </div>
                  {readyData.map(g => (
                    <ReadyGroupCard key={g.vendor_company} group={g} onBuild={handleBuildInvoice} />
                  ))}
                </>
              )}
            </div>
          )}

          {/* ── Recurring ─────────────────────────────────────────────────────── */}
          {tab === 'recurring' && (
            <div className="flex-1 overflow-y-auto scrollbar-dark px-6 py-4">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-sm font-bold text-white">Recurring Invoices</p>
                  <p className="text-xs text-white/35 mt-0.5">Automatically generate invoices on a schedule</p>
                </div>
                <button
                  onClick={() => navigate('/invoices/new?type=recurring')}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400 hover:bg-blue-500/25 text-xs font-semibold transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />New Recurring
                </button>
              </div>
              <div className="space-y-3">
                {recurringData.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 text-white/20">
                    <Repeat className="w-6 h-6 mb-2" /><p className="text-sm">No recurring invoices</p>
                  </div>
                ) : recurringData.map(r => (
                  <div key={r.id} className={cn('bg-[#0d1117] border rounded-2xl p-4 flex items-center gap-4', r.status === 'active' ? 'border-blue-500/20' : 'border-white/8 opacity-60')}>
                    <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', r.entity_type === 'driver' ? 'bg-amber-500/15' : r.entity_type === 'vendor' ? 'bg-violet-500/15' : 'bg-blue-500/15')}>
                      {r.entity_type === 'driver' ? <Truck className="w-4 h-4 text-amber-400" /> : r.entity_type === 'vendor' ? <Store className="w-4 h-4 text-violet-400" /> : <Building2 className="w-4 h-4 text-blue-400" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{r.name}</p>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="text-[11px] text-white/40">{freqLabel(r.frequency)}</span>
                        <span className="text-[10px] text-white/20">·</span>
                        <span className="text-[11px] text-white/40">Next: {fmtShort(r.next_run_date)}</span>
                        {r.last_run_date && <><span className="text-[10px] text-white/20">·</span><span className="text-[11px] text-white/30">Last: {fmtShort(r.last_run_date)}</span></>}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-white/80">{fmt$(r.total)}</p>
                      <p className="text-[10px] text-white/30 mt-0.5">{r.auto_action.replace(/_/g, ' ')}</p>
                    </div>
                    <button
                      onClick={() => handleToggleRecurring(r.id, r.status !== 'active')}
                      className={cn('w-9 h-9 rounded-xl flex items-center justify-center border transition-all shrink-0', r.status === 'active' ? 'bg-emerald-500/15 border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/25' : 'bg-white/5 border-white/10 text-white/30 hover:bg-white/8')}
                    >
                      {r.status === 'active' ? <CheckCircle2 className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Invoice Automation ────────────────────────────────────────────── */}
          {tab === 'automation' && (
            <div className="flex-1 overflow-y-auto scrollbar-dark px-6 py-4">
              {/* Hero banner */}
              <div className="bg-gradient-to-r from-blue-500/10 to-violet-500/8 border border-blue-500/20 rounded-2xl p-5 mb-5">
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center shrink-0">
                    <Zap className="w-5 h-5 text-blue-400" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-white">Invoice Automation</h3>
                    <p className="text-xs text-white/50 mt-1 leading-relaxed">Set up rules that automatically create, send, and follow up on invoices. Once set, the dispatcher never has to manually track completed deliveries or chase payments.</p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {['Auto-create drafts', 'Auto-send invoices', 'Payment reminders', 'Stop on payment'].map(f => (
                        <span key={f} className="flex items-center gap-1 text-[10px] px-2.5 py-1 rounded-full bg-blue-500/12 border border-blue-500/20 text-blue-300 font-medium">
                          <CheckCircle className="w-2.5 h-2.5" />{f}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between mb-4">
                <p className="text-xs text-white/40 font-semibold uppercase tracking-wider">{automationRules.length} Rule{automationRules.length !== 1 ? 's' : ''}</p>
                <button
                  onClick={() => { setEditingRule(undefined); setShowAutomationForm(true); }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400 hover:bg-blue-500/25 text-xs font-semibold transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />Add Rule
                </button>
              </div>

              {automationRules.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-40 gap-3 border border-dashed border-white/10 rounded-2xl">
                  <Zap className="w-7 h-7 text-white/15" />
                  <div className="text-center">
                    <p className="text-sm text-white/25 font-semibold">No automation rules yet</p>
                    <p className="text-xs text-white/15 mt-1">Add a rule to automate your invoicing workflow</p>
                  </div>
                  <button
                    onClick={() => { setEditingRule(undefined); setShowAutomationForm(true); }}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400 hover:bg-blue-500/25 text-xs font-semibold transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />Add Your First Rule
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {automationRules.map(rule => (
                    <AutomationRuleCard
                      key={rule.id}
                      rule={rule}
                      onToggle={handleToggleRule}
                      onEdit={r => { setEditingRule(r); setShowAutomationForm(true); }}
                      onDelete={handleDeleteRule}
                    />
                  ))}
                </div>
              )}

              {/* Workflow illustration */}
              <div className="mt-6 bg-[#0d1117] border border-white/8 rounded-2xl p-5">
                <p className="text-xs font-bold text-white/50 uppercase tracking-wider mb-4">How Automation Works</p>
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { icon: Package, label: 'Delivery Completed', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
                    { icon: Sparkles, label: 'Draft Created', color: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
                    { icon: Send, label: 'Invoice Sent', color: 'text-violet-400 bg-violet-500/10 border-violet-500/20' },
                    { icon: Bell, label: 'Reminders Sent', color: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
                    { icon: CheckCircle2, label: 'Payment Received', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
                  ].map((step, i) => (
                    <div key={step.label} className="flex items-center gap-2">
                      <div className={cn('flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold', step.color)}>
                        <step.icon className="w-3.5 h-3.5" />
                        {step.label}
                      </div>
                      {i < 4 && <ChevronRight className="w-3.5 h-3.5 text-white/15 shrink-0" />}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

        </div>

        {/* ── Right Detail Panel ─────────────────────────────────────────────── */}
        {selectedInv && ['all', 'outstanding', 'paid', 'drafts', 'estimates'].includes(tab) && (
          <div className="w-80 xl:w-96 shrink-0 border-l border-white/8 bg-[#0a0d12] flex flex-col overflow-hidden">
            <InvoiceDetailPanel
              inv={selectedInv}
              onClose={() => setSelectedInv(null)}
              onPay={inv => { setPayTarget(inv); }}
              onEdit={id => navigate(`/invoices/${id}/edit`)}
              demoMode={demoMode}
              tenantId={tenantId}
            />
          </div>
        )}

      </div>
    </div>
  );
}
