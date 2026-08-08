import { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowLeft, Store, Phone, MapPin, FileText, Building2, Calendar, Send, Copy, Ban, CircleCheck as CheckCircle2, Pencil, Save, X, Upload, Download, Trash2, Plus, Clock, User, ShieldCheck, Loader as Loader2, StickyNote, MapPin as LocationIcon, History, Truck, DollarSign, Settings, Image as ImageIcon, CircleAlert as AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import type { Vendor, VendorNote, VendorDocument, VendorLocation, VendorActivity } from '../data/mockData';

type AccountStatus = 'pending' | 'active' | 'suspended' | 'inactive';

interface Props {
  vendorId: string;
  onBack: () => void;
}

const DOC_TYPES = ['W-9', 'Insurance', 'Business License', 'Contract', 'Rate Sheet', 'Safety Document', 'Other'];
const LOCATION_TYPES = ['Headquarters', 'Warehouse', 'Distribution Center', 'Retail Store', 'Cross Dock', 'Other'];
const PAYMENT_TERMS = ['Net 15', 'Net 30', 'Net 45', 'Net 60', 'Due on Receipt', 'Prepaid', 'COD'];

function fmtDate(d?: string | null) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch { return d; }
}

function fmtDateOnly(d?: string | null) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch { return d; }
}

function statusBadge(status?: AccountStatus) {
  const s = status ?? 'pending';
  const map: Record<string, string> = {
    pending: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    active: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    suspended: 'bg-red-500/10 text-red-400 border-red-500/20',
    inactive: 'bg-dark-500/30 text-dark-300 border-dark-600/40',
  };
  return cn('px-2.5 py-0.5 rounded-full text-xs font-medium border', map[s] ?? map.inactive);
}

// ── Field components ──────────────────────────────────────────────────────────

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">{label}</label>
      {children}
    </div>
  );
}

function TextField({ value, onChange, placeholder, disabled, type = 'text' }: { value: string; onChange?: (v: string) => void; placeholder?: string; disabled?: boolean; type?: string }) {
  if (disabled) {
    return <div className="text-sm text-white py-1.5">{value || '—'}</div>;
  }
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-all"
    />
  );
}

function Checkbox({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn('flex items-center gap-2.5 cursor-pointer select-none', disabled && 'cursor-default')}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={cn('w-4 h-4 rounded border flex items-center justify-center transition-all shrink-0', checked ? 'bg-blue-600 border-blue-500' : 'bg-dark-950 border-dark-700/50', !disabled && 'hover:border-blue-500/50')}
      >
        {checked && <CheckCircle2 className="w-3 h-3 text-white" />}
      </button>
      <span className="text-xs text-dark-200">{label}</span>
    </label>
  );
}

function SectionCard({ icon: Icon, title, action, children }: { icon: React.ElementType; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-[#0d1117] border border-dark-700/50 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-dark-700/40">
        <div className="flex items-center gap-2.5">
          <Icon className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-semibold text-white">{title}</h3>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function VendorProfile({ vendorId, onBack }: Props) {
  const { profile: authProfile } = useAuth();
  const tenantId = authProfile?.tenant_id ?? null;
  const actorName = [authProfile?.first_name, authProfile?.last_name].filter(Boolean).join(' ') || authProfile?.email || 'Unknown';

  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [draft, setDraft] = useState<Vendor | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'notes' | 'documents' | 'locations' | 'activity'>('overview');

  // Notes
  const [notes, setNotes] = useState<VendorNote[]>([]);
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Documents
  const [documents, setDocuments] = useState<VendorDocument[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState('W-9');

  // Locations
  const [locations, setLocations] = useState<VendorLocation[]>([]);
  const [showLocModal, setShowLocModal] = useState(false);
  const [locDraft, setLocDraft] = useState<Partial<VendorLocation>>({});
  const [editingLocId, setEditingLocId] = useState<string | null>(null);

  // Activity
  const [activities, setActivities] = useState<VendorActivity[]>([]);

  // Invitation actions
  const [sendingInvite, setSendingInvite] = useState(false);
  const [showActiveConfirm, setShowActiveConfirm] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  // ── Load vendor ──────────────────────────────────────────────────────────────
  const loadVendor = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    const { data, error: err } = await supabase
      .from('vendor_profiles')
      .select('*')
      .eq('id', vendorId)
      .maybeSingle();
    if (err || !data) { setError('Failed to load vendor.'); setLoading(false); return; }
    const v = mapVendor(data);
    setVendor(v);
    setDraft(v);
    setLoading(false);
  }, [vendorId]);

  useEffect(() => { loadVendor(); }, [loadVendor]);

  // ── Load notes ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!vendorId) return;
    supabase.from('vendor_notes').select('*').eq('vendor_id', vendorId).order('created_at', { ascending: false })
      .then(({ data }) => { setNotes((data ?? []).map(mapNote)); });
  }, [vendorId]);

  // ── Load documents ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!vendorId) return;
    supabase.from('vendor_documents').select('*').eq('vendor_id', vendorId).order('created_at', { ascending: false })
      .then(({ data }) => { setDocuments((data ?? []).map(mapDoc)); });
  }, [vendorId]);

  // ── Load locations ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!vendorId) return;
    supabase.from('vendor_locations').select('*').eq('vendor_id', vendorId).order('created_at', { ascending: false })
      .then(({ data }) => { setLocations((data ?? []).map(mapLoc)); });
  }, [vendorId]);

  // ── Load activity ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!vendorId) return;
    supabase.from('vendor_activity_log').select('*').eq('vendor_id', vendorId).order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => { setActivities((data ?? []).map(mapAct)); });
  }, [vendorId]);

  // ── Log activity ─────────────────────────────────────────────────────────────
  async function logActivity(action: string, details?: Record<string, unknown>) {
    if (!vendorId || !tenantId) return;
    await supabase.from('vendor_activity_log').insert({
      vendor_id: vendorId, tenant_id: tenantId, action, actor_name: actorName, details: details ?? null,
    });
  }

  // ── Save profile ─────────────────────────────────────────────────────────────
  async function handleSave() {
    if (!draft || !vendor) return;
    setSaving(true);
    setError(null);

    // Build payload with only changed fields
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    const fields = [
      'name', 'company', 'facility_name', 'company_type', 'email', 'phone', 'website', 'tax_id', 'business_license',
      'supervisor_name', 'primary_contact_name', 'job_title', 'contact_email', 'office_phone', 'mobile_phone',
      'street_address', 'suite_unit', 'city', 'state', 'zip_code', 'country', 'logo_url',
      'billing_contact', 'billing_email', 'billing_address', 'payment_terms',
      'preferred_pickup_hours', 'preferred_delivery_hours',
    ];
    for (const f of fields) {
      const camel = f.replace(/_([a-z])/g, (_, c) => c.toUpperCase()) as keyof Vendor;
      if (draft[camel] !== vendor[camel]) {
        payload[f] = (draft[camel] as string) || null;
      }
    }
    // Booleans
    const boolFields: Array<[string, keyof Vendor]> = [
      ['tax_exempt', 'taxExempt'], ['appointment_required', 'appointmentRequired'],
      ['signature_required', 'signatureRequired'], ['liftgate_required', 'liftgateRequired'],
      ['temperature_controlled', 'temperatureControlled'], ['fragile_handling', 'fragileHandling'],
      ['after_hours_deliveries', 'afterHoursDeliveries'],
    ];
    for (const [f, camel] of boolFields) {
      if (draft[camel] !== vendor[camel]) payload[f] = draft[camel] ?? false;
    }

    const { error: err } = await supabase.from('vendor_profiles').update(payload).eq('id', vendorId);
    if (err) { setError('Failed to save — please try again.'); setSaving(false); return; }

    await logActivity('Profile Updated', { fields: Object.keys(payload).filter((k) => k !== 'updated_at') });
    setVendor(draft);
    setEditing(false);
    setSaving(false);
    showToast('Profile saved successfully.');
    loadVendor();
  }

  function handleCancelEdit() {
    setDraft(vendor);
    setEditing(false);
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  // ── Invitation actions ──────────────────────────────────────────────────────
  async function sendInvitation(force = false) {
    if (!vendor) return;
    setSendingInvite(true);
    setError(null);
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/vendor-onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          action: 'send_invitation',
          vendor_id: vendor.id,
          email: vendor.email,
          auth_user_id: vendor.authUserId,
          admin_name: actorName,
          admin_email: authProfile?.email,
          tenant_id: tenantId,
          tenant_name: authProfile?.tenant?.name,
          force,
        }),
      });
      const result = await res.json();
      if (!res.ok || result.error) {
        if (result.error === 'ALREADY_ACTIVE' && !force) {
          setShowActiveConfirm(true);
        } else {
          setError(result.message ?? result.error ?? 'Failed to send invitation.');
        }
      } else {
        showToast('Welcome invitation sent.');
        await logActivity('Invitation Sent');
        loadVendor();
      }
    } catch {
      setError('Network error — please try again.');
    }
    setSendingInvite(false);
  }

  async function resendInvitation() {
    if (!vendor) return;
    setSendingInvite(true);
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/vendor-onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          action: 'resend_invitation',
          vendor_id: vendor.id,
          email: vendor.email,
          auth_user_id: vendor.authUserId,
          admin_name: actorName,
          admin_email: authProfile?.email,
          tenant_id: tenantId,
          tenant_name: authProfile?.tenant?.name,
        }),
      });
      const result = await res.json();
      if (!res.ok || result.error) { setError(result.message ?? result.error ?? 'Failed to resend.'); }
      else { showToast('Invitation resent.'); await logActivity('Invitation Resent'); loadVendor(); }
    } catch { setError('Network error.'); }
    setSendingInvite(false);
  }

  async function copyInvitationLink() {
    if (!vendor) return;
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/vendor-onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          action: 'copy_invitation_link',
          vendor_id: vendor.id,
          email: vendor.email,
          auth_user_id: vendor.authUserId,
          admin_name: actorName,
          admin_email: authProfile?.email,
          tenant_id: tenantId,
          tenant_name: authProfile?.tenant?.name,
        }),
      });
      const result = await res.json();
      if (res.ok && result.invitation_link) {
        navigator.clipboard.writeText(result.invitation_link);
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 2000);
        await logActivity('Invitation Link Copied');
      }
    } catch { /* non-fatal */ }
  }

  async function toggleVendorStatus() {
    if (!vendor) return;
    const newStatus: AccountStatus = vendor.accountStatus === 'active' ? 'inactive' : 'active';
    const { error: err } = await supabase
      .from('vendor_profiles')
      .update({ account_status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', vendor.id);
    if (err) { setError('Failed to update status.'); return; }
    await logActivity(newStatus === 'active' ? 'Vendor Enabled' : 'Vendor Disabled');
    showToast(newStatus === 'active' ? 'Vendor enabled.' : 'Vendor disabled.');
    loadVendor();
  }

  // ── Notes ────────────────────────────────────────────────────────────────────
  async function saveNote() {
    if (!noteContent.trim() || !vendorId || !tenantId) return;
    setSavingNote(true);
    const { data, error: err } = await supabase
      .from('vendor_notes')
      .insert({ vendor_id: vendorId, tenant_id: tenantId, content: noteContent.trim(), created_by: actorName, updated_by: actorName })
      .select().single();
    if (err) { setError('Failed to save note.'); setSavingNote(false); return; }
    setNotes((prev) => [mapNote(data), ...prev]);
    setNoteContent('');
    setSavingNote(false);
    await logActivity('Notes Updated');
  }

  async function deleteNote(id: string) {
    await supabase.from('vendor_notes').delete().eq('id', id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  // ── Documents ─────────────────────────────────────────────────────────────────
  async function uploadDocument(file: File) {
    if (!vendorId || !tenantId) return;
    setUploadingDoc(true);
    const filePath = `${tenantId}/${vendorId}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from('vendor-documents').upload(filePath, file);
    if (upErr) { setError('Upload failed.'); setUploadingDoc(false); return; }
    const { data, error: insErr } = await supabase
      .from('vendor_documents')
      .insert({
        vendor_id: vendorId, tenant_id: tenantId, file_name: file.name, file_type: file.type,
        file_size: file.size, storage_path: filePath, document_type: docType, uploaded_by: actorName,
      })
      .select().single();
    if (insErr) { setError('Failed to save document record.'); setUploadingDoc(false); return; }
    setDocuments((prev) => [mapDoc(data), ...prev]);
    setUploadingDoc(false);
    await logActivity('Document Uploaded', { file_name: file.name });
    showToast('Document uploaded.');
  }

  async function downloadDocument(doc: VendorDocument) {
    const { data } = await supabase.storage.from('vendor-documents').createSignedUrl(doc.storagePath, 60);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
  }

  async function deleteDocument(doc: VendorDocument) {
    await supabase.storage.from('vendor-documents').remove([doc.storagePath]);
    await supabase.from('vendor_documents').delete().eq('id', doc.id);
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    await logActivity('Document Deleted', { file_name: doc.fileName });
  }

  // ── Locations ────────────────────────────────────────────────────────────────
  function openAddLocation() {
    setLocDraft({ locationName: '', locationType: 'Warehouse', streetAddress: '', city: '', state: '', zipCode: '', country: 'USA', contactPerson: '', phone: '', hoursOfOperation: '', notes: '' });
    setEditingLocId(null);
    setShowLocModal(true);
  }

  function openEditLocation(loc: VendorLocation) {
    setLocDraft(loc);
    setEditingLocId(loc.id);
    setShowLocModal(true);
  }

  async function saveLocation() {
    if (!vendorId || !tenantId || !locDraft.locationName) return;
    const payload = {
      vendor_id: vendorId, tenant_id: tenantId,
      location_name: locDraft.locationName, location_type: locDraft.locationType ?? null,
      street_address: locDraft.streetAddress ?? null, suite_unit: locDraft.suiteUnit ?? null,
      city: locDraft.city ?? null, state: locDraft.state ?? null, zip_code: locDraft.zipCode ?? null,
      country: locDraft.country ?? null, contact_person: locDraft.contactPerson ?? null,
      phone: locDraft.phone ?? null, hours_of_operation: locDraft.hoursOfOperation ?? null,
      notes: locDraft.notes ?? null,
    };
    if (editingLocId) {
      const { data, error: err } = await supabase.from('vendor_locations').update(payload).eq('id', editingLocId).select().single();
      if (err) { setError('Failed to update location.'); return; }
      setLocations((prev) => prev.map((l) => l.id === editingLocId ? mapLoc(data) : l));
      await logActivity('Location Updated', { location_name: locDraft.locationName });
    } else {
      const { data, error: err } = await supabase.from('vendor_locations').insert(payload).select().single();
      if (err) { setError('Failed to add location.'); return; }
      setLocations((prev) => [mapLoc(data), ...prev]);
      await logActivity('Location Added', { location_name: locDraft.locationName });
    }
    setShowLocModal(false);
    showToast('Location saved.');
  }

  async function deleteLocation(id: string) {
    await supabase.from('vendor_locations').delete().eq('id', id);
    setLocations((prev) => prev.filter((l) => l.id !== id));
    await logActivity('Location Removed');
  }

  // ── Logo upload ───────────────────────────────────────────────────────────────
  async function uploadLogo(file: File) {
    if (!vendorId || !tenantId) return;
    const filePath = `${tenantId}/${vendorId}/logo-${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from('vendor-logos').upload(filePath, file);
    if (upErr) { setError('Logo upload failed.'); return; }
    const { data: urlData } = supabase.storage.from('vendor-logos').getPublicUrl(filePath);
    await supabase.from('vendor_profiles').update({ logo_url: urlData.publicUrl, updated_at: new Date().toISOString() }).eq('id', vendorId);
    setDraft((d) => d ? { ...d, logoUrl: urlData.publicUrl } : d);
    setVendor((v) => v ? { ...v, logoUrl: urlData.publicUrl } : v);
    await logActivity('Logo Updated');
    showToast('Logo updated.');
  }

  async function removeLogo() {
    if (!vendorId || !draft?.logoUrl) return;
    await supabase.from('vendor_profiles').update({ logo_url: null, updated_at: new Date().toISOString() }).eq('id', vendorId);
    setDraft((d) => d ? { ...d, logoUrl: null } : d);
    setVendor((v) => v ? { ...v, logoUrl: null } : v);
    await logActivity('Logo Removed');
    showToast('Logo removed.');
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 text-blue-400 animate-spin" />
      </div>
    );
  }

  if (!vendor || !draft) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertCircle className="w-10 h-10 text-red-400 mb-3" />
        <p className="text-white font-semibold">Vendor not found</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 rounded-lg bg-dark-800 text-white text-sm hover:bg-dark-700">Back to Vendors</button>
      </div>
    );
  }

  const v = editing ? draft : vendor;
  const isActive = vendor.accountStatus === 'active';
  const fullAddress = [v.streetAddress, v.suiteUnit, v.city, v.state, v.zipCode, v.country].filter(Boolean).join(', ');
  const mapsUrl = fullAddress ? `https://www.google.com/maps?q=${encodeURIComponent(fullAddress)}` : null;

  return (
    <div className="space-y-5">
      {/* Back button */}
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-dark-400 hover:text-white transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back to Vendors
      </button>

      {/* Toast */}
      {toast && (
        <div className="fixed top-6 right-6 z-[9995] px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center gap-2 shadow-xl">
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}
      {error && (
        <div className="fixed top-6 right-6 z-[9995] px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center gap-2 shadow-xl">
          <AlertCircle className="w-4 h-4" /> {error}
          <button onClick={() => setError(null)} className="ml-2"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* ── Header ────────────────────────────────────────────────────────────── */}
      <div className="bg-[#0d1117] border border-dark-700/50 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Logo */}
            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center overflow-hidden shrink-0">
              {v.logoUrl ? <img src={v.logoUrl} alt="logo" className="w-full h-full object-cover" /> : <Store className="w-7 h-7 text-blue-400" />}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-bold text-white">{v.name}</h1>
                <span className={statusBadge(v.accountStatus)}>{(v.accountStatus ?? 'pending').charAt(0).toUpperCase() + (v.accountStatus ?? 'pending').slice(1)}</span>
              </div>
              <div className="flex items-center gap-4 mt-1.5 text-xs text-dark-400 flex-wrap">
                {v.company && <span className="flex items-center gap-1"><Building2 className="w-3 h-3" /> {v.company}</span>}
                {v.facilityName && <span className="flex items-center gap-1"><Store className="w-3 h-3" /> {v.facilityName}</span>}
                <span className="flex items-center gap-1 font-mono text-dark-500">ID: {v.id.slice(0, 8)}</span>
                <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> Created {fmtDateOnly(v.joinedAt)}</span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> Last activity {fmtDate(v.joinedAt)}</span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {editing ? (
              <>
                <button onClick={handleCancelEdit} className="px-3.5 py-2 rounded-lg bg-dark-800 text-dark-200 text-sm font-medium hover:bg-dark-700 transition-colors flex items-center gap-1.5">
                  <X className="w-4 h-4" /> Cancel
                </button>
                <button onClick={handleSave} disabled={saving} className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 transition-colors flex items-center gap-1.5 disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Changes
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setEditing(true)} className="px-3.5 py-2 rounded-lg bg-dark-800 text-dark-200 text-sm font-medium hover:bg-dark-700 transition-colors flex items-center gap-1.5">
                  <Pencil className="w-4 h-4" /> Edit Profile
                </button>
                <button onClick={() => sendInvitation(false)} disabled={sendingInvite} className="px-3.5 py-2 rounded-lg bg-blue-600/10 border border-blue-500/20 text-blue-400 text-sm font-medium hover:bg-blue-600/20 transition-colors flex items-center gap-1.5 disabled:opacity-60">
                  {sendingInvite ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send Invitation
                </button>
                <button onClick={resendInvitation} disabled={sendingInvite} className="px-3.5 py-2 rounded-lg bg-dark-800 text-dark-200 text-sm font-medium hover:bg-dark-700 transition-colors flex items-center gap-1.5">
                  <Send className="w-4 h-4" /> Resend
                </button>
                <button onClick={copyInvitationLink} className="px-3.5 py-2 rounded-lg bg-dark-800 text-dark-200 text-sm font-medium hover:bg-dark-700 transition-colors flex items-center gap-1.5">
                  {linkCopied ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />} {linkCopied ? 'Copied!' : 'Copy Link'}
                </button>
                {isActive ? (
                  <button onClick={toggleVendorStatus} className="px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium hover:bg-red-500/20 transition-colors flex items-center gap-1.5">
                    <Ban className="w-4 h-4" /> Disable
                  </button>
                ) : (
                  <button onClick={toggleVendorStatus} className="px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm font-medium hover:bg-emerald-500/20 transition-colors flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Enable
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 border-t border-dark-700/40 flex gap-1">
          {([
            ['overview', 'Overview', Settings],
            ['notes', 'Notes', StickyNote],
            ['documents', 'Documents', FileText],
            ['locations', 'Locations', LocationIcon],
            ['activity', 'Activity', History],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={cn('flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 transition-all', activeTab === key ? 'border-blue-500 text-blue-400' : 'border-transparent text-dark-400 hover:text-white')}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
              {key === 'notes' && notes.length > 0 && <span className="ml-1 text-[10px] bg-dark-700 text-dark-300 px-1.5 rounded-full">{notes.length}</span>}
              {key === 'documents' && documents.length > 0 && <span className="ml-1 text-[10px] bg-dark-700 text-dark-300 px-1.5 rounded-full">{documents.length}</span>}
              {key === 'locations' && locations.length > 0 && <span className="ml-1 text-[10px] bg-dark-700 text-dark-300 px-1.5 rounded-full">{locations.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* ── Overview Tab ────────────────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Company Information */}
          <SectionCard icon={Building2} title="Company Information">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Business Name"><TextField value={v.name ?? ''} onChange={(val) => setDraft({ ...draft, name: val })} disabled={!editing} placeholder="Business name" /></Field>
              <Field label="Facility Name"><TextField value={v.facilityName ?? ''} onChange={(val) => setDraft({ ...draft, facilityName: val })} disabled={!editing} placeholder="Facility name" /></Field>
              <Field label="Company Type"><TextField value={v.companyType ?? ''} onChange={(val) => setDraft({ ...draft, companyType: val })} disabled={!editing} placeholder="LLC, Corp, etc." /></Field>
              <Field label="Business Email"><TextField value={v.email ?? ''} disabled /></Field>
              <Field label="Main Phone"><TextField value={v.phone ?? ''} onChange={(val) => setDraft({ ...draft, phone: val })} disabled={!editing} placeholder="+1 555-0000" /></Field>
              <Field label="Website"><TextField value={v.website ?? ''} onChange={(val) => setDraft({ ...draft, website: val })} disabled={!editing} placeholder="https://..." /></Field>
              <Field label="Tax ID"><TextField value={v.taxId ?? ''} onChange={(val) => setDraft({ ...draft, taxId: val })} disabled={!editing} placeholder="XX-XXXXXXX" /></Field>
              <Field label="Business License #"><TextField value={v.businessLicense ?? ''} onChange={(val) => setDraft({ ...draft, businessLicense: val })} disabled={!editing} placeholder="License number" /></Field>
            </div>
          </SectionCard>

          {/* Primary Contact */}
          <SectionCard icon={User} title="Primary Contact">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Supervisor / Manager"><TextField value={v.supervisorName ?? ''} onChange={(val) => setDraft({ ...draft, supervisorName: val })} disabled={!editing} placeholder="Supervisor name" /></Field>
              <Field label="Primary Contact"><TextField value={v.primaryContactName ?? ''} onChange={(val) => setDraft({ ...draft, primaryContactName: val })} disabled={!editing} placeholder="Contact name" /></Field>
              <Field label="Job Title"><TextField value={v.jobTitle ?? ''} onChange={(val) => setDraft({ ...draft, jobTitle: val })} disabled={!editing} placeholder="Title" /></Field>
              <Field label="Email"><TextField value={v.contactEmail ?? ''} onChange={(val) => setDraft({ ...draft, contactEmail: val })} disabled={!editing} placeholder="contact@example.com" /></Field>
              <Field label="Office Phone"><TextField value={v.officePhone ?? ''} onChange={(val) => setDraft({ ...draft, officePhone: val })} disabled={!editing} placeholder="+1 555-0000" /></Field>
              <Field label="Mobile Phone"><TextField value={v.mobilePhone ?? ''} onChange={(val) => setDraft({ ...draft, mobilePhone: val })} disabled={!editing} placeholder="+1 555-0000" /></Field>
            </div>
          </SectionCard>

          {/* Company Address */}
          <SectionCard
            icon={MapPin}
            title="Company Address"
            action={
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigator.clipboard.writeText(fullAddress)}
                  className="text-xs text-dark-400 hover:text-white flex items-center gap-1 transition-colors"
                  title="Copy address"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
                {mapsUrl && (
                  <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors">
                    <MapPin className="w-3.5 h-3.5" /> Maps
                  </a>
                )}
              </div>
            }
          >
            <div className="grid grid-cols-2 gap-4">
              <Field label="Street Address" className="col-span-2"><TextField value={v.streetAddress ?? ''} onChange={(val) => setDraft({ ...draft, streetAddress: val })} disabled={!editing} placeholder="123 Main St" /></Field>
              <Field label="Suite / Unit"><TextField value={v.suiteUnit ?? ''} onChange={(val) => setDraft({ ...draft, suiteUnit: val })} disabled={!editing} placeholder="Suite 100" /></Field>
              <Field label="City"><TextField value={v.city ?? ''} onChange={(val) => setDraft({ ...draft, city: val })} disabled={!editing} placeholder="City" /></Field>
              <Field label="State"><TextField value={v.state ?? ''} onChange={(val) => setDraft({ ...draft, state: val })} disabled={!editing} placeholder="CA" /></Field>
              <Field label="ZIP Code"><TextField value={v.zipCode ?? ''} onChange={(val) => setDraft({ ...draft, zipCode: val })} disabled={!editing} placeholder="90210" /></Field>
              <Field label="Country" className="col-span-2"><TextField value={v.country ?? ''} onChange={(val) => setDraft({ ...draft, country: val })} disabled={!editing} placeholder="USA" /></Field>
            </div>
          </SectionCard>

          {/* Company Branding */}
          <SectionCard icon={ImageIcon} title="Company Branding">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-2xl bg-dark-950 border border-dark-700/50 flex items-center justify-center overflow-hidden shrink-0">
                {v.logoUrl ? <img src={v.logoUrl} alt="logo" className="w-full h-full object-cover" /> : <Store className="w-8 h-8 text-dark-600" />}
              </div>
              <div className="flex-1 space-y-2">
                <label className="block">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f); }}
                  />
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/10 border border-blue-500/20 text-blue-400 text-xs font-medium hover:bg-blue-600/20 transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> {v.logoUrl ? 'Replace Logo' : 'Upload Logo'}
                  </span>
                </label>
                {v.logoUrl && (
                  <button onClick={removeLogo} className="block text-xs text-red-400 hover:text-red-300 flex items-center gap-1 transition-colors">
                    <Trash2 className="w-3 h-3" /> Remove Logo
                  </button>
                )}
                <p className="text-[10px] text-dark-500">PNG, JPG up to 2MB. Square recommended.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <Field label="Business Name"><TextField value={v.name ?? ''} onChange={(val) => setDraft({ ...draft, name: val })} disabled={!editing} /></Field>
              <Field label="Facility Name"><TextField value={v.facilityName ?? ''} onChange={(val) => setDraft({ ...draft, facilityName: val })} disabled={!editing} /></Field>
            </div>
          </SectionCard>

          {/* Account Information (read-only) */}
          <SectionCard icon={ShieldCheck} title="Account Information">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Invitation Status">
                <div className="text-sm text-white py-1.5 flex items-center gap-1.5">
                  {vendor.invitationSentAt ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Clock className="w-3.5 h-3.5 text-amber-400" />}
                  {vendor.invitationSentAt ? 'Sent' : 'Not sent'}
                </div>
              </Field>
              <Field label="Times Invitation Sent"><div className="text-sm text-white py-1.5">{vendor.invitationCount ?? 0}</div></Field>
              <Field label="Last Invitation Sent"><div className="text-sm text-white py-1.5">{fmtDate(vendor.lastInvitationSentAt ?? vendor.invitationSentAt)}</div></Field>
              <Field label="Last Login"><div className="text-sm text-white py-1.5">{fmtDate(vendor.lastLoginAt)}</div></Field>
              <Field label="Account Status"><div className="py-1.5"><span className={statusBadge(vendor.accountStatus)}>{(vendor.accountStatus ?? 'pending').charAt(0).toUpperCase() + (vendor.accountStatus ?? 'pending').slice(1)}</span></div></Field>
              <Field label="Created By"><div className="text-sm text-white py-1.5">{vendor.createdBy ?? vendor.invitedBy ?? '—'}</div></Field>
            </div>
          </SectionCard>

          {/* Billing Information */}
          <SectionCard icon={DollarSign} title="Billing Information">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Billing Contact"><TextField value={v.billingContact ?? ''} onChange={(val) => setDraft({ ...draft, billingContact: val })} disabled={!editing} placeholder="Billing contact" /></Field>
              <Field label="Billing Email"><TextField value={v.billingEmail ?? ''} onChange={(val) => setDraft({ ...draft, billingEmail: val })} disabled={!editing} placeholder="billing@example.com" /></Field>
              <Field label="Billing Address" className="col-span-2"><TextField value={v.billingAddress ?? ''} onChange={(val) => setDraft({ ...draft, billingAddress: val })} disabled={!editing} placeholder="Billing address" /></Field>
              <Field label="Payment Terms">
                {editing ? (
                  <select value={v.paymentTerms ?? ''} onChange={(e) => setDraft({ ...draft, paymentTerms: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50">
                    <option value="">Select…</option>
                    {PAYMENT_TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                ) : <div className="text-sm text-white py-1.5">{v.paymentTerms ?? '—'}</div>}
              </Field>
              <Field label="Tax Exempt">
                <div className="py-1.5">
                  <Checkbox label="Tax exempt" checked={v.taxExempt ?? false} onChange={(val) => setDraft({ ...draft, taxExempt: val })} disabled={!editing} />
                </div>
              </Field>
            </div>
          </SectionCard>

          {/* Delivery Preferences */}
          <SectionCard icon={Truck} title="Delivery Preferences">
            <div className="grid grid-cols-2 gap-4 mb-4">
              <Field label="Preferred Pickup Hours"><TextField value={v.preferredPickupHours ?? ''} onChange={(val) => setDraft({ ...draft, preferredPickupHours: val })} disabled={!editing} placeholder="8am - 5pm" /></Field>
              <Field label="Preferred Delivery Hours"><TextField value={v.preferredDeliveryHours ?? ''} onChange={(val) => setDraft({ ...draft, preferredDeliveryHours: val })} disabled={!editing} placeholder="9am - 4pm" /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Checkbox label="Appointment Required" checked={v.appointmentRequired ?? false} onChange={(val) => setDraft({ ...draft, appointmentRequired: val })} disabled={!editing} />
              <Checkbox label="Signature Required" checked={v.signatureRequired ?? false} onChange={(val) => setDraft({ ...draft, signatureRequired: val })} disabled={!editing} />
              <Checkbox label="Liftgate Required" checked={v.liftgateRequired ?? false} onChange={(val) => setDraft({ ...draft, liftgateRequired: val })} disabled={!editing} />
              <Checkbox label="Temperature Controlled" checked={v.temperatureControlled ?? false} onChange={(val) => setDraft({ ...draft, temperatureControlled: val })} disabled={!editing} />
              <Checkbox label="Fragile Handling" checked={v.fragileHandling ?? false} onChange={(val) => setDraft({ ...draft, fragileHandling: val })} disabled={!editing} />
              <Checkbox label="After Hours Deliveries" checked={v.afterHoursDeliveries ?? false} onChange={(val) => setDraft({ ...draft, afterHoursDeliveries: val })} disabled={!editing} />
            </div>
          </SectionCard>
        </div>
      )}

      {/* ── Notes Tab ───────────────────────────────────────────────────────────── */}
      {activeTab === 'notes' && (
        <SectionCard icon={StickyNote} title="Internal Company Notes" action={<span className="text-[10px] text-dark-500">Visible to tenant staff only</span>}>
          <div className="space-y-4">
            <div className="space-y-2">
              <textarea
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Dock instructions, gate codes, delivery procedures, preferred driver instructions, billing reminders, special handling requirements..."
                rows={4}
                className="w-full bg-dark-950 border border-dark-700/50 rounded-xl px-4 py-3 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-all resize-none"
              />
              <div className="flex justify-end">
                <button onClick={saveNote} disabled={!noteContent.trim() || savingNote} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 transition-colors flex items-center gap-1.5 disabled:opacity-60">
                  {savingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add Note
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {notes.length === 0 ? (
                <div className="text-center py-8 text-dark-600">
                  <StickyNote className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No internal notes yet.</p>
                </div>
              ) : notes.map((note) => (
                <div key={note.id} className="bg-dark-950/50 border border-dark-700/40 rounded-xl p-4 group">
                  <p className="text-sm text-dark-100 whitespace-pre-wrap">{note.content}</p>
                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-dark-700/30">
                    <div className="flex items-center gap-3 text-[10px] text-dark-500">
                      <span className="flex items-center gap-1"><User className="w-3 h-3" /> Created by {note.createdBy ?? '—'}</span>
                      {note.updatedBy && note.updatedBy !== note.createdBy && <span>Updated by {note.updatedBy}</span>}
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {fmtDate(note.updatedAt)}</span>
                    </div>
                    <button onClick={() => deleteNote(note.id)} className="text-dark-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </SectionCard>
      )}

      {/* ── Documents Tab ───────────────────────────────────────────────────────── */}
      {activeTab === 'documents' && (
        <SectionCard
          icon={FileText}
          title="Documents"
          action={
            <div className="flex items-center gap-2">
              <select value={docType} onChange={(e) => setDocType(e.target.value)} className="bg-dark-950 border border-dark-700/50 rounded-lg px-2 py-1 text-xs text-white outline-none">
                {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <label>
                <input ref={fileInputRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadDocument(f); }} />
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/10 border border-blue-500/20 text-blue-400 text-xs font-medium hover:bg-blue-600/20 transition-colors cursor-pointer">
                  {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Upload
                </span>
              </label>
            </div>
          }
        >
          {documents.length === 0 ? (
            <div className="text-center py-8 text-dark-600">
              <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No documents uploaded yet.</p>
              <p className="text-xs mt-1">Upload W-9, insurance, contracts, rate sheets, and more.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {documents.map((doc) => (
                <div key={doc.id} className="flex items-center gap-3 bg-dark-950/50 border border-dark-700/40 rounded-xl p-3 group">
                  <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white font-medium truncate">{doc.fileName}</p>
                    <div className="flex items-center gap-3 text-[10px] text-dark-500 mt-0.5">
                      {doc.documentType && <span className="px-1.5 py-0.5 rounded bg-dark-800 text-dark-300">{doc.documentType}</span>}
                      <span>Uploaded {fmtDateOnly(doc.createdAt)}</span>
                      <span>by {doc.uploadedBy ?? '—'}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                    <button onClick={() => downloadDocument(doc)} className="p-1.5 rounded-lg text-dark-400 hover:text-white hover:bg-dark-800 transition-colors" title="Download">
                      <Download className="w-4 h-4" />
                    </button>
                    <button onClick={() => deleteDocument(doc)} className="p-1.5 rounded-lg text-dark-400 hover:text-red-400 hover:bg-red-500/10 transition-colors" title="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* ── Locations Tab ──────────────────────────────────────────────────────── */}
      {activeTab === 'locations' && (
        <SectionCard
          icon={LocationIcon}
          title="Multiple Locations"
          action={
            <button onClick={openAddLocation} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/10 border border-blue-500/20 text-blue-400 text-xs font-medium hover:bg-blue-600/20 transition-colors">
              <Plus className="w-3.5 h-3.5" /> Add Location
            </button>
          }
        >
          {locations.length === 0 ? (
            <div className="text-center py-8 text-dark-600">
              <LocationIcon className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No additional locations yet.</p>
              <p className="text-xs mt-1">Add headquarters, warehouses, distribution centers, and more.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {locations.map((loc) => (
                <div key={loc.id} className="bg-dark-950/50 border border-dark-700/40 rounded-xl p-4 group">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
                        <LocationIcon className="w-4 h-4 text-blue-400" />
                      </div>
                      <div>
                        <p className="text-sm text-white font-medium">{loc.locationName}</p>
                        {loc.locationType && <span className="text-[10px] text-dark-500">{loc.locationType}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                      <button onClick={() => openEditLocation(loc)} className="p-1 rounded text-dark-400 hover:text-white" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => deleteLocation(loc.id)} className="p-1 rounded text-dark-400 hover:text-red-400" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-dark-300">
                    {loc.streetAddress && <p className="flex items-start gap-1.5"><MapPin className="w-3 h-3 mt-0.5 shrink-0 text-dark-500" /> {[loc.streetAddress, loc.suiteUnit, loc.city, loc.state, loc.zipCode].filter(Boolean).join(', ')}</p>}
                    {loc.contactPerson && <p className="flex items-center gap-1.5"><User className="w-3 h-3 text-dark-500" /> {loc.contactPerson}</p>}
                    {loc.phone && <p className="flex items-center gap-1.5"><Phone className="w-3 h-3 text-dark-500" /> {loc.phone}</p>}
                    {loc.hoursOfOperation && <p className="flex items-center gap-1.5"><Clock className="w-3 h-3 text-dark-500" /> {loc.hoursOfOperation}</p>}
                    {loc.notes && <p className="text-dark-400 italic mt-1">{loc.notes}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* ── Activity Tab ─────────────────────────────────────────────────────────── */}
      {activeTab === 'activity' && (
        <SectionCard icon={History} title="Activity Timeline">
          {activities.length === 0 ? (
            <div className="text-center py-8 text-dark-600">
              <History className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No activity recorded yet.</p>
            </div>
          ) : (
            <div className="relative pl-6 space-y-4">
              <div className="absolute left-2 top-2 bottom-2 w-px bg-dark-700/50" />
              {activities.map((act) => (
                <div key={act.id} className="relative">
                  <div className="absolute -left-[18px] top-1 w-2.5 h-2.5 rounded-full bg-blue-500 border-2 border-dark-950" />
                  <div className="flex items-center gap-2">
                    <p className="text-sm text-white font-medium">{act.action}</p>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] text-dark-500 mt-0.5">
                    <span className="flex items-center gap-1"><User className="w-3 h-3" /> {act.actorName ?? 'System'}</span>
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {fmtDate(act.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* ── Active Account Confirmation Modal ───────────────────────────────────── */}
      {showActiveConfirm && (
        <div className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
          <div className="bg-[#07080a] border border-dark-700/50 rounded-2xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Vendor Already Active</h3>
                <p className="text-xs text-dark-400 mt-0.5">This vendor already has an active account.</p>
              </div>
            </div>
            <p className="text-xs text-dark-400 leading-relaxed">Sending a new welcome email will generate a fresh sign-in link. The vendor's existing password will not be changed.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowActiveConfirm(false)} className="flex-1 py-2.5 rounded-xl border border-dark-700/40 bg-dark-800/60 text-dark-300 text-sm font-semibold hover:bg-dark-800 transition-colors">Cancel</button>
              <button onClick={() => { setShowActiveConfirm(false); sendInvitation(true); }} className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-500 transition-colors">Send Anyway</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Location Modal ───────────────────────────────────────────────────────── */}
      {showLocModal && (
        <div className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
          <div className="bg-[#07080a] border border-dark-700/50 rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-dark-700/40">
              <h3 className="text-sm font-bold text-white">{editingLocId ? 'Edit Location' : 'Add Location'}</h3>
              <button onClick={() => setShowLocModal(false)} className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-800 transition-colors"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-6 py-5 overflow-y-auto space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Location Name"><input value={locDraft.locationName ?? ''} onChange={(e) => setLocDraft({ ...locDraft, locationName: e.target.value })} placeholder="HQ, Warehouse A..." className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Location Type">
                  <select value={locDraft.locationType ?? ''} onChange={(e) => setLocDraft({ ...locDraft, locationType: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50">
                    {LOCATION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Street Address" className="col-span-2"><input value={locDraft.streetAddress ?? ''} onChange={(e) => setLocDraft({ ...locDraft, streetAddress: e.target.value })} placeholder="123 Main St" className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Suite / Unit"><input value={locDraft.suiteUnit ?? ''} onChange={(e) => setLocDraft({ ...locDraft, suiteUnit: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="City"><input value={locDraft.city ?? ''} onChange={(e) => setLocDraft({ ...locDraft, city: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="State"><input value={locDraft.state ?? ''} onChange={(e) => setLocDraft({ ...locDraft, state: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="ZIP Code"><input value={locDraft.zipCode ?? ''} onChange={(e) => setLocDraft({ ...locDraft, zipCode: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Country" className="col-span-2"><input value={locDraft.country ?? ''} onChange={(e) => setLocDraft({ ...locDraft, country: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Contact Person"><input value={locDraft.contactPerson ?? ''} onChange={(e) => setLocDraft({ ...locDraft, contactPerson: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Phone"><input value={locDraft.phone ?? ''} onChange={(e) => setLocDraft({ ...locDraft, phone: e.target.value })} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Hours of Operation" className="col-span-2"><input value={locDraft.hoursOfOperation ?? ''} onChange={(e) => setLocDraft({ ...locDraft, hoursOfOperation: e.target.value })} placeholder="Mon-Fri 8am-5pm" className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50" /></Field>
                <Field label="Notes" className="col-span-2"><textarea value={locDraft.notes ?? ''} onChange={(e) => setLocDraft({ ...locDraft, notes: e.target.value })} rows={2} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500/50 resize-none" /></Field>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-dark-700/40 flex gap-3">
              <button onClick={() => setShowLocModal(false)} className="flex-1 py-2.5 rounded-xl border border-dark-700/40 bg-dark-800/60 text-dark-300 text-sm font-semibold hover:bg-dark-800 transition-colors">Cancel</button>
              <button onClick={saveLocation} className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-500 transition-colors">{editingLocId ? 'Save Changes' : 'Add Location'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Mappers ────────────────────────────────────────────────────────────────────

function mapVendor(d: Record<string, unknown>): Vendor {
  return {
    id: d.id as string,
    name: (d.name as string) ?? '',
    email: (d.email as string) ?? '',
    phone: (d.phone as string) ?? '',
    address: (d.address as string) ?? '',
    status: (d.status as Vendor['status']) ?? 'active',
    totalOrders: 0,
    rating: 0,
    commissionRate: 0,
    joinedAt: (d.created_at as string) ?? '',
    company: (d.company as string) ?? '',
    authUserId: (d.auth_user_id as string) ?? '',
    loginEmail: (d.login_email as string) ?? (d.email as string) ?? '',
    accountStatus: ((d.account_status as string) ?? 'pending') as AccountStatus,
    lastLoginAt: (d.last_login_at as string) ?? null,
    invitationSentAt: (d.invitation_sent_at as string) ?? null,
    invitationCount: (d.invitation_count as number) ?? undefined,
    lastInvitationSentAt: (d.last_invitation_sent_at as string) ?? null,
    invitedBy: (d.invited_by as string) ?? null,
    passwordResetAt: (d.password_reset_at as string) ?? null,
    facilityName: (d.facility_name as string) ?? null,
    companyType: (d.company_type as string) ?? null,
    website: (d.website as string) ?? null,
    taxId: (d.tax_id as string) ?? null,
    businessLicense: (d.business_license as string) ?? null,
    supervisorName: (d.supervisor_name as string) ?? null,
    primaryContactName: (d.primary_contact_name as string) ?? null,
    jobTitle: (d.job_title as string) ?? null,
    contactEmail: (d.contact_email as string) ?? null,
    officePhone: (d.office_phone as string) ?? null,
    mobilePhone: (d.mobile_phone as string) ?? null,
    streetAddress: (d.street_address as string) ?? null,
    suiteUnit: (d.suite_unit as string) ?? null,
    city: (d.city as string) ?? null,
    state: (d.state as string) ?? null,
    zipCode: (d.zip_code as string) ?? null,
    country: (d.country as string) ?? null,
    logoUrl: (d.logo_url as string) ?? null,
    billingContact: (d.billing_contact as string) ?? null,
    billingEmail: (d.billing_email as string) ?? null,
    billingAddress: (d.billing_address as string) ?? null,
    paymentTerms: (d.payment_terms as string) ?? null,
    taxExempt: (d.tax_exempt as boolean) ?? false,
    defaultInvoiceSettings: (d.default_invoice_settings as Record<string, unknown>) ?? null,
    preferredPickupHours: (d.preferred_pickup_hours as string) ?? null,
    preferredDeliveryHours: (d.preferred_delivery_hours as string) ?? null,
    appointmentRequired: (d.appointment_required as boolean) ?? false,
    signatureRequired: (d.signature_required as boolean) ?? false,
    liftgateRequired: (d.liftgate_required as boolean) ?? false,
    temperatureControlled: (d.temperature_controlled as boolean) ?? false,
    fragileHandling: (d.fragile_handling as boolean) ?? false,
    afterHoursDeliveries: (d.after_hours_deliveries as boolean) ?? false,
    createdBy: (d.created_by as string) ?? null,
  };
}

function mapNote(d: Record<string, unknown>): VendorNote {
  return {
    id: d.id as string,
    vendorId: d.vendor_id as string,
    content: d.content as string,
    createdBy: (d.created_by as string) ?? null,
    updatedBy: (d.updated_by as string) ?? null,
    createdAt: d.created_at as string,
    updatedAt: d.updated_at as string,
  };
}

function mapDoc(d: Record<string, unknown>): VendorDocument {
  return {
    id: d.id as string,
    vendorId: d.vendor_id as string,
    fileName: d.file_name as string,
    fileType: (d.file_type as string) ?? null,
    fileSize: (d.file_size as number) ?? null,
    storagePath: d.storage_path as string,
    documentType: (d.document_type as string) ?? null,
    uploadedBy: (d.uploaded_by as string) ?? null,
    createdAt: d.created_at as string,
  };
}

function mapLoc(d: Record<string, unknown>): VendorLocation {
  return {
    id: d.id as string,
    vendorId: d.vendor_id as string,
    locationName: d.location_name as string,
    locationType: (d.location_type as string) ?? null,
    streetAddress: (d.street_address as string) ?? null,
    suiteUnit: (d.suite_unit as string) ?? null,
    city: (d.city as string) ?? null,
    state: (d.state as string) ?? null,
    zipCode: (d.zip_code as string) ?? null,
    country: (d.country as string) ?? null,
    contactPerson: (d.contact_person as string) ?? null,
    phone: (d.phone as string) ?? null,
    hoursOfOperation: (d.hours_of_operation as string) ?? null,
    notes: (d.notes as string) ?? null,
    createdAt: d.created_at as string,
    updatedAt: d.updated_at as string,
  };
}

function mapAct(d: Record<string, unknown>): VendorActivity {
  return {
    id: d.id as string,
    vendorId: d.vendor_id as string,
    action: d.action as string,
    actorName: (d.actor_name as string) ?? null,
    details: (d.details as Record<string, unknown>) ?? null,
    createdAt: d.created_at as string,
  };
}
