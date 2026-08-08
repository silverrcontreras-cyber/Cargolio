import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CreditCard, DollarSign, TrendingUp, Receipt } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import type { TenantInfo } from './TenantWorkspaceLayout';

interface BillingRow {
  id: string;
  event_type: string;
  description: string | null;
  amount: number | null;
  created_at: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string | null;
  customer_name: string | null;
  total_amount: number | null;
  status: string;
  created_at: string;
}

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const STATUS_BADGE: Record<string, string> = {
  paid: 'bg-emerald-500/10 text-emerald-400', completed: 'bg-emerald-500/10 text-emerald-400',
  pending: 'bg-amber-500/10 text-amber-400', open: 'bg-blue-500/10 text-blue-400',
  overdue: 'bg-red-500/10 text-red-400', draft: 'bg-white/5 text-white/40',
  cancelled: 'bg-red-500/10 text-red-400', void: 'bg-red-500/10 text-red-400',
};

export default function TenantBilling() {
  const { tenant } = useOutletContext<{ tenant: TenantInfo }>();
  const [events, setEvents] = useState<BillingRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ totalBilled: 0, totalPaid: 0, outstanding: 0, invoiceCount: 0 });

  useEffect(() => {
    if (!tenant?.id) return;
    const tid = tenant.id;
    async function load() {
      const [billEv, inv] = await Promise.all([
        supabase.from('billing_events').select('id, event_type, description, amount, created_at').eq('tenant_id', tid).order('created_at', { ascending: false }).limit(15),
        supabase.from('invoices').select('id, invoice_number, customer_name, total_amount, status, created_at').eq('tenant_id', tid).order('created_at', { ascending: false }).limit(15),
      ]);
      setEvents((billEv.data ?? []) as BillingRow[]);
      setInvoices((inv.data ?? []) as InvoiceRow[]);

      const allInv = (await supabase.from('invoices').select('total_amount, status').eq('tenant_id', tid)).data as { total_amount: number | null; status: string }[] ?? [];
      const totalBilled = allInv.reduce((s, i) => s + (Number(i.total_amount) || 0), 0);
      const totalPaid = allInv.filter(i => i.status === 'paid' || i.status === 'completed').reduce((s, i) => s + (Number(i.total_amount) || 0), 0);
      const outstanding = allInv.filter(i => i.status === 'open' || i.status === 'pending' || i.status === 'overdue').reduce((s, i) => s + (Number(i.total_amount) || 0), 0);
      setStats({ totalBilled, totalPaid, outstanding, invoiceCount: allInv.length });
      setLoading(false);
    }
    load();
  }, [tenant?.id]);

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  const cards = [
    { label: 'Total Billed', value: `$${stats.totalBilled.toFixed(2)}`, icon: DollarSign, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Total Paid', value: `$${stats.totalPaid.toFixed(2)}`, icon: TrendingUp, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Outstanding', value: `$${stats.outstanding.toFixed(2)}`, icon: CreditCard, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { label: 'Invoices', value: stats.invoiceCount, icon: Receipt, color: 'text-white', bg: 'bg-white/5' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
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
        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2a2a2a]"><h2 className="text-sm font-semibold text-white">Recent Invoices</h2></div>
          {invoices.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No invoices yet</p> : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-[#2a2a2a]">
                {invoices.map(i => (
                  <tr key={i.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3 font-mono text-white/90">{i.invoice_number ?? '—'}</td>
                    <td className="px-4 py-3 text-white/50">{i.customer_name ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded capitalize', STATUS_BADGE[i.status] ?? 'bg-white/5 text-white/40')}>{i.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-400 font-medium">{i.total_amount != null ? `$${Number(i.total_amount).toFixed(2)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2a2a2a]"><h2 className="text-sm font-semibold text-white">Billing Events</h2></div>
          {events.length === 0 ? <p className="text-sm text-white/20 text-center py-8">No billing events yet</p> : (
            <div className="divide-y divide-[#2a2a2a]">
              {events.map(e => (
                <div key={e.id} className="px-4 py-3 flex items-center gap-3">
                  <CreditCard className="w-3.5 h-3.5 text-white/20 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white/80 truncate">{e.description ?? e.event_type}</p>
                    <p className="text-[10px] text-white/30">{fmtDate(e.created_at)}</p>
                  </div>
                  {e.amount != null && <span className="text-sm font-semibold text-emerald-400 shrink-0">${Number(e.amount).toFixed(2)}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
