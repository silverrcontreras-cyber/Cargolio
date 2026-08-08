import { useEffect, useState } from 'react';
import { Save, Check, Settings as SettingsIcon, Building2, ShieldAlert, Trash2, Clock, Timer, Shield } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { logSuperAdminAction } from '../../lib/superAdminAudit';
import { cn } from '../../lib/utils';

interface Settings {
  allow_permanent_deletion: boolean;
  require_name_confirmation: boolean;
  auto_archive_suspended_days: string;
  auto_purge_deleted_days: string;
  global_idle_timeout_minutes: string;
  global_max_session_minutes: string;
  mfa_default_policy: string;
  mfa_required_platform_admins: boolean;
}

const DEFAULTS: Settings = {
  allow_permanent_deletion: true,
  require_name_confirmation: true,
  auto_archive_suspended_days: '30',
  auto_purge_deleted_days: '90',
  global_idle_timeout_minutes: '30',
  global_max_session_minutes: '1440',
  mfa_default_policy: 'optional',
  mfa_required_platform_admins: true,
};

const KEYS: Record<keyof Settings, string> = {
  allow_permanent_deletion: 'tenant_mgmt_allow_permanent_deletion',
  require_name_confirmation: 'tenant_mgmt_require_name_confirmation',
  auto_archive_suspended_days: 'tenant_mgmt_auto_archive_suspended_days',
  auto_purge_deleted_days: 'tenant_mgmt_auto_purge_deleted_days',
  global_idle_timeout_minutes: 'global_session_idle_timeout_minutes',
  global_max_session_minutes: 'global_session_max_lifetime_minutes',
  mfa_default_policy: 'mfa_default_policy',
  mfa_required_platform_admins: 'mfa_required_platform_admins',
};

export default function SuperAdminPlatformSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('platform_settings').select('key, value').in('key', Object.values(KEYS));
      const map: Record<string, string> = {};
      (data ?? []).forEach(r => { map[r.key] = r.value; });
      setSettings({
        allow_permanent_deletion: map[KEYS.allow_permanent_deletion] !== 'false',
        require_name_confirmation: map[KEYS.require_name_confirmation] !== 'false',
        auto_archive_suspended_days: map[KEYS.auto_archive_suspended_days] ?? '30',
        auto_purge_deleted_days: map[KEYS.auto_purge_deleted_days] ?? '90',
        global_idle_timeout_minutes: map[KEYS.global_idle_timeout_minutes] ?? '30',
        global_max_session_minutes: map[KEYS.global_max_session_minutes] ?? '1440',
        mfa_default_policy: map[KEYS.mfa_default_policy] ?? 'optional',
        mfa_required_platform_admins: map[KEYS.mfa_required_platform_admins] !== 'false',
      });
      setLoading(false);
    }
    load();
  }, []);

  async function handleSave() {
    setSaving(true);
    const updates = Object.entries(KEYS).map(([k, key]) => ({
      key,
      value: k === 'allow_permanent_deletion' || k === 'require_name_confirmation' || k === 'mfa_required_platform_admins'
        ? String(settings[k as keyof Settings])
        : settings[k as keyof Settings],
    }));

    for (const u of updates) {
      await supabase.from('platform_settings').upsert(u, { onConflict: 'key' });
    }

    await logSuperAdminAction({
      action: 'platform_settings_changed',
      targetType: 'platform',
      targetName: 'Tenant Management Settings',
      details: { ...settings },
    });

    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Platform Settings</h1>
        <p className="text-sm text-white/40 mt-1">Configure platform-wide tenant management policies.</p>
      </div>

      {/* Tenant Management */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center">
            <Building2 className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Tenant Management</h2>
            <p className="text-xs text-white/40">Control how company lifecycle actions are handled platform-wide.</p>
          </div>
        </div>

        <div className="space-y-4">
          <ToggleRow
            icon={Trash2}
            iconColor="text-red-400"
            label="Allow Permanent Company Deletion"
            description="Allow Super Admins to permanently delete companies and all associated data."
            checked={settings.allow_permanent_deletion}
            onChange={v => setSettings({ ...settings, allow_permanent_deletion: v })}
          />

          <ToggleRow
            icon={ShieldAlert}
            iconColor="text-amber-400"
            label="Require Company Name Confirmation"
            description="Require typing the company name exactly before permanent deletion proceeds."
            checked={settings.require_name_confirmation}
            onChange={v => setSettings({ ...settings, require_name_confirmation: v })}
          />

          <NumberRow
            icon={SettingsIcon}
            iconColor="text-blue-400"
            label="Auto-Archive Suspended Companies After"
            description="Automatically archive companies that have been suspended for this many days."
            suffix="days"
            value={settings.auto_archive_suspended_days}
            onChange={v => setSettings({ ...settings, auto_archive_suspended_days: v })}
          />

          <NumberRow
            icon={Trash2}
            iconColor="text-red-400"
            label="Auto-Permanently Delete After"
            description="Automatically permanently delete companies that have been soft-deleted for this many days. Set to 0 to disable."
            suffix="days"
            value={settings.auto_purge_deleted_days}
            onChange={v => setSettings({ ...settings, auto_purge_deleted_days: v })}
          />
        </div>
      </div>

      {/* Global Session Policy */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
            <Clock className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Global Session Policy</h2>
            <p className="text-xs text-white/40">Platform-wide defaults for session expiration. Individual companies can override these.</p>
          </div>
        </div>

        <div className="space-y-4">
          <NumberRow
            icon={Timer}
            iconColor="text-amber-400"
            label="Default Idle Timeout"
            description="Sign out users after this many minutes of inactivity. Companies can set their own value."
            suffix="minutes"
            value={settings.global_idle_timeout_minutes}
            onChange={v => setSettings({ ...settings, global_idle_timeout_minutes: v })}
          />

          <NumberRow
            icon={Clock}
            iconColor="text-blue-400"
            label="Default Maximum Session Lifetime"
            description="Force re-authentication after this total session duration in minutes. Companies can set their own value."
            suffix="minutes"
            value={settings.global_max_session_minutes}
            onChange={v => setSettings({ ...settings, global_max_session_minutes: v })}
          />
        </div>
      </div>

      {/* Global MFA Policy */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center">
            <Shield className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Global MFA Policy</h2>
            <p className="text-xs text-white/40">Platform-wide defaults for multi-factor authentication. Companies can set stricter policies but not weaker ones.</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-sm text-white/80 font-medium mb-2">Default MFA Policy</p>
            <p className="text-xs text-white/40 mb-3">Applied to companies that haven't set their own MFA policy.</p>
            <div className="space-y-2">
              {([
                { value: 'optional', label: 'Optional', desc: 'Users can enable MFA voluntarily' },
                { value: 'required_admins', label: 'Required for Admins', desc: 'Admins and dispatchers must use MFA' },
                { value: 'required_all', label: 'Required for Everyone', desc: 'All users must use MFA' },
              ] as const).map(opt => (
                <label key={opt.value} className={cn(
                  'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
                  settings.mfa_default_policy === opt.value
                    ? 'bg-emerald-500/10 border-emerald-500/40'
                    : 'bg-[#0d1117] border-[#2a2a2a] hover:border-white/20',
                )}>
                  <input type="radio" name="mfa-default-policy" value={opt.value}
                    checked={settings.mfa_default_policy === opt.value}
                    onChange={() => setSettings({ ...settings, mfa_default_policy: opt.value })}
                    className="mt-1 w-4 h-4 accent-emerald-500" />
                  <div>
                    <p className="text-sm text-white/80 font-medium">{opt.label}</p>
                    <p className="text-xs text-white/40 mt-0.5">{opt.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <ToggleRow
            icon={ShieldAlert}
            iconColor="text-amber-400"
            label="Mandatory MFA for Platform Admins"
            description="Require all Super Admins to use MFA. This cannot be overridden."
            checked={settings.mfa_required_platform_admins}
            onChange={v => setSettings({ ...settings, mfa_required_platform_admins: v })}
          />
        </div>
      </div>

      <div className="flex justify-end gap-3">
        <button onClick={handleSave} disabled={saving}
          className={cn('flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all',
            saved ? 'bg-emerald-500/20 text-emerald-400' : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30',
            saving && 'opacity-50')}>
          {saved ? <><Check className="w-4 h-4" /> Saved</> : <><Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}</>}
        </button>
      </div>
    </div>
  );
}

function ToggleRow({ icon: Icon, iconColor, label, description, checked, onChange }: {
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className={cn('w-4 h-4', iconColor)} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/80 font-medium">{label}</p>
        <p className="text-xs text-white/40 mt-0.5 leading-relaxed">{description}</p>
      </div>
      <button
        onClick={() => onChange(!checked)}
        className={cn('relative w-10 h-5.5 rounded-full transition-colors shrink-0 mt-1', checked ? 'bg-blue-500' : 'bg-white/10')}
        style={{ height: '22px' }}
      >
        <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform', checked ? 'translate-x-5' : 'translate-x-0.5')} />
      </button>
    </label>
  );
}

function NumberRow({ icon: Icon, iconColor, label, description, suffix, value, onChange }: {
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  label: string;
  description: string;
  suffix: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className={cn('w-4 h-4', iconColor)} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/80 font-medium">{label}</p>
        <p className="text-xs text-white/40 mt-0.5 leading-relaxed">{description}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0 mt-0.5">
        <input type="number" min={0} value={value} onChange={e => onChange(e.target.value)}
          className="w-20 px-2.5 py-1.5 bg-[#161b22] border border-[#2a2a2a] rounded-lg text-sm text-white text-right focus:outline-none focus:border-blue-500/50" />
        <span className="text-xs text-white/30">{suffix}</span>
      </div>
    </div>
  );
}
