import { useState, useEffect, useCallback } from 'react';
import { Plus, Building2, MapPin, Phone, Mail, User, CreditCard as Edit2, Trash2, X, Check, ToggleLeft, ToggleRight, Search, Loader as Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import AddressFields from '../components/AddressFields';
import type { AddressValue } from '../components/AddressFields';

interface Hub {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  lat: number | null;
  lng: number | null;
  active: boolean;
  notes: string | null;
  created_at: string;
}

const EMPTY_FORM = {
  name: '',
  code: '',
  address: '',
  suite: '',
  city: '',
  state: '',
  zip: '',
  country: 'United States',
  contact_name: '',
  contact_phone: '',
  contact_email: '',
  lat: '',
  lng: '',
  notes: '',
};

type HubForm = typeof EMPTY_FORM;

function mapRow(r: Record<string, unknown>): Hub {
  return {
    id: r.id as string,
    tenant_id: r.tenant_id as string,
    name: (r.name as string) || '',
    code: (r.code as string) || '',
    address: (r.address as string) || '',
    city: (r.city as string) || '',
    state: (r.state as string) || '',
    zip: (r.zip as string) || '',
    country: (r.country as string) || 'US',
    contact_name: (r.contact_name as string) || '',
    contact_phone: (r.contact_phone as string) || '',
    contact_email: (r.contact_email as string) || '',
    lat: r.lat != null ? Number(r.lat) : null,
    lng: r.lng != null ? Number(r.lng) : null,
    active: r.active !== false,
    notes: (r.notes as string) || null,
    created_at: (r.created_at as string) || '',
  };
}

interface HubModalProps {
  hub: Hub | null;
  onClose: () => void;
  onSaved: (hub: Hub) => void;
}

function HubModal({ hub, onClose, onSaved }: HubModalProps) {
  const { profile } = useAuth();
  const [form, setForm] = useState<HubForm>(() => {
    if (!hub) return { ...EMPTY_FORM };
    const countryFull = hub.country === 'US' ? 'United States'
      : hub.country === 'CA' ? 'Canada'
      : hub.country === 'MX' ? 'Mexico'
      : hub.country || 'United States';
    return {
      name: hub.name,
      code: hub.code,
      address: hub.address,
      suite: '',
      city: hub.city,
      state: hub.state,
      zip: hub.zip,
      country: countryFull,
      contact_name: hub.contact_name,
      contact_phone: hub.contact_phone,
      contact_email: hub.contact_email,
      lat: hub.lat != null ? String(hub.lat) : '',
      lng: hub.lng != null ? String(hub.lng) : '',
      notes: hub.notes || '',
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function set(k: keyof HubForm, v: string) {
    setForm((p) => ({ ...p, [k]: v }));
  }

  async function handleSave() {
    if (!form.name.trim()) { setError('Hub name is required.'); return; }
    setSaving(true);
    setError('');

    const streetLine = [form.address.trim(), form.suite.trim()].filter(Boolean).join(', ');
    const countryCode = form.country === 'United States' ? 'US'
      : form.country === 'Canada' ? 'CA'
      : form.country === 'Mexico' ? 'MX'
      : form.country.trim() || 'US';
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      address: streetLine,
      city: form.city.trim(),
      state: form.state.trim(),
      zip: form.zip.trim(),
      country: countryCode,
      contact_name: form.contact_name.trim(),
      contact_phone: form.contact_phone.trim(),
      contact_email: form.contact_email.trim(),
      lat: form.lat ? parseFloat(form.lat) : null,
      lng: form.lng ? parseFloat(form.lng) : null,
      notes: form.notes.trim() || null,
      tenant_id: profile?.tenant_id,
    };

    let result;
    if (hub) {
      result = await supabase
        .from('hubs')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', hub.id)
        .select()
        .maybeSingle();
    } else {
      result = await supabase
        .from('hubs')
        .insert({ ...payload, active: true })
        .select()
        .maybeSingle();
    }

    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    if (result.data) onSaved(mapRow(result.data as Record<string, unknown>));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-lg shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center">
              <Building2 className="w-4 h-4 text-brand-400" />
            </div>
            <h2 className="text-sm font-semibold text-white">{hub ? 'Edit Hub' : 'Add New Hub'}</h2>
          </div>
          <button onClick={onClose} className="text-dark-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{error}</div>
          )}

          {/* Hub identity */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-[11px] text-dark-400 mb-1.5">Hub Name *</label>
              <input value={form.name} onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Downtown Distribution Center"
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
            </div>
            <div>
              <label className="block text-[11px] text-dark-400 mb-1.5">Hub Code</label>
              <input value={form.code} onChange={(e) => set('code', e.target.value)}
                placeholder="e.g. DTW"
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all uppercase" />
            </div>
          </div>

          {/* Address — uses the shared AddressFields component */}
          <div>
            <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-3">Hub Address</p>
            <AddressFields
              value={{
                street: form.address,
                suite: form.suite,
                city: form.city,
                state: form.state,
                zip: form.zip,
                country: form.country,
                notes: '',
              }}
              onChange={(field: keyof AddressValue, val: string) => {
                if (field === 'street') set('address', val);
                else if (field === 'suite') set('suite', val);
                else if (field === 'city') set('city', val);
                else if (field === 'state') set('state', val);
                else if (field === 'zip') set('zip', val);
                else if (field === 'country') set('country', val);
              }}
              showNotes={false}
              fieldCls="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all"
              labelCls="block text-[11px] text-dark-400 mb-1.5"
            />
          </div>

          <div className="pt-1 pb-0.5">
            <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-3">Contact</p>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-[11px] text-dark-400 mb-1.5">Contact Name</label>
                <input value={form.contact_name} onChange={(e) => set('contact_name', e.target.value)}
                  placeholder="Hub Manager Name"
                  className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-dark-400 mb-1.5">Phone</label>
                  <input value={form.contact_phone} onChange={(e) => set('contact_phone', e.target.value)}
                    placeholder="+1 (555) 000-0000"
                    className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
                </div>
                <div>
                  <label className="block text-[11px] text-dark-400 mb-1.5">Email</label>
                  <input value={form.contact_email} onChange={(e) => set('contact_email', e.target.value)}
                    placeholder="hub@company.com"
                    className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-1 pb-0.5">
            <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-3">GPS Coordinates (optional)</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-dark-400 mb-1.5">Latitude</label>
                <input type="number" step="any" value={form.lat} onChange={(e) => set('lat', e.target.value)}
                  placeholder="40.7128"
                  className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
              </div>
              <div>
                <label className="block text-[11px] text-dark-400 mb-1.5">Longitude</label>
                <input type="number" step="any" value={form.lng} onChange={(e) => set('lng', e.target.value)}
                  placeholder="-74.0060"
                  className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-dark-400 mb-1.5">Notes</label>
            <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)}
              placeholder="Additional notes about this hub..."
              rows={2}
              className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all resize-none" />
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-[#1e2836]">
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-[#080c12] border border-[#1e2836] text-dark-300 hover:text-white text-sm font-semibold transition-colors">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {hub ? 'Save Changes' : 'Create Hub'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeleteConfirmProps {
  hub: Hub;
  onClose: () => void;
  onDeleted: (id: string) => void;
}

function DeleteConfirm({ hub, onClose, onDeleted }: DeleteConfirmProps) {
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    await supabase.from('hubs').delete().eq('id', hub.id);
    setDeleting(false);
    onDeleted(hub.id);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-sm shadow-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <Trash2 className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Delete Hub</p>
            <p className="text-[11px] text-dark-500">{hub.name}</p>
          </div>
        </div>
        <p className="text-xs text-dark-400 mb-5">
          Are you sure you want to permanently delete this hub? This action cannot be undone. Existing transfers referencing this hub will retain the hub name as text.
        </p>
        <div className="flex gap-3">
          <button onClick={onClose}
            className="flex-1 py-2 rounded-xl bg-[#080c12] border border-[#1e2836] text-dark-300 hover:text-white text-xs font-semibold transition-colors">
            Cancel
          </button>
          <button onClick={handleDelete} disabled={deleting}
            className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5">
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete Hub
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Hubs() {
  const [hubs, setHubs] = useState<Hub[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [showModal, setShowModal] = useState(false);
  const [editHub, setEditHub] = useState<Hub | null>(null);
  const [deleteHub, setDeleteHub] = useState<Hub | null>(null);

  useEffect(() => {
    supabase
      .from('hubs')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setHubs((data ?? []).map((r) => mapRow(r as Record<string, unknown>)));
        setLoading(false);
      });
  }, []);

  const handleToggleActive = useCallback(async (hub: Hub) => {
    const newActive = !hub.active;
    await supabase.from('hubs').update({ active: newActive, updated_at: new Date().toISOString() }).eq('id', hub.id);
    setHubs((prev) => prev.map((h) => h.id === hub.id ? { ...h, active: newActive } : h));
  }, []);

  const filtered = hubs.filter((h) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || h.name.toLowerCase().includes(q) || h.code.toLowerCase().includes(q) || h.city.toLowerCase().includes(q);
    const matchesActive = activeFilter === 'all' || (activeFilter === 'active' ? h.active : !h.active);
    return matchesSearch && matchesActive;
  });

  const activeCount = hubs.filter((h) => h.active).length;
  const inactiveCount = hubs.filter((h) => !h.active).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Hubs</h1>
          <p className="text-dark-400 text-sm mt-0.5">{activeCount} active hub{activeCount !== 1 ? 's' : ''} · {hubs.length} total</p>
        </div>
        <button
          onClick={() => { setEditHub(null); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition-all shadow-[0_0_20px_rgba(99,102,241,0.06)] hover:shadow-[0_0_28px_rgba(99,102,241,0.01)]"
        >
          <Plus className="w-4 h-4" />
          Add Hub
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input
            type="text"
            placeholder="Search hubs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all"
          />
        </div>
        <div className="flex items-center gap-2">
          {(['active', 'inactive', 'all'] as const).map((f) => {
            const count = f === 'all' ? hubs.length : f === 'active' ? activeCount : inactiveCount;
            return (
              <button key={f} onClick={() => setActiveFilter(f)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border flex items-center gap-1.5',
                  activeFilter === f
                    ? f === 'inactive'
                      ? 'bg-dark-600 text-dark-200 border-dark-500'
                      : 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:bg-[#1e2836] hover:text-white',
                )}
              >
                {f === 'all' ? 'All' : f === 'active' ? 'Active' : 'Inactive'}
                <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold',
                  activeFilter === f ? 'bg-white/20 text-white' : 'bg-[#1e2836] text-dark-500'
                )}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Hub grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 bg-[#0d1117] border border-[#1e2836] rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Building2 className="w-12 h-12 text-white/10 mb-4" />
          <p className="text-white/40 font-semibold">
            {hubs.length === 0 ? 'No hubs yet.' : 'No hubs match your search.'}
          </p>
          {hubs.length === 0 && (
            <button
              onClick={() => { setEditHub(null); setShowModal(true); }}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Your First Hub
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((hub) => (
            <div
              key={hub.id}
              className={cn(
                'bg-[#0d1117] border rounded-xl overflow-hidden transition-all duration-200',
                hub.active ? 'border-[#1e2836] hover:border-[#253040]' : 'border-[#1e2836] opacity-60',
              )}
            >
              {/* Card header */}
              <div className="p-4 flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    'w-10 h-10 rounded-xl border flex items-center justify-center font-bold text-sm',
                    hub.active
                      ? 'bg-brand-500/10 border-brand-500/20 text-brand-400'
                      : 'bg-dark-800/60 border-dark-700/40 text-dark-500',
                  )}>
                    {hub.code ? hub.code.slice(0, 3) : hub.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white leading-tight">{hub.name}</p>
                    {hub.code && <p className="text-[11px] text-dark-500 mt-0.5">Code: {hub.code}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {!hub.active && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-dark-700/80 text-dark-400 border border-dark-600/50 font-semibold">
                      Inactive
                    </span>
                  )}
                  <button
                    onClick={() => { setEditHub(hub); setShowModal(true); }}
                    className="p-1.5 rounded-lg hover:bg-[#1e2836] text-dark-500 hover:text-white transition-colors"
                    title="Edit hub"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteHub(hub)}
                    className="p-1.5 rounded-lg hover:bg-red-500/10 text-dark-500 hover:text-red-400 transition-colors"
                    title="Delete hub"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Location row */}
              {(hub.address || hub.city) && (
                <div className="px-4 pb-2 flex items-start gap-2 text-xs text-dark-400">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 text-dark-600 shrink-0" />
                  <span>
                    {[hub.address, hub.city, hub.state, hub.zip].filter(Boolean).join(', ')}
                  </span>
                </div>
              )}

              {/* Contact info */}
              <div className="px-4 pb-3 space-y-1">
                {hub.contact_name && (
                  <div className="flex items-center gap-2 text-xs text-dark-400">
                    <User className="w-3.5 h-3.5 text-dark-600 shrink-0" />
                    <span>{hub.contact_name}</span>
                  </div>
                )}
                {hub.contact_phone && (
                  <div className="flex items-center gap-2 text-xs text-dark-400">
                    <Phone className="w-3.5 h-3.5 text-dark-600 shrink-0" />
                    <span>{hub.contact_phone}</span>
                  </div>
                )}
                {hub.contact_email && (
                  <div className="flex items-center gap-2 text-xs text-dark-400">
                    <Mail className="w-3.5 h-3.5 text-dark-600 shrink-0" />
                    <span>{hub.contact_email}</span>
                  </div>
                )}
              </div>

              {/* Footer: toggle */}
              <div className="px-4 py-3 border-t border-[#1e2836] flex items-center justify-between">
                <span className="text-xs text-dark-500">
                  {hub.active ? 'Hub is active' : 'Hub is inactive'}
                </span>
                <button
                  onClick={() => handleToggleActive(hub)}
                  className="flex items-center gap-1.5 text-xs font-semibold transition-colors"
                  title={hub.active ? 'Deactivate hub' : 'Activate hub'}
                >
                  {hub.active
                    ? <><ToggleRight className="w-5 h-5 text-emerald-400" /><span className="text-emerald-400">Active</span></>
                    : <><ToggleLeft className="w-5 h-5 text-dark-500" /><span className="text-dark-400">Inactive</span></>
                  }
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {showModal && (
        <HubModal
          hub={editHub}
          onClose={() => { setShowModal(false); setEditHub(null); }}
          onSaved={(saved) => {
            setHubs((prev) => {
              const idx = prev.findIndex((h) => h.id === saved.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = saved;
                return next;
              }
              return [saved, ...prev];
            });
            setShowModal(false);
            setEditHub(null);
          }}
        />
      )}
      {deleteHub && (
        <DeleteConfirm
          hub={deleteHub}
          onClose={() => setDeleteHub(null)}
          onDeleted={(id) => {
            setHubs((prev) => prev.filter((h) => h.id !== id));
            setDeleteHub(null);
          }}
        />
      )}
    </div>
  );
}
