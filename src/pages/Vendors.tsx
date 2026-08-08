import { useState, useEffect } from 'react';
import { Store, Search, Star, Phone, MapPin, Package, Plus, Trash2, Info, Mail, Building2, Eye, EyeOff, Copy, CircleCheck as CheckCircle, X, RefreshCw, Landmark, ShieldCheck, Save, Loader as Loader2, Send, User } from 'lucide-react';
import VendorProfile from './VendorProfile';
import { cn } from '../lib/utils';
import type { Vendor } from '../data/mockData';
import { supabase } from '../lib/supabase';
import { PasswordConfirmModal } from '../components/PasswordConfirmModal';
import { useAuth } from '../lib/auth';
import { loadVendorPricing, saveVendorPricing, validatePricing, DEFAULT_PRICING, type VendorPricing } from '../lib/vendorPricing';
import AccountTab from '../components/VendorAccountTab';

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

interface EntityPayment {
  id: string | null;
  preferred_method: string;
  bank_name: string;
  routing_number: string;
  account_number: string;
  billing_contact: string;
}

const EMPTY_PAYMENT: EntityPayment = {
  id: null, preferred_method: 'other', bank_name: '', routing_number: '', account_number: '', billing_contact: '',
};

function maskNum(val: string) {
  if (!val || val.length < 4) return val ? '••••' : '—';
  return '••••' + val.slice(-4);
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors', on ? 'bg-blue-500' : 'bg-dark-700')}>
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0')} />
    </button>
  );
}

function VField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">{label}</label>
      {children}
    </div>
  );
}

function VInput({ value, onChange, suffix, prefix = '$' }: { value: number; onChange: (v: number) => void; suffix?: string; prefix?: string }) {
  return (
    <div className="relative">
      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dark-500 text-xs">{prefix}</span>
      <input type="number" min={0} step={0.01} value={value || ''} onChange={(e) => onChange(parseFloat(e.target.value) || 0)} className="w-full bg-dark-950 border border-dark-700/50 rounded-lg py-1.5 pl-6 pr-2 text-xs text-white outline-none focus:border-blue-500/50 transition-all" />
      {suffix && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-dark-500">{suffix}</span>}
    </div>
  );
}

// ── Payment Tab ──────────────────────────────────────────────────────────────

function PaymentTab({ vendorId, tenantId }: { vendorId: string; tenantId: string | null }) {
  const [payment, setPayment] = useState<EntityPayment>(EMPTY_PAYMENT);
  const [draft, setDraft] = useState<EntityPayment>(EMPTY_PAYMENT);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRouting, setShowRouting] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!tenantId || !vendorId) return;
    supabase.from('entity_payment_info')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('entity_type', 'vendor')
      .eq('entity_id', vendorId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          const p: EntityPayment = {
            id: data.id, preferred_method: data.preferred_method ?? 'other',
            bank_name: data.bank_name ?? '', routing_number: data.routing_number ?? '',
            account_number: data.account_number ?? '', billing_contact: data.billing_contact ?? '',
          };
          setPayment(p); setDraft(p);
        }
        setLoaded(true);
      });
  }, [vendorId, tenantId]);

  async function save() {
    if (!tenantId) return;
    setSaving(true); setError(null);
    const payload = {
      tenant_id: tenantId, entity_type: 'vendor', entity_id: vendorId,
      preferred_method: draft.preferred_method,
      bank_name: draft.bank_name || null, routing_number: draft.routing_number || null,
      account_number: draft.account_number || null, billing_contact: draft.billing_contact || null,
      updated_at: new Date().toISOString(),
    };
    const { data, error: err } = await supabase.from('entity_payment_info')
      .upsert(payload, { onConflict: 'tenant_id,entity_type,entity_id' })
      .select().maybeSingle();
    if (err) { setError('Save failed — please try again.'); }
    else { const s = { ...draft, id: data?.id ?? payment.id }; setPayment(s); setDraft(s); setEditing(false); }
    setSaving(false);
  }

  if (!loaded) return <div className="py-4 flex items-center justify-center gap-2 text-dark-500 text-xs"><span className="w-3 h-3 border border-dark-600 border-t-dark-400 rounded-full animate-spin" /> Loading…</div>;

  const inp = 'w-full bg-dark-950 border border-dark-700/50 rounded-lg px-3 py-2 text-xs text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-all';

  return (
    <div className="space-y-3 mt-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-[10px] text-emerald-400 font-medium">Encrypted storage</span>
        </div>
        {editing ? (
          <div className="flex gap-1.5">
            <button onClick={() => { setEditing(false); setDraft(payment); setError(null); }}
              className="px-2.5 py-1 rounded-lg bg-dark-700 text-dark-200 text-[10px] font-medium hover:bg-dark-600 transition-colors flex items-center gap-1">
              <X className="w-3 h-3" /> Cancel
            </button>
            <button onClick={save} disabled={saving}
              className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[10px] font-medium hover:bg-blue-600 transition-colors flex items-center gap-1 disabled:opacity-60">
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Save
            </button>
          </div>
        ) : (
          <button onClick={(e) => { e.stopPropagation(); setEditing(true); }}
            className="px-2.5 py-1 rounded-lg bg-dark-700 text-dark-200 text-[10px] font-medium hover:bg-dark-600 transition-colors">
            Edit
          </button>
        )}
      </div>

      {error && <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{error}</div>}

      <div className="space-y-2.5">
        <div>
          <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Preferred Payment Method</label>
          {editing
            ? <select value={draft.preferred_method} onChange={e => setDraft(p => ({ ...p, preferred_method: e.target.value }))} className={cn(inp, 'cursor-pointer')}>
                {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            : <span className="text-xs text-dark-100">{PAYMENT_METHODS.find(m => m.value === payment.preferred_method)?.label ?? '—'}</span>}
        </div>
        <div>
          <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Billing Contact</label>
          {editing
            ? <input value={draft.billing_contact} onChange={e => setDraft(p => ({ ...p, billing_contact: e.target.value }))} placeholder="Name or email" className={inp} />
            : <span className="text-xs text-dark-100">{payment.billing_contact || '—'}</span>}
        </div>
        <div>
          <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Bank Name</label>
          {editing
            ? <input value={draft.bank_name} onChange={e => setDraft(p => ({ ...p, bank_name: e.target.value }))} placeholder="e.g. Chase" className={inp} />
            : <span className="text-xs text-dark-100">{payment.bank_name || '—'}</span>}
        </div>
        <div>
          <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Routing Number</label>
          {editing
            ? <input value={draft.routing_number} onChange={e => setDraft(p => ({ ...p, routing_number: e.target.value }))} placeholder="9-digit routing" className={inp} />
            : <div className="flex items-center gap-1.5">
                <span className="text-xs text-dark-100 font-mono">{showRouting ? (payment.routing_number || '—') : maskNum(payment.routing_number)}</span>
                {payment.routing_number && <button onClick={() => setShowRouting(v => !v)} className="text-dark-600 hover:text-dark-300 transition-colors">{showRouting ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>}
              </div>}
        </div>
        <div>
          <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">Account Number</label>
          {editing
            ? <input value={draft.account_number} onChange={e => setDraft(p => ({ ...p, account_number: e.target.value }))} placeholder="Account number" className={inp} />
            : <div className="flex items-center gap-1.5">
                <span className="text-xs text-dark-100 font-mono">{showAccount ? (payment.account_number || '—') : maskNum(payment.account_number)}</span>
                {payment.account_number && <button onClick={() => setShowAccount(v => !v)} className="text-dark-600 hover:text-dark-300 transition-colors">{showAccount ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>}
              </div>}
        </div>
      </div>

      {!editing && !payment.bank_name && !payment.billing_contact && (
        <div className="text-center py-4 text-dark-600">
          <Landmark className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
          <p className="text-[10px]">No payment info on file — click Edit to add</p>
        </div>
      )}
    </div>
  );
}

// ── Vendor Pricing Tab ───────────────────────────────────────────────────────

function PricingTab({ vendorId, pricing, onChange, onClose }: { vendorId: string; pricing: VendorPricing; onChange: (p: VendorPricing) => void; onClose: () => void }) {
  const [addingFlat, setAddingFlat] = useState(false);
  const [flatName, setFlatName] = useState('');
  const [flatPrice, setFlatPrice] = useState('');
  const [addingZone, setAddingZone] = useState(false);
  const [zoneName, setZoneName] = useState('');
  const [zonePrice, setZonePrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!vendorId) return;
    let cancelled = false;
    loadVendorPricing(vendorId)
      .then((p) => { if (!cancelled) onChange(p); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load pricing.'); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId]);

  async function handleSave(e: React.MouseEvent) {
    e.stopPropagation();
    const vErr = validatePricing(pricing);
    if (vErr) { setError(vErr); return; }
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const saved = await saveVendorPricing(vendorId, pricing);
      onChange(saved);
      setToast('Vendor pricing saved.');
      setTimeout(() => { setToast(null); onClose(); }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save pricing.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 mt-3">
      {/* Default vs Custom toggle */}
      <div className="flex items-center justify-between px-3 py-2.5 bg-dark-800/50 rounded-lg border border-dark-700/40">
        <div>
          <p className="text-xs font-semibold text-white">Custom Vendor Pricing</p>
          <p className="text-[10px] text-dark-500 mt-0.5">{pricing.useCustom ? 'Custom agreement active' : 'Using company default pricing'}</p>
        </div>
        <Toggle on={pricing.useCustom} onToggle={() => onChange({ ...pricing, useCustom: !pricing.useCustom })} />
      </div>

      {!pricing.useCustom && (
        <div className="px-3 py-2.5 bg-dark-800/30 rounded-lg border border-dark-700/30 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
          <p className="text-[10px] text-dark-400 leading-relaxed">This vendor is billed using the company's master pricing engine. Enable custom pricing above to create a dedicated pricing agreement.</p>
        </div>
      )}

      {pricing.useCustom && (
        <div className="space-y-3">
          {/* Core pricing */}
          <div className="bg-dark-800/30 rounded-lg p-3 border border-dark-700/40 space-y-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-dark-500">Core Pricing</p>
            <div className="grid grid-cols-2 gap-2">
              <VField label="Base Fee"><VInput value={pricing.baseFee} onChange={(v) => onChange({ ...pricing, baseFee: v })} /></VField>
              <VField label="Per Mile Rate"><VInput value={pricing.perMile} onChange={(v) => onChange({ ...pricing, perMile: v })} suffix="/ mi" /></VField>
              <VField label="Min Charge"><VInput value={pricing.minCharge} onChange={(v) => onChange({ ...pricing, minCharge: v })} /></VField>
              <VField label="Max Charge"><VInput value={pricing.maxCharge} onChange={(v) => onChange({ ...pricing, maxCharge: v })} /></VField>
            </div>
          </div>

          {/* Flat rates */}
          <div className="bg-dark-800/30 rounded-lg p-3 border border-dark-700/40 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-dark-500">Flat Rate Services</p>
            {pricing.flatRates.map((r) => (
              <div key={r.id} className="flex items-center justify-between px-2.5 py-1.5 bg-dark-800 rounded-lg group border border-dark-700/30">
                <span className="text-xs text-dark-200">{r.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">${r.price.toFixed(2)}</span>
                  <button onClick={(e) => { e.stopPropagation(); onChange({ ...pricing, flatRates: pricing.flatRates.filter((x) => x.id !== r.id) }); }} className="text-dark-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"><Trash2 className="w-3 h-3" /></button>
                </div>
              </div>
            ))}
            {addingFlat ? (
              <div className="flex items-center gap-1.5 bg-dark-800/60 rounded-lg px-2 py-1.5 border border-dark-700/50">
                <input autoFocus placeholder="Service name" value={flatName} onChange={(e) => setFlatName(e.target.value)} className="flex-1 bg-transparent outline-none text-xs text-white placeholder-dark-600" />
                <div className="relative w-20 shrink-0">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-dark-500 text-xs">$</span>
                  <input type="number" placeholder="0" value={flatPrice} onChange={(e) => setFlatPrice(e.target.value)} className="w-full bg-dark-700 rounded py-1 pl-5 pr-1.5 text-xs text-white outline-none" />
                </div>
                <button onClick={(e) => { e.stopPropagation(); if (!flatName.trim()) return; onChange({ ...pricing, flatRates: [...pricing.flatRates, { id: Date.now().toString(), name: flatName.trim(), price: parseFloat(flatPrice) || 0 }] }); setFlatName(''); setFlatPrice(''); setAddingFlat(false); }} className="px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-medium">Add</button>
                <button onClick={() => setAddingFlat(false)} className="px-2 py-1 rounded bg-dark-700 text-dark-300 text-[10px]">✕</button>
              </div>
            ) : (
              <button onClick={(e) => { e.stopPropagation(); setAddingFlat(true); }} className="flex items-center gap-1.5 text-[10px] text-blue-400 hover:text-blue-300 transition-colors">
                <Plus className="w-3 h-3" /> Add Flat Rate
              </button>
            )}
          </div>

          {/* Zones */}
          <div className="bg-dark-800/30 rounded-lg p-3 border border-dark-700/40 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-dark-500">Zone Pricing</p>
            {pricing.zones.map((z) => (
              <div key={z.id} className="flex items-center justify-between px-2.5 py-1.5 bg-dark-800 rounded-lg group border border-dark-700/30">
                <span className="text-xs text-dark-200">{z.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">${z.price.toFixed(2)}</span>
                  <button onClick={(e) => { e.stopPropagation(); onChange({ ...pricing, zones: pricing.zones.filter((x) => x.id !== z.id) }); }} className="text-dark-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"><Trash2 className="w-3 h-3" /></button>
                </div>
              </div>
            ))}
            {addingZone ? (
              <div className="flex items-center gap-1.5 bg-dark-800/60 rounded-lg px-2 py-1.5 border border-dark-700/50">
                <input autoFocus placeholder="Zone name" value={zoneName} onChange={(e) => setZoneName(e.target.value)} className="flex-1 bg-transparent outline-none text-xs text-white placeholder-dark-600" />
                <div className="relative w-20 shrink-0">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-dark-500 text-xs">$</span>
                  <input type="number" placeholder="0" value={zonePrice} onChange={(e) => setZonePrice(e.target.value)} className="w-full bg-dark-700 rounded py-1 pl-5 pr-1.5 text-xs text-white outline-none" />
                </div>
                <button onClick={(e) => { e.stopPropagation(); if (!zoneName.trim()) return; onChange({ ...pricing, zones: [...pricing.zones, { id: Date.now().toString(), name: zoneName.trim(), price: parseFloat(zonePrice) || 0 }] }); setZoneName(''); setZonePrice(''); setAddingZone(false); }} className="px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-medium">Add</button>
                <button onClick={() => setAddingZone(false)} className="px-2 py-1 rounded bg-dark-700 text-dark-300 text-[10px]">✕</button>
              </div>
            ) : (
              <button onClick={(e) => { e.stopPropagation(); setAddingZone(true); }} className="flex items-center gap-1.5 text-[10px] text-blue-400 hover:text-blue-300 transition-colors">
                <Plus className="w-3 h-3" /> Add Zone
              </button>
            )}
          </div>

          {/* Surcharges */}
          <div className="bg-dark-800/30 rounded-lg p-3 border border-dark-700/40 space-y-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-dark-500">Discounts &amp; Surcharges</p>
            <div className="grid grid-cols-2 gap-2">
              <VField label="Discount %"><VInput value={pricing.discountPct} onChange={(v) => onChange({ ...pricing, discountPct: v })} prefix="" suffix="%" /></VField>
              <VField label="Fuel Surcharge"><VInput value={pricing.fuelSurcharge} onChange={(v) => onChange({ ...pricing, fuelSurcharge: v })} /></VField>
              <VField label="After Hours Fee"><VInput value={pricing.afterHoursFee} onChange={(v) => onChange({ ...pricing, afterHoursFee: v })} /></VField>
              <VField label="Weekend Fee"><VInput value={pricing.weekendFee} onChange={(v) => onChange({ ...pricing, weekendFee: v })} /></VField>
              <VField label="Holiday Fee"><VInput value={pricing.holidayFee} onChange={(v) => onChange({ ...pricing, holidayFee: v })} /></VField>
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" /><span>{error}</span>
            </div>
          )}
          {toast && (
            <div className="px-3 py-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs text-emerald-400 flex items-center gap-2">
              <CheckCircle className="w-3.5 h-3.5" /> {toast}
            </div>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {saving
              ? <><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              : <><Save className="w-3.5 h-3.5" /> Save Vendor Pricing</>}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

// ── Add Vendor Modal ──────────────────────────────────────────────────────────

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

interface VendorForm {
  name: string;
  email: string;
  phone: string;
  address: string;
  company: string;
}

function AddVendorModal({ onClose, onAdded, tenantId }: { onClose: () => void; onAdded: () => void; tenantId: string | null }) {
  const { profile: authProfile } = useAuth();
  const [form, setForm] = useState<VendorForm>({ name: '', email: '', phone: '', address: '', company: '' });
  const [tempPassword, setTempPassword] = useState(() => generateTempPassword());
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof VendorForm, string>>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [setPasswordLink, setSetPasswordLink] = useState<string | null>(null);
  const [resultData, setResultData] = useState<{ vendor_name?: string; company?: string | null; temp_password?: string; user_id?: string }>({});
  const [autoPassword, setAutoPassword] = useState(false);
  const [sendingWelcome, setSendingWelcome] = useState(false);
  const [welcomeSent, setWelcomeSent] = useState(false);

  function set<K extends keyof VendorForm>(k: K, v: string) {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: undefined }));
  }

  function copyText(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  function validate() {
    const e: typeof errors = {};
    if (!form.name.trim()) e.name = 'Required';
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) e.email = 'Valid email required';
    if (!tenantId) e.name = 'No company context — please reload.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleCreate() {
    if (!validate()) return;
    setSaving(true);
    setErr('');

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const { data: { session } } = await supabase.auth.getSession();

    const res = await fetch(`${supabaseUrl}/functions/v1/vendor-onboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? anonKey}` },
      body: JSON.stringify({
        action: 'create',
        email: form.email.trim(),
        password: autoPassword ? '' : tempPassword,
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        company: form.company.trim() || undefined,
        address: form.address.trim() || undefined,
        tenant_id: tenantId,
        vendor_portal_url: `${window.location.origin}/vendor`,
      }),
    });

    const result = await res.json();
    if (!res.ok || result.error) {
      setErr(result.error ?? 'Failed to create account.');
      setSaving(false);
      return;
    }

    const finalPassword = result.temp_password ?? tempPassword;
    setResultData({
      vendor_name: result.vendor_name ?? form.name.trim(),
      company: result.company ?? (form.company.trim() || null),
      temp_password: finalPassword,
      user_id: result.user_id,
    });
    setSetPasswordLink(result.set_password_link ?? null);

    // Audit log
    if (tenantId) {
      await supabase.from('company_audit_log').insert({
        tenant_id: tenantId,
        actor_name: [authProfile?.first_name, authProfile?.last_name].filter(Boolean).join(' ') || authProfile?.email || null,
        actor_email: authProfile?.email ?? null,
        action: 'vendor_account_created',
        resource_type: 'vendor',
        resource_name: form.name.trim(),
        details: { email: form.email.trim(), company: form.company.trim() || null, vendor_id: result.vendor_id, auth_user_id: result.user_id },
      });
    }

    setSaving(false);
    setDone(true);
    onAdded();
  }

  async function sendWelcomeEmail() {
    if (!resultData.user_id) return;
    setSendingWelcome(true);
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${supabaseUrl}/functions/v1/vendor-onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ action: 'send_welcome', email: form.email.trim(), name: (resultData.vendor_name ?? form.name), tenant_id: tenantId }),
      });
      if (res.ok) setWelcomeSent(true);
    } catch { /* non-fatal */ }
    setSendingWelcome(false);
  }

  const inp = 'w-full bg-[#0d1117] border border-dark-700/60 rounded-xl py-2.5 px-3.5 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all';

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/75 backdrop-blur-sm px-4">
      <div className="bg-[#07080a] border border-dark-700/50 rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-dark-700/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center border', done ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-blue-500/15 border-blue-500/20')}>
              {done ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <Store className="w-4 h-4 text-blue-400" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">{done ? 'Vendor Created!' : 'Add New Vendor'}</h2>
              <p className="text-[10px] text-dark-500">{done ? 'Account ready' : 'Create vendor account with login credentials'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-800 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {!done ? (
            <>
              {err && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{err}</div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Full Name *</label>
                  <div className="relative">
                    <Store className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500" />
                    <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Jane Doe" className={cn(inp, 'pl-10')} />
                  </div>
                  {errors.name && <p className="text-[10px] text-red-400 mt-1">{errors.name}</p>}
                </div>

                <div className="col-span-2">
                  <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Email Address *</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500" />
                    <input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="vendor@example.com" className={cn(inp, 'pl-10')} />
                  </div>
                  {errors.email && <p className="text-[10px] text-red-400 mt-1">{errors.email}</p>}
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Phone</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500" />
                    <input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+1 555-0000" className={cn(inp, 'pl-10')} />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Company</label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500" />
                    <input value={form.company} onChange={e => set('company', e.target.value)} placeholder="Acme Corp" className={cn(inp, 'pl-10')} />
                  </div>
                </div>

                <div className="col-span-2">
                  <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Address</label>
                  <input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, Los Angeles, CA" className={inp} />
                </div>
              </div>

              {/* Temp password section */}
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Temporary Password</p>
                  <button onClick={() => setAutoPassword(v => !v)}
                    className={cn('flex items-center gap-1 text-[10px] font-medium transition-colors', autoPassword ? 'text-blue-400' : 'text-dark-500 hover:text-dark-300')}>
                    <RefreshCw className="w-3 h-3" /> {autoPassword ? 'Auto-generate' : 'Custom'}
                  </button>
                </div>
                {autoPassword ? (
                  <div className="flex items-center gap-2 px-3 py-2.5 bg-[#07080a] border border-[#1e2836] rounded-lg">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="text-xs text-dark-400">A secure password will be generated automatically when the account is created.</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-[#07080a] border border-[#1e2836] rounded-lg px-3 py-2 text-xs text-amber-400 font-mono">
                      {showPw ? tempPassword : '•'.repeat(tempPassword.length)}
                    </code>
                    <button onClick={() => setShowPw(v => !v)} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white transition-colors">
                      {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button onClick={() => copyText(tempPassword, 'pw')} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white transition-colors">
                      {copied === 'pw' ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button onClick={() => setTempPassword(generateTempPassword())} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white transition-colors" title="Regenerate">
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <p className="text-[10px] text-dark-600">{autoPassword ? 'Leave auto-generate on to create a secure password automatically. The vendor must change it on first login.' : 'Set a custom password or leave blank to auto-generate. The vendor must change it on first login.'}</p>
              </div>
            </>
          ) : (
            /* Success state */
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">{resultData.vendor_name ?? form.name} created!</h3>
                <p className="text-sm text-dark-400 mt-1">Vendor account created. Share these credentials:</p>
              </div>
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 space-y-3 text-left">
                {/* Vendor Name */}
                <div className="flex items-center gap-2.5 px-3 py-2 bg-[#07080a] rounded-lg border border-[#1e2836]">
                  <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-xs text-dark-500">Vendor Name:</span>
                  <span className="text-xs font-semibold text-white truncate flex-1">{resultData.vendor_name ?? form.name}</span>
                </div>
                {/* Company */}
                {(resultData.company || form.company) && (
                  <div className="flex items-center gap-2.5 px-3 py-2 bg-[#07080a] rounded-lg border border-[#1e2836]">
                    <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="text-xs text-dark-500">Company:</span>
                    <span className="text-xs font-semibold text-white truncate flex-1">{resultData.company ?? form.company}</span>
                  </div>
                )}
                {[
                  { label: 'Email', value: form.email, key: 'e' },
                  { label: 'Temporary Password', value: resultData.temp_password ?? tempPassword, key: 'p' },
                  ...(setPasswordLink ? [{ label: 'Set Password Link', value: setPasswordLink, key: 'l' }] : []),
                ].map(({ label, value, key }) => (
                  <div key={key}>
                    <p className="text-[10px] text-dark-600 mb-1">{label}</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-[#07080a] border border-[#1e2836] rounded-lg px-3 py-1.5 text-xs text-amber-400 font-mono break-all">{value}</code>
                      <button onClick={() => copyText(value, key)} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white shrink-0 transition-colors">
                        {copied === key ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ))}
                {/* Copy Login Details button */}
                <button
                  onClick={() => copyText(`Vendor: ${resultData.vendor_name ?? form.name}\nCompany: ${resultData.company ?? form.company ?? 'N/A'}\nEmail: ${form.email}\nPassword: ${resultData.temp_password ?? tempPassword}\nLogin URL: ${window.location.origin}/login`, 'details')}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600/10 border border-blue-500/20 text-blue-400 text-xs font-medium hover:bg-blue-600/20 transition-colors">
                  {copied === 'details' ? <CheckCircle className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'details' ? 'Copied!' : 'Copy Login Details'}
                </button>
                {/* Send Welcome Email */}
                <button
                  onClick={sendWelcomeEmail}
                  disabled={sendingWelcome || welcomeSent}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-emerald-600/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium hover:bg-emerald-600/20 transition-colors disabled:opacity-60">
                  {sendingWelcome ? <span className="w-3.5 h-3.5 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin" /> : welcomeSent ? <CheckCircle className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  {welcomeSent ? 'Welcome Email Sent' : sendingWelcome ? 'Sending…' : 'Send Welcome Email'}
                </button>
                <p className="text-[10px] text-dark-600 pt-1">
                  {setPasswordLink
                    ? 'A chat thread has been created. The Set Password link lets the vendor set their own password.'
                    : 'A chat thread has been created in Live Chat under the Vendors tab.'}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-dark-700/40 shrink-0">
          {!done ? (
            <div className="flex gap-3">
              <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-dark-700/40 bg-dark-800/60 text-dark-300 text-sm font-semibold hover:bg-dark-800 transition-colors">
                Cancel
              </button>
              <button onClick={handleCreate} disabled={saving}
                className={cn('flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all',
                  saving ? 'bg-dark-800 text-dark-500 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 text-white shadow-[0_0_20px_rgba(59,130,246,0.01)]')}>
                {saving ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Creating…</> : '+ Create Vendor Account'}
              </button>
            </div>
          ) : (
            <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-600 text-white text-sm font-bold transition-colors">Done</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function Vendors() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [vendorTab, setVendorTab] = useState<Record<string, 'details' | 'pricing' | 'payment' | 'account'>>({});
  const [vendorPricing, setVendorPricing] = useState<Record<string, VendorPricing>>({});
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pwConfirmVendor, setPwConfirmVendor] = useState<string | null>(null);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const { profile: authProfile } = useAuth();

  useEffect(() => {
    supabase
      .from('vendor_profiles')
      .select('id, name, email, phone, address, status, company, auth_user_id, created_at, login_email, account_status, last_login_at, invitation_sent_at, last_invitation_sent_at, invitation_count, invited_by, password_reset_at, password_reset_sent_at, facility_name, company_type, website, tax_id, business_license, supervisor_name, primary_contact_name, job_title, contact_email, office_phone, mobile_phone, street_address, suite_unit, city, state, zip_code, country, logo_url, billing_contact, billing_email, billing_address, payment_terms, tax_exempt, default_invoice_settings, preferred_pickup_hours, preferred_delivery_hours, appointment_required, signature_required, liftgate_required, temperature_controlled, fragile_handling, after_hours_deliveries, created_by')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        const mapped: Vendor[] = (data ?? []).map((r: Record<string, unknown>) => ({
          id: r.id as string,
          name: (r.name as string) ?? '',
          email: (r.email as string) ?? '',
          phone: (r.phone as string) ?? '',
          address: (r.address as string) ?? '',
          status: (r.status as Vendor['status']) ?? 'active',
          totalOrders: 0,
          rating: 0,
          commissionRate: 0,
          joinedAt: (r.created_at as string) ?? '',
          company: (r.company as string) ?? '',
          authUserId: (r.auth_user_id as string) ?? '',
          loginEmail: (r.login_email as string) ?? (r.email as string) ?? '',
          accountStatus: ((r.account_status as string) ?? 'pending') as Vendor['accountStatus'],
          lastLoginAt: (r.last_login_at as string) ?? null,
          invitationSentAt: (r.invitation_sent_at as string) ?? null,
          invitationCount: (r.invitation_count as number) ?? undefined,
          lastInvitationSentAt: (r.last_invitation_sent_at as string) ?? null,
          invitedBy: (r.invited_by as string) ?? null,
          passwordResetAt: (r.password_reset_at as string) ?? null,
        }));
        setVendors(mapped);
        setLoading(false);
      });
  }, []);

  async function handleDelete(vendorId: string) {
    const vendor = vendors.find(v => v.id === vendorId);
    if (!vendor) return;
    setDeleting(true);

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    await fetch(`${supabaseUrl}/functions/v1/vendor-onboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({
        action: 'delete',
        vendor_id: vendorId,
        auth_user_id: (vendor as Vendor & { authUserId?: string }).authUserId || undefined,
      }),
    });

    setVendors(prev => prev.filter(v => v.id !== vendorId));
    if (expanded === vendorId) setExpanded(null);
    setDeleteConfirm(null);
    setDeleting(false);
  }

  const filtered = vendors.filter((v) => {
    const matchesSearch = v.name.toLowerCase().includes(search.toLowerCase()) || v.email.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || v.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  function statusColor(status: string) {
    const map: Record<string, string> = {
      active: 'bg-emerald-500/10 text-emerald-400',
      inactive: 'bg-dark-500/30 text-dark-300',
      suspended: 'bg-red-500/10 text-red-400',
    };
    return map[status] || map.inactive;
  }

  function getTab(id: string): 'details' | 'pricing' | 'payment' | 'account' { return vendorTab[id] || 'details'; }
  function setTab(id: string, tab: 'details' | 'pricing' | 'payment' | 'account') { setVendorTab((p) => ({ ...p, [id]: tab })); }
  function getPricing(id: string): VendorPricing { return vendorPricing[id] || { ...DEFAULT_PRICING }; }

  if (selectedVendorId) {
    return <VendorProfile vendorId={selectedVendorId} onBack={() => setSelectedVendorId(null)} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Vendors</h1>
          <p className="text-dark-400 text-sm mt-0.5">Manage vendor partners</p>
        </div>
        <button onClick={() => setShowAddModal(true)} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-600 transition-colors">
          + Add Vendor
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input
            type="text"
            placeholder="Search vendors..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-dark-900 border border-dark-700/50 rounded-xl py-2 pl-10 pr-4 text-sm text-white placeholder-dark-500 outline-none focus:border-blue-500/50 transition-all"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin">
          {['all', 'active', 'inactive', 'suspended'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={cn('px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border', statusFilter === s ? 'bg-blue-600 text-white border-blue-500' : 'bg-dark-900 border-dark-700/50 text-dark-400 hover:bg-dark-800')}
            >
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1,2,3].map(i => <div key={i} className="h-24 bg-[#0d1117] border border-[#1e2836] rounded-xl animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Store className="w-12 h-12 text-white/10 mb-4" />
          <p className="text-white/40 font-semibold">{vendors.length === 0 ? 'No vendors yet.' : 'No vendors match your search.'}</p>
          {vendors.length === 0 && (
            <button onClick={() => setShowAddModal(true)}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-600 transition-colors">
              <Plus className="w-4 h-4" /> Add Your First Vendor
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((vendor) => {
          const isExpanded = expanded === vendor.id;
          const tab = getTab(vendor.id);
          const pricing = getPricing(vendor.id);

          return (
            <div
              key={vendor.id}
              className={cn('bg-[#0d1117] border rounded-2xl p-4 transition-all shadow-[0_2px_12px_rgba(0,0,0,0.01)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.01)] hover:-translate-y-0.5', isExpanded ? 'border-blue-500/40 ring-1 ring-blue-500/15' : 'border-dark-700/50 hover:border-blue-500/30')}
            >
              {/* Card header */}
              <div
                className="flex items-start justify-between cursor-pointer"
                onClick={() => setExpanded(isExpanded ? null : vendor.id)}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5 text-blue-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">{vendor.name}</p>
                    <p className="text-xs text-dark-400">{vendor.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {pricing.useCustom && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">Custom</span>}
                  <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', statusColor(vendor.status))}>{vendor.status}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); setDeleteConfirm(vendor.id); }}
                    className="p-1 rounded-lg text-dark-600 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete vendor"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-2 mt-4 cursor-pointer" onClick={() => setExpanded(isExpanded ? null : vendor.id)}>
                <div className="bg-dark-800/50 rounded-lg p-2 text-center">
                  <p className="text-xs text-dark-400">Rating</p>
                  <div className="flex items-center justify-center gap-1 mt-0.5">
                    <Star className="w-3 h-3 text-blue-400 fill-blue-400" />
                    <span className="text-sm font-medium text-white">{vendor.rating}</span>
                  </div>
                </div>
                <div className="bg-dark-800/50 rounded-lg p-2 text-center">
                  <p className="text-xs text-dark-400">Orders</p>
                  <p className="text-sm font-medium text-white">{vendor.totalOrders.toLocaleString()}</p>
                </div>
                <div className="bg-dark-800/50 rounded-lg p-2 text-center">
                  <p className="text-xs text-dark-400">Commission</p>
                  <p className="text-sm font-medium text-white">{vendor.commissionRate}%</p>
                </div>
              </div>

              {/* View Profile button — always visible */}
              <button
                onClick={() => setSelectedVendorId(vendor.id)}
                className="w-full mt-3 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition-colors flex items-center justify-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" /> View Profile
              </button>

              {/* Expanded */}
              {isExpanded && (
                <div className="mt-4 pt-4 border-t border-dark-700/50">
                  {/* Tabs */}
                  <div className="flex gap-1 mb-3">
                    {(['details', 'pricing', 'payment', 'account'] as const).map((t) => (
                      <button
                        key={t}
                        onClick={(e) => { e.stopPropagation(); setTab(vendor.id, t); }}
                        className={cn('flex-1 py-1.5 rounded-lg text-xs font-medium capitalize transition-all border', tab === t ? 'bg-blue-500/15 border-blue-500/40 text-blue-400' : 'bg-dark-800/50 border-dark-700/40 text-dark-400 hover:bg-dark-800')}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  {tab === 'details' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2"><Phone className="w-4 h-4 text-dark-500" /><span className="text-sm text-dark-200">{vendor.phone}</span></div>
                      <div className="flex items-start gap-2"><MapPin className="w-4 h-4 text-dark-500 mt-0.5" /><span className="text-sm text-dark-200">{vendor.address}</span></div>
                      <div className="flex items-center gap-2"><Package className="w-4 h-4 text-dark-500" /><span className="text-sm text-dark-200">Joined {vendor.joinedAt}</span></div>
                      <div className="flex gap-2 mt-3">
                        <button
                          onClick={(e) => { e.stopPropagation(); setSelectedVendorId(vendor.id); }}
                          className="w-full px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-500 transition-colors flex items-center justify-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" /> View Profile
                        </button>
                      </div>
                    </div>
                  )}

                  {tab === 'pricing' && (
                    <PricingTab
                      vendorId={vendor.id}
                      pricing={pricing}
                      onChange={(p) => setVendorPricing((prev) => ({ ...prev, [vendor.id]: p }))}
                      onClose={() => setExpanded(null)}
                    />
                  )}

                  {tab === 'payment' && (
                    <PaymentTab vendorId={vendor.id} tenantId={authProfile?.tenant_id ?? null} />
                  )}

                  {tab === 'account' && (
                    <AccountTab vendor={vendor} onUpdated={(v) => setVendors(prev => prev.map(x => x.id === v.id ? v : x))} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}
      {showAddModal && <AddVendorModal onClose={() => setShowAddModal(false)} onAdded={() => { setShowAddModal(false); }} tenantId={authProfile?.tenant_id ?? null} />}

      {deleteConfirm && (
        <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
          <div className="bg-[#07080a] border border-dark-700/50 rounded-2xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Delete Vendor?</h3>
                <p className="text-xs text-dark-400 mt-0.5">{vendors.find(v => v.id === deleteConfirm)?.name}</p>
              </div>
            </div>
            <p className="text-xs text-dark-400 leading-relaxed">
              This will permanently delete the vendor, disable their login, and remove them from Live Chat. This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 py-2.5 rounded-xl border border-dark-700/40 bg-dark-800/60 text-dark-300 text-sm font-semibold hover:bg-dark-800 transition-colors">
                Cancel
              </button>
              <button onClick={() => { setDeleteConfirm(null); setPwConfirmVendor(deleteConfirm); }} disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors disabled:opacity-60">
                {deleting ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Deleting…</> : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PasswordConfirmModal
        open={pwConfirmVendor !== null}
        title="Delete Vendor"
        description="Deleting a vendor is a sensitive action that cannot be undone. Please confirm your password to continue."
        confirmLabel="Delete Vendor"
        onConfirm={async () => {
          if (!pwConfirmVendor) return;
          await handleDelete(pwConfirmVendor);
          setPwConfirmVendor(null);
        }}
        onCancel={() => setPwConfirmVendor(null)}
      />
    </div>
  );
}
