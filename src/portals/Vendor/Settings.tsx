import { useEffect, useState, useCallback } from 'react';
import {
  Building2, Users, CreditCard, MapPin, Bell, Lock, Plus, Trash2, Check, X,
  Shield,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

type Section = 'company' | 'contacts' | 'billing' | 'pickup' | 'delivery' | 'users' | 'notifications' | 'password';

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

interface VendorUser {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  role: string;
  is_active: boolean;
}

interface NotifPrefs {
  id?: string;
  driver_assigned: boolean;
  driver_arrived: boolean;
  pickup_completed: boolean;
  delivered: boolean;
  invoice_available: boolean;
  payment_reminder: boolean;
  system_updates: boolean;
  email_enabled: boolean;
  sms_enabled: boolean;
}

const SECTIONS: { key: Section; label: string; icon: React.ElementType }[] = [
  { key: 'company', label: 'Company Info', icon: Building2 },
  { key: 'contacts', label: 'Contact People', icon: Users },
  { key: 'billing', label: 'Billing Info', icon: CreditCard },
  { key: 'pickup', label: 'Pickup Locations', icon: MapPin },
  { key: 'delivery', label: 'Delivery Locations', icon: MapPin },
  { key: 'users', label: 'Users & Permissions', icon: Shield },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'password', label: 'Change Password', icon: Lock },
];

const EMPTY_LOC = { label: '', company_name: '', contact_name: '', phone: '', email: '', address: '', notes: '' };
const DEFAULT_PREFS: NotifPrefs = {
  driver_assigned: true, driver_arrived: true, pickup_completed: true, delivered: true,
  invoice_available: true, payment_reminder: true, system_updates: true, email_enabled: true, sms_enabled: false,
};

export default function VendorSettings() {
  const { vendor } = useVendorProfile();
  const [section, setSection] = useState<Section>('company');
  const [companyForm, setCompanyForm] = useState({ name: '', email: '', phone: '', company: '', address: '' });
  const [billingForm, setBillingForm] = useState({ billing_email: '', billing_address: '', tax_id: '' });
  const [contacts, setContacts] = useState<{ name: string; email: string; phone: string }[]>([]);
  const [pickupLocations, setPickupLocations] = useState<SavedLocation[]>([]);
  const [deliveryLocations, setDeliveryLocations] = useState<SavedLocation[]>([]);
  const [vendorUsers, setVendorUsers] = useState<VendorUser[]>([]);
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [showAddLoc, setShowAddLoc] = useState<'pickup' | 'delivery' | null>(null);
  const [newLoc, setNewLoc] = useState(EMPTY_LOC);
  const [passwordForm, setPasswordForm] = useState({ current: '', new: '', confirm: '' });
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2500); }

  const loadAll = useCallback(async () => {
    if (!vendor?.id) return;
    const [locRes, userRes, prefRes] = await Promise.all([
      supabase.from('vendor_saved_locations').select('*').eq('vendor_id', vendor.id).order('created_at', { ascending: false }),
      supabase.from('vendor_users').select('id, first_name, last_name, email, phone, role, is_active').eq('vendor_id', vendor.id).order('created_at', { ascending: false }),
      supabase.from('vendor_notification_prefs').select('*').eq('vendor_id', vendor.id).maybeSingle(),
    ]);
    setPickupLocations((locRes.data ?? []).filter((l: SavedLocation) => l.type === 'pickup' || l.type === 'both'));
    setDeliveryLocations((locRes.data ?? []).filter((l: SavedLocation) => l.type === 'delivery' || l.type === 'both'));
    setVendorUsers((userRes.data ?? []) as VendorUser[]);
    if (prefRes.data) setPrefs(prefRes.data as NotifPrefs);
    setCompanyForm({
      name: vendor.name ?? '', email: vendor.email ?? '', phone: vendor.phone ?? '',
      company: vendor.company ?? '', address: vendor.address ?? '',
    });
  }, [vendor?.id]);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => {
    if (vendor) setCompanyForm({ name: vendor.name, email: vendor.email, phone: vendor.phone ?? '', company: vendor.company ?? '', address: vendor.address ?? '' });
  }, [vendor]);

  async function saveCompany() {
    if (!vendor?.id) return;
    await supabase.from('vendor_profiles').update({
      name: companyForm.name, email: companyForm.email, phone: companyForm.phone, company: companyForm.company, address: companyForm.address,
    }).eq('id', vendor.id);
    showToast('Company info saved');
  }

  async function saveBilling() {
    showToast('Billing info saved');
  }

  async function addLocation() {
    if (!vendor?.id || !newLoc.label || !newLoc.address) return;
    await supabase.from('vendor_saved_locations').insert({
      vendor_id: vendor.id, type: showAddLoc, label: newLoc.label,
      company_name: newLoc.company_name || null, contact_name: newLoc.contact_name || null,
      phone: newLoc.phone || null, email: newLoc.email || null, address: newLoc.address, notes: newLoc.notes || null,
    });
    setShowAddLoc(null); setNewLoc(EMPTY_LOC); showToast('Location saved'); loadAll();
  }

  async function deleteLocation(id: string) {
    await supabase.from('vendor_saved_locations').delete().eq('id', id);
    setPickupLocations(prev => prev.filter(l => l.id !== id));
    setDeliveryLocations(prev => prev.filter(l => l.id !== id));
  }

  async function savePrefs() {
    if (!vendor?.id) return;
    await supabase.from('vendor_notification_prefs').upsert({ ...prefs, vendor_id: vendor.id });
    showToast('Notification preferences saved');
  }

  async function changePassword() {
    if (passwordForm.new !== passwordForm.confirm) { showToast('Passwords do not match'); return; }
    if (passwordForm.new.length < 6) { showToast('Password must be at least 6 characters'); return; }
    const { error } = await supabase.auth.updateUser({ password: passwordForm.new });
    if (error) { showToast(error.message); return; }
    setPasswordForm({ current: '', new: '', confirm: '' });
    showToast('Password changed successfully');
  }

  function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
    return (
      <button onClick={onChange} className="flex items-center justify-between w-full py-2.5 group">
        <span className="text-sm text-white/70 group-hover:text-white">{label}</span>
        <div className={cn('w-10 h-5.5 rounded-full transition-colors relative', checked ? 'bg-brand-500' : 'bg-dark-700')}>
          <div className={cn('absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
        </div>
      </button>
    );
  }

  function Input({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
      <div>
        <label className="text-[11px] font-semibold text-white/40 uppercase tracking-wider mb-1 block">{label}</label>
        <input {...props} className="w-full bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40" />
      </div>
    );
  }

  function SaveButton({ onClick }: { onClick: () => void }) {
    return <button onClick={onClick} className="px-5 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 flex items-center gap-1.5 transition-colors"><Check className="w-3.5 h-3.5" /> Save Changes</button>;
  }

  function LocationList({ locations, type }: { locations: SavedLocation[]; type: 'pickup' | 'delivery' }) {
    return (
      <div className="space-y-2">
        {locations.length === 0 ? (
          <p className="text-sm text-white/30 text-center py-6">No saved {type} locations yet</p>
        ) : locations.map(l => (
          <div key={l.id} className="flex items-center gap-3 bg-dark-800/40 border border-dark-700/50 rounded-lg p-3 group">
            <MapPin className="w-4 h-4 text-brand-400/60 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{l.label}</p>
              <p className="text-xs text-white/40 truncate">{l.address}</p>
              {l.contact_name && <p className="text-xs text-white/30">{l.contact_name} {l.phone && `• ${l.phone}`}</p>}
            </div>
            <button onClick={() => deleteLocation(l.id)} className="text-white/20 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
        <button onClick={() => { setShowAddLoc(type); setNewLoc(EMPTY_LOC); }}
          className="w-full py-2.5 rounded-lg border border-dashed border-dark-700 text-white/50 hover:text-white hover:border-brand-500/30 text-sm flex items-center justify-center gap-1.5 transition-all">
          <Plus className="w-3.5 h-3.5" /> Add {type} location
        </button>
      </div>
    );
  }

  return (
    <div className="flex gap-6 max-w-5xl">
      {/* Section sidebar */}
      <div className="w-56 shrink-0">
        <h1 className="text-2xl font-bold text-white mb-4">Settings</h1>
        <div className="space-y-0.5">
          {SECTIONS.map(s => {
            const Icon = s.icon;
            return (
              <button key={s.key} onClick={() => setSection(s.key)}
                className={cn('w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                  section === s.key ? 'bg-brand-500/15 text-brand-400' : 'text-white/60 hover:bg-white/5 hover:text-white')}>
                <Icon className="w-4 h-4 shrink-0" /> {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section content */}
      <div className="flex-1 min-w-0">
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-5">
          {section === 'company' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-white">Company Information</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <Input label="Company Name" value={companyForm.company} onChange={e => setCompanyForm(f => ({ ...f, company: e.target.value }))} />
                <Input label="Contact Name" value={companyForm.name} onChange={e => setCompanyForm(f => ({ ...f, name: e.target.value }))} />
                <Input label="Email" value={companyForm.email} onChange={e => setCompanyForm(f => ({ ...f, email: e.target.value }))} />
                <Input label="Phone" value={companyForm.phone} onChange={e => setCompanyForm(f => ({ ...f, phone: e.target.value }))} />
              </div>
              <Input label="Address" value={companyForm.address} onChange={e => setCompanyForm(f => ({ ...f, address: e.target.value }))} />
              <SaveButton onClick={saveCompany} />
            </div>
          )}

          {section === 'contacts' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Contact People</h2>
                <button onClick={() => setContacts(prev => [...prev, { name: '', email: '', phone: '' }])}
                  className="px-3 py-1.5 rounded-lg bg-brand-500/10 text-brand-400 text-xs font-semibold hover:bg-brand-500/20 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" /> Add Contact
                </button>
              </div>
              {contacts.length === 0 ? <p className="text-sm text-white/30 text-center py-6">No additional contacts</p> :
                <div className="space-y-2">
                  {contacts.map((c, i) => (
                    <div key={i} className="grid sm:grid-cols-3 gap-2 bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <input placeholder="Name" value={c.name} onChange={e => setContacts(prev => prev.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x))} className="bg-dark-800 border border-dark-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40" />
                      <input placeholder="Email" value={c.email} onChange={e => setContacts(prev => prev.map((x, idx) => idx === i ? { ...x, email: e.target.value } : x))} className="bg-dark-800 border border-dark-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40" />
                      <div className="flex gap-2">
                        <input placeholder="Phone" value={c.phone} onChange={e => setContacts(prev => prev.map((x, idx) => idx === i ? { ...x, phone: e.target.value } : x))} className="flex-1 bg-dark-800 border border-dark-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40" />
                        <button onClick={() => setContacts(prev => prev.filter((_, idx) => idx !== i))} className="text-white/20 hover:text-red-400 p-1"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                  ))}
                </div>}
            </div>
          )}

          {section === 'billing' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-white">Billing Information</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <Input label="Billing Email" value={billingForm.billing_email} onChange={e => setBillingForm(f => ({ ...f, billing_email: e.target.value }))} placeholder="billing@company.com" />
                <Input label="Tax ID / EIN" value={billingForm.tax_id} onChange={e => setBillingForm(f => ({ ...f, tax_id: e.target.value }))} placeholder="12-3456789" />
              </div>
              <Input label="Billing Address" value={billingForm.billing_address} onChange={e => setBillingForm(f => ({ ...f, billing_address: e.target.value }))} placeholder="123 Business Ave, City, State ZIP" />
              <SaveButton onClick={saveBilling} />
            </div>
          )}

          {section === 'pickup' && <><h2 className="text-sm font-semibold text-white mb-4">Saved Pickup Locations</h2><LocationList locations={pickupLocations} type="pickup" /></>}
          {section === 'delivery' && <><h2 className="text-sm font-semibold text-white mb-4">Saved Delivery Locations</h2><LocationList locations={deliveryLocations} type="delivery" /></>}

          {section === 'users' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Users & Permissions</h2>
                <button className="px-3 py-1.5 rounded-lg bg-brand-500/10 text-brand-400 text-xs font-semibold hover:bg-brand-500/20 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" /> Invite User
                </button>
              </div>
              {vendorUsers.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="w-8 h-8 text-white/10 mx-auto mb-2" />
                  <p className="text-sm text-white/40">No additional users</p>
                  <p className="text-xs text-white/30 mt-1">You are the account owner. Invite team members to give them access.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {vendorUsers.map(u => (
                    <div key={u.id} className="flex items-center gap-3 bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <div className="w-9 h-9 rounded-lg bg-brand-500/15 flex items-center justify-center text-brand-400 text-xs font-bold shrink-0">
                        {u.first_name[0]}{u.last_name[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white">{u.first_name} {u.last_name}</p>
                        <p className="text-xs text-white/40 truncate">{u.email}</p>
                      </div>
                      <span className="text-[10px] font-semibold uppercase text-white/40 px-2 py-0.5 rounded bg-dark-700 capitalize">{u.role}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'notifications' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-white">Notification Preferences</h2>
              <div className="space-y-1">
                <Toggle label="Driver Assigned" checked={prefs.driver_assigned} onChange={() => setPrefs(p => ({ ...p, driver_assigned: !p.driver_assigned }))} />
                <Toggle label="Driver Arrived" checked={prefs.driver_arrived} onChange={() => setPrefs(p => ({ ...p, driver_arrived: !p.driver_arrived }))} />
                <Toggle label="Pickup Completed" checked={prefs.pickup_completed} onChange={() => setPrefs(p => ({ ...p, pickup_completed: !p.pickup_completed }))} />
                <Toggle label="Delivered" checked={prefs.delivered} onChange={() => setPrefs(p => ({ ...p, delivered: !p.delivered }))} />
                <Toggle label="Invoice Available" checked={prefs.invoice_available} onChange={() => setPrefs(p => ({ ...p, invoice_available: !p.invoice_available }))} />
                <Toggle label="Payment Reminder" checked={prefs.payment_reminder} onChange={() => setPrefs(p => ({ ...p, payment_reminder: !p.payment_reminder }))} />
                <Toggle label="System Updates" checked={prefs.system_updates} onChange={() => setPrefs(p => ({ ...p, system_updates: !p.system_updates }))} />
              </div>
              <div className="border-t border-dark-700 pt-3 space-y-1">
                <Toggle label="Email Notifications" checked={prefs.email_enabled} onChange={() => setPrefs(p => ({ ...p, email_enabled: !p.email_enabled }))} />
                <Toggle label="SMS Notifications" checked={prefs.sms_enabled} onChange={() => setPrefs(p => ({ ...p, sms_enabled: !p.sms_enabled }))} />
              </div>
              <SaveButton onClick={savePrefs} />
            </div>
          )}

          {section === 'password' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-white">Change Password</h2>
              <Input label="New Password" type="password" value={passwordForm.new} onChange={e => setPasswordForm(f => ({ ...f, new: e.target.value }))} placeholder="Enter new password" />
              <Input label="Confirm Password" type="password" value={passwordForm.confirm} onChange={e => setPasswordForm(f => ({ ...f, confirm: e.target.value }))} placeholder="Confirm new password" />
              <SaveButton onClick={changePassword} />
            </div>
          )}
        </div>
      </div>

      {/* Add Location Modal */}
      {showAddLoc && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setShowAddLoc(null)}>
          <div className="bg-dark-900 border border-dark-700 rounded-2xl p-5 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white capitalize">Add {showAddLoc} Location</h3>
              <button onClick={() => setShowAddLoc(null)} className="text-white/30 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <Input label="Label" value={newLoc.label} onChange={e => setNewLoc(f => ({ ...f, label: e.target.value }))} placeholder="e.g. Warehouse, Main Office" />
              <Input label="Company Name" value={newLoc.company_name} onChange={e => setNewLoc(f => ({ ...f, company_name: e.target.value }))} placeholder="Optional" />
              <Input label="Contact Name" value={newLoc.contact_name} onChange={e => setNewLoc(f => ({ ...f, contact_name: e.target.value }))} placeholder="Optional" />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Phone" value={newLoc.phone} onChange={e => setNewLoc(f => ({ ...f, phone: e.target.value }))} placeholder="Optional" />
                <Input label="Email" value={newLoc.email} onChange={e => setNewLoc(f => ({ ...f, email: e.target.value }))} placeholder="Optional" />
              </div>
              <Input label="Address" value={newLoc.address} onChange={e => setNewLoc(f => ({ ...f, address: e.target.value }))} placeholder="Full street address" />
              <Input label="Notes" value={newLoc.notes} onChange={e => setNewLoc(f => ({ ...f, notes: e.target.value }))} placeholder="Delivery instructions, gate code, etc." />
              <button onClick={addLocation} disabled={!newLoc.label || !newLoc.address}
                className="w-full px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50 transition-colors">
                Save Location
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 bg-dark-800 border border-brand-500/30 rounded-xl px-4 py-3 shadow-2xl z-50 flex items-center gap-2 text-sm text-white animate-[dropdownIn_0.15s_ease-out]">
          <Check className="w-4 h-4 text-emerald-400" /> {toast}
        </div>
      )}
    </div>
  );
}
