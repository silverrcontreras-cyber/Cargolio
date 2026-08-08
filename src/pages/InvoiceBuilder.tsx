import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, CreditCard as Edit3, Save, Send, Printer, Download, Link2, Plus, Trash2, Search, Upload, X, ChevronDown, Pen, Ban, CircleCheck as CheckCircle2, Mail, ChevronUp, MoveVertical as MoreVertical, Loader as Loader2, CreditCard, Package, Truck } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { downloadElementAsPDF, pdfFilename, pdfDate } from '../lib/pdfDownload';
import PrintPortal from '../components/PrintPortal';

// ── Types ──────────────────────────────────────────────────────────────────────

type InvoiceType = 'customer' | 'driver_payroll' | 'vendor' | 'expense' | 'credit_memo' | 'estimate';
type InvoiceStatus = 'draft' | 'pending' | 'outstanding' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled' | 'voided';
type DiscountType = 'fixed' | 'percentage';

interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  catalog_item_id?: string;
  pricing_method?: string;
}

interface BillingCatalogItem {
  id: string;
  name: string;
  description?: string;
  code?: string;
  unit_price: number;
  category?: string;
  taxable: boolean;
  active: boolean;
  pricing_method: string;
  base_rate: number;
  per_mile_rate: number;
  zone_rate: number;
  default_quantity: number;
}

interface ImportableDelivery {
  id: string;
  shipment_number: string;
  order_number: string;
  pickup_address: string;
  delivery_address: string;
  completed_at: string | null;
  assigned_driver_name: string | null;
  delivery_type: string | null;
  revenue: number;
  invoice_status: string;
  customer_name: string;
  vendor_company: string | null;
}

interface PaymentScheduleItem {
  id: string;
  description: string;
  due_date: string;
  amount: number;
  status: 'pending' | 'paid';
}

interface PaymentRecord {
  id: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  reference_number?: string;
  notes?: string;
}

interface InvoiceForm {
  // Company / From
  logo_url: string;
  company_name: string;
  company_address: string;
  from_email: string;
  from_phone: string;
  // Bill To
  entity_name: string;
  entity_email: string;
  bill_to_phone: string;
  entity_address: string;
  entity_type: string;
  entity_id: string;
  po_number: string;
  // Meta
  invoice_number: string;
  inv_type: InvoiceType;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string;
  payment_terms: string;
  currency: string;
  reference_number: string;
  service_date: string;
  // Shipment link
  linked_delivery_id: string;
  shipment_number: string;
  service_type: string;
  pickup_location: string;
  // Line items
  line_items: LineItem[];
  // Totals
  discount_amount: number;
  discount_type: DiscountType;
  tax_rate: number;
  amount_paid: number;
  payment_schedule: PaymentScheduleItem[];
  // Notes
  notes: string;
  terms_conditions: string;
  signature_data: string;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'MXN', 'JPY'];
const PAYMENT_TERMS_OPTS = ['Due on Receipt', 'Net 7', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90'];
const TAX_RATES = [0, 5, 7, 8, 8.875, 9, 9.5, 10, 13, 15, 20];
const INVOICE_TYPES: { value: InvoiceType; label: string }[] = [
  { value: 'customer',      label: 'Customer Invoice' },
  { value: 'driver_payroll', label: 'Driver Payroll' },
  { value: 'vendor',        label: 'Vendor Invoice' },
  { value: 'expense',       label: 'Expense Receipt' },
  { value: 'estimate',      label: 'Estimate / Quote' },
  { value: 'credit_memo',   label: 'Credit Memo' },
];

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft:          { label: 'Draft',          cls: 'bg-white/8 text-white/50 border-white/10' },
  pending:        { label: 'Pending',        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/25' },
  outstanding:    { label: 'Outstanding',    cls: 'bg-blue-500/15 text-blue-300 border-blue-500/25' },
  partially_paid: { label: 'Partial',        cls: 'bg-purple-500/15 text-purple-300 border-purple-500/25' },
  paid:           { label: 'Paid',           cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25' },
  overdue:        { label: 'Overdue',        cls: 'bg-red-500/15 text-red-300 border-red-500/25' },
  sent:           { label: 'Sent',           cls: 'bg-sky-500/15 text-sky-300 border-sky-500/25' },
  voided:         { label: 'Voided',         cls: 'bg-white/5 text-white/25 border-white/8' },
  cancelled:      { label: 'Cancelled',      cls: 'bg-white/5 text-white/25 border-white/8' },
};

const DEFAULT_TERMS = `Payment is due within the specified payment terms. Late payments may be subject to a 1.5% monthly interest charge.

All disputes must be raised within 30 days of invoice date. Thank you for your business.`;

function today() { return new Date().toISOString().slice(0, 10); }
function futureDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
function fmtDate(iso: string) {
  if (!iso) return '—';
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}
function fmtMoney(n: number, currency = 'USD') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(n);
}

const EMPTY_FORM: InvoiceForm = {
  logo_url: '', company_name: '', company_address: '', from_email: '', from_phone: '',
  entity_name: '', entity_email: '', bill_to_phone: '', entity_address: '',
  entity_type: 'customer', entity_id: '', po_number: '',
  invoice_number: '', inv_type: 'customer', status: 'draft',
  issue_date: today(), due_date: futureDate(30), payment_terms: 'Net 30',
  currency: 'USD', reference_number: '', service_date: '',
  linked_delivery_id: '', shipment_number: '', service_type: '', pickup_location: '',
  line_items: [{ id: '1', description: '', quantity: 1, unit_price: 0, total: 0 }],
  discount_amount: 0, discount_type: 'fixed', tax_rate: 9, amount_paid: 0,
  payment_schedule: [],
  notes: '', terms_conditions: DEFAULT_TERMS, signature_data: '',
};

// ── SignaturePad ───────────────────────────────────────────────────────────────

function SignaturePad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const lastPos = useRef<{ x: number; y: number } | null>(null);
  const hasData = !!value;

  useEffect(() => {
    if (!value || !canvasRef.current) return;
    const img = new Image();
    img.onload = () => canvasRef.current!.getContext('2d')!.drawImage(img, 0, 0);
    img.src = value;
  }, []);

  function getPos(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    const sx = c.width / r.width, sy = c.height / r.height;
    if ('touches' in e) return { x: (e.touches[0].clientX - r.left) * sx, y: (e.touches[0].clientY - r.top) * sy };
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }

  function startDraw(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    e.preventDefault();
    setDrawing(true);
    lastPos.current = getPos(e);
  }

  function draw(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    e.preventDefault();
    const ctx = canvasRef.current!.getContext('2d')!;
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(lastPos.current!.x, lastPos.current!.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPos.current = pos;
  }

  function endDraw() {
    if (!drawing) return;
    setDrawing(false);
    onChange(canvasRef.current?.toDataURL('image/png') ?? '');
  }

  function clear() {
    canvasRef.current!.getContext('2d')!.clearRect(0, 0, 600, 120);
    onChange('');
  }

  return (
    <div className="space-y-2">
      <div className="relative border border-dashed border-white/15 rounded-xl overflow-hidden bg-white/2 group">
        <canvas
          ref={canvasRef} width={600} height={120}
          className="w-full cursor-crosshair touch-none"
          onMouseDown={startDraw} onMouseMove={draw} onMouseUp={endDraw} onMouseLeave={endDraw}
          onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={endDraw}
        />
        {!hasData && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="text-xs text-white/20 flex items-center gap-1.5"><Pen className="w-3 h-3" /> Draw your signature here</p>
          </div>
        )}
      </div>
      {hasData && (
        <button onClick={clear} className="text-[11px] text-white/30 hover:text-white/60 transition-colors flex items-center gap-1">
          <X className="w-3 h-3" /> Clear signature
        </button>
      )}
    </div>
  );
}

// ── BillToSearch ───────────────────────────────────────────────────────────────

interface BillToResult { id: string; name: string; email: string; phone: string; address: string; type: string; po_number?: string; payment_terms?: string; }

function BillToSearch({
  value, tenantId, onSelect,
}: { value: string; tenantId: string | null; onSelect: (r: BillToResult & { name: string }) => void; }) {
  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<BillToResult[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => { setQuery(value); }, [value]);

  function handleChange(v: string) {
    setQuery(v);
    onSelect({ id: '', name: v, email: '', phone: '', address: '', type: 'customer' });
    clearTimeout(timer.current);
    if (!v.trim() || !tenantId) { setResults([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      setBusy(true);
      const [cr, vr, ar] = await Promise.all([
        supabase.from('customers').select('id, name, email, phone, address').ilike('name', `%${v}%`).eq('tenant_id', tenantId).limit(5),
        supabase.from('vendor_profiles').select('id, name, email, phone, address').ilike('name', `%${v}%`).limit(5),
        supabase.from('address_book').select('id, company_name, contact_name, phone, email, address, type').or(`company_name.ilike.%${v}%,contact_name.ilike.%${v}%`).eq('tenant_id', tenantId).limit(5),
      ]);
      const all: BillToResult[] = [
        ...(cr.data ?? []).map(r => ({ id: r.id as string, name: r.name as string, email: (r.email ?? '') as string, phone: (r.phone ?? '') as string, address: (r.address ?? '') as string, type: 'customer' })),
        ...(vr.data ?? []).map(r => ({ id: r.id as string, name: r.name as string, email: (r.email ?? '') as string, phone: (r.phone ?? '') as string, address: (r.address ?? '') as string, type: 'vendor' })),
        ...(ar.data ?? []).map(r => ({
          id: r.id as string,
          name: (r.company_name || r.contact_name || '') as string,
          email: (r.email ?? '') as string,
          phone: (r.phone ?? '') as string,
          address: (r.address ?? '') as string,
          type: (r.type ?? 'general') as string,
        })),
      ];
      setResults(all);
      setOpen(all.length > 0);
      setBusy(false);
    }, 300);
  }

  const typeColor = (t: string) => {
    if (t === 'customer') return 'bg-emerald-500/15 text-emerald-400';
    if (t === 'vendor') return 'bg-purple-500/15 text-purple-400';
    if (t === 'recipient') return 'bg-sky-500/15 text-sky-400';
    return 'bg-amber-500/15 text-amber-400';
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25 pointer-events-none" />
        <input
          value={query}
          onChange={e => handleChange(e.target.value)}
          onFocus={() => query && results.length > 0 && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          placeholder="Search recipients, vendors, address book, or enter manually…"
          className="w-full bg-black border border-white/10 rounded-xl py-2.5 pl-9 pr-9 text-sm text-white placeholder-white/40 outline-none focus:border-white/25 transition-all"
        />
        {busy && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30 animate-spin" />}
      </div>
      {open && results.length > 0 && (
        <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-[#0e1420] border border-blue-500/40 rounded-xl shadow-2xl overflow-hidden">
          {results.map(r => (
            <button key={r.id} onMouseDown={() => { onSelect(r); setQuery(r.name); setOpen(false); }}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors text-left">
              <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-[10px] font-bold', typeColor(r.type))}>
                {r.name.charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{r.name}</p>
                <p className="text-xs text-white/40 truncate">{r.email || r.phone || r.address}</p>
              </div>
              <span className="text-[10px] text-white/25 capitalize shrink-0">{r.type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── InvoiceDocument (preview + print) ─────────────────────────────────────────

function InvoiceDocument({ form, subtotal, discountAmt, taxAmt, total, balanceDue, payments }: {
  form: InvoiceForm; subtotal: number; discountAmt: number; taxAmt: number; total: number; balanceDue: number;
  payments?: PaymentRecord[];
}) {
  const statusMeta = STATUS_META[form.status] ?? STATUS_META.draft;

  return (
    <div style={{ fontFamily: 'system-ui, -apple-system, sans-serif', background: '#fff', color: '#111', padding: '48px', maxWidth: '816px', margin: '0 auto', boxSizing: 'border-box' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '40px' }}>
        <div>
          {form.logo_url ? (
            <img src={form.logo_url} alt="Logo" style={{ height: '48px', objectFit: 'contain', marginBottom: '12px' }} />
          ) : (
            <div style={{ fontSize: '22px', fontWeight: 900, letterSpacing: '-0.5px', color: '#0d1117', marginBottom: '4px' }}>
              {form.company_name || 'Cargolio'}
            </div>
          )}
          {form.company_name && form.logo_url && <div style={{ fontSize: '14px', fontWeight: 700, color: '#0d1117', marginBottom: '2px' }}>{form.company_name}</div>}
          <div style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.6' }}>
            {form.company_address && <div>{form.company_address}</div>}
            {form.from_email && <div>{form.from_email}</div>}
            {form.from_phone && <div>{form.from_phone}</div>}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '32px', fontWeight: 900, color: '#0d1117', letterSpacing: '-1px', marginBottom: '6px' }}>INVOICE</div>
          <div style={{ display: 'inline-block', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 700, background: form.status === 'paid' ? '#d1fae5' : form.status === 'overdue' ? '#fee2e2' : '#f1f5f9', color: form.status === 'paid' ? '#065f46' : form.status === 'overdue' ? '#991b1b' : '#475569', marginBottom: '10px' }}>
            {statusMeta.label.toUpperCase()}
          </div>
          <div style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.8' }}>
            <div><strong style={{ color: '#0d1117' }}>Invoice #</strong> {form.invoice_number}</div>
            <div><strong style={{ color: '#0d1117' }}>Date</strong> {fmtDate(form.issue_date)}</div>
            <div><strong style={{ color: '#0d1117' }}>Due</strong> {fmtDate(form.due_date)}</div>
            {form.reference_number && <div><strong style={{ color: '#0d1117' }}>Ref #</strong> {form.reference_number}</div>}
            {form.po_number && <div><strong style={{ color: '#0d1117' }}>PO #</strong> {form.po_number}</div>}
          </div>
        </div>
      </div>

      {/* Bill To + Shipment */}
      <div style={{ display: 'flex', gap: '40px', marginBottom: '36px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', marginBottom: '8px' }}>Bill To</div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: '#0d1117', marginBottom: '2px' }}>{form.entity_name || '—'}</div>
          <div style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.6' }}>
            {form.entity_email && <div>{form.entity_email}</div>}
            {form.bill_to_phone && <div>{form.bill_to_phone}</div>}
            {form.entity_address && <div>{form.entity_address}</div>}
            {form.po_number && <div>PO: {form.po_number}</div>}
          </div>
        </div>
        {(form.shipment_number || form.pickup_location || form.service_type) && (
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', marginBottom: '8px' }}>Shipment Details</div>
            <div style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.8' }}>
              {form.shipment_number && <div><strong style={{ color: '#0d1117' }}>Shipment #</strong> {form.shipment_number}</div>}
              {form.service_type && <div><strong style={{ color: '#0d1117' }}>Service</strong> {form.service_type}</div>}
              {form.pickup_location && <div><strong style={{ color: '#0d1117' }}>Pickup</strong> {form.pickup_location}</div>}
              {form.entity_address && form.shipment_number && <div><strong style={{ color: '#0d1117' }}>Delivery</strong> {form.entity_address}</div>}
              {form.service_date && <div><strong style={{ color: '#0d1117' }}>Service Date</strong> {fmtDate(form.service_date)}</div>}
            </div>
          </div>
        )}
      </div>

      {/* Line Items */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '24px', fontSize: '13px' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
            {['Description', 'Qty', 'Rate', 'Amount'].map((h, i) => (
              <th key={h} style={{ padding: '10px 8px', textAlign: i === 0 ? 'left' : 'right', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#94a3b8' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {form.line_items.filter(i => i.description).map((item, idx) => (
            <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#fff' : '#f8fafc' }}>
              <td style={{ padding: '10px 8px', color: '#1e293b' }}>{item.description}</td>
              <td style={{ padding: '10px 8px', textAlign: 'right', color: '#64748b' }}>{item.quantity}</td>
              <td style={{ padding: '10px 8px', textAlign: 'right', color: '#64748b' }}>{fmtMoney(item.unit_price, form.currency)}</td>
              <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 600, color: '#1e293b' }}>{fmtMoney(item.total, form.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '32px' }}>
        <div style={{ width: '260px' }}>
          {[
            { label: 'Subtotal', value: fmtMoney(subtotal, form.currency), bold: false },
            ...(discountAmt > 0 ? [{ label: `Discount${form.discount_type === 'percentage' ? ` (${form.discount_amount}%)` : ''}`, value: `−${fmtMoney(discountAmt, form.currency)}`, bold: false }] : []),
            ...(form.tax_rate > 0 ? [{ label: `Tax (${form.tax_rate}%)`, value: fmtMoney(taxAmt, form.currency), bold: false }] : []),
          ].map(row => (
            <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}>
              <span style={{ color: '#64748b' }}>{row.label}</span>
              <span style={{ color: '#1e293b', fontWeight: row.bold ? 700 : 400 }}>{row.value}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '2px solid #0d1117', fontSize: '15px', fontWeight: 700 }}>
            <span>Total</span><span>{fmtMoney(total, form.currency)}</span>
          </div>
          {form.amount_paid > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: '13px' }}>
              <span style={{ color: '#10b981' }}>Amount Paid</span>
              <span style={{ color: '#10b981', fontWeight: 600 }}>−{fmtMoney(form.amount_paid, form.currency)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', background: balanceDue > 0 ? '#fef2f2' : '#f0fdf4', margin: '0 -8px', padding: '10px 8px', borderRadius: '6px', fontSize: '15px', fontWeight: 800 }}>
            <span style={{ color: balanceDue > 0 ? '#991b1b' : '#065f46' }}>Balance Due</span>
            <span style={{ color: balanceDue > 0 ? '#991b1b' : '#065f46' }}>{fmtMoney(balanceDue, form.currency)}</span>
          </div>
        </div>
      </div>

      {/* Payment Schedule */}
      {form.payment_schedule.length > 0 && (
        <div style={{ marginBottom: '28px', padding: '16px', background: '#f8fafc', borderRadius: '8px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', marginBottom: '10px' }}>Payment Schedule</div>
          {form.payment_schedule.map(s => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #e2e8f0', fontSize: '13px' }}>
              <div>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>{s.description}</span>
                <span style={{ color: '#94a3b8', marginLeft: '8px' }}>Due {fmtDate(s.due_date)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{fmtMoney(s.amount, form.currency)}</span>
                <span style={{ padding: '1px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: 700, background: s.status === 'paid' ? '#d1fae5' : '#fef3c7', color: s.status === 'paid' ? '#065f46' : '#92400e' }}>{s.status === 'paid' ? 'PAID' : 'DUE'}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Payment History */}
      {payments && payments.length > 0 && (
        <div style={{ marginBottom: '28px', padding: '16px', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#16a34a', marginBottom: '10px' }}>Payment History</div>
          {payments.map(p => (
            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: '12px' }}>
              <span style={{ color: '#64748b' }}>{new Date(p.payment_date).toLocaleDateString()} · {p.payment_method}</span>
              <span style={{ fontWeight: 600, color: '#16a34a' }}>{fmtMoney(p.amount, form.currency)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Notes + Terms */}
      {(form.notes || form.terms_conditions) && (
        <div style={{ display: 'flex', gap: '32px', marginBottom: '28px' }}>
          {form.notes && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', marginBottom: '6px' }}>Notes</div>
              <p style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>{form.notes}</p>
            </div>
          )}
          {form.terms_conditions && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', marginBottom: '6px' }}>Terms & Conditions</div>
              <p style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>{form.terms_conditions}</p>
            </div>
          )}
        </div>
      )}

      {/* Signature */}
      {form.signature_data && (
        <div style={{ marginBottom: '28px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', marginBottom: '8px' }}>Authorized Signature</div>
          <img src={form.signature_data} alt="Signature" style={{ height: '60px', objectFit: 'contain' }} />
          <div style={{ borderTop: '1px solid #e2e8f0', marginTop: '4px', paddingTop: '4px', fontSize: '11px', color: '#94a3b8' }}>{form.company_name}</div>
        </div>
      )}

      {/* Footer */}
      <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '16px', textAlign: 'center', fontSize: '11px', color: '#94a3b8' }}>
        Thank you for your business · Generated by Cargolio Platform
      </div>
    </div>
  );
}

// ── Input helper ───────────────────────────────────────────────────────────────

const INP = 'w-full bg-black border border-white/10 rounded-xl py-2.5 px-3.5 text-sm text-white placeholder-white/40 outline-none focus:border-white/25 transition-all';
const LABEL = 'block text-[11px] font-semibold uppercase tracking-wider text-white/45 mb-1.5';
const SECTION = 'bg-[#0e1420] border border-blue-500/40 rounded-2xl p-6 space-y-4';

// ── Import Deliveries Modal ────────────────────────────────────────────────────

function ImportDeliveriesModal({ tenantId, onClose, onImport }: {
  tenantId: string | null;
  onClose: () => void;
  onImport: (deliveries: ImportableDelivery[]) => void;
}) {
  const [searchVendor, setSearchVendor] = useState('');
  const [vendorResults, setVendorResults] = useState<{ id: string; name: string; type: string }[]>([]);
  const [selectedVendor, setSelectedVendor] = useState<{ id: string; name: string; type: string } | null>(null);
  const [dateRange, setDateRange] = useState<'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'custom'>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [deliveries, setDeliveries] = useState<ImportableDelivery[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [showInvoiced, setShowInvoiced] = useState(false);
  const vendorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function searchVendors(v: string) {
    setSearchVendor(v);
    clearTimeout(vendorTimer.current);
    if (!v.trim() || !tenantId) { setVendorResults([]); return; }
    vendorTimer.current = setTimeout(async () => {
      const [cr, vr, ar] = await Promise.all([
        supabase.from('customers').select('id, name').ilike('name', `%${v}%`).eq('tenant_id', tenantId).limit(5),
        supabase.from('vendor_profiles').select('id, name').ilike('name', `%${v}%`).limit(5),
        supabase.from('address_book').select('id, company_name, type').or(`company_name.ilike.%${v}%,contact_name.ilike.%${v}%`).eq('tenant_id', tenantId).limit(5),
      ]);
      const all: { id: string; name: string; type: string }[] = [
        ...(cr.data ?? []).map(r => ({ id: r.id as string, name: r.name as string, type: 'customer' })),
        ...(vr.data ?? []).map(r => ({ id: r.id as string, name: r.name as string, type: 'vendor' })),
        ...(ar.data ?? []).map(r => ({ id: r.id as string, name: (r.company_name ?? '') as string, type: (r.type ?? 'general') as string })),
      ];
      setVendorResults(all);
    }, 300);
  }

  function getDateRange(): { start: string; end: string } {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    if (dateRange === 'today') return { start: todayStr, end: todayStr };
    if (dateRange === 'yesterday') {
      const y = new Date(now); y.setDate(y.getDate() - 1);
      const ys = y.toISOString().slice(0, 10);
      return { start: ys, end: ys };
    }
    if (dateRange === 'this_week') {
      const start = new Date(now); start.setDate(start.getDate() - start.getDay());
      return { start: start.toISOString().slice(0, 10), end: todayStr };
    }
    if (dateRange === 'last_week') {
      const start = new Date(now); start.setDate(start.getDate() - start.getDay() - 7);
      const end = new Date(start); end.setDate(end.getDate() + 6);
      return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
    }
    if (dateRange === 'this_month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start: start.toISOString().slice(0, 10), end: todayStr };
    }
    return { start: customStart, end: customEnd };
  }

  async function fetchDeliveries() {
    if (!tenantId) return;
    setLoading(true);
    const { start, end } = getDateRange();
    let query = supabase.from('delivery_orders')
      .select('id, shipment_number, order_number, pickup_address, delivery_address, completed_at, assigned_driver_name, delivery_type, revenue, invoice_status, customer_name, vendor_company')
      .eq('tenant_id', tenantId)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false });
    if (start) query = query.gte('completed_at', `${start}T00:00:00`);
    if (end) query = query.lte('completed_at', `${end}T23:59:59`);
    if (selectedVendor) {
      if (selectedVendor.type === 'customer') query = query.eq('customer_name', selectedVendor.name);
      else if (selectedVendor.type === 'vendor') query = query.eq('vendor_company', selectedVendor.name);
    }
    const { data } = await query;
    let filtered = (data ?? []) as ImportableDelivery[];
    if (!showInvoiced) {
      filtered = filtered.filter(d => d.invoice_status === 'not_invoiced');
    }
    setDeliveries(filtered);
    setSelected(new Set());
    setLoading(false);
  }

  useEffect(() => {
    if (selectedVendor || dateRange !== 'custom' || (customStart && customEnd)) {
      fetchDeliveries();
    }
  }, [selectedVendor, dateRange, customStart, customEnd, showInvoiced]);

  function toggleSelect(id: string) {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  function toggleAll() {
    if (deliveries.length > 0 && deliveries.every(d => selected.has(d.id))) {
      setSelected(new Set());
    } else {
      setSelected(new Set(deliveries.map(d => d.id)));
    }
  }

  const selectedDeliveries = deliveries.filter(d => selected.has(d.id));

  const statusColor = (s: string) => {
    if (s === 'invoiced') return 'bg-blue-500/15 text-blue-400';
    if (s === 'paid') return 'bg-emerald-500/15 text-emerald-400';
    if (s === 'draft_invoice') return 'bg-amber-500/15 text-amber-400';
    return 'bg-white/5 text-white/40';
  };
  const statusLabel = (s: string) => s.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-[#0e1420] border border-blue-500/40 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-500/40 shrink-0">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-sky-400" />
            <span className="text-sm font-bold text-white">Import Deliveries</span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="px-5 py-4 border-b border-blue-500/40 space-y-3 shrink-0">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/40 mb-1.5">Vendor or Recipient</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25 pointer-events-none" />
                <input
                  value={searchVendor}
                  onChange={e => searchVendors(e.target.value)}
                  placeholder="Search vendors, customers, or recipients…"
                  className="w-full bg-black border border-white/10 rounded-xl py-2.5 pl-9 pr-3 text-sm text-white placeholder-white/40 outline-none focus:border-white/25 transition-all"
                />
                {vendorResults.length > 0 && !selectedVendor && (
                  <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-[#0e1420] border border-blue-500/40 rounded-xl shadow-2xl overflow-hidden">
                    {vendorResults.map(r => (
                      <button key={r.id} onClick={() => { setSelectedVendor(r); setSearchVendor(r.name); setVendorResults([]); }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors text-left">
                        <span className="text-sm text-white font-medium">{r.name}</span>
                        <span className="text-[10px] text-white/25 capitalize ml-auto">{r.type}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {selectedVendor && (
                <button onClick={() => { setSelectedVendor(null); setSearchVendor(''); }}
                  className="mt-1.5 flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300">
                  <X className="w-3 h-3" /> Clear: {selectedVendor.name}
                </button>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/40 mb-1.5">Date Range</label>
              <select
                value={dateRange}
                onChange={e => setDateRange(e.target.value as typeof dateRange)}
                className="w-full bg-black border border-white/10 rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-white/25 transition-all"
              >
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="this_week">This Week</option>
                <option value="last_week">Last Week</option>
                <option value="this_month">This Month</option>
                <option value="custom">Custom Range</option>
              </select>
            </div>
          </div>
          {dateRange === 'custom' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/40 mb-1.5">Start Date</label>
                <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="w-full bg-black border border-white/10 rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-white/25 transition-all" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/40 mb-1.5">End Date</label>
                <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="w-full bg-black border border-white/10 rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-white/25 transition-all" />
              </div>
            </div>
          )}
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={showInvoiced} onChange={e => setShowInvoiced(e.target.checked)} className="w-3.5 h-3.5 rounded accent-brand-500 cursor-pointer" />
            <span className="text-xs text-white/50">Show Previously Invoiced Deliveries</span>
          </label>
        </div>

        {/* Deliveries table */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {loading ? (
            <div className="flex justify-center py-12">
              <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : deliveries.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <Truck className="w-8 h-8 text-white/15 mx-auto mb-2" />
              <p className="text-white/40 text-sm">No completed deliveries found for the selected filters.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-[#0e1420] border-b border-blue-500/40">
                <tr>
                  <th className="px-4 py-3 w-8">
                    <input type="checkbox" checked={deliveries.length > 0 && deliveries.every(d => selected.has(d.id))} onChange={toggleAll}
                      className="w-3.5 h-3.5 rounded accent-brand-500 cursor-pointer" />
                  </th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-left">Shipment #</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-left">Pickup</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-left">Delivery</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-left">Date</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-left">Driver</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-left">Type</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-right">Charge</th>
                  <th className="px-3 py-3 text-[10px] font-bold text-white/40 uppercase tracking-widest text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map(d => (
                  <tr key={d.id} className={cn('border-b border-blue-500/40 hover:bg-white/5 transition-colors', selected.has(d.id) && 'bg-brand-500/5')}>
                    <td className="px-4 py-3">
                      <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggleSelect(d.id)}
                        className="w-3.5 h-3.5 rounded accent-brand-500 cursor-pointer" />
                    </td>
                    <td className="px-3 py-3 text-white font-mono text-xs">{d.shipment_number}</td>
                    <td className="px-3 py-3 text-white/60 text-xs max-w-[120px] truncate">{d.pickup_address}</td>
                    <td className="px-3 py-3 text-white/60 text-xs max-w-[120px] truncate">{d.delivery_address}</td>
                    <td className="px-3 py-3 text-white/60 text-xs">{d.completed_at ? new Date(d.completed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}</td>
                    <td className="px-3 py-3 text-white/60 text-xs">{d.assigned_driver_name ?? '—'}</td>
                    <td className="px-3 py-3 text-white/60 text-xs">{d.delivery_type ?? '—'}</td>
                    <td className="px-3 py-3 text-right text-white font-medium text-xs">{fmtMoney(d.revenue || 0)}</td>
                    <td className="px-3 py-3 text-center">
                      <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-medium', statusColor(d.invoice_status))}>
                        {statusLabel(d.invoice_status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-4 border-t border-blue-500/40 shrink-0">
          <span className="text-xs text-white/40">
            {selected.size} selected · {fmtMoney(selectedDeliveries.reduce((s, d) => s + (d.revenue || 0), 0))}
          </span>
          <div className="flex gap-3">
            <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-white/60 hover:text-white hover:bg-white/5 transition-colors">
              Cancel
            </button>
            <button
              onClick={() => onImport(selectedDeliveries)}
              disabled={selected.size === 0}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-sm font-semibold disabled:opacity-40 transition-colors"
            >
              <Plus className="w-4 h-4" /> Add to Invoice
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function InvoiceBuilder() {
  const { id: invoiceId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [form, setForm] = useState<InvoiceForm>({ ...EMPTY_FORM });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('bank_transfer');
  const [payDate, setPayDate] = useState(today());
  const [payRef, setPayRef] = useState('');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [billingCatalog, setBillingCatalog] = useState<BillingCatalogItem[]>([]);
  const [showImportDeliveries, setShowImportDeliveries] = useState(false);

  // Computed totals
  const subtotal = form.line_items.reduce((s, i) => s + i.total, 0);
  const discountAmt = form.discount_type === 'percentage' ? subtotal * (form.discount_amount / 100) : form.discount_amount;
  const taxAmt = (subtotal - discountAmt) * (form.tax_rate / 100);
  const total = subtotal - discountAmt + taxAmt;
  const balanceDue = total - form.amount_paid;

  // ── PDF download effect ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!isDownloading || !previewRef.current) return;
    const el = previewRef.current;
    downloadElementAsPDF(el, pdfFilename('Invoice', form.invoice_number, pdfDate()))
      .finally(() => setIsDownloading(false));
  }, [isDownloading]);

  // ── Load data ────────────────────────────────────────────────────────────────
  const loadSettings = useCallback(async () => {
    if (!tenantId) return;
    // First try default_company_info table, fall back to app_settings
    const { data: dci } = await supabase.from('default_company_info').select('*').eq('tenant_id', tenantId).maybeSingle();
    if (dci) {
      setForm(prev => ({
        ...prev,
        company_name: prev.company_name || dci.company_name || '',
        company_address: prev.company_address || dci.company_address || '',
        from_email: prev.from_email || dci.from_email || '',
        from_phone: prev.from_phone || dci.from_phone || '',
        logo_url: prev.logo_url || dci.logo_url || '',
      }));
      return;
    }
    const { data } = await supabase.from('app_settings').select('key, value')
      .in('key', ['business_name', 'admin_email', 'support_phone', 'address', 'company_logo_url']);
    if (!data) return;
    const s = Object.fromEntries(data.map((r: { key: string; value: string }) => [r.key, r.value]));
    setForm(prev => ({
      ...prev,
      company_name: prev.company_name || s.business_name || '',
      company_address: prev.company_address || s.address || '',
      from_email: prev.from_email || s.admin_email || '',
      from_phone: prev.from_phone || s.support_phone || '',
      logo_url: prev.logo_url || s.company_logo_url || '',
    }));
  }, [tenantId]);

  const loadBillingCatalog = useCallback(async () => {
    if (!tenantId) return;
    const { data } = await supabase.from('invoice_items_catalog')
      .select('*').eq('active', true).order('name');
    if (data) setBillingCatalog(data as BillingCatalogItem[]);
  }, [tenantId]);

  const generateInvoiceNumber = useCallback(async (type: InvoiceType): Promise<string> => {
    const pfx = type === 'driver_payroll' ? 'PAY' : type === 'vendor' ? 'VEN' : type === 'expense' ? 'EXP' : type === 'estimate' ? 'EST' : type === 'credit_memo' ? 'CM' : 'INV';
    const year = new Date().getFullYear();
    const { count } = await supabase.from('invoices').select('*', { count: 'exact', head: true });
    const seq = String((count ?? 0) + 1).padStart(4, '0');
    return `${pfx}-${year}-${seq}`;
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      const shipmentId = searchParams.get('shipment');

      if (invoiceId) {
        // Edit existing invoice
        const { data } = await supabase.from('invoices').select('*').eq('id', invoiceId).maybeSingle();
        if (data) {
          setForm({
            ...EMPTY_FORM,
            logo_url: data.logo_url ?? '',
            company_name: data.company_name ?? '',
            company_address: data.company_address ?? '',
            from_email: data.from_email ?? '',
            from_phone: data.from_phone ?? '',
            entity_name: data.entity_name ?? '',
            entity_email: data.entity_email ?? '',
            bill_to_phone: data.bill_to_phone ?? '',
            entity_address: data.entity_address ?? '',
            entity_type: data.entity_type ?? 'customer',
            entity_id: data.entity_id ?? '',
            po_number: data.po_number ?? '',
            invoice_number: data.invoice_number ?? '',
            inv_type: data.inv_type ?? 'customer',
            status: data.status ?? 'draft',
            issue_date: data.issue_date?.slice(0, 10) ?? today(),
            due_date: data.due_date?.slice(0, 10) ?? futureDate(30),
            payment_terms: data.payment_terms ?? 'Net 30',
            currency: data.currency ?? 'USD',
            reference_number: data.reference_number ?? '',
            service_date: data.service_date?.slice(0, 10) ?? '',
            linked_delivery_id: data.linked_delivery_id ?? '',
            shipment_number: data.shipment_number ?? '',
            service_type: data.service_type ?? '',
            pickup_location: data.pickup_location ?? '',
            line_items: Array.isArray(data.line_items) && data.line_items.length > 0
              ? data.line_items
              : [{ id: '1', description: '', quantity: 1, unit_price: 0, total: 0 }],
            discount_amount: data.discount_amount ?? 0,
            discount_type: (data.discount_type ?? 'fixed') as DiscountType,
            tax_rate: data.tax_rate ?? 9,
            amount_paid: data.amount_paid ?? 0,
            payment_schedule: Array.isArray(data.payment_schedule) ? data.payment_schedule : [],
            notes: data.notes ?? '',
            terms_conditions: data.terms_conditions ?? DEFAULT_TERMS,
            signature_data: data.signature_data ?? '',
          });
          // Load payment history
          const { data: pmts } = await supabase.from('invoice_payments').select('*').eq('invoice_id', invoiceId).order('payment_date', { ascending: false });
          setPayments(pmts ?? []);
        }
      } else {
        // New invoice
        const invNum = await generateInvoiceNumber('customer');
        setForm(prev => ({ ...prev, invoice_number: invNum }));

        // Pre-fill from Ready-to-Invoice queue (vendor + deliveries + amount params)
        const vendorParam = searchParams.get('vendor');
        const deliveriesParam = searchParams.get('deliveries');
        const amountParam = searchParams.get('amount');
        if (vendorParam && deliveriesParam) {
          const deliveryIds = deliveriesParam.split(',').filter(Boolean);
          let lineItems: LineItem[] = [];
          if (tenantId && deliveryIds.length > 0) {
            const { data: dels } = await supabase
              .from('delivery_orders')
              .select('id, order_number, shipment_number, delivery_address, revenue, completed_at')
              .in('id', deliveryIds);
            lineItems = (dels ?? []).map((d, i) => ({
              id: `ready-${i}`,
              description: `Delivery ${d.shipment_number ?? d.order_number} — ${d.delivery_address ?? ''}`.trim().replace(/—\s*$/, ''),
              quantity: 1,
              unit_price: (d.revenue as number) ?? 0,
              total: (d.revenue as number) ?? 0,
            }));
          } else if (amountParam) {
            lineItems = [{
              id: 'ready-0',
              description: `Delivery Services — ${deliveryIds.length} completed deliveries`,
              quantity: deliveryIds.length,
              unit_price: parseFloat(amountParam) / Math.max(deliveryIds.length, 1),
              total: parseFloat(amountParam),
            }];
          }
          setForm(prev => ({
            ...prev,
            entity_name: vendorParam,
            entity_type: 'vendor',
            notes: `Auto-generated from ${deliveryIds.length} completed deliverie${deliveryIds.length !== 1 ? 's' : ''} for ${vendorParam}.`,
            line_items: lineItems.length > 0 ? lineItems : prev.line_items,
          }));
        }

        // Pre-fill from shipment if provided
        if (shipmentId) {
          const { data: sh } = await supabase.from('delivery_orders').select('*').eq('id', shipmentId).maybeSingle();
          if (sh) {
            setForm(prev => ({
              ...prev,
              entity_name: (sh.customer_name as string) ?? '',
              entity_type: 'customer',
              linked_delivery_id: sh.id as string,
              shipment_number: ((sh.tracking_number || sh.order_number) as string) ?? '',
              pickup_location: (sh.pickup_address as string) ?? '',
              entity_address: (sh.delivery_address as string) ?? '',
              service_date: sh.completed_at ? (sh.completed_at as string).slice(0, 10) : today(),
              reference_number: (sh.order_number as string) ?? '',
              line_items: [{
                id: '1',
                description: `Delivery Service — ${sh.order_number as string ?? ''}`.trim().replace(/—\s*$/, ''),
                quantity: 1,
                unit_price: (sh.revenue as number) ?? 0,
                total: (sh.revenue as number) ?? 0,
              }],
            }));
          }
        }
      }
      await loadSettings();
      await loadBillingCatalog();
      setLoading(false);
    }
    init();
  }, [invoiceId, searchParams, generateInvoiceNumber, loadSettings, loadBillingCatalog]);

  // ── Field helpers ────────────────────────────────────────────────────────────
  function setF<K extends keyof InvoiceForm>(k: K, v: InvoiceForm[K]) {
    setForm(prev => ({ ...prev, [k]: v }));
  }

  function updateLineItem(idx: number, field: keyof LineItem, val: string | number) {
    setForm(prev => {
      const items = [...prev.line_items];
      const item = { ...items[idx], [field]: val };
      item.total = item.quantity * item.unit_price;
      items[idx] = item;
      return { ...prev, line_items: items };
    });
  }

  function applyCatalogItem(idx: number, catalogItem: BillingCatalogItem) {
    setForm(prev => {
      const items = [...prev.line_items];
      const qty = catalogItem.default_quantity || 1;
      const rate = catalogItem.unit_price || 0;
      items[idx] = {
        ...items[idx],
        description: catalogItem.name,
        quantity: qty,
        unit_price: rate,
        total: qty * rate,
        catalog_item_id: catalogItem.id,
        pricing_method: catalogItem.pricing_method,
      };
      return { ...prev, line_items: items };
    });
  }

  function addLineItem() {
    setF('line_items', [...form.line_items, { id: String(Date.now()), description: '', quantity: 1, unit_price: 0, total: 0 }]);
  }

  function removeLineItem(idx: number) {
    if (form.line_items.length <= 1) return;
    setF('line_items', form.line_items.filter((_, i) => i !== idx));
  }

  function addScheduleItem() {
    const newItem: PaymentScheduleItem = { id: String(Date.now()), description: 'Installment', due_date: futureDate(30), amount: 0, status: 'pending' };
    setF('payment_schedule', [...form.payment_schedule, newItem]);
  }

  function updateScheduleItem(idx: number, field: keyof PaymentScheduleItem, val: string | number) {
    const items = [...form.payment_schedule];
    items[idx] = { ...items[idx], [field]: val };
    setF('payment_schedule', items);
  }

  // ── Save ────────────────────────────────────────────────────────────────────
  async function handleSave(targetStatus: InvoiceStatus = form.status) {
    if (!tenantId) { setToast('No company found — please log in.'); return; }
    setSaving(true);
    const payload = {
      tenant_id: tenantId,
      logo_url: form.logo_url || null,
      company_name: form.company_name || null,
      company_address: form.company_address || null,
      from_email: form.from_email || null,
      from_phone: form.from_phone || null,
      entity_name: form.entity_name,
      entity_email: form.entity_email || null,
      bill_to_phone: form.bill_to_phone || null,
      entity_address: form.entity_address || null,
      entity_type: form.entity_type,
      entity_id: form.entity_id || null,
      po_number: form.po_number || null,
      invoice_number: form.invoice_number,
      inv_type: form.inv_type,
      status: targetStatus,
      issue_date: form.issue_date,
      due_date: form.due_date,
      payment_terms: form.payment_terms,
      currency: form.currency,
      reference_number: form.reference_number || null,
      service_date: form.service_date || null,
      linked_delivery_id: form.linked_delivery_id || null,
      shipment_number: form.shipment_number || null,
      service_type: form.service_type || null,
      pickup_location: form.pickup_location || null,
      line_items: form.line_items.filter(i => i.description),
      subtotal,
      discount_amount: discountAmt,
      discount_type: form.discount_type,
      tax_rate: form.tax_rate,
      tax_amount: taxAmt,
      total,
      amount_paid: form.amount_paid,
      balance_due: balanceDue,
      payment_schedule: form.payment_schedule,
      notes: form.notes || null,
      terms_conditions: form.terms_conditions || null,
      signature_data: form.signature_data || null,
    };

    // Save default company info if checkbox is enabled
    if (saveAsDefault && tenantId) {
      await supabase.from('default_company_info').upsert({
        tenant_id: tenantId,
        logo_url: form.logo_url,
        company_name: form.company_name,
        company_address: form.company_address,
        from_email: form.from_email,
        from_phone: form.from_phone,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'tenant_id' });
    }

    const newInvoiceStatus = targetStatus === 'paid' ? 'paid' : targetStatus === 'draft' ? 'draft_invoice' : 'invoiced';

    if (invoiceId) {
      const { error } = await supabase.from('invoices').update(payload).eq('id', invoiceId);
      if (error) { setToast('Save failed. Please try again.'); setSaving(false); return; }
      // Update linked delivery orders' invoice status
      if (form.linked_delivery_id) {
        await supabase.from('delivery_orders').update({ invoice_id: invoiceId, invoice_status: newInvoiceStatus }).eq('id', form.linked_delivery_id);
      }
      setF('status', targetStatus);
    } else {
      const { data, error } = await supabase.from('invoices').insert(payload).select().maybeSingle();
      if (error || !data) { setToast('Save failed. Please try again.'); setSaving(false); return; }
      // Link shipment if applicable and update invoice status
      if (form.linked_delivery_id) {
        await supabase.from('delivery_orders').update({ invoice_id: data.id, invoice_status: newInvoiceStatus }).eq('id', form.linked_delivery_id);
      }
      // If created from Ready-to-Invoice queue, mark all bundled deliveries
      const deliveriesParam = searchParams.get('deliveries');
      if (deliveriesParam) {
        const ids = deliveriesParam.split(',').filter(Boolean);
        if (ids.length > 0) {
          await supabase.from('delivery_orders').update({ invoice_id: data.id, invoice_status: newInvoiceStatus }).in('id', ids);
        }
      }
      navigate(`/invoices/${data.id}/edit`, { replace: true });
    }
    setSaving(false);
    setToast(targetStatus === 'draft' ? 'Draft saved.' : targetStatus === 'paid' ? 'Invoice marked as paid.' : targetStatus === 'voided' ? 'Invoice voided.' : 'Invoice issued successfully.');
    setTimeout(() => setToast(''), 3500);
  }

  // ── Record Payment ────────────────────────────────────────────────────────────
  async function handleRecordPayment() {
    if (!invoiceId || !tenantId) return;
    const amount = parseFloat(payAmount);
    if (isNaN(amount) || amount <= 0) { setToast('Enter a valid payment amount.'); return; }
    const { data } = await supabase.from('invoice_payments').insert({
      invoice_id: invoiceId, tenant_id: tenantId,
      amount, payment_date: payDate, payment_method: payMethod, reference_number: payRef || null,
    }).select().maybeSingle();
    if (data) {
      setPayments(prev => [data as PaymentRecord, ...prev]);
      const newPaid = form.amount_paid + amount;
      const newStatus: InvoiceStatus = newPaid >= total ? 'paid' : 'partially_paid';
      setF('amount_paid', newPaid);
      await supabase.from('invoices').update({ amount_paid: newPaid, balance_due: total - newPaid, status: newStatus }).eq('id', invoiceId);
      setF('status', newStatus);
      setShowPayment(false);
      setPayAmount(''); setPayRef('');
      setToast('Payment recorded successfully.');
      setTimeout(() => setToast(''), 3000);
    }
  }

  // ── Logo Upload ───────────────────────────────────────────────────────────────
  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => setF('logo_url', (ev.target?.result as string) ?? '');
    reader.readAsDataURL(file);
  }

  // ── Copy Share Link ───────────────────────────────────────────────────────────
  function copyShareLink() {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setToast('Invoice link copied to clipboard.');
      setTimeout(() => setToast(''), 2500);
    });
  }

  // ── Type change → regenerate number ─────────────────────────────────────────
  async function handleTypeChange(t: InvoiceType) {
    setF('inv_type', t);
    if (!invoiceId) {
      const num = await generateInvoiceNumber(t);
      setF('invoice_number', num);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="w-6 h-6 text-brand-400 animate-spin" />
      </div>
    );
  }

  const statusMeta = STATUS_META[form.status] ?? STATUS_META.draft;
  const canIssue = form.status === 'draft' || form.status === 'pending';
  const canMarkPaid = ['pending', 'outstanding', 'partially_paid', 'overdue'].includes(form.status);
  const canVoid = !['voided', 'cancelled', 'paid'].includes(form.status);

  return (
    <div className="min-h-screen bg-[#060a0f]">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl bg-emerald-950 border border-emerald-700/50 text-emerald-300 text-sm font-medium shadow-xl animate-[slideUp_0.2s_ease-out]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Print portal */}
      {showPrint && (
        <PrintPortal onClose={() => setShowPrint(false)} title={`Invoice ${form.invoice_number}`} subtitle={`${form.entity_name}`}>
          <InvoiceDocument form={form} subtotal={subtotal} discountAmt={discountAmt} taxAmt={taxAmt} total={total} balanceDue={balanceDue} payments={payments} />
        </PrintPortal>
      )}

      {/* PDF offscreen */}
      {isDownloading && (
        <div ref={previewRef} aria-hidden="true" style={{ position: 'fixed', left: '-9999px', top: 0, zIndex: -1, width: '816px' }}>
          <InvoiceDocument form={form} subtotal={subtotal} discountAmt={discountAmt} taxAmt={taxAmt} total={total} balanceDue={balanceDue} payments={payments} />
        </div>
      )}

      {/* Record Payment Modal */}
      {showPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowPayment(false)} />
          <div className="relative bg-[#0d1117] border border-blue-500/40 rounded-2xl w-full max-w-sm shadow-2xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2"><CreditCard className="w-4 h-4 text-emerald-400" /> Record Payment</h3>
            <div>
              <label className={LABEL}>Amount</label>
              <input type="number" step="0.01" min="0" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder={`Max: ${fmtMoney(balanceDue, form.currency)}`} className={INP} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL}>Method</label>
                <select value={payMethod} onChange={e => setPayMethod(e.target.value)} className={cn(INP, 'cursor-pointer')}>
                  {['bank_transfer', 'credit_card', 'cash', 'check', 'zelle', 'paypal', 'stripe', 'other'].map(m => (
                    <option key={m} value={m}>{m.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL}>Date</label>
                <input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} className={INP} />
              </div>
            </div>
            <div>
              <label className={LABEL}>Reference / Transaction ID</label>
              <input value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="Optional" className={INP} />
            </div>
            <div className="flex gap-3 pt-1">
              <button onClick={handleRecordPayment} className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-400 transition-colors">Record Payment</button>
              <button onClick={() => setShowPayment(false)} className="px-4 py-2.5 rounded-xl bg-white/5 text-white/60 text-sm hover:bg-white/8 transition-colors">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Page Header ── */}
      <div className="sticky top-0 z-30 bg-[#060a0f]/95 backdrop-blur border-b border-blue-500/40">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
          {/* Left: back + title */}
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => navigate('/invoices')} className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors shrink-0">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-white font-bold text-sm">{form.invoice_number || 'New Invoice'}</span>
                <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-semibold border', statusMeta.cls)}>{statusMeta.label}</span>
              </div>
              <p className="text-xs text-white/30 truncate">{form.entity_name || 'No recipient set'}</p>
            </div>
          </div>

          {/* Center: mode toggle */}
          <div className="flex items-center bg-white/5 rounded-xl p-1 border border-white/8 shrink-0">
            {(['edit', 'preview'] as const).map(m => (
              <button key={m} onClick={() => setMode(m)}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all capitalize',
                  mode === m ? 'bg-brand-500 text-white shadow-sm' : 'text-white/40 hover:text-white')}>
                {m === 'edit' ? <Edit3 className="w-3 h-3" /> : <Eye className="w-3 h-3" />} {m}
              </button>
            ))}
          </div>

          {/* Right: actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => setShowPrint(true)} className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors" title="Print">
              <Printer className="w-4 h-4" />
            </button>
            <button onClick={() => setIsDownloading(true)} disabled={isDownloading} className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40" title="Download PDF">
              <Download className="w-4 h-4" />
            </button>
            <button onClick={copyShareLink} className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors" title="Copy link">
              <Link2 className="w-4 h-4" />
            </button>
            {form.entity_email && (
              <button onClick={() => { window.open(`mailto:${form.entity_email}?subject=Invoice ${form.invoice_number}&body=Please find your invoice attached.`); }}
                className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors" title="Email">
                <Mail className="w-4 h-4" />
              </button>
            )}
            <button onClick={() => handleSave('draft')} disabled={saving}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-500/40 text-white/60 hover:text-white hover:bg-white/5 text-xs font-semibold transition-all disabled:opacity-40">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save Draft
            </button>
            <div className="relative">
              <button onClick={() => setShowMenu(v => !v)}
                className="p-2 rounded-xl border border-blue-500/40 text-white/40 hover:text-white hover:bg-white/5 transition-colors">
                <MoreVertical className="w-4 h-4" />
              </button>
              {showMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                  <div className="absolute right-0 top-full mt-1 z-50 bg-[#0d1117] border border-blue-500/40 rounded-xl shadow-2xl w-48 overflow-hidden py-1">
                    {canIssue && <button className="w-full text-left px-4 py-2.5 text-sm text-white hover:bg-white/5 flex items-center gap-2" onClick={() => { setShowMenu(false); handleSave('outstanding'); }}><Send className="w-3.5 h-3.5 text-brand-400" /> Issue Invoice</button>}
                    {canMarkPaid && invoiceId && <button className="w-full text-left px-4 py-2.5 text-sm text-white hover:bg-white/5 flex items-center gap-2" onClick={() => { setShowMenu(false); setShowPayment(true); }}><CreditCard className="w-3.5 h-3.5 text-emerald-400" /> Record Payment</button>}
                    {canMarkPaid && <button className="w-full text-left px-4 py-2.5 text-sm text-white hover:bg-white/5 flex items-center gap-2" onClick={() => { setShowMenu(false); handleSave('paid'); }}><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Mark as Paid</button>}
                    {canVoid && <button className="w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/10 flex items-center gap-2" onClick={() => { setShowMenu(false); handleSave('voided'); }}><Ban className="w-3.5 h-3.5" /> Void Invoice</button>}
                  </div>
                </>
              )}
            </div>
            <button onClick={() => handleSave(canIssue ? 'outstanding' : form.status)} disabled={saving || !form.entity_name}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 text-dark-950 text-xs font-bold hover:bg-brand-400 transition-all disabled:opacity-40">
              {canIssue ? <><Send className="w-3.5 h-3.5" /> Issue</> : <><Save className="w-3.5 h-3.5" /> Save</>}
            </button>
          </div>
        </div>
      </div>

      {/* ── Preview Mode ── */}
      {mode === 'preview' && (
        <div className="py-8 px-4 bg-[#060a0f] min-h-screen">
          <div className="max-w-4xl mx-auto rounded-2xl overflow-hidden shadow-2xl border border-white/5">
            <InvoiceDocument form={form} subtotal={subtotal} discountAmt={discountAmt} taxAmt={taxAmt} total={total} balanceDue={balanceDue} payments={payments} />
          </div>
        </div>
      )}

      {/* ── Edit Mode ── */}
      {mode === 'edit' && (
        <div className="max-w-5xl mx-auto px-6 py-6 space-y-5">

          {/* Ready-to-Invoice auto-populated banner */}
          {searchParams.get('vendor') && searchParams.get('deliveries') && (
            <div className="flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-emerald-500/8 border border-emerald-500/25">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <Package className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-emerald-400">Auto-populated from Completed Deliveries</p>
                <p className="text-[11px] text-emerald-400/60 mt-0.5">
                  {searchParams.get('deliveries')?.split(',').length ?? 0} deliveries for <strong>{searchParams.get('vendor')}</strong> have been added as line items. Review and edit before issuing.
                </p>
              </div>
            </div>
          )}

          {/* ── From + Invoice Identity ── */}
          <div className="grid grid-cols-5 gap-5">
            {/* From (left) */}
            <div className={cn(SECTION, 'col-span-2')}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-widest text-white/40">From</p>
              </div>
              {/* Logo */}
              <div className="flex items-center gap-3">
                {form.logo_url ? (
                  <div className="relative group">
                    <img src={form.logo_url} alt="Logo" className="h-12 w-24 object-contain rounded-lg border border-white/10 bg-white/5" />
                    <button onClick={() => setF('logo_url', '')} className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white items-center justify-center hidden group-hover:flex text-[10px]"><X className="w-2.5 h-2.5" /></button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-white/15 text-white/30 hover:text-white/60 hover:border-white/25 cursor-pointer transition-all text-xs">
                    <Upload className="w-3.5 h-3.5" /> Upload Logo
                    <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                  </label>
                )}
              </div>
              <div className="space-y-3">
                <div>
                  <label className={LABEL}>Company Name</label>
                  <input value={form.company_name} onChange={e => setF('company_name', e.target.value)} placeholder="Your Company" className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Address</label>
                  <textarea value={form.company_address} onChange={e => setF('company_address', e.target.value)} placeholder="123 Main St, City, State" rows={2} className={cn(INP, 'resize-none')} />
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <div>
                    <label className={LABEL}>Email</label>
                    <input type="email" value={form.from_email} onChange={e => setF('from_email', e.target.value)} placeholder="billing@company.com" className={INP} />
                  </div>
                  <div>
                    <label className={LABEL}>Phone</label>
                    <input type="tel" value={form.from_phone} onChange={e => setF('from_phone', e.target.value)} placeholder="+1 555-000-0000" className={INP} />
                  </div>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input type="checkbox" checked={saveAsDefault} onChange={e => setSaveAsDefault(e.target.checked)} className="w-3.5 h-3.5 rounded accent-brand-500 cursor-pointer" />
                <span className="text-xs text-white/50">Save as Default Company Information</span>
              </label>
            </div>

            {/* Invoice Meta (right) */}
            <div className={cn(SECTION, 'col-span-3')}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-widest text-white/40">Invoice Details</p>
                <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-semibold border', statusMeta.cls)}>{statusMeta.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL}>Invoice Number</label>
                  <input value={form.invoice_number} onChange={e => setF('invoice_number', e.target.value)} className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Invoice Type</label>
                  <select value={form.inv_type} onChange={e => handleTypeChange(e.target.value as InvoiceType)} className={cn(INP, 'cursor-pointer')}>
                    {INVOICE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LABEL}>Issue Date</label>
                  <input type="date" value={form.issue_date} onChange={e => setF('issue_date', e.target.value)} className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Due Date</label>
                  <input type="date" value={form.due_date} onChange={e => setF('due_date', e.target.value)} className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Payment Terms</label>
                  <select value={form.payment_terms} onChange={e => setF('payment_terms', e.target.value)} className={cn(INP, 'cursor-pointer')}>
                    {PAYMENT_TERMS_OPTS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LABEL}>Currency</label>
                  <select value={form.currency} onChange={e => setF('currency', e.target.value)} className={cn(INP, 'cursor-pointer')}>
                    {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LABEL}>Reference #</label>
                  <input value={form.reference_number} onChange={e => setF('reference_number', e.target.value)} placeholder="PO / Order ref" className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Service Date</label>
                  <input type="date" value={form.service_date} onChange={e => setF('service_date', e.target.value)} className={INP} />
                </div>
              </div>
            </div>
          </div>

          {/* ── Bill To ── */}
          <div className={SECTION}>
            <p className="text-xs font-bold uppercase tracking-widest text-white/40">Bill To</p>
            <BillToSearch value={form.entity_name} tenantId={tenantId}
              onSelect={r => setForm(prev => ({ ...prev, entity_name: r.name, entity_email: r.email, bill_to_phone: r.phone, entity_address: r.address, entity_type: r.type, entity_id: r.id, po_number: r.po_number || prev.po_number, payment_terms: r.payment_terms || prev.payment_terms }))} />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL}>Name *</label>
                <input value={form.entity_name} onChange={e => setF('entity_name', e.target.value)} placeholder="Company or person" className={INP} />
              </div>
              <div>
                <label className={LABEL}>Email</label>
                <input type="email" value={form.entity_email} onChange={e => setF('entity_email', e.target.value)} placeholder="billing@recipient.com" className={INP} />
              </div>
              <div>
                <label className={LABEL}>Phone</label>
                <input type="tel" value={form.bill_to_phone} onChange={e => setF('bill_to_phone', e.target.value)} placeholder="+1 555-000-0000" className={INP} />
              </div>
              <div>
                <label className={LABEL}>PO Number</label>
                <input value={form.po_number} onChange={e => setF('po_number', e.target.value)} placeholder="Customer PO #" className={INP} />
              </div>
              <div className="col-span-2">
                <label className={LABEL}>Address</label>
                <input value={form.entity_address} onChange={e => setF('entity_address', e.target.value)} placeholder="Billing address" className={INP} />
              </div>
            </div>
          </div>

          {/* ── Shipment Info (if linked) ── */}
          {(form.linked_delivery_id || form.shipment_number) && (
            <div className={cn(SECTION, 'border-blue-500/40 bg-sky-500/5')}>
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-sky-400 shrink-0" />
                <p className="text-xs font-bold uppercase tracking-widest text-sky-400">Linked Shipment</p>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={LABEL}>Shipment #</label>
                  <input value={form.shipment_number} onChange={e => setF('shipment_number', e.target.value)} placeholder="Tracking number" className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Service Type</label>
                  <input value={form.service_type} onChange={e => setF('service_type', e.target.value)} placeholder="e.g. Standard Delivery" className={INP} />
                </div>
                <div>
                  <label className={LABEL}>Pickup Location</label>
                  <input value={form.pickup_location} onChange={e => setF('pickup_location', e.target.value)} placeholder="Pickup address" className={INP} />
                </div>
              </div>
            </div>
          )}

          {/* ── Line Items ── */}
          <div className={SECTION}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Line Items</p>
              <div className="flex items-center gap-3">
                <button onClick={() => setShowImportDeliveries(true)} className="flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 transition-colors font-medium">
                  <Truck className="w-3.5 h-3.5" /> Import Deliveries
                </button>
                <button onClick={addLineItem} className="flex items-center gap-1 text-xs text-brand-400 hover:text-brand-300 transition-colors font-medium">
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-blue-500/40">
                    {['Description', 'Qty', 'Rate', 'Amount', ''].map((h, i) => (
                      <th key={i} className={cn('pb-2 text-[10px] font-semibold uppercase tracking-wider text-white/30', i === 0 ? 'text-left' : i < 4 ? 'text-right' : '')}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {form.line_items.map((item, idx) => (
                    <tr key={item.id} className="border-b border-blue-500/40 last:border-0">
                      <td className="py-2 pr-3">
                        <div className="relative">
                          <input value={item.description} onChange={e => updateLineItem(idx, 'description', e.target.value)} placeholder="Item description or select from catalog" className={cn(INP, 'py-2')} />
                          {billingCatalog.length > 0 && (
                            <select
                              className="absolute right-1 top-1/2 -translate-y-1/2 bg-black border border-white/10 rounded-lg text-[10px] text-white/60 px-1.5 py-1 cursor-pointer outline-none hover:text-white/90 transition-colors"
                              value=""
                              onChange={e => {
                                const cat = billingCatalog.find(c => c.id === e.target.value);
                                if (cat) applyCatalogItem(idx, cat);
                              }}
                            >
                              <option value="">Catalog…</option>
                              {billingCatalog.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-3 w-20">
                        <input type="number" min="0" step="1" value={item.quantity} onChange={e => updateLineItem(idx, 'quantity', parseFloat(e.target.value) || 0)} className={cn(INP, 'py-2 text-right')} />
                      </td>
                      <td className="py-2 pr-3 w-28">
                        <input type="number" min="0" step="0.01" value={item.unit_price} onChange={e => updateLineItem(idx, 'unit_price', parseFloat(e.target.value) || 0)} className={cn(INP, 'py-2 text-right')} />
                      </td>
                      <td className="py-2 pr-3 w-28 text-right">
                        <span className="text-white font-semibold">{fmtMoney(item.total, form.currency)}</span>
                      </td>
                      <td className="py-2 w-8 text-center">
                        <button onClick={() => removeLineItem(idx)} className="p-1 rounded-lg text-white/20 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Totals + Tax/Discount ── */}
          <div className="grid grid-cols-5 gap-5">
            {/* Tax + Discount controls (left) */}
            <div className={cn(SECTION, 'col-span-2 space-y-3')}>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Adjustments</p>
              <div>
                <label className={LABEL}>Tax Rate</label>
                <select value={form.tax_rate} onChange={e => setF('tax_rate', parseFloat(e.target.value))} className={cn(INP, 'cursor-pointer')}>
                  {TAX_RATES.map(r => <option key={r} value={r}>{r === 0 ? 'No Tax' : `${r}%`}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL}>Discount</label>
                <div className="flex gap-2">
                  <input type="number" min="0" step="0.01" value={form.discount_amount} onChange={e => setF('discount_amount', parseFloat(e.target.value) || 0)} placeholder="0" className={cn(INP, 'flex-1')} />
                  <select value={form.discount_type} onChange={e => setF('discount_type', e.target.value as DiscountType)} className={cn(INP, 'w-24 cursor-pointer')}>
                    <option value="fixed">$</option>
                    <option value="percentage">%</option>
                  </select>
                </div>
              </div>
              {invoiceId && (
                <div>
                  <label className={LABEL}>Amount Paid</label>
                  <input type="number" min="0" step="0.01" value={form.amount_paid} onChange={e => setF('amount_paid', parseFloat(e.target.value) || 0)} className={INP} />
                </div>
              )}
            </div>

            {/* Totals summary (right) */}
            <div className={cn(SECTION, 'col-span-3')}>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Summary</p>
              <div className="space-y-2">
                {[
                  { label: 'Subtotal', value: fmtMoney(subtotal, form.currency), cls: 'text-white/70' },
                  ...(discountAmt > 0 ? [{ label: `Discount${form.discount_type === 'percentage' ? ` (${form.discount_amount}%)` : ''}`, value: `−${fmtMoney(discountAmt, form.currency)}`, cls: 'text-amber-400' }] : []),
                  ...(form.tax_rate > 0 ? [{ label: `Tax (${form.tax_rate}%)`, value: fmtMoney(taxAmt, form.currency), cls: 'text-white/70' }] : []),
                ].map(row => (
                  <div key={row.label} className="flex items-center justify-between py-1 border-b border-blue-500/40 text-sm">
                    <span className="text-white/50">{row.label}</span>
                    <span className={row.cls}>{row.value}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between py-2 border-b-2 border-white/20 text-base font-bold">
                  <span className="text-white">Total</span>
                  <span className="text-white">{fmtMoney(total, form.currency)}</span>
                </div>
                {form.amount_paid > 0 && (
                  <div className="flex items-center justify-between py-1 text-sm">
                    <span className="text-emerald-400">Amount Paid</span>
                    <span className="text-emerald-400 font-medium">−{fmtMoney(form.amount_paid, form.currency)}</span>
                  </div>
                )}
                <div className={cn('flex items-center justify-between py-3 px-4 rounded-xl text-base font-bold',
                  balanceDue > 0 ? 'bg-red-500/10 border border-red-500/20' : 'bg-emerald-500/10 border border-emerald-500/20')}>
                  <span className={balanceDue > 0 ? 'text-red-300' : 'text-emerald-300'}>Balance Due</span>
                  <span className={balanceDue > 0 ? 'text-red-300' : 'text-emerald-300'}>{fmtMoney(balanceDue, form.currency)}</span>
                </div>
                {invoiceId && canMarkPaid && (
                  <button onClick={() => setShowPayment(true)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-emerald-500/25 text-emerald-400 text-sm font-semibold hover:bg-emerald-500/10 transition-colors">
                    <CreditCard className="w-4 h-4" /> Record Payment
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* ── Payment History ── */}
          {payments.length > 0 && (
            <div className={SECTION}>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Payment History</p>
              <div className="space-y-2">
                {payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between py-2.5 px-4 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div>
                        <p className="text-sm text-white font-medium">{fmtMoney(p.amount, form.currency)}</p>
                        <p className="text-xs text-white/40">{p.payment_method.replace('_', ' ')} · {p.reference_number && `Ref: ${p.reference_number}`}</p>
                      </div>
                    </div>
                    <span className="text-xs text-white/40">{fmtDate(p.payment_date)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Payment Schedule ── */}
          <div className={SECTION}>
            <button className="w-full flex items-center justify-between" onClick={() => setScheduleOpen(v => !v)}>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Payment Schedule</p>
              {scheduleOpen ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
            </button>
            {scheduleOpen && (
              <div className="space-y-3 pt-2">
                {form.payment_schedule.map((s, idx) => (
                  <div key={s.id} className="grid grid-cols-[1fr_120px_140px_90px_32px] gap-2 items-center">
                    <input value={s.description} onChange={e => updateScheduleItem(idx, 'description', e.target.value)} placeholder="Milestone description" className={cn(INP, 'py-2')} />
                    <input type="number" min="0" step="0.01" value={s.amount} onChange={e => updateScheduleItem(idx, 'amount', parseFloat(e.target.value) || 0)} className={cn(INP, 'py-2')} />
                    <input type="date" value={s.due_date} onChange={e => updateScheduleItem(idx, 'due_date', e.target.value)} className={cn(INP, 'py-2')} />
                    <select value={s.status} onChange={e => updateScheduleItem(idx, 'status', e.target.value)} className={cn(INP, 'py-2 cursor-pointer')}>
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                    </select>
                    <button onClick={() => setF('payment_schedule', form.payment_schedule.filter((_, i) => i !== idx))} className="p-1 rounded-lg text-white/20 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button onClick={addScheduleItem} className="flex items-center gap-1 text-xs text-brand-400 hover:text-brand-300 transition-colors font-medium pt-1">
                  <Plus className="w-3.5 h-3.5" /> Add Installment
                </button>
              </div>
            )}
          </div>

          {/* ── Notes + Terms ── */}
          <div className="grid grid-cols-2 gap-5">
            <div className={SECTION}>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Notes</p>
              <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Additional notes for the recipient…" rows={4} className={cn(INP, 'resize-none')} />
            </div>
            <div className={SECTION}>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40">Terms &amp; Conditions</p>
              <textarea value={form.terms_conditions} onChange={e => setF('terms_conditions', e.target.value)} rows={4} className={cn(INP, 'resize-none')} />
            </div>
          </div>

          {/* ── Signature ── */}
          <div className={SECTION}>
            <p className="text-xs font-bold uppercase tracking-widest text-white/40 mb-1">Authorized Signature</p>
            <SignaturePad value={form.signature_data} onChange={v => setF('signature_data', v)} />
          </div>

          {/* ── Bottom Save Bar ── */}
          <div className="flex items-center justify-end gap-3 pb-8">
            <button onClick={() => navigate('/invoices')} className="px-5 py-2.5 rounded-xl text-white/40 hover:text-white hover:bg-white/5 text-sm font-medium transition-colors">
              Cancel
            </button>
            {showImportDeliveries && (
              <ImportDeliveriesModal
                tenantId={tenantId}
                onClose={() => setShowImportDeliveries(false)}
                onImport={(deliveries) => {
                  const newItems: LineItem[] = deliveries.map(d => ({
                    id: crypto.randomUUID(),
                    description: `Delivery ${d.shipment_number} — ${d.pickup_address.substring(0, 30)} → ${d.delivery_address.substring(0, 30)}`,
                    quantity: 1,
                    unit_price: d.revenue || 0,
                    total: d.revenue || 0,
                    catalog_item_id: d.id,
                  }));
                  setForm(prev => ({ ...prev, line_items: [...prev.line_items, ...newItems] }));
                  setShowImportDeliveries(false);
                  setToast(`${deliveries.length} deliver${deliveries.length === 1 ? 'y' : 'ies'} imported as line items`);
                }}
              />
            )}
            <button onClick={() => handleSave('draft')} disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-blue-500/40 text-white/60 hover:text-white hover:bg-white/5 text-sm font-semibold transition-all disabled:opacity-40">
              <Save className="w-4 h-4" /> Save Draft
            </button>
            <button onClick={() => handleSave('draft')} disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-blue-500/40 text-white/60 hover:text-white hover:bg-white/5 text-sm font-semibold transition-all disabled:opacity-40">
              <Save className="w-4 h-4" /> Save Draft
            </button>
            <button onClick={() => handleSave(canIssue ? 'outstanding' : form.status)} disabled={saving || !form.entity_name}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 text-dark-950 text-sm font-bold hover:bg-brand-400 transition-all disabled:opacity-40">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : canIssue ? <Send className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {canIssue ? 'Issue Invoice' : 'Save Invoice'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}