import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package, Clock, Upload, Bookmark, Plus, Trash2, Check, X,
  MapPin, User, Phone, Mail, Calendar, FileText, Star,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

type Mode = 'create' | 'schedule' | 'batch' | 'templates';

interface SavedLocation {
  id: string;
  type: string;
  label: string;
  company_name: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string;
}

interface ShipmentTemplate {
  id: string;
  name: string;
  description: string | null;
  pickup_address: string | null;
  pickup_contact_name: string | null;
  pickup_contact_phone: string | null;
  delivery_address: string | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  item_description: string | null;
  package_size: string | null;
  weight: string | null;
  package_count: number | null;
  special_instructions: string | null;
  priority: string | null;
  is_favorite: boolean;
}

const EMPTY_FORM = {
  pickup_address: '', pickup_contact_name: '', pickup_contact_phone: '', pickup_contact_email: '',
  delivery_address: '', recipient_name: '', recipient_phone: '', recipient_email: '',
  item_description: '', package_size: 'medium', weight: '', package_count: '1',
  special_instructions: '', priority: 'normal',
  ready_date: '', ready_time: '09:00', deliver_by_date: '', deliver_by_time: '17:00',
};

export default function VendorCreateDelivery() {
  const navigate = useNavigate();
  const { vendor } = useVendorProfile();
  const [mode, setMode] = useState<Mode>('create');
  const [form, setForm] = useState(EMPTY_FORM);
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [templates, setTemplates] = useState<ShipmentTemplate[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [batchRows, setBatchRows] = useState<typeof EMPTY_FORM[]>([EMPTY_FORM]);
  const [templateName, setTemplateName] = useState('');
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);

  const loadData = useCallback(async () => {
    if (!vendor?.id) return;
    const [locRes, tplRes] = await Promise.all([
      supabase.from('vendor_saved_locations').select('*').eq('vendor_id', vendor.id).order('created_at', { ascending: false }),
      supabase.from('shipment_templates').select('*').eq('vendor_id', vendor.id).order('created_at', { ascending: false }),
    ]);
    setSavedLocations((locRes.data ?? []) as SavedLocation[]);
    setTemplates((tplRes.data ?? []) as ShipmentTemplate[]);
  }, [vendor?.id]);

  useEffect(() => { loadData(); }, [loadData]);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 3000); }

  function applyLocation(field: 'pickup' | 'delivery', loc: SavedLocation) {
    if (field === 'pickup') {
      setForm(f => ({ ...f, pickup_address: loc.address, pickup_contact_name: loc.contact_name ?? '', pickup_contact_phone: loc.phone ?? '', pickup_contact_email: loc.email ?? '' }));
    } else {
      setForm(f => ({ ...f, delivery_address: loc.address, recipient_name: loc.contact_name ?? '', recipient_phone: loc.phone ?? '', recipient_email: loc.email ?? '' }));
    }
  }

  function applyTemplate(t: ShipmentTemplate) {
    setForm(f => ({
      ...f,
      pickup_address: t.pickup_address ?? '', pickup_contact_name: t.pickup_contact_name ?? '', pickup_contact_phone: t.pickup_contact_phone ?? '',
      delivery_address: t.delivery_address ?? '', recipient_name: t.recipient_name ?? '', recipient_phone: t.recipient_phone ?? '',
      item_description: t.item_description ?? '', package_size: t.package_size ?? 'medium', weight: t.weight ?? '',
      package_count: String(t.package_count ?? 1), special_instructions: t.special_instructions ?? '', priority: t.priority ?? 'normal',
    }));
    setMode('create');
  }

  async function submitShipment(data: typeof EMPTY_FORM, isDraft = false, scheduled = false) {
    if (!vendor?.id) return null;
    const { data: row } = await supabase.from('delivery_orders').insert({
      vendor_id: vendor.id,
      vendor_company: vendor.company ?? vendor.name,
      pickup_contact_name: data.pickup_contact_name || null,
      pickup_contact_phone: data.pickup_contact_phone || null,
      pickup_contact_email: data.pickup_contact_email || null,
      pickup_address: data.pickup_address || null,
      delivery_address: data.delivery_address || null,
      customer_name: data.recipient_name || null,
      customer_phone: data.recipient_phone || null,
      recipient_name: data.recipient_name || null,
      recipient_phone: data.recipient_phone || null,
      recipient_email: data.recipient_email || null,
      item_description: data.item_description || null,
      package_size: data.package_size || null,
      weight: data.weight || null,
      package_count: parseInt(data.package_count) || 1,
      special_instructions: data.special_instructions || null,
      priority: data.priority || 'normal',
      status: isDraft ? 'pending' : (scheduled ? 'scheduled' : 'new'),
      is_draft: isDraft,
      scheduled_at: scheduled && data.ready_date ? new Date(`${data.ready_date}T${data.ready_time}`).toISOString() : null,
      submission_stage: isDraft ? 'draft' : 'submitted',
    }).select('id, shipment_number').single();
    return row;
  }

  async function handleSubmit(isDraft = false) {
    if (!form.pickup_address || !form.delivery_address) { showToast('Pickup and delivery addresses are required'); return; }
    setSubmitting(true);
    const scheduled = mode === 'schedule' && !!form.ready_date;
    const row = await submitShipment(form, isDraft, scheduled);
    setSubmitting(false);
    if (row) {
      showToast(isDraft ? 'Draft saved' : scheduled ? 'Shipment scheduled' : 'Shipment created');
      setForm(EMPTY_FORM);
      setTimeout(() => navigate('/vendor/shipments'), 1200);
    } else {
      showToast('Failed to create shipment');
    }
  }

  async function handleBatchSubmit() {
    const valid = batchRows.filter(r => r.pickup_address && r.delivery_address);
    if (valid.length === 0) { showToast('Add at least one valid row'); return; }
    setSubmitting(true);
    const results = await Promise.all(valid.map(r => submitShipment(r, false, false)));
    setSubmitting(false);
    const ok = results.filter(Boolean).length;
    showToast(`${ok} of ${valid.length} shipments created`);
    setBatchRows([EMPTY_FORM]);
    setTimeout(() => navigate('/vendor/shipments'), 1500);
  }

  async function saveTemplate() {
    if (!vendor?.id || !templateName.trim()) return;
    await supabase.from('shipment_templates').insert({
      vendor_id: vendor.id, name: templateName.trim(),
      pickup_address: form.pickup_address || null, pickup_contact_name: form.pickup_contact_name || null, pickup_contact_phone: form.pickup_contact_phone || null,
      delivery_address: form.delivery_address || null, recipient_name: form.recipient_name || null, recipient_phone: form.recipient_phone || null,
      item_description: form.item_description || null, package_size: form.package_size || null, weight: form.weight || null,
      package_count: parseInt(form.package_count) || 1, special_instructions: form.special_instructions || null, priority: form.priority || 'normal',
    });
    setShowSaveTemplate(false); setTemplateName('');
    showToast('Template saved'); loadData();
  }

  async function deleteTemplate(id: string) {
    await supabase.from('shipment_templates').delete().eq('id', id);
    setTemplates(prev => prev.filter(t => t.id !== id));
  }

  async function toggleFavorite(id: string, fav: boolean) {
    await supabase.from('shipment_templates').update({ is_favorite: !fav }).eq('id', id);
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, is_favorite: !fav } : t));
  }

  const modes: { key: Mode; label: string; icon: React.ElementType }[] = [
    { key: 'create', label: 'Create Shipment', icon: Package },
    { key: 'schedule', label: 'Schedule', icon: Clock },
    { key: 'batch', label: 'Batch Upload', icon: Upload },
    { key: 'templates', label: 'Templates', icon: Bookmark },
  ];

  function Field({ label, icon: Icon, ...props }: { label: string; icon: React.ElementType } & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
      <div>
        <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">{label}</label>
        <div className="relative">
          <Icon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20" />
          <input {...props} className="w-full bg-dark-800 border border-dark-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40 transition-all" />
        </div>
      </div>
    );
  }

  function ShipmentFormFields({ data, onChange }: { data: typeof EMPTY_FORM; onChange: (d: typeof EMPTY_FORM) => void }) {
    return (
      <div className="space-y-5">
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider">Pickup</h3>
            {savedLocations.length > 0 && (
              <select onChange={e => { const loc = savedLocations.find(l => l.id === e.target.value); if (loc) applyLocation('pickup', loc); }}
                className="text-[11px] bg-dark-800 border border-dark-700 rounded-lg px-2 py-1 text-white/60 outline-none">
                <option value="">Saved locations...</option>
                {savedLocations.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Address" icon={MapPin} value={data.pickup_address} onChange={e => onChange({ ...data, pickup_address: e.target.value })} placeholder="123 Main St, Los Angeles, CA" />
            <Field label="Contact Name" icon={User} value={data.pickup_contact_name} onChange={e => onChange({ ...data, pickup_contact_name: e.target.value })} placeholder="John Smith" />
            <Field label="Phone" icon={Phone} value={data.pickup_contact_phone} onChange={e => onChange({ ...data, pickup_contact_phone: e.target.value })} placeholder="(555) 123-4567" />
            <Field label="Email" icon={Mail} value={data.pickup_contact_email} onChange={e => onChange({ ...data, pickup_contact_email: e.target.value })} placeholder="john@company.com" />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider">Delivery</h3>
            {savedLocations.length > 0 && (
              <select onChange={e => { const loc = savedLocations.find(l => l.id === e.target.value); if (loc) applyLocation('delivery', loc); }}
                className="text-[11px] bg-dark-800 border border-dark-700 rounded-lg px-2 py-1 text-white/60 outline-none">
                <option value="">Saved locations...</option>
                {savedLocations.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Address" icon={MapPin} value={data.delivery_address} onChange={e => onChange({ ...data, delivery_address: e.target.value })} placeholder="456 Oak Ave, Los Angeles, CA" />
            <Field label="Recipient Name" icon={User} value={data.recipient_name} onChange={e => onChange({ ...data, recipient_name: e.target.value })} placeholder="Jane Doe" />
            <Field label="Phone" icon={Phone} value={data.recipient_phone} onChange={e => onChange({ ...data, recipient_phone: e.target.value })} placeholder="(555) 987-6543" />
            <Field label="Email" icon={Mail} value={data.recipient_email} onChange={e => onChange({ ...data, recipient_email: e.target.value })} placeholder="jane@email.com" />
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2">Package Details</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Field label="Item Description" icon={FileText} value={data.item_description} onChange={e => onChange({ ...data, item_description: e.target.value })} placeholder="Electronics box" />
            <div>
              <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Package Size</label>
              <select value={data.package_size} onChange={e => onChange({ ...data, package_size: e.target.value })}
                className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40">
                <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option><option value="xlarge">Extra Large</option>
              </select>
            </div>
            <Field label="Weight (lbs)" icon={Package} value={data.weight} onChange={e => onChange({ ...data, weight: e.target.value })} placeholder="25" type="number" />
            <Field label="Package Count" icon={Package} value={data.package_count} onChange={e => onChange({ ...data, package_count: e.target.value })} placeholder="1" type="number" />
            <div>
              <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Priority</label>
              <select value={data.priority} onChange={e => onChange({ ...data, priority: e.target.value })}
                className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40">
                <option value="normal">Normal</option><option value="rush">Rush</option><option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="mt-3">
            <Field label="Special Instructions" icon={FileText} value={data.special_instructions} onChange={e => onChange({ ...data, special_instructions: e.target.value })} placeholder="Leave at front desk, ring doorbell" />
          </div>
        </div>

        {mode === 'schedule' && (
          <div>
            <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Schedule</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Ready Date</label>
                <input type="date" value={data.ready_date} onChange={e => onChange({ ...data, ready_date: e.target.value })}
                  className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Ready Time</label>
                <input type="time" value={data.ready_time} onChange={e => onChange({ ...data, ready_time: e.target.value })}
                  className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Deliver By Date</label>
                <input type="date" value={data.deliver_by_date} onChange={e => onChange({ ...data, deliver_by_date: e.target.value })}
                  className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">Deliver By Time</label>
                <input type="time" value={data.deliver_by_time} onChange={e => onChange({ ...data, deliver_by_time: e.target.value })}
                  className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40" />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Create Delivery</h1>
        <p className="text-white/40 text-sm mt-1">Create a shipment, schedule a delivery, batch upload, or use a template.</p>
      </div>

      {/* Mode tabs */}
      <div className="flex gap-1 bg-dark-900 border border-dark-700 rounded-xl p-1">
        {modes.map(m => {
          const Icon = m.icon;
          return (
            <button key={m.key} onClick={() => setMode(m.key)}
              className={cn('flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                mode === m.key ? 'bg-brand-500/15 text-brand-400' : 'text-white/50 hover:text-white hover:bg-white/5')}>
              <Icon className="w-4 h-4" /><span className="hidden sm:inline">{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Create / Schedule */}
      {(mode === 'create' || mode === 'schedule') && (
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-5">
          <ShipmentFormFields data={form} onChange={setForm} />
          <div className="flex items-center gap-3 mt-6 pt-5 border-t border-dark-700">
            <button onClick={() => handleSubmit(false)} disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50 transition-colors">
              {submitting ? 'Creating...' : mode === 'schedule' ? 'Schedule Shipment' : 'Create Shipment'}
            </button>
            <button onClick={() => handleSubmit(true)} disabled={submitting}
              className="px-4 py-2.5 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-sm font-medium hover:text-white hover:bg-dark-700 disabled:opacity-50 transition-colors">
              Save as Draft
            </button>
            <button onClick={() => setShowSaveTemplate(true)}
              className="px-4 py-2.5 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-sm font-medium hover:text-white hover:bg-dark-700 transition-colors flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5" /> Save as Template
            </button>
          </div>
        </div>
      )}

      {/* Batch Upload */}
      {mode === 'batch' && (
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-5">
          <p className="text-sm text-white/50 mb-4">Add multiple shipments at once. Each row creates a separate shipment.</p>
          <div className="space-y-4">
            {batchRows.map((row, i) => (
              <div key={i} className="bg-dark-800/60 border border-dark-700 rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-white/40">Shipment #{i + 1}</span>
                  {batchRows.length > 1 && (
                    <button onClick={() => setBatchRows(prev => prev.filter((_, idx) => idx !== i))}
                      className="text-white/30 hover:text-red-400 transition-colors"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
                <ShipmentFormFields data={row} onChange={d => setBatchRows(prev => prev.map((r, idx) => idx === i ? d : r))} />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 mt-5">
            <button onClick={() => setBatchRows(prev => [...prev, EMPTY_FORM])}
              className="px-4 py-2 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-sm font-medium hover:text-white hover:bg-dark-700 flex items-center gap-1.5 transition-colors">
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
            <button onClick={handleBatchSubmit} disabled={submitting}
              className="px-5 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50 transition-colors">
              {submitting ? 'Creating...' : `Submit ${batchRows.length} Shipment${batchRows.length !== 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      )}

      {/* Templates */}
      {mode === 'templates' && (
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-5">
          {templates.length === 0 ? (
            <div className="text-center py-12">
              <Bookmark className="w-10 h-10 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/40">No templates saved yet</p>
              <p className="text-xs text-white/30 mt-1">Create a shipment and click "Save as Template" to reuse it later.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {templates.map(t => (
                <div key={t.id} className="flex items-center gap-3 p-3 bg-dark-800/60 border border-dark-700 rounded-lg hover:border-brand-500/20 transition-all group">
                  <button onClick={() => toggleFavorite(t.id, t.is_favorite)} className="shrink-0">
                    <Star className={cn('w-4 h-4', t.is_favorite ? 'text-amber-400 fill-amber-400' : 'text-white/20 hover:text-white/40')} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white">{t.name}</p>
                    <p className="text-xs text-white/40 truncate">
                      {t.pickup_address ?? '—'} → {t.delivery_address ?? '—'}
                    </p>
                  </div>
                  <button onClick={() => applyTemplate(t)}
                    className="px-3 py-1.5 rounded-lg bg-brand-500/10 text-brand-400 text-xs font-semibold hover:bg-brand-500/20 transition-colors">
                    Use
                  </button>
                  <button onClick={() => deleteTemplate(t.id)} className="text-white/20 hover:text-red-400 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Save Template Dialog */}
      {showSaveTemplate && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setShowSaveTemplate(false)}>
          <div className="bg-dark-900 border border-dark-700 rounded-2xl p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Save as Template</h3>
              <button onClick={() => setShowSaveTemplate(false)} className="text-white/30 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <input value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="Template name (e.g. Weekly Office Delivery)"
              className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40 mb-4" autoFocus />
            <button onClick={saveTemplate} disabled={!templateName.trim()}
              className="w-full px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50 transition-colors">
              Save Template
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 bg-dark-800 border border-brand-500/30 rounded-xl px-4 py-3 shadow-2xl z-50 flex items-center gap-2 animate-[dropdownIn_0.15s_ease-out]">
          <Check className="w-4 h-4 text-emerald-400" /><span className="text-sm text-white">{toast}</span>
        </div>
      )}
    </div>
  );
}
