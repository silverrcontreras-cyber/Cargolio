import { useState, useEffect } from 'react';
import {
  BookUser, Plus, Search, Truck, User, MapPin, Phone, Mail,
  Star, Pencil, Trash2, X, Save, Building2,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { composeAddress } from '../components/AddressFields';
import type { AddressBookEntry } from '../components/CreateDeliveryModal';

const US_STATES = [
  'Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut',
  'Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa',
  'Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan',
  'Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada',
  'New Hampshire','New Jersey','New Mexico','New York','North Carolina',
  'North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island',
  'South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont',
  'Virginia','Washington','West Virginia','Wisconsin','Wyoming',
  'District of Columbia',
];

const EMPTY: Omit<AddressBookEntry, 'id'> = {
  type: 'general',
  company_name: '',
  contact_name: '',
  phone: '',
  email: '',
  address: '',
  street: '',
  suite: '',
  city: '',
  state: '',
  zip: '',
  notes: '',
  is_favorite: false,
};

type FilterType = 'all' | 'vendor' | 'recipient' | 'general' | 'hub';

const TYPE_LABEL: Record<string, string> = { vendor: 'Vendor', recipient: 'Recipient', general: 'General', hub: 'Hub' };
const TYPE_COLOR: Record<string, string> = {
  vendor:    'bg-orange-500/15 text-orange-400 border-orange-500/25',
  recipient: 'bg-blue-500/15 text-blue-400 border-blue-500/25',
  general:   'bg-dark-700 text-dark-400 border-dark-600',
  hub:       'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
};
const TYPE_ICON: Record<string, React.ElementType> = {
  vendor: Truck, recipient: User, general: Building2, hub: MapPin,
};

// ── Contact Form Modal ────────────────────────────────────────────────────────

function ContactModal({
  initial, onSave, onClose,
}: {
  initial?: AddressBookEntry;
  onSave: (entry: Omit<AddressBookEntry, 'id'>) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<Omit<AddressBookEntry, 'id'>>(
    initial ? { ...initial } : { ...EMPTY },
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  function setField<K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) {
    setForm(f => ({ ...f, [k]: v }));
    setErr('');
  }

  const fieldCls = 'w-full bg-[#0b0e14] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-colors';

  return (
    <div className="fixed inset-0 z-[10200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-[#0a0d13] border border-[#1e2836] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2836]">
          <h3 className="text-sm font-bold text-white">{initial ? 'Edit Contact' : 'Add to Address Book'}</h3>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-dark-800 hover:bg-dark-700 flex items-center justify-center transition-colors">
            <X className="w-3.5 h-3.5 text-dark-400" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {err && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{err}</div>}

          {/* Type selector */}
          <div>
            <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Contact Type</label>
            <div className="grid grid-cols-3 gap-2">
              {(['vendor', 'recipient', 'hub', 'general'] as const).map(t => {
                const Icon = TYPE_ICON[t];
                return (
                  <button key={t} onClick={() => setField('type', t)}
                    className={cn(
                      'flex items-center justify-center gap-2 py-2 rounded-xl border text-xs font-semibold transition-all',
                      form.type === t
                        ? TYPE_COLOR[t]
                        : 'bg-[#0b0e14] border-[#1e2836] text-dark-500 hover:border-[#253040] hover:text-white',
                    )}>
                    <Icon className="w-3.5 h-3.5" />
                    {TYPE_LABEL[t]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Company Name</label>
              <input value={form.company_name} onChange={e => setField('company_name', e.target.value)} placeholder="Acme Corp" className={fieldCls} />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Contact Name</label>
              <input value={form.contact_name} onChange={e => setField('contact_name', e.target.value)} placeholder="Jane Doe" className={fieldCls} />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Phone</label>
              <input value={form.phone} onChange={e => setField('phone', e.target.value)} placeholder="+1 555-0100" className={fieldCls} />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Email</label>
              <input type="email" value={form.email} onChange={e => setField('email', e.target.value)} placeholder="contact@company.com" className={fieldCls} />
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Street Address</label>
                <input value={form.street} onChange={e => setField('street', e.target.value)} placeholder="123 Main St" className={fieldCls} />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Apt, Suite, Unit</label>
                <input value={form.suite} onChange={e => setField('suite', e.target.value)} placeholder="Suite 200" className={fieldCls} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">City</label>
                <input value={form.city} onChange={e => setField('city', e.target.value)} placeholder="San Diego" className={fieldCls} />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">State</label>
                <select value={form.state} onChange={e => setField('state', e.target.value)} className={fieldCls}>
                  <option value="">State</option>
                  {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">ZIP Code</label>
                <input value={form.zip} onChange={e => setField('zip', e.target.value)} placeholder="92121" className={fieldCls} maxLength={10} />
              </div>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Notes (Internal)</label>
            <input value={form.notes} onChange={e => setField('notes', e.target.value)} placeholder="e.g. Loading dock is on the south side" className={fieldCls} />
          </div>

          <button
            onClick={() => setField('is_favorite', !form.is_favorite)}
            className={cn(
              'w-full flex items-center gap-2.5 py-2 px-3 rounded-lg border text-xs font-semibold transition-all',
              form.is_favorite
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                : 'bg-[#0b0e14] border-[#1e2836] text-dark-500 hover:text-white hover:border-[#253040]',
            )}>
            <Star className={cn('w-3.5 h-3.5', form.is_favorite && 'fill-amber-400 text-amber-400')} />
            {form.is_favorite ? 'Marked as favorite — appears first in dropdowns' : 'Mark as favorite'}
          </button>
        </div>

        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={async () => {
              if (!form.company_name.trim() && !form.contact_name.trim()) {
                return setErr('Company name or contact name is required.');
              }
              const composed = composeAddress({
                street: form.street, suite: form.suite, city: form.city,
                state: form.state, zip: form.zip, country: 'United States', notes: '',
              });
              setSaving(true);
              setErr('');
              try {
                await onSave({ ...form, address: composed });
              } catch (e: unknown) {
                setErr(e instanceof Error ? e.message : 'Failed to save contact.');
              } finally {
                setSaving(false);
              }
            }}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
          >
            {saving
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              : <><Save className="w-4 h-4" /> {initial ? 'Save Changes' : 'Add Contact'}</>
            }
          </button>
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl bg-dark-800 text-dark-300 text-sm font-medium hover:bg-dark-700 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AddressBook() {
  const { profile, tenantError } = useAuth();
  const [entries, setEntries] = useState<AddressBookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>('all');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ open: boolean; entry?: AddressBookEntry; error?: string }>({ open: false });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function loadEntries() {
    const { data } = await supabase
      .from('address_book')
      .select('*')
      .order('is_favorite', { ascending: false })
      .order('company_name');
    setEntries((data ?? []) as AddressBookEntry[]);
    setLoading(false);
  }

  useEffect(() => { loadEntries(); }, []);

  async function handleSave(form: Omit<AddressBookEntry, 'id'>): Promise<void> {
    if (modal.entry) {
      const { data, error } = await supabase
        .from('address_book')
        .update({ ...form, updated_at: new Date().toISOString() })
        .eq('id', modal.entry.id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error('Update failed — you may not have permission to edit this contact.');
      setEntries(prev => prev.map(e => e.id === modal.entry!.id ? data as AddressBookEntry : e));
    } else {
      const tenantId = profile?.tenant_id;
      if (!tenantId) {
        throw new Error(tenantError ?? 'Company not loaded yet — please wait a moment and try again.');
      }
      const { data, error } = await supabase
        .from('address_book')
        .insert({ ...form, tenant_id: tenantId })
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error('Save failed — you may not have permission to add contacts.');
      setEntries(prev => [...prev, data as AddressBookEntry]);
    }
    setModal({ open: false });
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    await supabase.from('address_book').delete().eq('id', id);
    setEntries(prev => prev.filter(e => e.id !== id));
    setDeletingId(null);
  }

  async function toggleFavorite(entry: AddressBookEntry) {
    const updated = !entry.is_favorite;
    await supabase.from('address_book').update({ is_favorite: updated }).eq('id', entry.id);
    setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, is_favorite: updated } : e));
  }

  const filtered = entries.filter(e => {
    if (filter !== 'all' && e.type !== filter) return false;
    if (search) {
      const q = search.toLowerCase();
      return [e.company_name, e.contact_name, e.phone, e.email, e.address, e.street, e.suite, e.city, e.state, e.zip]
        .some(f => f.toLowerCase().includes(q));
    }
    return true;
  });

  const counts = {
    all:       entries.length,
    vendor:    entries.filter(e => e.type === 'vendor').length,
    recipient: entries.filter(e => e.type === 'recipient').length,
    general:   entries.filter(e => e.type === 'general').length,
    hub:       entries.filter(e => e.type === 'hub').length,
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/20 flex items-center justify-center">
            <BookUser className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h1 className="text-xl font-black text-white">Address Book</h1>
            <p className="text-xs text-dark-500 mt-0.5">Save vendors, recipients, hubs, and frequently used addresses for fast delivery creation</p>
          </div>
        </div>
        <button
          onClick={() => setModal({ open: true })}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold transition-colors shadow-[0_0_16px_rgba(59,130,246,0.01)]"
        >
          <Plus className="w-4 h-4" /> Add Contact
        </button>
      </div>

      {/* Filter + search bar */}
      <div className="flex items-center gap-3 flex-wrap">
        {/* Type filters */}
        <div className="flex items-center gap-1 p-1 bg-[#0d1117] border border-[#1e2836] rounded-xl">
          {(['all', 'vendor', 'recipient', 'hub', 'general'] as FilterType[]).map(t => (
            <button
              key={t}
              onClick={() => setFilter(t)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all flex items-center gap-1.5',
                filter === t ? 'bg-blue-500 text-white' : 'text-dark-400 hover:text-white',
              )}
            >
              {t} <span className={cn('text-[10px]', filter === t ? 'text-white/60' : 'text-dark-600')}>{counts[t]}</span>
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-600" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, company, phone, address…"
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2 pl-9 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/30 transition-colors"
          />
        </div>
      </div>

      {/* Entries grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-36 rounded-2xl bg-[#0d1117] border border-[#1e2836] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <BookUser className="w-12 h-12 text-dark-700 mx-auto mb-3" />
          <p className="text-dark-400 font-semibold mb-1">
            {search || filter !== 'all' ? 'No contacts match your search' : 'No contacts yet'}
          </p>
          <p className="text-dark-600 text-sm">
            {!search && filter === 'all' && 'Add vendors and recipients to autofill delivery forms'}
          </p>
          {!search && (
            <button
              onClick={() => setModal({ open: true })}
              className="mt-4 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold transition-colors mx-auto"
            >
              <Plus className="w-4 h-4" /> Add First Contact
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map(entry => {
            const Icon = TYPE_ICON[entry.type];
            return (
              <div key={entry.id} className="bg-[#0d1117] border border-[#1e2836] rounded-2xl p-4 flex flex-col gap-3 hover:border-[#253040] transition-colors group">
                {/* Top row */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center', TYPE_COLOR[entry.type])}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate max-w-[160px]">
                        {entry.company_name || entry.contact_name}
                      </p>
                      {entry.company_name && entry.contact_name && (
                        <p className="text-[11px] text-dark-500 truncate">{entry.contact_name}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => toggleFavorite(entry)}
                      className="w-6 h-6 rounded-md hover:bg-dark-700 flex items-center justify-center transition-colors"
                    >
                      <Star className={cn('w-3.5 h-3.5', entry.is_favorite ? 'fill-amber-400 text-amber-400' : 'text-dark-600')} />
                    </button>
                    <button
                      onClick={() => setModal({ open: true, entry })}
                      className="w-6 h-6 rounded-md hover:bg-dark-700 flex items-center justify-center transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5 text-dark-500" />
                    </button>
                    <button
                      onClick={() => handleDelete(entry.id)}
                      disabled={deletingId === entry.id}
                      className="w-6 h-6 rounded-md hover:bg-red-500/10 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-dark-600 hover:text-red-400" />
                    </button>
                  </div>
                </div>

                {/* Details */}
                <div className="space-y-1.5">
                  {entry.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3 h-3 text-dark-600 shrink-0" />
                      <span className="text-[11px] text-dark-400 truncate">{entry.phone}</span>
                    </div>
                  )}
                  {entry.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3 h-3 text-dark-600 shrink-0" />
                      <span className="text-[11px] text-dark-400 truncate">{entry.email}</span>
                    </div>
                  )}
                  {entry.address && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3 h-3 text-dark-600 shrink-0 mt-0.5" />
                      <span className="text-[11px] text-dark-500 line-clamp-2 leading-snug">{entry.address}</span>
                    </div>
                  )}
                </div>

                {/* Footer: type badge + favorite */}
                <div className="flex items-center justify-between mt-auto pt-1">
                  <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', TYPE_COLOR[entry.type])}>
                    {TYPE_LABEL[entry.type]}
                  </span>
                  {entry.is_favorite && (
                    <div className="flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      <span className="text-[10px] text-amber-400 font-semibold">Favorite</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modal.open && (
        <ContactModal
          initial={modal.entry}
          onSave={handleSave}
          onClose={() => setModal({ open: false })}
        />
      )}
    </div>
  );
}
