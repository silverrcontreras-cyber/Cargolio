import { useEffect, useState, useCallback } from 'react';
import { UserPlus, Trash2, CreditCard as Edit3, X, Check, Search, MapPin, Mail, Phone } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface Recipient {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  notes: string | null;
}

const EMPTY: Omit<Recipient, 'id'> = {
  name: '', company: '', email: '', phone: '',
  address_line1: '', address_line2: '', city: '', state: '', postal_code: '', notes: '',
};

export default function VendorRecipients() {
  const { vendor } = useVendorProfile();
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Recipient | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Omit<Recipient, 'id'>>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2500); }

  const load = useCallback(async () => {
    if (!vendor?.id) return;
    setLoading(true);
    const { data } = await supabase
      .from('vendor_saved_recipients')
      .select('*')
      .eq('vendor_id', vendor.id)
      .order('created_at', { ascending: false });
    setRecipients((data ?? []) as Recipient[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { load(); }, [load]);

  const filtered = recipients.filter(r =>
    !search ||
    r.name.toLowerCase().includes(search.toLowerCase()) ||
    r.email?.toLowerCase().includes(search.toLowerCase()) ||
    r.company?.toLowerCase().includes(search.toLowerCase()) ||
    r.city?.toLowerCase().includes(search.toLowerCase())
  );

  function startAdd() { setForm(EMPTY); setAdding(true); setEditing(null); }
  function startEdit(r: Recipient) {
    setForm({ ...r });
    setEditing(r);
    setAdding(false);
  }
  function closeModal() { setAdding(false); setEditing(null); }

  async function save() {
    if (!vendor?.id || !form.name || !form.address_line1) return;
    setSaving(true);
    if (editing) {
      await supabase.from('vendor_saved_recipients').update({
        name: form.name, company: form.company || null, email: form.email || null,
        phone: form.phone || null, address_line1: form.address_line1,
        address_line2: form.address_line2 || null, city: form.city || null,
        state: form.state || null, postal_code: form.postal_code || null, notes: form.notes || null,
      }).eq('id', editing.id);
      showToast('Recipient updated');
    } else {
      await supabase.from('vendor_saved_recipients').insert({
        vendor_id: vendor.id,
        name: form.name, company: form.company || null, email: form.email || null,
        phone: form.phone || null, address_line1: form.address_line1,
        address_line2: form.address_line2 || null, city: form.city || null,
        state: form.state || null, postal_code: form.postal_code || null, notes: form.notes || null,
      });
      showToast('Recipient added');
    }
    setSaving(false);
    closeModal();
    load();
  }

  async function remove(id: string) {
    await supabase.from('vendor_saved_recipients').delete().eq('id', id);
    setRecipients(prev => prev.filter(r => r.id !== id));
    showToast('Recipient deleted');
  }

  const inp = 'w-full bg-white/[0.03] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-teal-400/50';

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Recipients</h1>
          <p className="text-sm text-white/40 mt-0.5">Manage your address book for faster delivery creation</p>
        </div>
        <button onClick={startAdd}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 transition-colors">
          <UserPlus className="w-4 h-4" /> Add Recipient
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search by name, company, email, or city…"
          className={cn(inp, 'pl-10')} />
      </div>

      {/* List */}
      {loading ? (
        <div className="text-center py-12 text-white/40 text-sm">Loading recipients…</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-white/10 rounded-xl">
          <UserPlus className="w-8 h-8 text-white/15 mx-auto mb-3" />
          <p className="text-white/40 text-sm">{search ? 'No recipients match your search' : 'No recipients yet'}</p>
          <button onClick={startAdd} className="mt-3 text-teal-400 text-sm font-medium hover:text-teal-300">Add your first recipient</button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {filtered.map(r => (
            <div key={r.id} className="group bg-white/[0.02] border border-white/10 rounded-xl p-4 hover:border-teal-400/30 transition-colors">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{r.name}</p>
                  {r.company && <p className="text-xs text-white/40 truncate">{r.company}</p>}
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => startEdit(r)} className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={() => remove(r.id)} className="p-1.5 rounded-lg text-white/40 hover:text-red-400 hover:bg-red-500/10"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-start gap-2 text-xs text-white/50">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{r.address_line1}{r.address_line2 ? `, ${r.address_line2}` : ''}{r.city ? `, ${r.city}` : ''}{r.state ? `, ${r.state}` : ''} {r.postal_code}</span>
                </div>
                {r.email && <div className="flex items-center gap-2 text-xs text-white/50"><Mail className="w-3.5 h-3.5 shrink-0" /> {r.email}</div>}
                {r.phone && <div className="flex items-center gap-2 text-xs text-white/50"><Phone className="w-3.5 h-3.5 shrink-0" /> {r.phone}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {(adding || editing) && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={closeModal}>
          <div className="bg-[#131617] border border-teal-500/20 rounded-2xl p-5 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">{editing ? 'Edit Recipient' : 'Add Recipient'}</h3>
              <button onClick={closeModal} className="text-white/30 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Name *</label>
                  <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className={inp} placeholder="Jane Doe" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Company</label>
                  <input value={form.company ?? ''} onChange={e => setForm(f => ({ ...f, company: e.target.value }))} className={inp} placeholder="Optional" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Email</label>
                  <input value={form.email ?? ''} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} className={inp} placeholder="Optional" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Phone</label>
                  <input value={form.phone ?? ''} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} className={inp} placeholder="Optional" />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Address Line 1 *</label>
                <input value={form.address_line1} onChange={e => setForm(f => ({ ...f, address_line1: e.target.value }))} className={inp} placeholder="Street address" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Address Line 2</label>
                <input value={form.address_line2 ?? ''} onChange={e => setForm(f => ({ ...f, address_line2: e.target.value }))} className={inp} placeholder="Suite, unit, etc. (optional)" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">City</label>
                  <input value={form.city ?? ''} onChange={e => setForm(f => ({ ...f, city: e.target.value }))} className={inp} />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">State</label>
                  <input value={form.state ?? ''} onChange={e => setForm(f => ({ ...f, state: e.target.value }))} className={inp} />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">ZIP</label>
                  <input value={form.postal_code ?? ''} onChange={e => setForm(f => ({ ...f, postal_code: e.target.value }))} className={inp} />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Notes</label>
                <input value={form.notes ?? ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className={inp} placeholder="Delivery instructions, gate code, etc." />
              </div>
              <button onClick={save} disabled={!form.name || !form.address_line1 || saving}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 disabled:opacity-50 transition-colors">
                {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check className="w-4 h-4" />}
                {editing ? 'Save Changes' : 'Add Recipient'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 bg-[#131617] border border-teal-500/30 rounded-xl px-4 py-3 shadow-2xl z-50 flex items-center gap-2 text-sm text-white animate-[dropdownIn_0.15s_ease-out]">
          <Check className="w-4 h-4 text-emerald-400" /> {toast}
        </div>
      )}
    </div>
  );
}
