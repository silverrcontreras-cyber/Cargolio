import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings as SettingsIcon, Bell, Shield, Save, CircleCheck as CheckCircle2, Zap, Route, Eye, EyeOff, RefreshCw, Wifi, WifiOff, Plus, Key, Activity, Webhook, FileText, Lock, Mail, Smartphone, Sparkles, Palette, Image, Users, Printer, Globe, Search } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { validatePassword } from '../lib/passwordPolicy';
import PasswordStrengthMeter from '../components/PasswordStrengthMeter';
import { PasswordConfirmModal } from '../components/PasswordConfirmModal';
import {
  getMfaEnrollmentStatus, getMfaFactors, disableMfa, regenerateBackupCodes,
  getTenantMfaPolicy, setTenantMfaPolicy, markMfaEnabled,
  type MfaEnrollmentStatus, type MfaPolicy,
} from '../lib/mfa';
import {
  useRegionalSettings, saveRegionalSettings, getCountryDefaults,
} from '../lib/regionalSettings';
import {
  COUNTRIES, CURRENCIES, TIMEZONES, LANGUAGES, LOCALES, REGIONAL_PRESETS,
  getCountry,
  type RegionalDefaults,
} from '../lib/regionalData';

// ── Types ────────────────────────────────────────────────────────────────────

type Section = 'general' | 'dispatch' | 'branding' | 'routing' | 'api-mgmt' | 'security' | 'notifications' | 'account' | 'printing' | 'regional';

interface AppSettings { [key: string]: string }

interface PrintSettings {
  id: string | null;
  company_logo_url: string;
  default_label_size: string;
  default_paper_size: string;
  show_barcode: boolean;
  show_qr_code: boolean;
  show_weight: boolean;
  show_package_details: boolean;
  show_special_instructions: boolean;
}

interface Integration {
  id: string;
  provider_slug: string;
  provider_name: string;
  enabled: boolean;
  api_key: string;
  secret_key: string;
  webhook_url: string;
  status: 'disconnected' | 'connected' | 'error' | 'testing';
  last_sync: string | null;
}

// ── Provider metadata ────────────────────────────────────────────────────────

const PROVIDER_META: Record<string, { color: string; initials: string; category: string }> = {
  uber_direct:   { color: '#000000', initials: 'UD', category: 'On-Demand' },
  uber_eats:     { color: '#06C167', initials: 'UE', category: 'Food Delivery' },
  doordash_drive:{ color: '#FF3008', initials: 'DD', category: 'On-Demand' },
  grubhub:       { color: '#F63440', initials: 'GH', category: 'Food Delivery' },
  postmates:     { color: '#111111', initials: 'PM', category: 'On-Demand' },
  ontime360:     { color: '#0066CC', initials: 'OT', category: 'Logistics' },
  roadie:        { color: '#00A36C', initials: 'RD', category: 'Logistics' },
  shipday:       { color: '#6366F1', initials: 'SD', category: 'Dispatch' },
  circuit:       { color: '#0EA5E9', initials: 'CT', category: 'Routing' },
};

// ── Reusable primitives ──────────────────────────────────────────────────────

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none',
        checked ? 'bg-brand-500' : 'bg-dark-600',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
    >
      <span className={cn(
        'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200',
        checked ? 'translate-x-4' : 'translate-x-0'
      )} />
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-dark-200 mb-1.5">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-dark-500">{hint}</p>}
    </div>
  );
}

function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'w-full bg-dark-800 border border-blue-500/40 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-blue-500/70 transition-all',
        className
      )}
    />
  );
}

function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        'w-full bg-dark-800 border border-blue-500/40 rounded-lg py-2 px-3 text-sm text-white outline-none focus:border-blue-500/70 transition-all',
        className
      )}
    >
      {children}
    </select>
  );
}

function ToggleRow({
  label, desc, checked, onChange, disabled,
}: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-blue-500/40 last:border-0">
      <div>
        <p className="text-sm font-medium text-white">{label}</p>
        <p className="text-xs text-dark-400 mt-0.5">{desc}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

function SectionCard({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="bg-[#0d1117] border border-blue-500/40 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-blue-500/40">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        {desc && <p className="text-xs text-dark-400 mt-0.5">{desc}</p>}
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

function SaveBar({ onSave, saving, saved }: { onSave: () => void; saving: boolean; saved: boolean }) {
  return (
    <div className="flex items-center gap-3 pt-2">
      <button
        onClick={onSave}
        disabled={saving}
        className="px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 disabled:opacity-60 transition-colors flex items-center gap-2"
      >
        <Save className="w-4 h-4" />
        {saving ? 'Saving...' : 'Save Changes'}
      </button>
      {saved && (
        <span className="flex items-center gap-1.5 text-sm text-emerald-400">
          <CheckCircle2 className="w-4 h-4" /> Saved
        </span>
      )}
    </div>
  );
}

// ── Toast ────────────────────────────────────────────────────────────────────

function Toast({ message, show }: { message: string; show: boolean }) {
  return (
    <div className={cn(
      'fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-dark-800 border border-blue-500/40 shadow-2xl text-sm font-medium text-white transition-all duration-300',
      show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
    )}>
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      {message}
    </div>
  );
}

// ── Auto Assign button (special primary action) ──────────────────────────────

function AutoAssignControl({
  enabled, onToggle, saving,
}: { enabled: boolean; onToggle: () => void; saving: boolean }) {
  return (
    <div className={cn(
      'flex items-center justify-between p-4 rounded-xl border-2 transition-colors',
      enabled ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-dark-800/50 border-blue-500/40'
    )}>
      <div className="flex items-start gap-3">
        <div className={cn(
          'mt-0.5 w-2.5 h-2.5 rounded-full shrink-0 mt-1',
          enabled ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-dark-600'
        )} />
        <div>
          <p className="text-sm font-semibold text-white">Auto Assign</p>
          <p className="text-xs text-dark-400 mt-0.5">
            {enabled
              ? 'Automatically assigning closest available driver to new orders'
              : 'All incoming orders require manual driver assignment'}
          </p>
        </div>
      </div>
      <Toggle checked={enabled} onChange={onToggle} disabled={saving} />
    </div>
  );
}

// ── MFA Management Card ──────────────────────────────────────────────────────

function MfaManagementCard({
  enrolled, required, backupCodesRemaining, enrolledAt,
  onSetup, onRegenerate, onDisable,
}: {
  enrolled: boolean;
  required: boolean;
  backupCodesRemaining: number;
  enrolledAt: string | null;
  onSetup: () => void;
  onRegenerate: () => void;
  onDisable: () => void;
}) {
  return (
    <SectionCard title="Two-Factor Authentication (2FA)" desc="Add an extra layer of security with your authenticator app">
      {enrolled ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <Shield className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-white">MFA is active</p>
              <p className="text-xs text-gray-400">
                Enabled {enrolledAt ? new Date(enrolledAt).toLocaleDateString() : ''}
                {required && ' · Required for your role'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-[#080c12] border border-gray-700/40">
            <div>
              <p className="text-sm font-medium text-white">Backup Codes</p>
              <p className="text-xs text-gray-500">{backupCodesRemaining} remaining</p>
            </div>
            <button
              onClick={onRegenerate}
              className="px-3 py-1.5 rounded-lg bg-dark-700 hover:bg-dark-600 text-dark-200 text-xs font-medium transition-colors flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Regenerate
            </button>
          </div>

          {!required && (
            <button
              onClick={onDisable}
              className="w-full py-2.5 rounded-xl border border-red-500/30 bg-red-500/5 text-red-400 text-sm font-medium hover:bg-red-500/10 transition-colors"
            >
              Disable MFA
            </button>
          )}
          {required && (
            <p className="text-xs text-gray-500 text-center">
              MFA is required for your account and cannot be disabled.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <Lock className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-white">MFA is not enabled</p>
              <p className="text-xs text-gray-400">
                {required
                  ? 'MFA is required for your account. Please set it up now.'
                  : 'Protect your account with an authenticator app.'}
              </p>
            </div>
          </div>
          <button
            onClick={onSetup}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
          >
            <Shield className="w-4 h-4" /> Set Up MFA
          </button>
        </div>
      )}
    </SectionCard>
  );
}

// ── Main Settings component ──────────────────────────────────────────────────

export default function Settings() {
  const { profile, user } = useAuth();
  const navigate    = useNavigate();
  const tenantName = profile?.tenant?.name ?? '';
  const [activeSection, setActiveSection] = useState<Section>('general');
  const [settings, setSettings] = useState<AppSettings>({});
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sectionSaved, setSectionSaved] = useState(false);
  const [toast, setToast] = useState<{ message: string; show: boolean }>({ message: '', show: false });
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [printSettings, setPrintSettings] = useState<PrintSettings>({
    id: null,
    company_logo_url: '',
    default_label_size: '4x6',
    default_paper_size: 'letter',
    show_barcode: true,
    show_qr_code: true,
    show_weight: true,
    show_package_details: true,
    show_special_instructions: true,
  });
  const [printSaving, setPrintSaving] = useState(false);
  const [printSaved, setPrintSaved] = useState(false);
  const [tourRestarting, setTourRestarting] = useState(false);

  // ── MFA state ────────────────────────────────────────────────────────────────
  const [mfaStatus, setMfaStatus] = useState<MfaEnrollmentStatus>({ enrolled: false, required: false, enrolledAt: null, backupCodesRemaining: 0 });
  const [mfaFactorId, setMfaFactorId] = useState('');
  const [mfaPolicy, setMfaPolicy] = useState<MfaPolicy>('optional');
  const [regenModalOpen, setRegenModalOpen] = useState(false);
  const [regeneratedCodes, setRegeneratedCodes] = useState<string[]>([]);

  // ── Regional settings state ────────────────────────────────────────────────
  const { settings: regionalSettings, refresh: refreshRegional } = useRegionalSettings();
  const [regional, setRegional] = useState<RegionalDefaults | null>(null);
  const [regionalSaving, setRegionalSaving] = useState(false);
  const [regionalSaved, setRegionalSaved] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [currencySearch, setCurrencySearch] = useState('');

  // ── Admin credentials state ────────────────────────────────────────────────
  const [adminEmail, setAdminEmail] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [credSaving, setCredSaving] = useState(false);
  const [credMsg, setCredMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [emailConfirmOpen, setEmailConfirmOpen] = useState(false);

  // ── Primary admin info (from user_profiles, not the platform admin) ───────
  const [primaryAdmin, setPrimaryAdmin] = useState<{ name: string | null; email: string | null }>({ name: null, email: null });

  // ── App download links state ───────────────────────────────────────────────
  const [appLinksId, setAppLinksId] = useState<string | null>(null);
  const [iosUrl, setIosUrl] = useState('');
  const [androidUrl, setAndroidUrl] = useState('');
  const [appName, setAppName] = useState('');
  const [linksSaving, setLinksSaving] = useState(false);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, show: true });
    toastTimerRef.current = setTimeout(() => setToast(t => ({ ...t, show: false })), 2500);
  }, []);

  // Load all data
  useEffect(() => {
    (async () => {
      const [{ data: settingsRows }, { data: intRows }, { data: { user } }, { data: linksRow }, { data: psRow }] = await Promise.all([
        supabase.from('app_settings').select('key, value'),
        supabase.from('integrations').select('*').order('provider_name'),
        supabase.auth.getUser(),
        supabase.from('app_download_links').select('*').maybeSingle(),
        supabase.from('print_settings').select('*').maybeSingle(),
      ]);

      // Fetch the tenant's primary admin from user_profiles (not the platform admin)
      const tenantId = profile?.tenant?.id;
      if (tenantId) {
        const { data: adminRow } = await supabase
          .from('user_profiles')
          .select('first_name, last_name, email')
          .eq('tenant_id', tenantId)
          .eq('role', 'admin')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (adminRow) {
          const n = [adminRow.first_name, adminRow.last_name].filter(Boolean).join(' ').trim();
          setPrimaryAdmin({ name: n || null, email: adminRow.email ?? null });
        } else {
          setPrimaryAdmin({
            name: null,
            email: profile?.tenant?.invited_admin_email ?? profile?.tenant?.email ?? null,
          });
        }
      }
      if (settingsRows) {
        const map: AppSettings = {};
        settingsRows.forEach(r => { map[r.key] = r.value; });
        setSettings(map);
      }
      if (intRows) setIntegrations(intRows as Integration[]);
      if (user?.email) { setAdminEmail(user.email); setNewEmail(user.email); }
      if (linksRow) {
        setAppLinksId(linksRow.id);
        setIosUrl(linksRow.ios_url ?? '');
        setAndroidUrl(linksRow.android_url ?? '');
        setAppName(linksRow.app_name ?? '');
      }
      if (psRow) {
        setPrintSettings({
          id: psRow.id,
          company_logo_url: psRow.company_logo_url ?? '',
          default_label_size: psRow.default_label_size ?? '4x6',
          default_paper_size: psRow.default_paper_size ?? 'letter',
          show_barcode: psRow.show_barcode ?? true,
          show_qr_code: psRow.show_qr_code ?? true,
          show_weight: psRow.show_weight ?? true,
          show_package_details: psRow.show_package_details ?? true,
          show_special_instructions: psRow.show_special_instructions ?? true,
        });
      }

      setLoading(false);

      // ── Load MFA status ──────────────────────────────────────────────────
      if (user?.id) {
        const [status, factors] = await Promise.all([
          getMfaEnrollmentStatus(user.id),
          getMfaFactors(),
        ]);
        setMfaStatus(status);
        if (factors.length > 0) setMfaFactorId(factors[0].id);
      }
      if (profile?.tenant?.id) {
        const policy = await getTenantMfaPolicy(profile.tenant.id);
        setMfaPolicy(policy);
      }
    })();
  }, []);

  const set = (key: string, value: string) =>
    setSettings(prev => ({ ...prev, [key]: value }));

  const bool = (key: string) => settings[key] === 'true';

  // Persist a single key immediately (used for Auto Assign)
  const persistKey = useCallback(async (key: string, value: string) => {
    await supabase.from('app_settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id,key' });
  }, []);

  const handleAutoAssignToggle = async () => {
    const next = !bool('auto_assign');
    set('auto_assign', String(next));
    await persistKey('auto_assign', String(next));
    showToast(next ? 'Auto Assign Enabled' : 'Auto Assign Disabled');
  };

  // Bulk save current section settings
  const saveSection = async (keys: string[]) => {
    setSaving(true);
    const rows = keys.map(key => ({ key, value: settings[key] ?? '', updated_at: new Date().toISOString() }));
    await supabase.from('app_settings').upsert(rows, { onConflict: 'tenant_id,key' });
    setSaving(false);
    setSectionSaved(true);
    setTimeout(() => setSectionSaved(false), 2500);
  };

  // Integration status updates handled inline

  // ── Nav items ──────────────────────────────────────────────────────────────
  const nav: { id: Section; label: string; icon: React.ElementType }[] = [
    { id: 'general',       label: 'General',           icon: SettingsIcon },
    { id: 'dispatch',      label: 'Dispatch',          icon: Zap },
    { id: 'routing',       label: 'Delivery Routing',  icon: Route },
    { id: 'notifications', label: 'Notifications',     icon: Bell },
    { id: 'security',      label: 'Security',          icon: Shield },
    { id: 'branding',      label: 'Branding',          icon: Palette },
    { id: 'api-mgmt',      label: 'API Management',    icon: Key },
    { id: 'account',       label: 'Admin Account',     icon: Lock },
    { id: 'printing',      label: 'Print Settings',    icon: Printer },
    { id: 'regional',       label: 'Regional Settings', icon: Globe },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // ── Section renders ────────────────────────────────────────────────────────

  const GENERAL_KEYS = ['business_name','support_phone','address','time_zone','dispatch_radius','driver_assignment_rule'];

  const renderGeneral = () => (
    <div className="space-y-5">
      <SectionCard title="Business Information">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Business Name">
            <Input value={settings.business_name ?? ''} onChange={e => set('business_name', e.target.value)} />
          </Field>
          <Field label="Contact Email" hint="The email used when this company was created">
            <Input type="email" value={profile?.tenant?.email ?? ''} readOnly disabled />
          </Field>
          <Field label="Primary Admin" hint="The company admin who manages this tenant">
            {primaryAdmin.name || primaryAdmin.email ? (
              <div className="space-y-0.5 py-1.5">
                {primaryAdmin.name && <p className="text-sm text-white/80">{primaryAdmin.name}</p>}
                {primaryAdmin.email && <p className="text-sm text-white/40 font-mono">{primaryAdmin.email}</p>}
              </div>
            ) : (
              <p className="text-sm italic text-white/30 py-1.5">No Primary Admin Assigned</p>
            )}
          </Field>
          <Field label="Support Phone">
            <Input type="tel" value={settings.support_phone ?? ''} onChange={e => set('support_phone', e.target.value)} />
          </Field>
          <Field label="Time Zone">
            <Select value={settings.time_zone ?? ''} onChange={e => set('time_zone', e.target.value)}>
              <option value="America/Los_Angeles">Pacific Time (PT)</option>
              <option value="America/Denver">Mountain Time (MT)</option>
              <option value="America/Chicago">Central Time (CT)</option>
              <option value="America/New_York">Eastern Time (ET)</option>
              <option value="UTC">UTC</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Business Address">
            <textarea
              value={settings.address ?? ''}
              onChange={e => set('address', e.target.value)}
              rows={2}
              className="w-full bg-dark-800 border border-blue-500/40 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-blue-500/70 transition-all resize-none"
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Dispatch Defaults" desc="Default rules applied when no override is configured">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Dispatch Radius (km)" hint="Maximum distance for driver searches">
            <Input type="number" value={settings.dispatch_radius ?? '15'} onChange={e => set('dispatch_radius', e.target.value)} />
          </Field>
          <Field label="Default Assignment Rule">
            <Select value={settings.driver_assignment_rule ?? 'closest'} onChange={e => set('driver_assignment_rule', e.target.value)}>
              <option value="closest">Closest Driver</option>
              <option value="fastest">Fastest ETA</option>
              <option value="rating">Highest Rated</option>
              <option value="manual">Manual Only</option>
            </Select>
          </Field>
        </div>
      </SectionCard>

      <SaveBar onSave={() => saveSection(GENERAL_KEYS)} saving={saving} saved={sectionSaved} />
    </div>
  );

  const DISPATCH_KEYS = ['max_delivery_distance','driver_capacity_limit','driver_priority_rule','vehicle_restrictions','delivery_time_buffer','auto_assign_timeout','dispatch_lead_time_minutes'];

  const renderDispatch = () => (
    <div className="space-y-5">
      <SectionCard title="Auto Assign" desc="Persistent — survives page reloads and session changes">
        <AutoAssignControl enabled={bool('auto_assign')} onToggle={handleAutoAssignToggle} saving={saving} />
        {bool('auto_assign') && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Assignment Timeout (seconds)" hint="Send to next driver after this delay">
              <Input type="number" value={settings.auto_assign_timeout ?? '180'} onChange={e => set('auto_assign_timeout', e.target.value)} />
            </Field>
            <Field label="Driver Priority Rule">
              <Select value={settings.driver_priority_rule ?? 'rating'} onChange={e => set('driver_priority_rule', e.target.value)}>
                <option value="closest">Closest First</option>
                <option value="rating">Highest Rated First</option>
                <option value="availability">Most Available</option>
                <option value="round_robin">Round Robin</option>
              </Select>
            </Field>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Scheduled Order Dispatch" desc="Controls when scheduled orders automatically enter the active workflow">
        <Field label="Dispatch Lead Time (minutes)" hint="How many minutes before scheduled pickup to auto-dispatch and notify the driver">
          <Select value={settings.dispatch_lead_time_minutes ?? '30'} onChange={e => set('dispatch_lead_time_minutes', e.target.value)}>
            <option value="15">15 minutes before</option>
            <option value="30">30 minutes before</option>
            <option value="60">60 minutes before</option>
            <option value="120">2 hours before</option>
            <option value="180">3 hours before</option>
            <option value="1440">24 hours before</option>
          </Select>
        </Field>
      </SectionCard>

      <SectionCard title="Delivery Limits" desc="Capacity and distance constraints for dispatch">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Max Delivery Distance (km)">
            <Input type="number" value={settings.max_delivery_distance ?? '25'} onChange={e => set('max_delivery_distance', e.target.value)} />
          </Field>
          <Field label="Driver Capacity Limit" hint="Max concurrent deliveries per driver">
            <Input type="number" value={settings.driver_capacity_limit ?? '5'} onChange={e => set('driver_capacity_limit', e.target.value)} />
          </Field>
          <Field label="Delivery Time Buffer (min)" hint="Added buffer on all ETA estimates">
            <Input type="number" value={settings.delivery_time_buffer ?? '5'} onChange={e => set('delivery_time_buffer', e.target.value)} />
          </Field>
          <Field label="Vehicle Restrictions">
            <Select value={settings.vehicle_restrictions ?? 'none'} onChange={e => set('vehicle_restrictions', e.target.value)}>
              <option value="none">No Restrictions</option>
              <option value="car_only">Car Only</option>
              <option value="bike_allowed">Bike Allowed</option>
              <option value="van_required">Van Required</option>
            </Select>
          </Field>
        </div>
      </SectionCard>

      <SaveBar onSave={() => saveSection(DISPATCH_KEYS)} saving={saving} saved={sectionSaved} />
    </div>
  );

  const ROUTING_KEYS = ['preferred_provider','auto_provider_selection','lowest_cost_routing','fastest_driver_routing','internal_drivers_first','overflow_dispatch','overflow_timeout','overflow_provider'];

  const renderRouting = () => (
    <div className="space-y-5">
      <SectionCard title="Provider Preference" desc="Control how deliveries are routed across providers">
        <div className="space-y-0">
          <ToggleRow
            label="Internal Drivers First"
            desc="Always attempt to assign an internal driver before using third parties"
            checked={bool('internal_drivers_first')}
            onChange={v => set('internal_drivers_first', String(v))}
          />
          <ToggleRow
            label="Automatic Provider Selection"
            desc="Let the system pick the best provider based on availability and cost"
            checked={bool('auto_provider_selection')}
            onChange={v => set('auto_provider_selection', String(v))}
          />
          <ToggleRow
            label="Lowest Cost Routing"
            desc="Prioritize the cheapest available provider"
            checked={bool('lowest_cost_routing')}
            onChange={v => set('lowest_cost_routing', String(v))}
          />
          <ToggleRow
            label="Fastest Driver Routing"
            desc="Prioritize the provider with the fastest estimated pickup time"
            checked={bool('fastest_driver_routing')}
            onChange={v => set('fastest_driver_routing', String(v))}
          />
        </div>
      </SectionCard>

      <SectionCard title="Third-Party Overflow" desc="Automatically escalate to external providers when internal drivers are unavailable">
        <ToggleRow
          label="Enable Overflow Dispatch"
          desc="Send to a connected provider when no internal driver accepts in time"
          checked={bool('overflow_dispatch')}
          onChange={v => set('overflow_dispatch', String(v))}
        />
        {bool('overflow_dispatch') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 mt-2 border-t border-blue-500/40">
            <Field label="Escalation Timeout (minutes)" hint="If no internal driver accepts within this time, escalate">
              <Input type="number" value={settings.overflow_timeout ?? '3'} onChange={e => set('overflow_timeout', e.target.value)} />
            </Field>
            <Field label="Overflow Provider">
              <Select value={settings.overflow_provider ?? 'uber_direct'} onChange={e => set('overflow_provider', e.target.value)}>
                {integrations.map(i => (
                  <option key={i.provider_slug} value={i.provider_slug}>{i.provider_name}</option>
                ))}
              </Select>
            </Field>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Preferred Provider" desc="Used as the default when automatic selection is disabled">
        <Field label="Default Provider">
          <Select value={settings.preferred_provider ?? 'internal'} onChange={e => set('preferred_provider', e.target.value)}>
            <option value="internal">Internal Drivers</option>
            {integrations.map(i => (
              <option key={i.provider_slug} value={i.provider_slug}>{i.provider_name}</option>
            ))}
          </Select>
        </Field>
      </SectionCard>

      <SaveBar onSave={() => saveSection(ROUTING_KEYS)} saving={saving} saved={sectionSaved} />
    </div>
  );

  const renderApiManagement = () => (
    <div className="space-y-5">
      <SectionCard title="Connection Health">
        <div className="space-y-2">
          {integrations.map(i => {
            const meta = PROVIDER_META[i.provider_slug] ?? { initials: '??', color: '#4b5563', category: '' };
            return (
              <div className="flex items-center gap-3 py-2 border-b border-blue-500/40 last:border-0">
                <div
                  className="w-7 h-7 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0"
                  style={{ background: meta.color === '#000000' || meta.color === '#111111' ? '#1f2937' : meta.color + '22', color: meta.color === '#000000' || meta.color === '#111111' ? '#9ca3af' : meta.color }}
                >
                  {meta.initials}
                </div>
                <span className="flex-1 text-sm text-dark-200">{i.provider_name}</span>
                <div className="flex items-center gap-3 text-xs text-dark-400">
                  {i.last_sync && <span>{new Date(i.last_sync).toLocaleDateString()}</span>}
                  <span className={cn(
                    'flex items-center gap-1 px-2 py-0.5 rounded-full font-medium',
                    i.status === 'connected' ? 'bg-emerald-500/10 text-emerald-400' :
                    i.status === 'error' ? 'bg-red-500/10 text-red-400' :
                    'bg-dark-700/50 text-dark-500'
                  )}>
                    {i.status === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                    {i.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="API Tooling">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { icon: FileText, label: 'View API Logs', desc: 'Inspect recent request/response history', action: 'Browse Logs' },
            { icon: RefreshCw, label: 'Retry Failed Requests', desc: 'Requeue errored outbound calls', action: 'Retry All' },
            { icon: Webhook, label: 'Webhook Testing', desc: 'Send a test payload to each endpoint', action: 'Run Test' },
            { icon: Activity, label: 'Rate Limit Monitor', desc: 'View current API quota consumption', action: 'View Usage' },
          ].map(({ icon: Icon, label, desc, action }) => (
            <div key={label} className="p-3.5 rounded-xl bg-[#080c12] border border-blue-500/40 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-brand-500/10 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-brand-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white">{label}</p>
                <p className="text-xs text-dark-400 mt-0.5">{desc}</p>
                <button className="mt-2 text-xs text-brand-400 hover:text-brand-300 font-medium transition-colors">
                  {action} →
                </button>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Access Tokens">
        <div className="flex items-center justify-between py-2">
          <div>
            <p className="text-sm font-medium text-white">API Access Tokens</p>
            <p className="text-xs text-dark-400 mt-0.5">Generate tokens for programmatic access to Cargolio APIs</p>
          </div>
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
            <Plus className="w-3.5 h-3.5" />
            New Token
          </button>
        </div>
      </SectionCard>
    </div>
  );

  const SECURITY_KEYS = [
    '2fa_enabled','session_timeout','ip_whitelist',
    'security_idle_timeout_minutes','security_max_session_minutes',
    'security_max_concurrent_sessions','security_require_reauth',
  ];

  const renderSecurity = () => (
    <div className="space-y-5">
      {/* ── MFA Management Card ─────────────────────────────────────────────── */}
      <MfaManagementCard
        enrolled={mfaStatus.enrolled}
        required={mfaStatus.required}
        backupCodesRemaining={mfaStatus.backupCodesRemaining}
        enrolledAt={mfaStatus.enrolledAt}
        onSetup={() => navigate('/mfa-setup', { state: { userId: user?.id } })}
        onRegenerate={async () => {
          if (!user?.id) return;
          const codes = await regenerateBackupCodes(user.id);
          if (codes) {
            setMfaStatus(s => ({ ...s, backupCodesRemaining: codes.length }));
            setRegeneratedCodes(codes);
            setRegenModalOpen(true);
          }
        }}
        onDisable={async () => {
          if (!mfaFactorId || !user?.id) return;
          const ok = await disableMfa(mfaFactorId);
          if (ok) {
            await markMfaEnabled(user.id, false);
            setMfaStatus(s => ({ ...s, enrolled: false, backupCodesRemaining: 0 }));
            setMfaFactorId('');
          }
        }}
      />

      {/* ── Company MFA Policy Card ────────────────────────────────────────── */}
      {profile?.role === 'admin' && profile?.tenant?.id && (
        <SectionCard title="Company MFA Policy" desc="Control whether two-factor authentication is required for your team">
          <div className="space-y-3">
            {([
              { value: 'optional', label: 'Optional', desc: 'Users can enable MFA voluntarily' },
              { value: 'required_admins', label: 'Required for Admins', desc: 'Admins and dispatchers must use MFA' },
              { value: 'required_all', label: 'Required for Everyone', desc: 'All company users must use MFA' },
            ] as const).map(opt => (
              <label key={opt.value} className={cn(
                'flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors',
                mfaPolicy === opt.value
                  ? 'bg-blue-500/10 border-blue-500/50'
                  : 'bg-[#080c12] border-blue-500/20 hover:border-blue-500/30',
              )}>
                <input
                  type="radio"
                  name="mfa-policy"
                  value={opt.value}
                  checked={mfaPolicy === opt.value}
                  onChange={() => setMfaPolicy(opt.value)}
                  className="mt-1 w-4 h-4 accent-blue-500"
                />
                <div>
                  <p className="text-sm font-medium text-white">{opt.label}</p>
                  <p className="text-xs text-dark-400 mt-0.5">{opt.desc}</p>
                </div>
              </label>
            ))}
            <button
              onClick={async () => {
                if (!profile?.tenant?.id) return;
                const ok = await setTenantMfaPolicy(profile.tenant.id, mfaPolicy);
                if (ok) showToast('MFA policy saved');
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors"
            >
              Save MFA Policy
            </button>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Authentication">
        <div className="space-y-0">
          <ToggleRow
            label="IP Whitelist"
            desc="Restrict admin dashboard access to known IP addresses"
            checked={bool('ip_whitelist')}
            onChange={v => set('ip_whitelist', String(v))}
          />
        </div>
        <div className="pt-4 mt-2 border-t border-blue-500/40">
          <Field label="Session Timeout (minutes)" hint="Automatically log out after this period of inactivity">
            <Input
              type="number"
              value={settings.session_timeout ?? '30'}
              onChange={e => set('session_timeout', e.target.value)}
              className="max-w-xs"
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Session Security Policy" desc="Configure how long sessions stay active and who can access sensitive actions">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Idle Timeout (minutes)" hint="Sign out users after this many minutes of inactivity">
            <Input
              type="number"
              value={settings.security_idle_timeout_minutes ?? '30'}
              onChange={e => set('security_idle_timeout_minutes', e.target.value)}
              className="max-w-xs"
            />
          </Field>
          <Field label="Maximum Session Lifetime (minutes)" hint="Force re-authentication after this total session duration">
            <Input
              type="number"
              value={settings.security_max_session_minutes ?? '1440'}
              onChange={e => set('security_max_session_minutes', e.target.value)}
              className="max-w-xs"
            />
          </Field>
          <Field label="Max Concurrent Sessions" hint="Limit how many devices can be signed in at once (0 = unlimited)">
            <Input
              type="number"
              value={settings.security_max_concurrent_sessions ?? '0'}
              onChange={e => set('security_max_concurrent_sessions', e.target.value)}
              className="max-w-xs"
            />
          </Field>
          <div className="flex items-end">
            <ToggleRow
              label="Require Re-authentication"
              desc="Ask for password before sensitive actions (email, banking, deletes)"
              checked={settings.security_require_reauth !== 'false'}
              onChange={v => set('security_require_reauth', String(v))}
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Access Control">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { icon: Users, label: 'User Roles & Permissions', desc: 'Manage who can access what', path: '/user-roles' },
            { icon: Shield, label: 'Security Center', desc: 'View active sessions and security activity', path: '/security-center' },
          ].map(({ icon: Icon, label, desc, path }) => (
            <button
              key={label}
              onClick={() => navigate(path)}
              className="text-left p-3.5 rounded-xl bg-[#080c12] border border-blue-500/40 flex items-start gap-3 hover:border-blue-500/70 transition-colors"
            >
              <div className="w-8 h-8 rounded-lg bg-dark-700 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-dark-300" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">{label}</p>
                <p className="text-xs text-dark-400 mt-0.5">{desc}</p>
                <span className="mt-2 inline-block text-xs text-brand-400 hover:text-brand-300 font-medium transition-colors">Manage →</span>
              </div>
            </button>
          ))}
        </div>
      </SectionCard>

      <div className="flex items-center gap-3">
        <button className="px-4 py-2 rounded-lg bg-dark-800 border border-blue-500/40 text-dark-200 text-sm font-medium hover:bg-dark-700 transition-colors">
          Change Password
        </button>
        <SaveBar onSave={() => saveSection(SECURITY_KEYS)} saving={saving} saved={sectionSaved} />
      </div>

      {/* ── Backup Codes Regeneration Modal ─────────────────────────────────── */}
      {regenModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setRegenModalOpen(false)}>
          <div className="bg-[#0d1117] border border-amber-500/40 rounded-2xl p-6 max-w-md w-full mx-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
                <Key className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">New Backup Codes Generated</h3>
                <p className="text-xs text-gray-500">Previous codes are now invalid. Save these new ones.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 bg-[#080c12] rounded-xl p-4 border border-gray-700/40 mb-4">
              {regeneratedCodes.map((code, i) => (
                <div key={i} className="text-center font-mono text-sm text-white tracking-wider py-1">{code}</div>
              ))}
            </div>
            <button
              onClick={() => {
                const text = `Cargolio Backup Recovery Codes\n\n${regeneratedCodes.join('\n')}\n\nGenerated: ${new Date().toLocaleString()}`;
                const blob = new Blob([text], { type: 'text/plain' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'cargolio-backup-codes.txt';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="w-full py-2.5 rounded-xl bg-dark-700 hover:bg-dark-600 text-dark-200 text-sm font-medium transition-colors flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" /> Download Codes
            </button>
            <button
              onClick={() => setRegenModalOpen(false)}
              className="w-full mt-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors"
            >
              I've Saved My Codes
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const NOTIF_KEYS = ['sms_alerts','email_notifications','push_notifications','slack_integration','slack_webhook','teams_integration','teams_webhook'];

  const renderNotifications = () => (
    <div className="space-y-5">
      <SectionCard title="Alert Channels">
        <div className="space-y-0">
          <ToggleRow
            label="SMS Alerts"
            desc="Receive critical dispatch alerts via text message"
            checked={bool('sms_alerts')}
            onChange={v => set('sms_alerts', String(v))}
          />
          <ToggleRow
            label="Email Notifications"
            desc="Daily summaries, payment alerts, and escalation emails"
            checked={bool('email_notifications')}
            onChange={v => set('email_notifications', String(v))}
          />
          <ToggleRow
            label="Push Notifications"
            desc="Browser push for real-time delivery events"
            checked={bool('push_notifications')}
            onChange={v => set('push_notifications', String(v))}
          />
        </div>
      </SectionCard>

      <SectionCard title="Team Integrations">
        <div className="space-y-4">
          <div>
            <ToggleRow
              label="Slack Integration"
              desc="Post delivery alerts and driver updates to a Slack channel"
              checked={bool('slack_integration')}
              onChange={v => set('slack_integration', String(v))}
            />
            {bool('slack_integration') && (
              <div className="mt-3 pl-0">
                <Field label="Slack Webhook URL">
                  <Input
                    type="url"
                    value={settings.slack_webhook ?? ''}
                    onChange={e => set('slack_webhook', e.target.value)}
                    placeholder="https://hooks.slack.com/services/..."
                  />
                </Field>
              </div>
            )}
          </div>
          <div>
            <ToggleRow
              label="Microsoft Teams Integration"
              desc="Send notifications to a Microsoft Teams channel"
              checked={bool('teams_integration')}
              onChange={v => set('teams_integration', String(v))}
            />
            {bool('teams_integration') && (
              <div className="mt-3">
                <Field label="Teams Webhook URL">
                  <Input
                    type="url"
                    value={settings.teams_webhook ?? ''}
                    onChange={e => set('teams_webhook', e.target.value)}
                    placeholder="https://outlook.office.com/webhook/..."
                  />
                </Field>
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Notification Events" desc="Choose which events trigger alerts">
        <div className="space-y-0">
          {[
            { label: 'New delivery received',    desc: 'When a new order enters the system' },
            { label: 'Driver goes offline',       desc: 'When an on-duty driver loses connection' },
            { label: 'Delivery failed',           desc: 'Immediate alert on any failed delivery' },
            { label: 'Payment received',          desc: 'Incoming payment confirmation' },
            { label: 'Auto Assign triggered',     desc: 'When Auto Assign dispatches an order' },
            { label: 'Third-party overflow used', desc: 'When an order escalates to a provider' },
          ].map(({ label, desc }) => (
            <label key={label} className="flex items-start gap-3 py-2.5 border-b border-blue-500/40 last:border-0 cursor-pointer">
              <input type="checkbox" defaultChecked className="mt-0.5 w-4 h-4 rounded border-dark-600 bg-dark-800 accent-brand-500" />
              <div>
                <p className="text-sm font-medium text-white">{label}</p>
                <p className="text-xs text-dark-400">{desc}</p>
              </div>
            </label>
          ))}
        </div>
      </SectionCard>

      <SaveBar onSave={() => saveSection(NOTIF_KEYS)} saving={saving} saved={sectionSaved} />
    </div>
  );

  async function restartOnboarding() {
    setTourRestarting(true);
    localStorage.removeItem('cargolio_onboarding_done');
    await supabase.from('app_settings').upsert(
      { key: 'onboarding_tour_completed', value: 'false', updated_at: new Date().toISOString() },
      { onConflict: 'tenant_id,key' },
    );
    window.dispatchEvent(new CustomEvent('cargolio:restart-onboarding'));
    setTourRestarting(false);
    navigate('/');
  }

  // ── Admin Account render ───────────────────────────────────────────────────
  async function saveCredentials() {
    setCredMsg(null);
    setCredSaving(true);

    const wantsEmailChange = newEmail && newEmail !== adminEmail;
    const wantsPasswordChange = !!newPassword;

    if (!wantsEmailChange && !wantsPasswordChange) {
      setCredMsg({ type: 'error', text: 'No changes to save.' });
      setCredSaving(false);
      return;
    }

    // If changing password, validate against policy
    if (wantsPasswordChange) {
      if (!currentPassword) {
        setCredMsg({ type: 'error', text: 'Please enter your current password to change your password.' });
        setCredSaving(false);
        return;
      }
      const validation = validatePassword(newPassword, {
        email: adminEmail,
        firstName: profile?.first_name,
        lastName: profile?.last_name,
      });
      if (!validation.valid) {
        setCredMsg({ type: 'error', text: validation.errors[0] });
        setCredSaving(false);
        return;
      }
      if (newPassword !== confirmPassword) {
        setCredMsg({ type: 'error', text: 'Passwords do not match.' });
        setCredSaving(false);
        return;
      }
    }

    // Update email via Supabase Auth — requires password re-authentication
    if (wantsEmailChange) {
      setEmailConfirmOpen(true);
      setCredSaving(false);
      return;
    }

    // Update password via edge function (requires current password verification)
    if (wantsPasswordChange) {
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/change-password`;
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json();
      if (!response.ok || result.error) {
        setCredMsg({ type: 'error', text: result.error || 'Failed to update password.' });
        setCredSaving(false);
        return;
      }
    }

    setCredSaving(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setCredMsg({ type: 'success', text: wantsPasswordChange ? 'Password updated successfully.' : 'Email updated successfully.' });
  }

  async function saveAppLinks() {
    setLinksSaving(true);
    if (appLinksId) {
      await supabase.from('app_download_links').update({ ios_url: iosUrl, android_url: androidUrl, app_name: appName, updated_at: new Date().toISOString() }).eq('id', appLinksId);
    } else {
      const { data } = await supabase.from('app_download_links').insert({ ios_url: iosUrl, android_url: androidUrl, app_name: appName }).select().maybeSingle();
      if (data) setAppLinksId(data.id);
    }
    setLinksSaving(false);
    showToast('App links saved');
  }

  const renderAccount = () => {
    const inp = 'w-full bg-dark-800 border border-blue-500/40 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-blue-500/70 transition-all';
    return (
      <div className="space-y-5">

        {/* Current credentials banner */}
        <div className="flex items-center gap-3 p-4 bg-brand-500/5 border border-brand-500/20 rounded-xl">
          <div className="w-10 h-10 rounded-xl bg-brand-500/10 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-brand-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Admin Account</p>
            <p className="text-xs text-dark-400">Logged in as <span className="text-brand-400 font-medium">{adminEmail || '—'}</span></p>
          </div>
        </div>

        {credMsg && (
          <div className={cn('p-3 rounded-xl text-sm border', credMsg.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
            : 'bg-red-500/10 border-red-500/20 text-red-400')}>
            {credMsg.text}
          </div>
        )}

        {/* Update email */}
        <SectionCard title="Update Login Email" desc="Change the email used to sign in to the admin dashboard">
          <div className="space-y-4">
            <Field label="New Email Address">
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
                <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)}
                  placeholder={adminEmail} className={cn(inp, 'pl-10')} />
              </div>
            </Field>
          </div>
        </SectionCard>

        {/* Update password */}
        <SectionCard title="Update Password" desc="Set a new password for your admin account. You must enter your current password to confirm the change.">
          <div className="space-y-4">
            <Field label="Current Password" hint="Required to change your password">
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
                <input type={showCurrentPw ? 'text' : 'password'} value={currentPassword} onChange={e => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password" className={cn(inp, 'pl-10 pr-10')} />
                <button type="button" onClick={() => setShowCurrentPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-200">
                  {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </Field>
            <Field label="New Password">
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
                <input type={showNewPw ? 'text' : 'password'} value={newPassword} onChange={e => setNewPassword(e.target.value)}
                  placeholder="Min. 12 characters with upper, lower, number, and special" className={cn(inp, 'pl-10 pr-10')} />
                <button type="button" onClick={() => setShowNewPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-200">
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </Field>
            {newPassword && (
              <PasswordStrengthMeter
                password={newPassword}
                context={{ email: adminEmail, firstName: profile?.first_name, lastName: profile?.last_name }}
              />
            )}
            <Field label="Confirm New Password">
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
                <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password" className={cn(inp, 'pl-10')} />
              </div>
            </Field>
          </div>
        </SectionCard>

        <SaveBar onSave={saveCredentials} saving={credSaving} saved={false} />

        <PasswordConfirmModal
          open={emailConfirmOpen}
          title="Confirm Email Change"
          description="Changing your email address is a sensitive action. Please confirm your password to continue."
          confirmLabel="Change Email"
          onConfirm={async () => {
            const { error: emailErr } = await supabase.auth.updateUser({ email: newEmail });
            if (emailErr) throw new Error(emailErr.message);
            setAdminEmail(newEmail);
            setCredMsg({ type: 'success', text: 'Email updated. Please verify your new email address.' });
            setEmailConfirmOpen(false);
          }}
          onCancel={() => setEmailConfirmOpen(false)}
        />

        {/* App download links */}
        <SectionCard title="Driver App Download Links" desc="Links sent to drivers upon account approval">
          <div className="space-y-4">
            <Field label="App Name">
              <div className="relative">
                <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
                <input value={appName} onChange={e => setAppName(e.target.value)}
                  placeholder="Cargolio Driver" className={cn(inp, 'pl-10')} />
              </div>
            </Field>
            <Field label="iOS App Store Link">
              <input value={iosUrl} onChange={e => setIosUrl(e.target.value)}
                placeholder="https://apps.apple.com/app/…" className={inp} />
            </Field>
            <Field label="Google Play Link">
              <input value={androidUrl} onChange={e => setAndroidUrl(e.target.value)}
                placeholder="https://play.google.com/store/apps/…" className={inp} />
            </Field>
          </div>
          <div className="mt-4">
            <button onClick={saveAppLinks} disabled={linksSaving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 disabled:opacity-60 transition-colors">
              <Save className="w-4 h-4" />
              {linksSaving ? 'Saving…' : 'Save App Links'}
            </button>
          </div>
        </SectionCard>

        <SectionCard title="Onboarding Tour" desc="Re-launch the guided setup tour that walks you through adding drivers, vendors, customers, orders, and routes.">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-brand-400" />
              </div>
              <p className="text-xs text-dark-400 leading-relaxed max-w-xs">
                The onboarding tour will automatically appear the first time a new company registers. You can restart it here at any time.
              </p>
            </div>
            <button onClick={restartOnboarding} disabled={tourRestarting}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-dark-700 hover:bg-dark-600 border border-dark-600 text-white text-sm font-medium transition-colors disabled:opacity-50 shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-brand-400" />
              {tourRestarting ? 'Restarting…' : 'Restart Onboarding'}
            </button>
          </div>
        </SectionCard>

      </div>
    );
  };

  const BRANDING_KEYS = ['brand_primary_color', 'brand_logo_url', 'brand_favicon_url', 'company_tagline', 'email_header_color', 'email_footer_text'];

  const renderBranding = () => (
    <div className="space-y-5">
      <SectionCard title="Company Identity" desc="Logo and brand assets displayed across the platform">
        <div className="space-y-4">
          <Field label="Company Logo URL" hint="Displayed in the sidebar and emails. Recommended: 200×60px PNG or SVG.">
            <div className="relative">
              <Image className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
              <Input
                type="url"
                value={settings.brand_logo_url ?? ''}
                onChange={e => set('brand_logo_url', e.target.value)}
                placeholder="https://yourcompany.com/logo.png"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Favicon URL" hint="Small icon shown in browser tabs. 32×32px ICO or PNG.">
            <Input
              type="url"
              value={settings.brand_favicon_url ?? ''}
              onChange={e => set('brand_favicon_url', e.target.value)}
              placeholder="https://yourcompany.com/favicon.ico"
            />
          </Field>
          <Field label="Company Tagline" hint="Displayed below your company name in emails and reports.">
            <Input
              value={settings.company_tagline ?? ''}
              onChange={e => set('company_tagline', e.target.value)}
              placeholder="Delivering Excellence"
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Brand Colors" desc="Colors used in emails, PDFs, and customer-facing documents">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Primary Brand Color" hint="Used for buttons and highlights in emails and PDFs.">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.brand_primary_color ?? '#0EA5E9'}
                onChange={e => set('brand_primary_color', e.target.value)}
                className="w-10 h-9 rounded-lg border border-blue-500/40 bg-transparent cursor-pointer"
              />
              <Input
                value={settings.brand_primary_color ?? '#0EA5E9'}
                onChange={e => set('brand_primary_color', e.target.value)}
                placeholder="#0EA5E9"
                className="flex-1"
              />
            </div>
          </Field>
          <Field label="Email Header Color" hint="Background color for customer email headers.">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.email_header_color ?? '#040507'}
                onChange={e => set('email_header_color', e.target.value)}
                className="w-10 h-9 rounded-lg border border-blue-500/40 bg-transparent cursor-pointer"
              />
              <Input
                value={settings.email_header_color ?? '#040507'}
                onChange={e => set('email_header_color', e.target.value)}
                placeholder="#040507"
                className="flex-1"
              />
            </div>
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Email Footer" desc="Text displayed at the bottom of all outbound emails">
        <Field label="Footer Text">
          <textarea
            value={settings.email_footer_text ?? ''}
            onChange={e => set('email_footer_text', e.target.value)}
            rows={3}
            placeholder="© 2026 Your Company. All rights reserved."
            className="w-full bg-dark-800 border border-blue-500/40 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-blue-500/70 transition-all resize-none"
          />
        </Field>
      </SectionCard>

      {/* Preview */}
      <SectionCard title="Brand Preview">
        <div className="rounded-xl overflow-hidden border border-blue-500/40">
          <div className="px-5 py-4 flex items-center gap-3" style={{ backgroundColor: settings.email_header_color ?? '#040507' }}>
            {settings.brand_logo_url ? (
              <img src={settings.brand_logo_url} alt="Logo" className="h-8 object-contain max-w-[140px]" />
            ) : (
              <div className="h-8 px-4 rounded flex items-center justify-center text-xs font-bold text-white" style={{ backgroundColor: settings.brand_primary_color ?? '#0EA5E9' }}>
                {tenantName || 'Your Company'}
              </div>
            )}
          </div>
          <div className="px-5 py-4 bg-white/[0.02]">
            <p className="text-xs text-dark-400">
              {settings.company_tagline || 'Your company tagline will appear here'}
            </p>
          </div>
          <div className="px-5 py-3 bg-dark-800/50 border-t border-blue-500/40">
            <p className="text-[11px] text-dark-500">{settings.email_footer_text || '© 2026 Your Company. All rights reserved.'}</p>
          </div>
        </div>
      </SectionCard>

      <SaveBar onSave={() => saveSection(BRANDING_KEYS)} saving={saving} saved={sectionSaved} />
    </div>
  );

  const savePrintSettings = async () => {
    setPrintSaving(true);
    const payload = {
      company_logo_url: printSettings.company_logo_url || null,
      default_label_size: printSettings.default_label_size,
      default_paper_size: printSettings.default_paper_size,
      show_barcode: printSettings.show_barcode,
      show_qr_code: printSettings.show_qr_code,
      show_weight: printSettings.show_weight,
      show_package_details: printSettings.show_package_details,
      show_special_instructions: printSettings.show_special_instructions,
      updated_at: new Date().toISOString(),
    };
    if (printSettings.id) {
      await supabase.from('print_settings').update(payload).eq('id', printSettings.id);
    } else {
      const { data } = await supabase.from('print_settings').insert(payload).select('id').single();
      if (data) setPrintSettings(prev => ({ ...prev, id: data.id }));
    }
    setPrintSaving(false);
    setPrintSaved(true);
    setTimeout(() => setPrintSaved(false), 2500);
  };

  const renderPrinting = () => (
    <div className="space-y-5">
      <SectionCard title="Label Settings" desc="Configure default label format for shipment printing">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Default Label Size" hint="4×6 is the standard thermal label format">
            <Select
              value={printSettings.default_label_size}
              onChange={e => setPrintSettings(prev => ({ ...prev, default_label_size: e.target.value }))}
            >
              <option value="4x6">4×6 Thermal Label</option>
              <option value="4x4">4×4 Square Label</option>
              <option value="3x4">3×4 Small Label</option>
            </Select>
          </Field>
          <Field label="Default Paper Size" hint="Used for Invoice, Packing Slip, and Summary documents">
            <Select
              value={printSettings.default_paper_size}
              onChange={e => setPrintSettings(prev => ({ ...prev, default_paper_size: e.target.value }))}
            >
              <option value="letter">Letter (8.5×11)</option>
              <option value="a4">A4 (210×297mm)</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Company Logo URL" hint="Logo shown on printed labels and documents">
            <Input
              type="url"
              value={printSettings.company_logo_url}
              onChange={e => setPrintSettings(prev => ({ ...prev, company_logo_url: e.target.value }))}
              placeholder="https://your-logo-url.com/logo.png"
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Label Content" desc="Control what information appears on printed shipping labels">
        <ToggleRow
          label="Show Barcode"
          desc="Print Code 128 barcode on every label"
          checked={printSettings.show_barcode}
          onChange={v => setPrintSettings(prev => ({ ...prev, show_barcode: v }))}
        />
        <ToggleRow
          label="Show QR Code"
          desc="Print QR code alongside the barcode for mobile scanning"
          checked={printSettings.show_qr_code}
          onChange={v => setPrintSettings(prev => ({ ...prev, show_qr_code: v }))}
        />
        <ToggleRow
          label="Show Weight"
          desc="Display package weight on the label"
          checked={printSettings.show_weight}
          onChange={v => setPrintSettings(prev => ({ ...prev, show_weight: v }))}
        />
        <ToggleRow
          label="Show Package Details"
          desc="Display description, quantity, and dimensions on the label"
          checked={printSettings.show_package_details}
          onChange={v => setPrintSettings(prev => ({ ...prev, show_package_details: v }))}
        />
        <ToggleRow
          label="Show Special Instructions"
          desc="Display special handling instructions on the label"
          checked={printSettings.show_special_instructions}
          onChange={v => setPrintSettings(prev => ({ ...prev, show_special_instructions: v }))}
        />
      </SectionCard>

      <SaveBar onSave={savePrintSettings} saving={printSaving} saved={printSaved} />
    </div>
  );

  // ── Sync regional state from context ──────────────────────────────────────────
  useEffect(() => {
    setRegional(regionalSettings);
  }, [regionalSettings]);

  // ── Regional Settings section ──────────────────────────────────────────────────
  function renderRegional() {
    if (!regional) {
      return (
        <div className="flex items-center justify-center py-12">
          <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    const update = <K extends keyof RegionalDefaults>(key: K, value: RegionalDefaults[K]) => {
      setRegional(prev => prev ? { ...prev, [key]: value } : prev);
      setRegionalSaved(false);
    };

    const applyCountryDefaults = (countryCode: string) => {
      const defaults = getCountryDefaults(countryCode);
      setRegional(prev => prev ? { ...prev, ...defaults } : prev);
      setRegionalSaved(false);
    };

    const applyPreset = (presetId: string) => {
      const preset = REGIONAL_PRESETS.find(p => p.id === presetId);
      if (!preset) return;
      setRegional(prev => prev ? { ...prev, ...preset.settings } : prev);
      setRegionalSaved(false);
    };

    const handleSaveRegional = async () => {
      if (!regional) return;
      setRegionalSaving(true);
      const ok = await saveRegionalSettings(regional);
      setRegionalSaving(false);
      if (ok) {
        setRegionalSaved(true);
        showToast('Regional settings saved');
        await refreshRegional();
        setTimeout(() => setRegionalSaved(false), 2500);
      } else {
        showToast('Failed to save regional settings');
      }
    };

    const filteredCountries = countrySearch
      ? COUNTRIES.filter(c =>
          c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
          c.code.toLowerCase().includes(countrySearch.toLowerCase()))
      : COUNTRIES;

    const filteredCurrencies = currencySearch
      ? CURRENCIES.filter(c =>
          c.code.toLowerCase().includes(currencySearch.toLowerCase()) ||
          c.name.toLowerCase().includes(currencySearch.toLowerCase()))
      : CURRENCIES;

    const countryTimezones = TIMEZONES;

    // Sort: country's default timezone first
    const sortedTimezones = [...countryTimezones].sort((a, b) => {
      const country = getCountry(regional.country);
      if (country) {
        if (a.value === country.defaultTimezone) return -1;
        if (b.value === country.defaultTimezone) return 1;
      }
      return 0;
    });

    return (
      <div className="space-y-5">
        {/* Presets */}
        <SectionCard title="Regional Presets" desc="Quick-start with recommended settings for common regions">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {REGIONAL_PRESETS.map(preset => (
              <button
                key={preset.id}
                onClick={() => applyPreset(preset.id)}
                className="p-3 rounded-xl bg-[#080c12] border border-blue-500/20 hover:border-brand-500/50 hover:bg-brand-500/5 transition-all text-left group"
              >
                <p className="text-sm font-semibold text-white group-hover:text-brand-400 transition-colors">{preset.label}</p>
                <p className="text-xs text-dark-400 mt-1 leading-relaxed">{preset.description}</p>
              </button>
            ))}
          </div>
        </SectionCard>

        {/* Company Region */}
        <SectionCard title="Company Region" desc="Set your country, timezone, language, and locale">
          <div className="space-y-4">
            {/* Country */}
            <Field label="Country">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none" />
                <select
                  value={regional.country}
                  onChange={e => applyCountryDefaults(e.target.value)}
                  className="w-full appearance-none bg-[#080c12] border border-blue-500/30 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white outline-none focus:border-brand-500/60 transition-colors"
                >
                  {filteredCountries.map(c => (
                    <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={countrySearch}
                onChange={e => setCountrySearch(e.target.value)}
                placeholder="Search countries…"
                className="w-full mt-2 bg-[#080c12] border border-blue-500/20 rounded-lg px-3 py-1.5 text-xs text-dark-300 outline-none focus:border-brand-500/40 transition-colors"
              />
            </Field>

            {/* Time Zone */}
            <Field label="Time Zone">
              <Select value={regional.timezone} onChange={e => update('timezone', e.target.value)}>
                {sortedTimezones.map(tz => (
                  <option key={tz.value} value={tz.value}>
                    {tz.group} — {tz.label} ({tz.value})
                  </option>
                ))}
              </Select>
              <p className="text-xs text-dark-400 mt-1">
                Recommended: {getCountry(regional.country)?.defaultTimezone ?? '—'}
              </p>
            </Field>

            {/* Language + Locale */}
            <div className="grid grid-cols-2 gap-4">
              <Field label="Language">
                <Select value={regional.language} onChange={e => update('language', e.target.value)}>
                  {LANGUAGES.map(lang => (
                    <option key={lang.code} value={lang.code}>{lang.label} ({lang.nativeLabel})</option>
                  ))}
                </Select>
              </Field>
              <Field label="Locale">
                <Select value={regional.locale} onChange={e => update('locale', e.target.value)}>
                  {LOCALES.filter(l => l.code.startsWith(regional.language + '-')).map(loc => (
                    <option key={loc.code} value={loc.code}>{loc.label}</option>
                  ))}
                  {!LOCALES.some(l => l.code === regional.locale && l.code.startsWith(regional.language + '-')) && (
                    <option value={regional.locale}>{regional.locale}</option>
                  )}
                </Select>
              </Field>
            </div>
          </div>
        </SectionCard>

        {/* Currency */}
        <SectionCard title="Currency" desc="Used for all monetary values across the application">
          <Field label="Currency">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none" />
              <select
                value={regional.currency}
                onChange={e => update('currency', e.target.value)}
                className="w-full appearance-none bg-[#080c12] border border-blue-500/30 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white outline-none focus:border-brand-500/60 transition-colors"
              >
                {filteredCurrencies.map(c => (
                  <option key={c.code} value={c.code}>{c.code} — {c.name} ({c.symbol})</option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={currencySearch}
              onChange={e => setCurrencySearch(e.target.value)}
              placeholder="Search currencies…"
              className="w-full mt-2 bg-[#080c12] border border-blue-500/20 rounded-lg px-3 py-1.5 text-xs text-dark-300 outline-none focus:border-brand-500/40 transition-colors"
            />
          </Field>
          <div className="mt-3 p-3 rounded-lg bg-[#080c12] border border-blue-500/10">
            <p className="text-xs text-dark-400">Preview</p>
            <p className="text-lg font-semibold text-white mt-1">
              {new Intl.NumberFormat(regional.locale, {
                style: 'currency',
                currency: regional.currency,
                minimumFractionDigits: regional.currencyDecimals,
                maximumFractionDigits: regional.currencyDecimals,
              }).format(1234.56)}
            </p>
          </div>
        </SectionCard>

        {/* Units */}
        <SectionCard title="Measurement Units" desc="Distance, weight, and temperature units used across the app">
          <div className="space-y-4">
            <Field label="Distance Units">
              <div className="flex gap-2">
                {(['miles', 'km'] as const).map(u => (
                  <button
                    key={u}
                    onClick={() => update('distanceUnit', u)}
                    className={cn(
                      'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      regional.distanceUnit === u
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                        : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                    )}
                  >
                    {u === 'miles' ? 'Miles' : 'Kilometers'}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Weight Units">
              <div className="flex gap-2">
                {(['lb', 'kg'] as const).map(u => (
                  <button
                    key={u}
                    onClick={() => update('weightUnit', u)}
                    className={cn(
                      'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      regional.weightUnit === u
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                        : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                    )}
                  >
                    {u === 'lb' ? 'Pounds' : 'Kilograms'}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Temperature Units">
              <div className="flex gap-2">
                {(['F', 'C'] as const).map(u => (
                  <button
                    key={u}
                    onClick={() => update('tempUnit', u)}
                    className={cn(
                      'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      regional.tempUnit === u
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                        : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                    )}
                  >
                    {u === 'F' ? 'Fahrenheit' : 'Celsius'}
                  </button>
                ))}
              </div>
              <p className="text-xs text-dark-400 mt-1">Used for refrigerated delivery tracking</p>
            </Field>
          </div>
        </SectionCard>

        {/* Date & Time Format */}
        <SectionCard title="Date & Time Format" desc="How dates and times appear throughout the application">
          <div className="space-y-4">
            <Field label="Date Format">
              <div className="flex gap-2">
                {(['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => update('dateFormat', f)}
                    className={cn(
                      'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      regional.dateFormat === f
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                        : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Time Format">
              <div className="flex gap-2">
                {(['12h', '24h'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => update('timeFormat', f)}
                    className={cn(
                      'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      regional.timeFormat === f
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                        : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                    )}
                  >
                    {f === '12h' ? '12 Hour' : '24 Hour'}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="First Day of Week">
              <div className="flex gap-2">
                {(['sunday', 'monday'] as const).map(d => (
                  <button
                    key={d}
                    onClick={() => update('firstDayOfWeek', d)}
                    className={cn(
                      'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      regional.firstDayOfWeek === d
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                        : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                    )}
                  >
                    {d === 'sunday' ? 'Sunday' : 'Monday'}
                  </button>
                ))}
              </div>
            </Field>
          </div>
        </SectionCard>

        {/* Number Formatting */}
        <SectionCard title="Number Formatting" desc="Numbers are automatically formatted according to your locale">
          <div className="p-3 rounded-lg bg-[#080c12] border border-blue-500/10">
            <p className="text-xs text-dark-400">Preview (1,234.56 in your locale)</p>
            <p className="text-lg font-semibold text-white mt-1">
              {new Intl.NumberFormat(regional.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1234.56)}
            </p>
          </div>
        </SectionCard>

        {/* Paper Size */}
        <SectionCard title="Paper Size" desc="Used for invoices, reports, PDFs, and printing">
          <Field label="Paper Size">
            <div className="flex gap-2">
              {(['letter', 'legal', 'a4'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => update('paperSize', s)}
                  className={cn(
                    'flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    regional.paperSize === s
                      ? 'bg-brand-500/10 text-brand-400 border border-brand-500/50'
                      : 'bg-[#080c12] text-dark-300 border border-blue-500/20 hover:border-blue-500/30'
                  )}
                >
                  {s === 'letter' ? 'Letter' : s === 'legal' ? 'Legal' : 'A4'}
                </button>
              ))}
            </div>
          </Field>
        </SectionCard>

        {/* Measurement Precision */}
        <SectionCard title="Measurement Precision" desc="Control decimal places for formatted values">
          <div className="space-y-4">
            <Field label={`Currency Decimals (${regional.currencyDecimals})`}>
              <input
                type="range" min={0} max={4} step={1}
                value={regional.currencyDecimals}
                onChange={e => update('currencyDecimals', parseInt(e.target.value, 10))}
                className="w-full accent-brand-500"
              />
            </Field>
            <Field label={`Distance Decimals (${regional.distanceDecimals})`}>
              <input
                type="range" min={0} max={3} step={1}
                value={regional.distanceDecimals}
                onChange={e => update('distanceDecimals', parseInt(e.target.value, 10))}
                className="w-full accent-brand-500"
              />
            </Field>
            <Field label={`Weight Decimals (${regional.weightDecimals})`}>
              <input
                type="range" min={0} max={3} step={1}
                value={regional.weightDecimals}
                onChange={e => update('weightDecimals', parseInt(e.target.value, 10))}
                className="w-full accent-brand-500"
              />
            </Field>
          </div>
        </SectionCard>

        {/* Localization Ready note */}
        <SectionCard title="Localization" desc="Language preference is stored for future translation support">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-[#080c12] border border-blue-500/10">
            <Globe className="w-5 h-5 text-brand-400 shrink-0" />
            <div>
              <p className="text-sm text-white">Selected Language: {LANGUAGES.find(l => l.code === regional.language)?.label ?? regional.language}</p>
              <p className="text-xs text-dark-400 mt-0.5">Translation support will be added in a future update. Your language preference is saved.</p>
            </div>
          </div>
        </SectionCard>

        {/* Hub Time Zones (future) */}
        <SectionCard title="Hub Time Zones" desc="Architecture is prepared for per-hub timezone overrides">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-[#080c12] border border-blue-500/10">
            <Globe className="w-5 h-5 text-dark-400 shrink-0" />
            <div>
              <p className="text-sm text-dark-300">Coming Soon</p>
              <p className="text-xs text-dark-400 mt-0.5">Individual hubs will be able to override the company timezone for local scheduling.</p>
            </div>
          </div>
        </SectionCard>

        <SaveBar onSave={handleSaveRegional} saving={regionalSaving} saved={regionalSaved} />
      </div>
    );
  }

  const sectionContent: Record<Section, React.ReactNode> = {
    general:       renderGeneral(),
    dispatch:      renderDispatch(),
    branding:      renderBranding(),
    routing:       renderRouting(),
    'api-mgmt':    renderApiManagement(),
    security:      renderSecurity(),
    notifications: renderNotifications(),
    account:       renderAccount(),
    printing:      renderPrinting(),
    regional:      renderRegional(),
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Company Settings</h1>
          <p className="text-dark-400 text-sm mt-0.5">Configure how your {tenantName ? `${tenantName} ` : ''}business operates</p>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Side nav */}
          <div className="lg:w-52 shrink-0 w-full">
            <nav className="bg-[#0d1117] border border-blue-500/40 rounded-xl p-2 space-y-0.5">
              {nav.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => { setActiveSection(id); setSectionSaved(false); }}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left',
                    activeSection === id
                      ? 'bg-brand-500/10 text-brand-400'
                      : 'text-dark-300 hover:bg-[#141c28] hover:text-white'
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                  {id === 'dispatch' && bool('auto_assign') && (
                    <span className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_#34d399]" />
                  )}
                </button>
              ))}
            </nav>
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            {sectionContent[activeSection]}
          </div>
        </div>
      </div>

      <Toast message={toast.message} show={toast.show} />

    </>
  );
}
