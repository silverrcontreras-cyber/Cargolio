import { useState, useEffect, useRef, useCallback } from 'react';
import { X, ChevronDown, Search, Plus, Truck, User, MapPin, Package, Calendar, Clock, RefreshCw, Check, TriangleAlert as AlertTriangle, Building2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { fireAutomationEvent } from '../lib/automationEngine';
import AddressFields, { composeAddress } from './AddressFields';
import type { AddressValue } from './AddressFields';
import { loadVendorPricing, calculateDeliveryPrice, type PriceInput } from '../lib/vendorPricing';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AddressBookEntry {
  id: string;
  type: 'vendor' | 'recipient' | 'general' | 'hub';
  company_name: string;
  contact_name: string;
  phone: string;
  email: string;
  address: string;
  street: string;
  suite: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
  is_favorite: boolean;
}

interface ContactSection {
  company_name: string;
  contact_name: string;
  phone: string;
  email: string;
  street: string;
  suite: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  notes: string;
  address_book_id: string | null;
}

interface DeliveryForm {
  pickup: ContactSection;
  dropoff: ContactSection;
  ready_date: string;
  ready_time: string;
  deliver_by_date: string;
  deliver_by_time: string;
  item_description: string;
  package_size: string;
  weight: string;
  quantity: string;
  notes: string;
  special_instructions: string;
  po_reference: string;
  priority: string;
  estimated_delivery: string;
  text_tracking_enabled: boolean;
  amount: string;
  schedule_mode: 'now' | 'schedule';
}

interface RoutineForm {
  name: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'custom';
  days_of_week: number[];
  start_date: string;
  end_date: string;
  pickup_time: string;
}

const EMPTY_CONTACT: ContactSection = {
  company_name: '', contact_name: '', phone: '', email: '',
  street: '', suite: '', city: '', state: '', zip: '',
  country: 'United States', notes: '',
  address_book_id: null,
};

const EMPTY_FORM: DeliveryForm = {
  pickup: { ...EMPTY_CONTACT },
  dropoff: { ...EMPTY_CONTACT },
  ready_date: '', ready_time: '09:00',
  deliver_by_date: '', deliver_by_time: '17:00',
  item_description: '', package_size: 'medium', weight: '',
  quantity: '1', notes: '', special_instructions: '',
  po_reference: '', priority: 'normal', estimated_delivery: '',
  text_tracking_enabled: false, amount: '',
  schedule_mode: 'now',
};

const EMPTY_ROUTINE: RoutineForm = {
  name: '', frequency: 'weekly', days_of_week: [],
  start_date: '', end_date: '', pickup_time: '09:00',
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PKG_SIZES = [
  { value: 'small',  label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large',  label: 'Large' },
  { value: 'xl',     label: 'XL' },
  { value: 'pallet', label: 'Pallet' },
];

// ── Address-book autocomplete field ──────────────────────────────────────────

interface ContactSearchProps {
  side: 'pickup' | 'dropoff';
  value: ContactSection;
  entries: AddressBookEntry[];
  onSelect: (e: AddressBookEntry) => void;
  onChange: (field: keyof ContactSection, val: string) => void;
  onAddressChange: (field: keyof AddressValue, val: string) => void;
  onCreated: (entry: AddressBookEntry) => void;
}

const EMPTY_NEW_CONTACT = {
  company_name: '', contact_name: '', phone: '', email: '',
  street: '', suite: '', city: '', state: '', zip: '', country: 'United States',
};

function ContactSearch({ side, value, entries, onSelect, onChange, onAddressChange, onCreated }: ContactSearchProps) {
  const { profile } = useAuth();
  const [open, setOpen]     = useState(false);
  const [q, setQ]           = useState('');
  const [adding, setAdding] = useState(false);
  const [nc, setNc]         = useState({ ...EMPTY_NEW_CONTACT });
  const [ncSaving, setNcSaving] = useState(false);
  const [ncErr, setNcErr]   = useState('');
  const [catFilter, setCatFilter] = useState<'all' | 'vendor' | 'recipient' | 'general' | 'hub'>('all');
  const ref = useRef<HTMLDivElement>(null);

  const fieldCls = 'w-full bg-[#0b0e14] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-colors';

  const filtered = entries
    .filter(e => catFilter === 'all' || e.type === catFilter)
    .filter(e => q.length === 0 ||
        [e.company_name, e.contact_name, e.phone, e.email, e.address, e.street, e.suite, e.city, e.state, e.zip]
          .some(f => f.toLowerCase().includes(q.toLowerCase()))
      )
    .sort((a, b) => (b.is_favorite ? 1 : 0) - (a.is_favorite ? 1 : 0));

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
        setNc({ ...EMPTY_NEW_CONTACT });
        setNcErr('');
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  async function handleSaveNew(e: React.FormEvent) {
    e.preventDefault();
    if (!nc.company_name.trim() && !nc.contact_name.trim()) {
      setNcErr('Company name or contact name is required.');
      return;
    }
    if (!profile?.tenant_id) { setNcErr('No company associated — please reload.'); return; }
    setNcSaving(true);
    setNcErr('');
    const defaultType = 'general';
    const composedAddress = composeAddress({
      street: nc.street, suite: nc.suite, city: nc.city,
      state: nc.state, zip: nc.zip, country: nc.country, notes: '',
    });
    const { data, error } = await supabase
      .from('address_book')
      .insert({
        tenant_id:    profile.tenant_id,
        type:         defaultType,
        company_name: nc.company_name.trim(),
        contact_name: nc.contact_name.trim(),
        phone:        nc.phone.trim(),
        email:        nc.email.trim(),
        address:      composedAddress,
        notes:        '',
        is_favorite:  false,
      })
      .select()
      .maybeSingle();
    setNcSaving(false);
    if (error) { setNcErr(error.message); return; }
    if (data) {
      const entry = data as AddressBookEntry;
      onCreated(entry);
      onSelect(entry);
    }
    setAdding(false);
    setOpen(false);
    setNc({ ...EMPTY_NEW_CONTACT });
  }

  const label = side === 'pickup' ? 'Pickup Location' : 'Delivery Location';
  const placeholder = 'Search all saved addresses…';
  const emptyHint = 'No saved addresses yet.';

  const catCounts = {
    all:       entries.length,
    vendor:    entries.filter(e => e.type === 'vendor').length,
    recipient: entries.filter(e => e.type === 'recipient').length,
    general:   entries.filter(e => e.type === 'general').length,
    hub:       entries.filter(e => e.type === 'hub').length,
  };

  const addrValue: AddressValue = {
    street: value.street, suite: value.suite, city: value.city,
    state: value.state, zip: value.zip, country: value.country,
    notes: value.notes,
  };

  return (
    <div className="space-y-2.5">
      {/* Company search */}
      <div ref={ref} className="relative">
        <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1">{label}</label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-600 pointer-events-none" />
          <input
            value={value.company_name}
            onChange={e => { onChange('company_name', e.target.value); setQ(e.target.value); setOpen(true); setAdding(false); }}
            onFocus={() => setOpen(true)}
            placeholder={placeholder}
            className={cn(fieldCls, 'pl-9 pr-8')}
          />
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-600 pointer-events-none" />
        </div>

        {open && (
          <div className="absolute z-[200] top-full mt-1 left-0 right-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden shadow-2xl">
            {adding ? (
              <form onSubmit={handleSaveNew} className="p-3 space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-semibold text-white">New Contact</p>
                  <button type="button" onClick={() => { setAdding(false); setNcErr(''); }} className="text-dark-500 hover:text-white transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {ncErr && <p className="text-[10px] text-red-400 bg-red-500/10 rounded px-2 py-1">{ncErr}</p>}
                <input
                  autoFocus
                  value={nc.company_name}
                  onChange={e => setNc(p => ({ ...p, company_name: e.target.value }))}
                  placeholder="Company name *"
                  className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                />
                <input
                  value={nc.contact_name}
                  onChange={e => setNc(p => ({ ...p, contact_name: e.target.value }))}
                  placeholder="Contact person"
                  className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={nc.phone}
                    onChange={e => setNc(p => ({ ...p, phone: e.target.value }))}
                    placeholder="Phone"
                    className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                  />
                  <input
                    type="email"
                    value={nc.email}
                    onChange={e => setNc(p => ({ ...p, email: e.target.value }))}
                    placeholder="Email"
                    className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                  />
                </div>
                <input
                  value={nc.street}
                  onChange={e => setNc(p => ({ ...p, street: e.target.value }))}
                  placeholder="Street address"
                  className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                  data-field-type="street"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={nc.suite}
                    onChange={e => setNc(p => ({ ...p, suite: e.target.value }))}
                    placeholder="Suite / Unit"
                    className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                  />
                  <input
                    value={nc.city}
                    onChange={e => setNc(p => ({ ...p, city: e.target.value }))}
                    placeholder="City"
                    className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                    data-field-type="city"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={nc.state}
                    onChange={e => setNc(p => ({ ...p, state: e.target.value }))}
                    placeholder="State"
                    className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                    data-field-type="state"
                  />
                  <input
                    value={nc.zip}
                    onChange={e => setNc(p => ({ ...p, zip: e.target.value }))}
                    placeholder="ZIP"
                    className="w-full bg-[#111827] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50"
                    data-field-type="zip"
                  />
                </div>
                <button
                  type="submit"
                  disabled={ncSaving}
                  className="w-full py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  {ncSaving ? <><span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" /> Saving…</> : <><Check className="w-3 h-3" /> Save &amp; Select</>}
                </button>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-1 p-2 border-b border-[#1a2130] overflow-x-auto">
                  {(['all', 'vendor', 'recipient', 'hub', 'general'] as const).map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCatFilter(c)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[10px] font-bold capitalize transition-all whitespace-nowrap',
                        catFilter === c ? 'bg-blue-500 text-white' : 'text-dark-500 hover:text-white',
                      )}
                    >
                      {c === 'all' ? 'All' : c} <span className={cn('text-[9px]', catFilter === c ? 'text-white/60' : 'text-dark-600')}>{catCounts[c]}</span>
                    </button>
                  ))}
                </div>
                <div className="max-h-48 overflow-y-auto">
                  {filtered.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-dark-500">{q ? 'No contacts match your search.' : emptyHint}</p>
                  ) : (
                    filtered.map(entry => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => { onSelect(entry); setOpen(false); setQ(''); }}
                        className="w-full flex items-start gap-3 px-3 py-2.5 hover:bg-[#1a2130] transition-colors text-left border-b border-[#1a2130] last:border-0"
                      >
                        <div className={cn(
                          'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                          entry.type === 'vendor' ? 'bg-orange-500/15' : entry.type === 'hub' ? 'bg-emerald-500/15' : entry.type === 'general' ? 'bg-dark-700' : 'bg-blue-500/15',
                        )}>
                          {entry.type === 'vendor'
                            ? <Truck className="w-3.5 h-3.5 text-orange-400" />
                            : entry.type === 'hub'
                              ? <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                              : entry.type === 'general'
                                ? <Building2 className="w-3.5 h-3.5 text-dark-400" />
                                : <User className="w-3.5 h-3.5 text-blue-400" />
                          }
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-semibold text-white truncate">{entry.company_name || entry.contact_name}</p>
                            {entry.is_favorite && <span className="text-[9px] text-yellow-400">★</span>}
                          </div>
                          {entry.contact_name && entry.company_name && (
                            <p className="text-[10px] text-dark-500 truncate">{entry.contact_name}</p>
                          )}
                          {entry.phone && <p className="text-[10px] text-dark-600 truncate">{entry.phone}</p>}
                          {entry.address && <p className="text-[10px] text-dark-600 truncate">{entry.address}</p>}
                        </div>
                      </button>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => { setAdding(true); setNcErr(''); setNc({ ...EMPTY_NEW_CONTACT }); }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-[#1a2130] transition-colors text-left text-xs text-blue-400 font-medium border-t border-[#1a2130]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add new contact
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Contact fields */}
      <div>
        <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1">Contact Person</label>
        <input value={value.contact_name} onChange={e => onChange('contact_name', e.target.value)} placeholder="Jane Doe" className={fieldCls} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1">Phone</label>
          <input value={value.phone} onChange={e => onChange('phone', e.target.value)} placeholder="+1 555-0100" className={fieldCls} />
        </div>
        <div>
          <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1">Email</label>
          <input type="email" value={value.email} onChange={e => onChange('email', e.target.value)} placeholder="contact@email.com" className={fieldCls} />
        </div>
      </div>

      {/* Structured address */}
      <div className="pt-1">
        <div className="flex items-center gap-1.5 mb-2">
          <MapPin className="w-3 h-3 text-dark-600" />
          <p className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Address</p>
        </div>
        <AddressFields
          value={addrValue}
          onChange={onAddressChange}
          notesLabel={side === 'pickup' ? 'Pickup Notes' : 'Delivery Notes'}
          fieldCls={fieldCls}
        />
      </div>
    </div>
  );
}

// ── Routine Delivery Modal ────────────────────────────────────────────────────

interface RoutineModalProps {
  form: DeliveryForm;
  onSave: (routine: RoutineForm) => Promise<void>;
  onClose: () => void;
}

function RoutineModal({ form, onSave, onClose }: RoutineModalProps) {
  const [r, setR] = useState<RoutineForm>({
    ...EMPTY_ROUTINE,
    name: [form.pickup.company_name, form.dropoff.company_name].filter(Boolean).join(' → ') || 'Routine Delivery',
    start_date: form.ready_date || new Date().toISOString().split('T')[0],
    pickup_time: form.ready_time || '09:00',
  });
  const [saving, setSaving] = useState(false);

  function setField<K extends keyof RoutineForm>(k: K, v: RoutineForm[K]) {
    setR(prev => ({ ...prev, [k]: v }));
  }

  function toggleDay(d: number) {
    setR(prev => ({
      ...prev,
      days_of_week: prev.days_of_week.includes(d)
        ? prev.days_of_week.filter(x => x !== d)
        : [...prev.days_of_week, d].sort(),
    }));
  }

  const fieldCls = 'w-full bg-[#0b0e14] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-colors';

  return (
    <div className="fixed inset-0 z-[10100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-[#0a0d13] border border-[#1e2836] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">

        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <RefreshCw className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Routine Delivery</h3>
              <p className="text-[11px] text-dark-500">Schedule recurring deliveries automatically</p>
            </div>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-dark-800 hover:bg-dark-700 flex items-center justify-center transition-colors">
            <X className="w-3.5 h-3.5 text-dark-400" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Routine Name</label>
            <input value={r.name} onChange={e => setField('name', e.target.value)} placeholder="e.g. Daily Pickup — Warehouse to HQ" className={fieldCls} />
          </div>

          <div>
            <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Frequency</label>
            <div className="grid grid-cols-4 gap-2">
              {(['daily', 'weekly', 'monthly', 'custom'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setField('frequency', f)}
                  className={cn(
                    'py-2 rounded-lg text-xs font-semibold transition-all border capitalize',
                    r.frequency === f
                      ? 'bg-blue-500 border-blue-500 text-white'
                      : 'bg-[#0b0e14] border-[#1e2836] text-dark-400 hover:border-[#253040] hover:text-white',
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {(r.frequency === 'weekly' || r.frequency === 'custom') && (
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Days of the Week</label>
              <div className="flex gap-2">
                {DAY_NAMES.map((name, i) => (
                  <button
                    key={i}
                    onClick={() => toggleDay(i)}
                    className={cn(
                      'flex-1 py-2 rounded-lg text-[11px] font-bold transition-all border',
                      r.days_of_week.includes(i)
                        ? 'bg-blue-500 border-blue-500 text-white'
                        : 'bg-[#0b0e14] border-[#1e2836] text-dark-500 hover:text-white hover:border-[#253040]',
                    )}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Start Date</label>
              <input type="date" value={r.start_date} onChange={e => setField('start_date', e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">End Date <span className="text-dark-700 normal-case">(optional)</span></label>
              <input type="date" value={r.end_date} onChange={e => setField('end_date', e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Pickup Time</label>
              <input type="time" value={r.pickup_time} onChange={e => setField('pickup_time', e.target.value)} className={fieldCls} />
            </div>
          </div>

          {r.start_date && (
            <div className="p-3 rounded-lg bg-emerald-500/8 border border-emerald-500/20">
              <p className="text-[11px] text-emerald-400 font-semibold">
                Cargolio will automatically create scheduled deliveries
                {r.frequency === 'daily' && ' every day'}
                {r.frequency === 'weekly' && r.days_of_week.length > 0 && ` every ${r.days_of_week.map(d => DAY_NAMES[d]).join(', ')}`}
                {r.frequency === 'monthly' && ' on the same day each month'}
                {' '}starting {r.start_date}{r.end_date ? ` until ${r.end_date}` : ' with no end date'}.
              </p>
            </div>
          )}
        </div>

        <div className="flex gap-3 px-6 pb-6">
          <button
            onClick={async () => { setSaving(true); await onSave(r); setSaving(false); }}
            disabled={saving || !r.start_date}
            className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
          >
            {saving ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</> : <><RefreshCw className="w-4 h-4" /> Create Routine</>}
          </button>
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl bg-dark-800 text-dark-300 text-sm font-medium hover:bg-dark-700 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Modal ────────────────────────────────────────────────────────────────

interface Props {
  onClose: () => void;
  onCreated?: (shipmentNumber: string) => void;
}

export default function CreateDeliveryModal({ onClose, onCreated }: Props) {
  const { profile } = useAuth();
  const [form, setForm] = useState<DeliveryForm>({ ...EMPTY_FORM });
  const [addressBook, setAddressBook] = useState<AddressBookEntry[]>([]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [showRoutine, setShowRoutine] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('address_book')
        .select('*')
        .order('is_favorite', { ascending: false })
        .order('company_name');
      setAddressBook((data ?? []) as AddressBookEntry[]);
    })();
  }, []);

  const setContact = useCallback((side: 'pickup' | 'dropoff', field: keyof ContactSection, val: string) => {
    setForm(f => ({ ...f, [side]: { ...f[side], [field]: val } }));
    setErr('');
  }, []);

  const setAddress = useCallback((side: 'pickup' | 'dropoff', field: keyof AddressValue, val: string) => {
    setForm(f => ({ ...f, [side]: { ...f[side], [field]: val } }));
    setErr('');
  }, []);

  function selectContact(side: 'pickup' | 'dropoff', entry: AddressBookEntry) {
    setForm(f => ({
      ...f,
      [side]: {
        company_name:    entry.company_name,
        contact_name:    entry.contact_name,
        phone:           entry.phone,
        email:           entry.email,
        street:          entry.street || '',
        suite:           entry.suite || '',
        city:            entry.city || '',
        state:           entry.state || '',
        zip:             entry.zip || '',
        country:         'United States',
        notes:           entry.notes || '',
        address_book_id: entry.id,
      },
    }));
    setErr('');
    if (side === 'pickup') {
      void applyVendorPricing(entry.company_name);
    }
  }

  function setField<K extends keyof DeliveryForm>(k: K, v: DeliveryForm[K]) {
    setForm(f => ({ ...f, [k]: v }));
    setErr('');
  }

  async function resolveVendorId(companyName: string): Promise<string | null> {
    if (!companyName?.trim()) return null;
    const { data } = await supabase
      .from('vendor_profiles')
      .select('id')
      .eq('company', companyName)
      .maybeSingle();
    return data?.id ?? null;
  }

  async function applyVendorPricing(companyName: string) {
    if (!companyName.trim()) return;
    const { data: vp, error: vpErr } = await supabase
      .from('vendor_profiles')
      .select('id')
      .eq('company', companyName)
      .maybeSingle();
    if (vpErr || !vp) return;
    try {
      const pricing = await loadVendorPricing(vp.id);
      if (!pricing.useCustom) return;
      const readyDate = form.ready_date ? new Date(`${form.ready_date}T${form.ready_time || '09:00'}`) : new Date();
      const dow = readyDate.getDay();
      const hour = readyDate.getHours();
      const input: PriceInput = {
        isWeekend: dow === 0 || dow === 6,
        isAfterHours: hour < 8 || hour >= 18,
      };
      const price = calculateDeliveryPrice(pricing, input);
      setForm(f => ({ ...f, amount: price.toFixed(2) }));
    } catch { /* pricing optional */ }
  }

  // ── Persist to Supabase ────────────────────────────────────────────────────

  function contactAddress(c: ContactSection): string {
    return composeAddress({
      street: c.street, suite: c.suite, city: c.city,
      state: c.state, zip: c.zip, country: c.country, notes: '',
    });
  }

  async function buildAndInsertOrder(overrides: Partial<{
    scheduled_at: string | null;
    deliver_by: string | null;
    status: string;
    routine_delivery_id: string;
  }> = {}) {
    if (!profile?.tenant_id) throw new Error('Your account is not associated with a company workspace.');
    const isScheduled = form.schedule_mode === 'schedule' && !!form.ready_date;
    const scheduledAt = isScheduled
      ? new Date(`${form.ready_date}T${form.ready_time || '09:00'}`).toISOString()
      : overrides.scheduled_at ?? null;
    const deliverBy = form.deliver_by_date
      ? new Date(`${form.deliver_by_date}T${form.deliver_by_time || '17:00'}`).toISOString()
      : overrides.deliver_by ?? null;

    const { data, error } = await supabase.from('delivery_orders').insert({
      tenant_id:            profile?.tenant_id,
      customer_name:        form.dropoff.contact_name || form.dropoff.company_name,
      customer_phone:       form.dropoff.phone,
      recipient_name:       form.dropoff.contact_name,
      recipient_phone:      form.dropoff.phone,
      recipient_email:      form.dropoff.email,
      delivery_address:     contactAddress(form.dropoff),
      pickup_address:       contactAddress(form.pickup),
      vendor_company:       form.pickup.company_name,
      vendor_id:            await resolveVendorId(form.pickup.company_name),
      pickup_contact_name:  form.pickup.contact_name,
      pickup_contact_phone: form.pickup.phone,
      pickup_contact_email: form.pickup.email,
      item_description:     form.item_description,
      package_size:         form.package_size,
      weight:               form.weight,
      quantity:             parseInt(form.quantity, 10) || 1,
      notes:                form.notes,
      special_instructions: form.special_instructions,
      po_reference:         form.po_reference,
      priority:             form.priority,
      estimated_delivery:   form.estimated_delivery,
      text_tracking_enabled: form.text_tracking_enabled,
      revenue:              form.amount ? parseFloat(form.amount) : 0,
      scheduled_at:         scheduledAt,
      deliver_by:           deliverBy,
      status:               overrides.status ?? (isScheduled ? 'scheduled' : 'new'),
      routine_delivery_id:  overrides.routine_delivery_id ?? null,
    }).select('shipment_number').maybeSingle();
    if (error) throw error;
    return data?.shipment_number ?? '';
  }

  async function handleCreate() {
    if (!form.pickup.street.trim())  return setErr('Pickup street address is required.');
    if (!form.dropoff.street.trim()) return setErr('Delivery street address is required.');
    if (form.schedule_mode === 'schedule' && !form.ready_date) {
      return setErr('Please set a Ready for Pickup date to schedule this delivery.');
    }
    setSaving(true);
    setErr('');
    try {
      const tracking = await buildAndInsertOrder();
      if (profile?.tenant_id) {
        const actorName = `${profile.first_name} ${profile.last_name}`.trim() || profile.email || 'Dispatcher';
        fireAutomationEvent('shipment_created', {
          tenantId:       profile.tenant_id,
          actorName,
          actorType:      profile.role || 'dispatcher',
          shipmentNumber: tracking,
        }).catch(() => {/* non-fatal */});
      }
      const label = form.schedule_mode === 'schedule'
        ? `Scheduled for ${form.ready_date} at ${form.ready_time || '09:00'}`
        : tracking ? `Delivery ${tracking} created` : 'Delivery created';
      setSaved(label);
      onCreated?.(tracking);
      setTimeout(() => onClose(), 1400);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to save delivery. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRoutineSave(routine: RoutineForm) {
    if (!form.pickup.street.trim())  { setErr('Pickup street address is required before creating a routine.'); return; }
    if (!form.dropoff.street.trim()) { setErr('Delivery street address is required before creating a routine.'); return; }

    const template = {
      pickup: form.pickup, dropoff: form.dropoff,
      item_description: form.item_description, package_size: form.package_size,
      weight: form.weight, quantity: form.quantity, notes: form.notes,
      special_instructions: form.special_instructions, po_reference: form.po_reference,
      priority: form.priority, amount: form.amount,
    };
    const { data: routineRecord, error: routineErr } = await supabase
      .from('routine_deliveries')
      .insert({
        tenant_id:     profile?.tenant_id,
        name:          routine.name,
        frequency:     routine.frequency,
        days_of_week:  routine.days_of_week.length > 0 ? routine.days_of_week : null,
        start_date:    routine.start_date,
        end_date:      routine.end_date || null,
        pickup_time:   routine.pickup_time,
        order_template: template,
        is_active:     true,
      })
      .select('id')
      .maybeSingle();
    if (routineErr || !routineRecord) { setErr(routineErr?.message ?? 'Failed to save routine.'); return; }

    const occurrences = generateOccurrences(routine, 90);
    for (const dateStr of occurrences) {
      const scheduledAt = new Date(`${dateStr}T${routine.pickup_time}`).toISOString();
      await supabase.from('delivery_orders').insert({
        tenant_id:            profile?.tenant_id,
        customer_name:        form.dropoff.contact_name || form.dropoff.company_name,
        customer_phone:       form.dropoff.phone,
        recipient_name:       form.dropoff.contact_name,
        recipient_phone:      form.dropoff.phone,
        recipient_email:      form.dropoff.email,
        delivery_address:     contactAddress(form.dropoff),
        pickup_address:       contactAddress(form.pickup),
        vendor_company:       form.pickup.company_name,
        vendor_id:            await resolveVendorId(form.pickup.company_name),
        pickup_contact_name:  form.pickup.contact_name,
        pickup_contact_phone: form.pickup.phone,
        pickup_contact_email: form.pickup.email,
        item_description:     form.item_description,
        package_size:         form.package_size,
        weight:               form.weight,
        quantity:             parseInt(form.quantity, 10) || 1,
        notes:                form.notes,
        special_instructions: form.special_instructions,
        po_reference:         form.po_reference,
        priority:             form.priority,
        revenue:              form.amount ? parseFloat(form.amount) : 0,
        scheduled_at:         scheduledAt,
        status:               'scheduled',
        routine_delivery_id:  routineRecord.id,
      });
    }
    setShowRoutine(false);
    onCreated?.('');
    onClose();
  }

  const fieldCls = 'w-full bg-[#0b0e14] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-colors';

  return (
    <>
      <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

        <div className="relative bg-[#070a10] border border-blue-500/20 rounded-2xl w-full max-w-[1080px] max-h-[90vh] flex flex-col shadow-[0_0_60px_rgba(59,130,246,0.03)] overflow-hidden">

          {/* ── Header ── */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836] shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/20 flex items-center justify-center">
                <Package className="w-4.5 h-4.5 text-blue-400" />
              </div>
              <div>
                <h2 className="text-base font-black text-white tracking-tight">Create Delivery</h2>
                <p className="text-[11px] text-dark-500">Fill in pickup and dropoff details</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowRoutine(true)}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/15 hover:border-emerald-500/35 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Routine Delivery
              </button>
              <button onClick={onClose} className="w-8 h-8 rounded-lg bg-dark-800 hover:bg-dark-700 flex items-center justify-center transition-colors">
                <X className="w-4 h-4 text-dark-400" />
              </button>
            </div>
          </div>

          {/* ── Body ── */}
          <div className="flex-1 overflow-y-auto">

            {err && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <p className="text-xs text-red-400">{err}</p>
              </div>
            )}
            {saved && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-2.5">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <p className="text-xs text-emerald-300 font-semibold">{saved}</p>
              </div>
            )}

            {/* ── Two-column: Pickup | Dropoff ── */}
            <div className="grid grid-cols-2 gap-0 divide-x divide-[#1e2836]">

              {/* Pickup */}
              <div className="p-6 space-y-0">
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-7 h-7 rounded-lg bg-orange-500/15 flex items-center justify-center">
                    <Truck className="w-3.5 h-3.5 text-orange-400" />
                  </div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Pickup</h3>

                </div>
                <ContactSearch
                  side="pickup"
                  value={form.pickup}
                  entries={addressBook}
                  onSelect={e => selectContact('pickup', e)}
                  onChange={(f, v) => setContact('pickup', f, v)}
                  onAddressChange={(f, v) => setAddress('pickup', f, v)}
                  onCreated={entry => {
                    setAddressBook(prev => [...prev, entry]);
                    selectContact('pickup', entry);
                  }}
                />
                <div className="mt-5 pt-5 border-t border-[#1e2836]">
                  <div className="flex items-center gap-2 mb-3">
                    <Calendar className="w-3.5 h-3.5 text-dark-500" />
                    <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Ready for Pickup</label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={form.ready_date} onChange={e => setField('ready_date', e.target.value)} className={fieldCls} />
                    <input type="time" value={form.ready_time} onChange={e => setField('ready_time', e.target.value)} className={fieldCls} />
                  </div>
                </div>
              </div>

              {/* Dropoff */}
              <div className="p-6 space-y-0">
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-7 h-7 rounded-lg bg-blue-500/15 flex items-center justify-center">
                    <MapPin className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Dropoff</h3>

                </div>
                <ContactSearch
                  side="dropoff"
                  value={form.dropoff}
                  entries={addressBook}
                  onSelect={e => selectContact('dropoff', e)}
                  onChange={(f, v) => setContact('dropoff', f, v)}
                  onAddressChange={(f, v) => setAddress('dropoff', f, v)}
                  onCreated={entry => {
                    setAddressBook(prev => [...prev, entry]);
                    selectContact('dropoff', entry);
                  }}
                />
                <div className="mt-5 pt-5 border-t border-[#1e2836]">
                  <div className="flex items-center gap-2 mb-3">
                    <Clock className="w-3.5 h-3.5 text-dark-500" />
                    <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Deliver By</label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={form.deliver_by_date} onChange={e => setField('deliver_by_date', e.target.value)} className={fieldCls} />
                    <input type="time" value={form.deliver_by_time} onChange={e => setField('deliver_by_time', e.target.value)} className={fieldCls} />
                  </div>
                </div>
              </div>
            </div>

            {/* ── Shipment Details ── */}
            <div className="border-t border-[#1e2836] px-6 pt-6 pb-4">
              <div className="flex items-center gap-2 mb-5">
                <div className="w-7 h-7 rounded-lg bg-violet-500/15 flex items-center justify-center">
                  <Package className="w-3.5 h-3.5 text-violet-400" />
                </div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider">Shipment Details</h3>
              </div>

              <div className="grid grid-cols-3 gap-4 mb-4">
                <div className="col-span-3">
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Item Description</label>
                  <input value={form.item_description} onChange={e => setField('item_description', e.target.value)} placeholder="e.g. Electronic components, clothing, fragile artwork…" className={fieldCls} />
                </div>
              </div>

              <div className="grid grid-cols-6 gap-3 mb-4">
                <div className="col-span-2">
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Package Size</label>
                  <select value={form.package_size} onChange={e => setField('package_size', e.target.value)} className={fieldCls}>
                    {PKG_SIZES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Weight</label>
                  <input value={form.weight} onChange={e => setField('weight', e.target.value)} placeholder="e.g. 12 lbs" className={fieldCls} />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Quantity</label>
                  <input type="number" min="1" value={form.quantity} onChange={e => setField('quantity', e.target.value)} className={fieldCls} />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Amount ($)</label>
                  <input type="number" min="0" value={form.amount} onChange={e => setField('amount', e.target.value)} placeholder="0.00" className={fieldCls} />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Priority</label>
                  <select value={form.priority} onChange={e => setField('priority', e.target.value)} className={fieldCls}>
                    <option value="normal">Normal</option>
                    <option value="rush">Rush</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">PO / Reference Number</label>
                  <input value={form.po_reference} onChange={e => setField('po_reference', e.target.value)} placeholder="PO-12345" className={fieldCls} />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Est. Delivery Window</label>
                  <input value={form.estimated_delivery} onChange={e => setField('estimated_delivery', e.target.value)} placeholder="e.g. 2–4 hours" className={fieldCls} />
                </div>
                <div className="flex items-end">
                  <button
                    onClick={() => setField('text_tracking_enabled', !form.text_tracking_enabled)}
                    className={cn(
                      'w-full py-2 px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-2 transition-all',
                      form.text_tracking_enabled
                        ? 'bg-blue-500/15 border-blue-500/30 text-blue-300'
                        : 'bg-[#0b0e14] border-[#1e2836] text-dark-500 hover:text-white hover:border-[#253040]',
                    )}
                  >
                    {form.text_tracking_enabled && <Check className="w-3.5 h-3.5" />}
                    Text Tracking to Recipient
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Notes</label>
                  <input value={form.notes} onChange={e => setField('notes', e.target.value)} placeholder="Customer-facing notes" className={fieldCls} />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">Special Instructions</label>
                  <input value={form.special_instructions} onChange={e => setField('special_instructions', e.target.value)} placeholder="Fragile, keep upright, signature required…" className={fieldCls} />
                </div>
              </div>
            </div>

            {/* ── Schedule mode ── */}
            <div className="border-t border-[#1e2836] px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Schedule:</span>
                <div className="flex items-center gap-2 p-1 bg-[#0b0e14] border border-[#1e2836] rounded-xl">
                  {(['now', 'schedule'] as const).map(m => (
                    <button
                      key={m}
                      onClick={() => setField('schedule_mode', m)}
                      className={cn(
                        'px-4 py-1.5 rounded-lg text-xs font-bold transition-all',
                        form.schedule_mode === m
                          ? 'bg-blue-500 text-white shadow-[0_0_10px_rgba(59,130,246,0.01)]'
                          : 'text-dark-400 hover:text-white',
                      )}
                    >
                      {m === 'now' ? 'Deliver Now' : 'Schedule Delivery'}
                    </button>
                  ))}
                </div>
                {form.schedule_mode === 'schedule' && form.ready_date && (
                  <span className="text-[11px] text-violet-300 font-semibold ml-2">
                    Will appear on Dashboard &amp; Calendar
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* ── Footer ── */}
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-t border-[#1e2836] bg-[#070a10] shrink-0">
            <p className="text-[11px] text-dark-600">
              {form.schedule_mode === 'schedule' && form.ready_date
                ? `Scheduled for ${form.ready_date} at ${form.ready_time}`
                : 'Order will be created as pending'}
            </p>
            <div className="flex items-center gap-3">
              <button onClick={onClose} className="px-5 py-2.5 rounded-xl bg-dark-800 text-dark-300 text-sm font-medium hover:bg-dark-700 transition-colors">
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={saving}
                className="px-7 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white text-sm font-bold transition-colors flex items-center gap-2 shadow-[0_0_20px_rgba(59,130,246,0.01)]"
              >
                {saving
                  ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
                  : <><Plus className="w-4 h-4" /> {form.schedule_mode === 'schedule' ? 'Schedule Delivery' : 'Create Delivery'}</>
                }
              </button>
            </div>
          </div>
        </div>
      </div>

      {showRoutine && (
        <RoutineModal
          form={form}
          onSave={handleRoutineSave}
          onClose={() => setShowRoutine(false)}
        />
      )}
    </>
  );
}

// ── Utility: generate occurrence dates ────────────────────────────────────────

function generateOccurrences(routine: RoutineForm, maxDays: number): string[] {
  const dates: string[] = [];
  const start = new Date(routine.start_date + 'T00:00:00');
  const end   = routine.end_date
    ? new Date(routine.end_date + 'T00:00:00')
    : new Date(start.getTime() + maxDays * 86400000);
  const cap   = new Date(start.getTime() + maxDays * 86400000);
  const until = end < cap ? end : cap;

  const cur = new Date(start);
  while (cur <= until) {
    const day = cur.getDay();
    let include = false;
    if (routine.frequency === 'daily') {
      include = true;
    } else if (routine.frequency === 'weekly' || routine.frequency === 'custom') {
      include = routine.days_of_week.includes(day);
    } else if (routine.frequency === 'monthly') {
      include = cur.getDate() === start.getDate();
    }
    if (include) {
      dates.push(cur.toISOString().split('T')[0]);
    }
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}
