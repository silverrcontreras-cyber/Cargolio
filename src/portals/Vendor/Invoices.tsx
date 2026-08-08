import { useEffect, useState, useCallback } from 'react';
import {
  FileText, DollarSign, Clock, CircleCheck as CheckCircle2, Download, Printer,
  Mail, CreditCard, ChevronDown, ChevronRight, Calendar,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';
import { useRegionalSettings } from '../../lib/regionalSettings';

interface Invoice {
  id: string;
  invoice_number: string;
  status: string;
  entity_name: string | null;
  entity_email: string | null;
  subtotal: number;
  tax_amount: number;
  total: number;
  amount_paid: number;
  balance_due: number;
  issue_date: string | null;
  due_date: string | null;
  paid_at: string | null;
  line_items: unknown;
  notes: string | null;
  created_at: string;
}

type Tab = 'all' | 'outstanding' | 'paid' | 'drafts';
type StatementPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'outstanding', label: 'Outstanding' },
  { key: 'paid', label: 'Paid' },
  { key: 'drafts', label: 'Drafts' },
];



const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-white/5 text-white/40', pending: 'bg-amber-500/10 text-amber-400',
  outstanding: 'bg-amber-500/10 text-amber-400', sent: 'bg-sky-500/10 text-sky-400',
  paid: 'bg-emerald-500/10 text-emerald-400', overdue: 'bg-red-500/10 text-red-400',
  cancelled: 'bg-white/5 text-white/40', partially_paid: 'bg-orange-500/10 text-orange-400',
};

export default function VendorInvoices() {
  const { vendor } = useVendorProfile();
  const { formatCurrency, formatDate } = useRegionalSettings();
  const formatMoney = (v: number) => formatCurrency(v);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [showStatement, setShowStatement] = useState<StatementPeriod | null>(null);

  const loadInvoices = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('invoices')
      .select('id, invoice_number, status, entity_name, entity_email, subtotal, tax_amount, total, amount_paid, balance_due, issue_date, due_date, paid_at, line_items, notes, created_at')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(200);
    setInvoices((data ?? []) as Invoice[]);
    const bal = (data ?? []).filter((i: Invoice) => i.status !== 'paid' && i.status !== 'cancelled')
      .reduce((sum, i) => sum + (i.balance_due || 0), 0);
    setBalance(bal);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { loadInvoices(); }, [loadInvoices]);

  const filtered = invoices.filter(i => {
    if (tab === 'outstanding') return ['pending', 'outstanding', 'overdue', 'partially_paid'].includes(i.status);
    if (tab === 'paid') return i.status === 'paid';
    if (tab === 'drafts') return i.status === 'draft';
    return true;
  });

  const totals = {
    outstanding: invoices.filter(i => ['pending', 'outstanding', 'overdue', 'partially_paid'].includes(i.status)).reduce((s, i) => s + i.balance_due, 0),
    paid: invoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.total, 0),
    count: invoices.length,
  };

  function downloadInvoicePDF(inv: Invoice) {
    const w = window.open('', '_blank', 'width=800,height=600');
    if (!w) return;
    const items = Array.isArray(inv.line_items) ? inv.line_items : [];
    w.document.write(`
      <html><head><title>Invoice ${inv.invoice_number}</title>
      <style>
        body { font-family: Inter, sans-serif; padding: 40px; color: #1a1a1a; }
        h1 { font-size: 24px; } .header { display: flex; justify-content: space-between; margin-bottom: 30px; }
        .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; }
        .total { font-size: 18px; font-weight: bold; margin-top: 20px; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        th, td { text-align: left; padding: 8px; border-bottom: 1px solid #eee; }
      </style></head><body>
      <div class="header"><div><h1>Invoice ${inv.invoice_number}</h1><p>Status: ${inv.status}</p></div>
      <div><p>Issue Date: ${formatDate(inv.issue_date)}</p><p>Due Date: ${formatDate(inv.due_date)}</p></div></div>
      <p><strong>Bill To:</strong> ${inv.entity_name ?? '—'}</p>
      <table><tr><th>Description</th><th>Qty</th><th>Price</th><th>Total</th></tr>
      ${items.map((it: Record<string, unknown>) => `<tr><td>${(it.description as string) ?? ''}</td><td>${(it.quantity as number) ?? 1}</td><td>$${((it.unit_price as number) ?? 0).toFixed(2)}</td><td>$${((it.total as number) ?? 0).toFixed(2)}</td></tr>`).join('')}
      </table>
      <div class="row"><span>Subtotal</span><span>${formatMoney(inv.subtotal)}</span></div>
      <div class="row"><span>Tax</span><span>${formatMoney(inv.tax_amount)}</span></div>
      <div class="row"><span>Amount Paid</span><span>${formatMoney(inv.amount_paid)}</span></div>
      <div class="total"><span>Balance Due: </span><span>${formatMoney(inv.balance_due)}</span></div>
      <script>window.print();</script>
      </body></html>`);
    w.document.close();
  }

  function emailInvoice(inv: Invoice) {
    const subject = `Invoice ${inv.invoice_number} from Cargolio`;
    const body = `Dear ${inv.entity_name ?? 'Customer'},\n\nPlease find your invoice ${inv.invoice_number} attached.\n\nAmount Due: ${formatMoney(inv.balance_due)}\nDue Date: ${formatDate(inv.due_date)}\n\nThank you for your business.`;
    window.location.href = `mailto:${inv.entity_email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  function payInvoice(inv: Invoice) {
    const w = window.open('', '_blank', 'width=500,height=400');
    if (!w) return;
    w.document.write(`
      <html><head><title>Pay Invoice ${inv.invoice_number}</title>
      <style>body{font-family:Inter,sans-serif;padding:40px;text-align:center}h1{margin-bottom:10px}.amt{font-size:32px;font-weight:bold;color:#0783d2;margin:20px 0}button{background:#0783d2;color:#fff;border:none;padding:12px 32px;border-radius:8px;font-size:16px;cursor:pointer}</style></head><body>
      <h1>Pay Invoice ${inv.invoice_number}</h1><p>Balance Due</p><div class="amt">${formatMoney(inv.balance_due)}</div>
      <p style="color:#666;margin-bottom:20px">Online payment processing</p>
      <button onclick="alert('Payment integration ready')">Pay Now</button></body></html>`);
    w.document.close();
  }

  function generateStatement(period: StatementPeriod) {
    const now = new Date();
    let from = new Date();
    if (period === 'daily') from.setDate(now.getDate() - 1);
    else if (period === 'weekly') from.setDate(now.getDate() - 7);
    else if (period === 'monthly') from.setMonth(now.getMonth() - 1);
    else if (period === 'quarterly') from.setMonth(now.getMonth() - 3);
    else if (period === 'annual') from.setFullYear(now.getFullYear() - 1);

    const periodInvoices = invoices.filter(i => new Date(i.created_at) >= from);
    const totalDue = periodInvoices.reduce((s, i) => s + i.balance_due, 0);
    const totalPaid = periodInvoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.total, 0);

    const w = window.open('', '_blank', 'width=800,height=600');
    if (!w) return;
    w.document.write(`
      <html><head><title>${period.charAt(0).toUpperCase() + period.slice(1)} Statement</title>
      <style>body{font-family:Inter,sans-serif;padding:40px}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #eee}.total{font-weight:bold;font-size:18px;margin-top:20px}</style></head><body>
      <h1>${period.charAt(0).toUpperCase() + period.slice(1)} Statement</h1>
      <p>${formatDate(from.toISOString())} – ${formatDate(now.toISOString())}</p>
      <table><tr><th>Invoice</th><th>Date</th><th>Status</th><th>Total</th><th>Balance</th></tr>
      ${periodInvoices.map(i => `<tr><td>${i.invoice_number}</td><td>${formatDate(i.issue_date)}</td><td>${i.status}</td><td>${formatMoney(i.total)}</td><td>${formatMoney(i.balance_due)}</td></tr>`).join('')}
      </table>
      <div class="total"><p>Total Paid: ${formatMoney(totalPaid)}</p><p>Total Outstanding: ${formatMoney(totalDue)}</p></div>
      <script>window.print();</script></body></html>`);
    w.document.close();
    setShowStatement(null);
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Invoices</h1>
        <p className="text-white/40 text-sm mt-1">View and manage invoices from your dispatch company.</p>
      </div>

      {/* Balance summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-4">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 flex items-center justify-center mb-3"><DollarSign className="w-4.5 h-4.5 text-emerald-400" /></div>
          <p className="text-xl font-bold text-white">{formatMoney(balance)}</p>
          <p className="text-[11px] text-white/40 mt-0.5">Current Balance</p>
        </div>
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-4">
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 flex items-center justify-center mb-3"><Clock className="w-4.5 h-4.5 text-amber-400" /></div>
          <p className="text-xl font-bold text-white">{formatMoney(totals.outstanding)}</p>
          <p className="text-[11px] text-white/40 mt-0.5">Outstanding</p>
        </div>
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-4">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 flex items-center justify-center mb-3"><CheckCircle2 className="w-4.5 h-4.5 text-emerald-400" /></div>
          <p className="text-xl font-bold text-white">{formatMoney(totals.paid)}</p>
          <p className="text-[11px] text-white/40 mt-0.5">Paid</p>
        </div>
      </div>

      {/* Statements dropdown */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1 bg-dark-900 border border-dark-700 rounded-lg p-1">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={cn('px-3 py-1.5 rounded-md text-xs font-semibold transition-all', tab === t.key ? 'bg-brand-500/15 text-brand-400' : 'text-white/50 hover:text-white')}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <button onClick={() => setShowStatement(showStatement ? null : 'monthly')}
            className="px-3 py-2 rounded-lg bg-dark-900 border border-dark-700 text-white/70 text-sm font-medium hover:text-white flex items-center gap-2 transition-colors">
            <Calendar className="w-4 h-4" /> Statements <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {showStatement && (
            <div className="absolute right-0 top-full mt-1 w-44 bg-dark-900 border border-dark-700 rounded-xl shadow-2xl z-50 overflow-hidden">
              {(['daily', 'weekly', 'monthly', 'quarterly', 'annual'] as StatementPeriod[]).map(p => (
                <button key={p} onClick={() => generateStatement(p)}
                  className="w-full px-3 py-2.5 text-sm text-white/70 hover:bg-white/5 hover:text-white text-left capitalize transition-colors">
                  {p} Statement
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Invoice list */}
      {loading ? <div className="text-white/30 text-sm text-center py-8">Loading...</div> :
       filtered.length === 0 ? (
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-12 text-center">
          <FileText className="w-10 h-10 text-white/10 mx-auto mb-3" />
          <p className="text-sm text-white/40">No invoices found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(inv => (
            <div key={inv.id} className="bg-dark-900 border border-dark-700 rounded-xl overflow-hidden">
              <button onClick={() => setExpanded(expanded === inv.id ? null : inv.id)}
                className="w-full px-4 py-3.5 flex items-center gap-3 hover:bg-white/4 transition-colors text-left">
                {expanded === inv.id ? <ChevronDown className="w-4 h-4 text-white/40 shrink-0" /> : <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />}
                <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0"><FileText className="w-4.5 h-4.5 text-white/30" /></div>
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-mono font-semibold text-white">{inv.invoice_number}</span>
                  <p className="text-xs text-white/40 mt-0.5">{formatDate(inv.issue_date)} • Due {formatDate(inv.due_date)}</p>
                </div>
                <span className="text-sm font-bold text-white hidden sm:block">{formatMoney(inv.balance_due)}</span>
                <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 capitalize', STATUS_BADGE[inv.status] ?? 'bg-white/5 text-white/40')}>{inv.status.replace('_', ' ')}</span>
              </button>

              {expanded === inv.id && (
                <div className="border-t border-dark-700 p-4 bg-dark-950/40">
                  <div className="grid sm:grid-cols-4 gap-3 mb-4">
                    <div><p className="text-[10px] font-semibold text-white/40 uppercase">Subtotal</p><p className="text-sm text-white/80">{formatMoney(inv.subtotal)}</p></div>
                    <div><p className="text-[10px] font-semibold text-white/40 uppercase">Tax</p><p className="text-sm text-white/80">{formatMoney(inv.tax_amount)}</p></div>
                    <div><p className="text-[10px] font-semibold text-white/40 uppercase">Amount Paid</p><p className="text-sm text-white/80">{formatMoney(inv.amount_paid)}</p></div>
                    <div><p className="text-[10px] font-semibold text-white/40 uppercase">Balance Due</p><p className="text-sm font-bold text-emerald-400">{formatMoney(inv.balance_due)}</p></div>
                  </div>

                  {/* Line items */}
                  {Array.isArray(inv.line_items) && (inv.line_items as Record<string, unknown>[]).length > 0 && (
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3 mb-4">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-2">Line Items</p>
                      {(inv.line_items as Record<string, unknown>[]).map((it, i) => (
                        <div key={i} className="flex justify-between text-sm py-1">
                          <span className="text-white/70">{(it.description as string) ?? `Item ${i + 1}`}</span>
                          <span className="text-white/50">{formatMoney((it.total as number) ?? 0)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => downloadInvoicePDF(inv)} className="px-3 py-2 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-xs font-medium hover:text-white hover:bg-dark-700 flex items-center gap-1.5 transition-colors">
                      <Download className="w-3.5 h-3.5" /> Download PDF
                    </button>
                    <button onClick={() => downloadInvoicePDF(inv)} className="px-3 py-2 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-xs font-medium hover:text-white hover:bg-dark-700 flex items-center gap-1.5 transition-colors">
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                    <button onClick={() => emailInvoice(inv)} className="px-3 py-2 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-xs font-medium hover:text-white hover:bg-dark-700 flex items-center gap-1.5 transition-colors">
                      <Mail className="w-3.5 h-3.5" /> Email
                    </button>
                    {inv.balance_due > 0 && inv.status !== 'paid' && inv.status !== 'cancelled' && (
                      <button onClick={() => payInvoice(inv)} className="px-3 py-2 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 flex items-center gap-1.5 transition-colors">
                        <CreditCard className="w-3.5 h-3.5" /> Pay Now
                      </button>
                    )}
                  </div>

                  {inv.status === 'overdue' && (
                    <div className="mt-3 flex items-center gap-2 text-xs text-amber-400 bg-amber-500/5 border border-amber-500/20 rounded-lg px-3 py-2">
                      <Clock className="w-3.5 h-3.5" /> Payment reminder: This invoice is past due.
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
