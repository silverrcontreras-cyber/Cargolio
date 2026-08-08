import { useState, useEffect } from 'react';
import { Search, Phone, Mail, MapPin, X, Plus, User, CircleCheck as CheckCircle2, Landmark, ShieldCheck, Save, Loader as Loader2, Eye, EyeOff } from 'lucide-react';
import { cn } from '../lib/utils';
import type { Customer } from '../data/mockData';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

const PAYMENT_METHODS = [
  { value: 'credit_debit', label: 'Credit / Debit Card' },
  { value: 'ach', label: 'ACH / Bank Transfer' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'apple_pay', label: 'Apple Pay' },
  { value: 'google_pay', label: 'Google Pay' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'check', label: 'Check' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
];

interface CustomerPayment {
  id: string | null;
  preferred_method: string;
  bank_name: string;
  routing_number: string;
  account_number: string;
  billing_contact: string;
}

const EMPTY_PAYMENT: CustomerPayment = {
  id: null, preferred_method: 'other', bank_name: '', routing_number: '', account_number: '', billing_contact: '',
};

function maskNum(val: string) {
  if (!val || val.length < 4) return val ? '••••' : '—';
  return '••••' + val.slice(-4);
}

// ── Toast ─────────────────────────────────────────────────────────────────────

function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl bg-emerald-950 border border-emerald-700/50 text-emerald-300 text-sm font-medium shadow-xl animate-[slideUp_0.2s_ease-out]"
      style={{ minWidth: 240 }}
    >
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      <span>{message}</span>
      <button onClick={onDone} className="ml-2 text-emerald-600 hover:text-emerald-300">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// ── Customer Detail Panel ─────────────────────────────────────────────────────

function CustomerPanel({ customer, tenantId, onClose }: { customer: Customer; tenantId: string | null; onClose: () => void }) {
  const [panelTab, setPanelTab] = useState<'info' | 'payment'>('info');
  const [payment, setPayment] = useState<CustomerPayment>(EMPTY_PAYMENT);
  const [payDraft, setPayDraft] = useState<CustomerPayment>(EMPTY_PAYMENT);
  const [payEditing, setPayEditing] = useState(false);
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [payLoaded, setPayLoaded] = useState(false);
  const [showRouting, setShowRouting] = useState(false);
  const [showAccount, setShowAccount] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    supabase.from('entity_payment_info')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('entity_type', 'customer')
      .eq('entity_id', customer.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          const p: CustomerPayment = {
            id: data.id, preferred_method: data.preferred_method ?? 'other',
            bank_name: data.bank_name ?? '', routing_number: data.routing_number ?? '',
            account_number: data.account_number ?? '', billing_contact: data.billing_contact ?? '',
          };
          setPayment(p); setPayDraft(p);
        }
        setPayLoaded(true);
      });
  }, [customer.id, tenantId]);

  async function savePayment() {
    if (!tenantId) return;
    setPaySaving(true); setPayError(null);
    const payload = {
      tenant_id: tenantId, entity_type: 'customer', entity_id: customer.id,
      preferred_method: payDraft.preferred_method,
      bank_name: payDraft.bank_name || null, routing_number: payDraft.routing_number || null,
      account_number: payDraft.account_number || null, billing_contact: payDraft.billing_contact || null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase.from('entity_payment_info')
      .upsert(payload, { onConflict: 'tenant_id,entity_type,entity_id' })
      .select().maybeSingle();
    if (error) { setPayError('Save failed — please try again.'); }
    else { const s = { ...payDraft, id: data?.id ?? payment.id }; setPayment(s); setPayDraft(s); setPayEditing(false); }
    setPaySaving(false);
  }

  const inp = 'w-full bg-dark-900 border border-dark-700/50 rounded-xl py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all';

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-sm bg-dark-900 border-l border-dark-700/50 flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-dark-700/40 shrink-0">
          <h3 className="text-sm font-bold text-white">Recipient Profile</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-dark-800 flex items-center justify-center text-dark-400 hover:text-white hover:bg-dark-700 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-dark-700/40 shrink-0">
          {(['info', 'payment'] as const).map(t => (
            <button key={t} onClick={() => setPanelTab(t)}
              className={cn('flex-1 py-2.5 text-xs font-semibold capitalize transition-colors border-b-2 -mb-px',
                panelTab === t ? 'border-brand-500 text-brand-400' : 'border-transparent text-dark-500 hover:text-dark-300')}>
              {t === 'info' ? 'Contact Info' : 'Payment'}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {panelTab === 'info' && (
            <>
              {/* Avatar + name */}
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400 text-lg font-bold shrink-0">
                  {customer.name.split(' ').map(n => n[0]).join('')}
                </div>
                <div>
                  <p className="text-base font-bold text-white">{customer.name}</p>
                  <span className={cn(
                    'text-xs px-2 py-0.5 rounded-full font-medium',
                    customer.status === 'active' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-dark-500/30 text-dark-300'
                  )}>
                    {customer.status}
                  </span>
                </div>
              </div>

              {/* Contact info */}
              <div className="bg-dark-800 rounded-xl p-4 space-y-3 border border-dark-700/40">
                <p className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Contact</p>
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-dark-500 shrink-0" />
                  <a href={`mailto:${customer.email}`} className="text-sm text-brand-300 hover:text-brand-200 transition-colors truncate">{customer.email}</a>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="w-4 h-4 text-dark-500 shrink-0" />
                  <a href={`tel:${customer.phone}`} className="text-sm text-dark-200 hover:text-white transition-colors">{customer.phone}</a>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-dark-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-dark-200">{customer.address}</p>
                </div>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Orders',      value: String(customer.totalOrders) },
                  { label: 'Total Spent', value: `$${customer.totalSpent.toFixed(2)}` },
                  { label: 'Last Order',  value: customer.lastOrderDate },
                ].map(s => (
                  <div key={s.label} className="bg-dark-800 rounded-xl p-3 border border-dark-700/30 text-center">
                    <p className="text-sm font-bold text-white leading-tight">{s.value}</p>
                    <p className="text-[10px] text-dark-500 mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>

              {/* Action buttons */}
              <div className="flex gap-2">
                <a href={`tel:${customer.phone}`}
                  className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-brand-400 transition-colors">
                  <Phone className="w-3.5 h-3.5" /> Call
                </a>
                <a href={`mailto:${customer.email}`}
                  className="flex-1 py-2.5 rounded-xl bg-dark-700 text-dark-200 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-dark-600 hover:text-white transition-colors">
                  <Mail className="w-3.5 h-3.5" /> Email
                </a>
              </div>
            </>
          )}

          {panelTab === 'payment' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                    <Landmark className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">Payment Info</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      <ShieldCheck className="w-2.5 h-2.5 text-emerald-400" />
                      <span className="text-[9px] text-emerald-400">Encrypted</span>
                    </div>
                  </div>
                </div>
                {payEditing ? (
                  <div className="flex gap-1.5">
                    <button onClick={() => { setPayEditing(false); setPayDraft(payment); setPayError(null); }}
                      className="px-2.5 py-1 rounded-lg bg-dark-700 text-dark-200 text-[10px] font-medium hover:bg-dark-600 transition-colors flex items-center gap-1">
                      <X className="w-3 h-3" /> Cancel
                    </button>
                    <button onClick={savePayment} disabled={paySaving}
                      className="px-2.5 py-1 rounded-lg bg-brand-500 text-white text-[10px] font-medium hover:bg-brand-600 transition-colors flex items-center gap-1 disabled:opacity-60">
                      {paySaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                      Save
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setPayEditing(true)}
                    className="px-2.5 py-1 rounded-lg bg-dark-700 text-dark-200 text-[10px] font-medium hover:bg-dark-600 transition-colors">
                    Edit
                  </button>
                )}
              </div>

              {payError && <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{payError}</div>}

              {!payLoaded ? (
                <div className="py-4 flex items-center justify-center gap-2 text-dark-500 text-xs">
                  <span className="w-3 h-3 border border-dark-600 border-t-dark-400 rounded-full animate-spin" /> Loading…
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Preferred Payment Method</label>
                    {payEditing
                      ? <select value={payDraft.preferred_method} onChange={e => setPayDraft(p => ({ ...p, preferred_method: e.target.value }))} className={cn(inp, 'cursor-pointer text-sm bg-dark-800')}>
                          {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                      : <span className="text-sm text-dark-100">{PAYMENT_METHODS.find(m => m.value === payment.preferred_method)?.label ?? '—'}</span>}
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Billing Contact</label>
                    {payEditing
                      ? <input value={payDraft.billing_contact} onChange={e => setPayDraft(p => ({ ...p, billing_contact: e.target.value }))} placeholder="Name or email" className={inp} />
                      : <span className="text-sm text-dark-100">{payment.billing_contact || '—'}</span>}
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Bank Name</label>
                    {payEditing
                      ? <input value={payDraft.bank_name} onChange={e => setPayDraft(p => ({ ...p, bank_name: e.target.value }))} placeholder="e.g. Chase" className={inp} />
                      : <span className="text-sm text-dark-100">{payment.bank_name || '—'}</span>}
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Routing Number</label>
                    {payEditing
                      ? <input value={payDraft.routing_number} onChange={e => setPayDraft(p => ({ ...p, routing_number: e.target.value }))} placeholder="9-digit routing" className={inp} />
                      : <div className="flex items-center gap-2">
                          <span className="text-sm text-dark-100 font-mono">{showRouting ? (payment.routing_number || '—') : maskNum(payment.routing_number)}</span>
                          {payment.routing_number && <button onClick={() => setShowRouting(v => !v)} className="text-dark-500 hover:text-dark-300 transition-colors">{showRouting ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button>}
                        </div>}
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Account Number</label>
                    {payEditing
                      ? <input value={payDraft.account_number} onChange={e => setPayDraft(p => ({ ...p, account_number: e.target.value }))} placeholder="Account number" className={inp} />
                      : <div className="flex items-center gap-2">
                          <span className="text-sm text-dark-100 font-mono">{showAccount ? (payment.account_number || '—') : maskNum(payment.account_number)}</span>
                          {payment.account_number && <button onClick={() => setShowAccount(v => !v)} className="text-dark-500 hover:text-dark-300 transition-colors">{showAccount ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button>}
                        </div>}
                  </div>
                  {!payEditing && !payment.bank_name && !payment.billing_contact && (
                    <div className="text-center py-6 text-dark-600">
                      <Landmark className="w-7 h-7 mx-auto mb-2 opacity-30" />
                      <p className="text-xs">No payment info on file</p>
                      <p className="text-[10px] mt-1">Click Edit to add payment details</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ── Add Customer Modal ────────────────────────────────────────────────────────

interface AddCustomerForm {
  name: string;
  email: string;
  phone: string;
  address: string;
}

const EMPTY: AddCustomerForm = { name: '', email: '', phone: '', address: '' };

function AddCustomerModal({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (c: Customer) => void;
}) {
  const [form, setForm] = useState<AddCustomerForm>({ ...EMPTY });
  const [err, setErr]   = useState('');

  function setF(k: keyof AddCustomerForm, v: string) {
    setForm(f => ({ ...f, [k]: v }));
    setErr('');
  }

  function handleSave() {
    if (!form.name.trim())  return setErr('Name is required.');
    if (!form.email.trim()) return setErr('Email is required.');
    if (!form.phone.trim()) return setErr('Phone is required.');

    const newCustomer: Customer = {
      id:            'c' + Date.now(),
      name:          form.name.trim(),
      email:         form.email.trim(),
      phone:         form.phone.trim(),
      address:       form.address.trim() || '—',
      totalOrders:   0,
      totalSpent:    0,
      lastOrderDate: '—',
      status:        'active',
    };
    onAdded(newCustomer);
  }

  const fieldCls = 'w-full bg-dark-800 border border-dark-700/50 rounded-xl py-2.5 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-dark-900 border border-dark-700/50 rounded-2xl w-full max-w-md shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-dark-700/40">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-brand-500/10 flex items-center justify-center">
              <User className="w-4 h-4 text-brand-400" />
            </div>
            <h3 className="text-sm font-bold text-white">Add Recipient</h3>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg text-dark-400 hover:text-white hover:bg-dark-800 flex items-center justify-center transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {err && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{err}</div>
          )}

          <div>
            <label className="text-xs font-medium text-dark-400 block mb-1.5">Full Name *</label>
            <input value={form.name} onChange={e => setF('name', e.target.value)} placeholder="e.g. Jane Smith" className={fieldCls} />
          </div>
          <div>
            <label className="text-xs font-medium text-dark-400 block mb-1.5">Email *</label>
            <input type="email" value={form.email} onChange={e => setF('email', e.target.value)} placeholder="jane@example.com" className={fieldCls} />
          </div>
          <div>
            <label className="text-xs font-medium text-dark-400 block mb-1.5">Phone *</label>
            <input type="tel" value={form.phone} onChange={e => setF('phone', e.target.value)} placeholder="+1 555-000-0000" className={fieldCls} />
          </div>
          <div>
            <label className="text-xs font-medium text-dark-400 block mb-1.5">Address</label>
            <input value={form.address} onChange={e => setF('address', e.target.value)} placeholder="123 Main St, City, State" className={fieldCls} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-bold hover:bg-brand-400 transition-colors flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Add Recipient
          </button>
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]         = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [toast, setToast] = useState('');
  const { profile: authProfile } = useAuth();

  useEffect(() => {
    supabase
      .from('customers')
      .select('id, name, email, phone, address, total_orders, total_spent, status, created_at')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        const mapped: Customer[] = (data ?? []).map((r: Record<string, unknown>) => ({
          id: r.id as string,
          name: (r.name as string) ?? '',
          email: (r.email as string) ?? '',
          phone: (r.phone as string) ?? '',
          address: (r.address as string) ?? '',
          totalOrders: (r.total_orders as number) ?? 0,
          totalSpent: (r.total_spent as number) ?? 0,
          lastOrderDate: '',
          status: (r.status as Customer['status']) ?? 'active',
        }));
        setCustomers(mapped);
        setLoading(false);
      });
  }, []);

  const filtered = customers.filter(c => {
    const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase()) || c.email.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  function handleAdded(c: Customer) {
    setCustomers(prev => [c, ...prev]);
    setShowAddModal(false);
    setToast(`Recipient "${c.name}" added successfully.`);
    setTimeout(() => setToast(''), 4000);
  }

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
      {showAddModal && <AddCustomerModal onClose={() => setShowAddModal(false)} onAdded={handleAdded} />}
      {selectedCustomer && <CustomerPanel customer={selectedCustomer} tenantId={authProfile?.tenant_id ?? null} onClose={() => setSelectedCustomer(null)} />}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Recipients</h1>
          <p className="text-dark-400 text-sm mt-0.5">Manage recipient accounts</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add Recipient
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input
            type="text"
            placeholder="Search recipients..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-dark-900 border border-dark-700/50 rounded-lg py-2 pl-10 pr-4 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
          />
        </div>
        <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {['all', 'active', 'inactive'].map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={cn(
                'px-4 py-2.5 text-xs font-semibold transition-all border-r border-[#1e2836] last:border-r-0',
                statusFilter === s ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]',
              )}
            >
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#1e2836]">
                <th className="px-4 py-3 font-medium text-dark-400">Recipient</th>
                <th className="px-4 py-3 font-medium text-dark-400">Contact</th>
                <th className="px-4 py-3 font-medium text-dark-400">Orders</th>
                <th className="px-4 py-3 font-medium text-dark-400">Total Spent</th>
                <th className="px-4 py-3 font-medium text-dark-400">Last Order</th>
                <th className="px-4 py-3 font-medium text-dark-400">Status</th>
                <th className="px-4 py-3 font-medium text-dark-400 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-dark-500 text-sm">Loading recipients…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-14 text-center">
                  <User className="w-10 h-10 text-white/10 mx-auto mb-3" />
                  <p className="text-white/40 font-semibold">{customers.length === 0 ? 'No recipients yet.' : 'No recipients match your search.'}</p>
                  {customers.length === 0 && (
                    <button onClick={() => setShowAddModal(true)}
                      className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
                      <Plus className="w-4 h-4" /> Add Your First Recipient
                    </button>
                  )}
                </td></tr>
              ) : filtered.map(c => (
                <tr
                  key={c.id}
                  className="border-b border-[#1e2836] hover:bg-[#141c28] transition-colors cursor-pointer"
                  onClick={() => setSelectedCustomer(c)}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-brand-500/10 flex items-center justify-center text-brand-400 text-xs font-bold shrink-0">
                        {c.name.split(' ').map(n => n[0]).join('')}
                      </div>
                      <div>
                        <p className="text-white font-medium">{c.name}</p>
                        <p className="text-xs text-dark-400">{c.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-dark-400" />
                      <span className="text-dark-200">{c.phone}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-white font-medium">{c.totalOrders}</td>
                  <td className="px-4 py-3 text-white font-medium">${c.totalSpent.toFixed(2)}</td>
                  <td className="px-4 py-3 text-dark-300">{c.lastOrderDate}</td>
                  <td className="px-4 py-3">
                    <span className={cn(
                      'text-xs px-2 py-0.5 rounded-full font-medium',
                      c.status === 'active' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-dark-500/30 text-dark-300'
                    )}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={e => { e.stopPropagation(); setSelectedCustomer(c); }}
                      className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 hover:text-white transition-colors"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && !loading && customers.length > 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-dark-500">
                    No recipients found matching your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-[#1e2836] bg-[#080c12]">
          <p className="text-xs text-dark-500">{filtered.length} {filtered.length === 1 ? 'recipient' : 'recipients'}</p>
        </div>
      </div>
    </div>
  );
}
