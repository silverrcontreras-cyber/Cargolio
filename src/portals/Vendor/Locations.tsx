import { useEffect, useState, useCallback, useRef } from 'react';
import { Plus, Trash2, MapPin, X, Check, Phone, Mail, Upload, Download } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface SavedLocation {
  id: string;
  type: string;
  label: string;
  company_name: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string;
  notes: string | null;
}

const EMPTY = { label: '', company_name: '', contact_name: '', phone: '', email: '', address: '', notes: '' };
type LocType = 'pickup' | 'delivery' | 'both';

export default function VendorLocations() {
  const { vendor } = useVendorProfile();
  const [locations, setLocations] = useState<SavedLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [modalType, setModalType] = useState<LocType>('pickup');
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2500); }

  const load = useCallback(async () => {
    if (!vendor?.id) return;
    setLoading(true);
    const { data } = await supabase
      .from('vendor_saved_locations')
      .select('*')
      .eq('vendor_id', vendor.id)
      .order('created_at', { ascending: false });
    setLocations((data ?? []) as SavedLocation[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { load(); }, [load]);

  const pickups = locations.filter(l => l.type === 'pickup' || l.type === 'both');
  const deliveries = locations.filter(l => l.type === 'delivery' || l.type === 'both');

  function openAdd(type: LocType) { setForm(EMPTY); setModalType(type); setShowModal(true); }

  async function save() {
    if (!vendor?.id || !form.label || !form.address) return;
    setSaving(true);
    await supabase.from('vendor_saved_locations').insert({
      vendor_id: vendor.id, type: modalType,
      label: form.label, company_name: form.company_name || null,
      contact_name: form.contact_name || null, phone: form.phone || null,
      email: form.email || null, address: form.address, notes: form.notes || null,
    });
    setSaving(false);
    setShowModal(false);
    showToast('Location saved');
    load();
  }

  async function remove(id: string) {
    await supabase.from('vendor_saved_locations').delete().eq('id', id);
    setLocations(prev => prev.filter(l => l.id !== id));
    showToast('Location deleted');
  }

  const inp = 'w-full bg-white/[0.03] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-teal-400/50';

  function LocationCard({ loc }: { loc: SavedLocation }) {
    return (
      <div className="group bg-white/[0.02] border border-white/10 rounded-xl p-4 hover:border-teal-400/30 transition-colors">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4 text-teal-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{loc.label}</p>
              {loc.company_name && <p className="text-xs text-white/40 truncate">{loc.company_name}</p>}
            </div>
          </div>
          <button onClick={() => remove(loc.id)} className="p-1.5 rounded-lg text-white/30 hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 transition-all">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="space-y-1 ml-10">
          <p className="text-xs text-white/50">{loc.address}</p>
          {loc.contact_name && <p className="text-xs text-white/40">{loc.contact_name}</p>}
          {loc.phone && <div className="flex items-center gap-1.5 text-xs text-white/40"><Phone className="w-3 h-3" /> {loc.phone}</div>}
          {loc.email && <div className="flex items-center gap-1.5 text-xs text-white/40"><Mail className="w-3 h-3" /> {loc.email}</div>}
          {loc.notes && <p className="text-xs text-white/30 italic mt-1">"{loc.notes}"</p>}
        </div>
      </div>
    );
  }

  function LocationSection({ title, items, type }: { title: string; items: SavedLocation[]; type: LocType }) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          <button onClick={() => openAdd(type)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500/10 text-teal-400 text-xs font-semibold hover:bg-teal-500/20 transition-colors">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
        {items.length === 0 ? (
          <div className="text-center py-8 border border-dashed border-white/10 rounded-xl">
            <MapPin className="w-6 h-6 text-white/15 mx-auto mb-2" />
            <p className="text-sm text-white/40">No {title.toLowerCase()} yet</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {items.map(l => <LocationCard key={l.id} loc={l} />)}
          </div>
        )}
      </div>
    );
  }

  const fileRef = useRef<HTMLInputElement>(null);

  function exportCsv() {
    const rows = [...pickups, ...deliveries];
    const header = 'type,label,company_name,contact_name,phone,email,address,notes\n';
    const body = rows.map(r =>
      [r.type, r.label, r.company_name ?? '', r.contact_name ?? '', r.phone ?? '', r.email ?? '', r.address, r.notes ?? '']
        .map(f => `"${String(f).replace(/"/g, '""')}"`).join(',')
    ).join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `vendor-locations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importCsv(file: File) {
    if (!vendor?.id) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map(h => h.replace(/"/g, '').trim());
    const rows = lines.slice(1).map(line => {
      const vals: string[] = [];
      let cur = ''; let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQ = !inQ;
        else if (ch === ',' && !inQ) { vals.push(cur); cur = ''; }
        else cur += ch;
      }
      vals.push(cur);
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => obj[h] = vals[i] ?? '');
      return obj;
    });
    const toInsert = rows
      .filter(r => r.label && r.address)
      .map(r => ({
        vendor_id: vendor.id,
        type: (r.type === 'delivery' ? 'delivery' : 'pickup') as 'pickup' | 'delivery',
        label: r.label, company_name: r.company_name || null,
        contact_name: r.contact_name || null, phone: r.phone || null,
        email: r.email || null, address: r.address, notes: r.notes || null,
      }));
    if (toInsert.length > 0) {
      await supabase.from('vendor_saved_locations').insert(toInsert);
      load();
      showToast(`Imported ${toInsert.length} locations.`);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">Address Book</h1>
          <p className="text-sm text-white/40 mt-0.5">Save pickup and delivery addresses for faster shipment creation</p>
        </div>
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept=".csv" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ''; }} />
          <button onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/70 text-xs font-semibold hover:bg-white/10 transition-colors">
            <Upload className="w-3.5 h-3.5" /> Import
          </button>
          <button onClick={exportCsv}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white/70 text-xs font-semibold hover:bg-white/10 transition-colors">
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button onClick={() => openAdd('pickup')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-500 text-white text-xs font-semibold hover:bg-teal-600 transition-colors">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-white/40 text-sm">Loading locations…</div>
      ) : (
        <div className="space-y-6">
          <LocationSection title="Pickup Locations" items={pickups} type="pickup" />
          <LocationSection title="Delivery Locations" items={deliveries} type="delivery" />
        </div>
      )}

      {/* Add Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setShowModal(false)}>
          <div className="bg-[#131617] border border-teal-500/20 rounded-2xl p-5 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white capitalize">Add {modalType} Location</h3>
              <button onClick={() => setShowModal(false)} className="text-white/30 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Label *</label>
                <input value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} className={inp} placeholder="e.g. Warehouse, Main Office" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Company Name</label>
                <input value={form.company_name} onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))} className={inp} placeholder="Optional" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Contact Name</label>
                <input value={form.contact_name} onChange={e => setForm(f => ({ ...f, contact_name: e.target.value }))} className={inp} placeholder="Optional" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Phone</label>
                  <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} className={inp} placeholder="Optional" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Email</label>
                  <input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} className={inp} placeholder="Optional" />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Address *</label>
                <input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} className={inp} placeholder="Full street address" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Notes</label>
                <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className={inp} placeholder="Delivery instructions, gate code, etc." />
              </div>
              <button onClick={save} disabled={!form.label || !form.address || saving}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-500 text-white text-sm font-semibold hover:bg-teal-600 disabled:opacity-50 transition-colors">
                {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check className="w-4 h-4" />}
                Save Location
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
