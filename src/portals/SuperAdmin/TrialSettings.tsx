import { useEffect, useState } from 'react';
import { Save, RefreshCw, CircleCheck as CheckCircle, CircleAlert as AlertCircle, Clock, Infinity as InfinityIcon, FileSliders as Sliders, ChevronDown } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface TrialConfig {
  trial_enabled: boolean;
  trial_duration_days: number;
  trial_allow_custom_lengths: boolean;
  trial_allow_lifetime: boolean;
  trial_default_plan_after_expiry: string;
}

interface Plan { id: string; name: string; price_monthly: number }

const DEFAULTS: TrialConfig = {
  trial_enabled: true,
  trial_duration_days: 30,
  trial_allow_custom_lengths: true,
  trial_allow_lifetime: true,
  trial_default_plan_after_expiry: '',
};

function Toggle({
  value, onChange, disabled,
}: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      disabled={disabled}
      className={cn(
        'relative w-11 h-6 rounded-full transition-colors duration-200 outline-none',
        value ? 'bg-blue-600' : 'bg-white/10',
        disabled && 'opacity-40 cursor-not-allowed'
      )}
    >
      <span className={cn(
        'absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200',
        value && 'translate-x-5'
      )} />
    </button>
  );
}

function SettingRow({
  label, description, children,
}: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 border-b border-white/5 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        {description && <p className="text-xs text-white/40 mt-0.5 leading-relaxed">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function TrialSettings() {
  const [config, setConfig] = useState<TrialConfig>({ ...DEFAULTS });
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Stats
  const [stats, setStats] = useState({ total: 0, onTrial: 0, expired: 0, lifetime: 0, paid: 0 });

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [{ data: settings }, { data: planData }, { data: tenantData }] = await Promise.all([
      supabase.from('platform_settings').select('key, value'),
      supabase.from('subscription_plans').select('id, name, price_monthly').eq('is_active', true).order('position'),
      supabase.from('tenants').select('subscription_status, trial_lifetime_access'),
    ]);

    const map: Record<string, string> = {};
    (settings ?? []).forEach(r => { map[r.key] = r.value; });

    setConfig({
      trial_enabled:                  (map.trial_enabled ?? 'true') === 'true',
      trial_duration_days:            parseInt(map.trial_duration_days ?? '30') || 30,
      trial_allow_custom_lengths:     (map.trial_allow_custom_lengths ?? 'true') === 'true',
      trial_allow_lifetime:           (map.trial_allow_lifetime ?? 'true') === 'true',
      trial_default_plan_after_expiry: map.trial_default_plan_after_expiry ?? '',
    });

    setPlans((planData ?? []) as Plan[]);

    const ts = (tenantData ?? []) as { subscription_status: string; trial_lifetime_access: boolean }[];
    setStats({
      total:    ts.length,
      onTrial:  ts.filter(t => t.subscription_status === 'trial' && !t.trial_lifetime_access).length,
      expired:  ts.filter(t => t.subscription_status === 'expired').length,
      lifetime: ts.filter(t => t.trial_lifetime_access).length,
      paid:     ts.filter(t => t.subscription_status === 'active').length,
    });

    setLoading(false);
  }

  async function save() {
    setSaving(true);
    setToast(null);

    const entries: { key: string; value: string }[] = [
      { key: 'trial_enabled',                  value: String(config.trial_enabled) },
      { key: 'trial_duration_days',            value: String(config.trial_duration_days) },
      { key: 'trial_allow_custom_lengths',     value: String(config.trial_allow_custom_lengths) },
      { key: 'trial_allow_lifetime',           value: String(config.trial_allow_lifetime) },
      { key: 'trial_default_plan_after_expiry', value: config.trial_default_plan_after_expiry },
    ];

    const errors: string[] = [];
    for (const entry of entries) {
      const { error } = await supabase
        .from('platform_settings')
        .upsert({ key: entry.key, value: entry.value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) errors.push(error.message);
    }

    setSaving(false);
    if (errors.length > 0) {
      setToast({ type: 'error', msg: errors[0] });
    } else {
      setToast({ type: 'success', msg: 'Trial settings saved. New companies will use these settings.' });
      setTimeout(() => setToast(null), 4000);
    }
  }

  function set<K extends keyof TrialConfig>(k: K, v: TrialConfig[K]) {
    setConfig(c => ({ ...c, [k]: v }));
  }

  const inp = 'bg-[#161616] border border-[#2a2a2a] rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-blue-500/40 transition-all';

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-white/30 gap-2">
        <span className="w-5 h-5 border-2 border-white/20 border-t-white/50 rounded-full animate-spin" />
        Loading trial settings…
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Trial Settings</h1>
          <p className="text-white/40 text-sm mt-1">
            Configure the free trial experience for all new companies. Changes apply to new sign-ups only.
          </p>
        </div>
        <button
          onClick={load}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors"
          title="Refresh"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Toast */}
      {toast && (
        <div className={cn(
          'flex items-center gap-3 px-4 py-3 rounded-xl text-sm border',
          toast.type === 'success'
            ? 'bg-emerald-950/60 border-emerald-700/40 text-emerald-300'
            : 'bg-red-950/60 border-red-700/40 text-red-300'
        )}>
          {toast.type === 'success'
            ? <CheckCircle className="w-4 h-4 shrink-0" />
            : <AlertCircle className="w-4 h-4 shrink-0" />}
          {toast.msg}
        </div>
      )}

      {/* Stats overview */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Companies', value: stats.total,    color: 'text-white' },
          { label: 'On Trial',        value: stats.onTrial,  color: 'text-blue-400' },
          { label: 'Trial Expired',   value: stats.expired,  color: 'text-red-400' },
          { label: 'Lifetime Access', value: stats.lifetime, color: 'text-amber-400' },
          { label: 'Paid',            value: stats.paid,     color: 'text-emerald-400' },
        ].map(s => (
          <div key={s.label} className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-3 text-center">
            <p className={cn('text-2xl font-bold', s.color)}>{s.value}</p>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Settings card */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">

        {/* Section: Free Trial */}
        <div className="px-6 py-4 border-b border-[#2a2a2a] bg-[#161616]">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-400" />
            <p className="text-xs font-bold text-white/60 uppercase tracking-wider">Free Trial Configuration</p>
          </div>
        </div>
        <div className="px-6">
          <SettingRow
            label="Enable Free Trial"
            description="When enabled, new companies automatically receive a trial period. When disabled, new companies have no expiry date on their trial access."
          >
            <Toggle value={config.trial_enabled} onChange={v => set('trial_enabled', v)} />
          </SettingRow>

          <SettingRow
            label="Default Trial Length"
            description="Number of days new companies receive. This applies to every new company created from this point forward."
          >
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={365}
                value={config.trial_duration_days}
                onChange={e => set('trial_duration_days', Math.max(1, parseInt(e.target.value) || 1))}
                disabled={!config.trial_enabled}
                className={cn(inp, 'w-24 text-center', !config.trial_enabled && 'opacity-40 cursor-not-allowed')}
              />
              <span className="text-sm text-white/40">days</span>
            </div>
          </SettingRow>

          <SettingRow
            label="Allow Custom Trial Lengths"
            description="Allow Super Admin to set individual trial lengths per company that differ from the default."
          >
            <Toggle value={config.trial_allow_custom_lengths} onChange={v => set('trial_allow_custom_lengths', v)} />
          </SettingRow>

          <SettingRow
            label="Allow Lifetime Access"
            description="Allow Super Admin to grant a company permanent access with no trial expiry."
          >
            <Toggle value={config.trial_allow_lifetime} onChange={v => set('trial_allow_lifetime', v)} />
          </SettingRow>
        </div>

        {/* Section: After Expiry */}
        <div className="px-6 py-4 border-t border-b border-[#2a2a2a] bg-[#161616]">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-400" />
            <p className="text-xs font-bold text-white/60 uppercase tracking-wider">After Trial Expires</p>
          </div>
        </div>
        <div className="px-6">
          <SettingRow
            label="Default Plan After Expiry"
            description="Optionally auto-assign a plan when a company's trial expires. Leave blank to show the upgrade screen without auto-assigning."
          >
            <div className="relative">
              <select
                value={config.trial_default_plan_after_expiry}
                onChange={e => set('trial_default_plan_after_expiry', e.target.value)}
                className={cn(inp, 'pr-8 appearance-none min-w-[180px]')}
              >
                <option value="">— None (show upgrade screen) —</option>
                {plans.map(p => (
                  <option key={p.id} value={p.id}>{p.name} (${p.price_monthly}/mo)</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30 pointer-events-none" />
            </div>
          </SettingRow>
        </div>

        {/* Preview banner */}
        {config.trial_enabled && (
          <div className="mx-6 mb-5 mt-1 rounded-xl bg-blue-500/5 border border-blue-500/15 px-4 py-3">
            <p className="text-xs text-blue-300 font-semibold mb-1">Current Effect on New Sign-ups</p>
            <p className="text-xs text-white/50">
              New companies will receive a <span className="text-white font-medium">{config.trial_duration_days}-day free trial</span> starting from the date they register.
              Their trial expires on day {config.trial_duration_days} and the upgrade screen is shown.
            </p>
          </div>
        )}
        {!config.trial_enabled && (
          <div className="mx-6 mb-5 mt-1 rounded-xl bg-white/3 border border-white/8 px-4 py-3">
            <p className="text-xs text-white/40 font-semibold mb-1">Current Effect on New Sign-ups</p>
            <p className="text-xs text-white/30">
              New companies will have trial access with <span className="text-white/60 font-medium">no expiration date</span>. They can use the platform indefinitely until a Super Admin assigns a plan or ends their trial manually.
            </p>
          </div>
        )}
      </div>

      {/* Lifetime note */}
      <div className="bg-[#161616] border border-amber-500/20 rounded-xl px-5 py-4 flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 mt-0.5">
          <InfinityIcon className="w-4 h-4 text-amber-400" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white mb-0.5">About Lifetime Access</p>
          <p className="text-xs text-white/40 leading-relaxed">
            Lifetime access can be granted to individual companies from their profile in Company Management.
            Companies with lifetime access are never shown trial banners, expiry warnings, or the upgrade screen, regardless of trial dates.
            This setting controls whether the option appears in company management.
          </p>
        </div>
      </div>

      {/* Save */}
      <div className="flex justify-end">
        <button
          onClick={save}
          disabled={saving}
          className={cn(
            'flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors',
            saving && 'opacity-60 cursor-not-allowed'
          )}
        >
          {saving
            ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
            : <><Save className="w-4 h-4" /> Save Trial Settings</>}
        </button>
      </div>
    </div>
  );
}
