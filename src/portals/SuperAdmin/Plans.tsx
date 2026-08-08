import { useEffect, useState } from 'react';
import {
  Plus, Save, Trash2, X, CircleAlert as AlertCircle,
  CircleCheck as CheckCircle2, ToggleLeft, ToggleRight, GripVertical,
} from 'lucide-react';
import { cn, fmtLimit } from '../../lib/utils';
import { supabase } from '../../lib/supabase';

interface Plan {
  id: string;
  name: string;
  description: string | null;
  price_monthly: number;
  max_drivers: number | null;
  max_admins: number | null;
  is_active: boolean;
  position: number;
  stripe_price_id: string | null;
}

interface TrialSettings {
  trial_enabled: string;
  trial_duration_days: string;
}

const EMPTY_PLAN: Omit<Plan, 'id'> = {
  name: '', description: '', price_monthly: 0,
  max_drivers: 10, max_admins: 1, is_active: true,
  position: 99, stripe_price_id: null,
};

function PlanRow({
  plan,
  onSave,
  onDelete,
  onToggle,
}: {
  plan: Plan;
  onSave: (p: Plan) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onToggle: (id: string, v: boolean) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(plan);
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  function setF<K extends keyof Plan>(k: K, v: Plan[K]) { setForm(f => ({ ...f, [k]: v })); }

  async function handleSave() {
    setSaving(true);
    await onSave(form);
    setSaving(false);
    setEditing(false);
  }

  const inp = 'w-full bg-[#161616] border border-[#2a2a2a] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand-500/40 transition-all';

  return (
    <div className={cn('bg-[#161616] border rounded-xl overflow-hidden transition-all', plan.is_active ? 'border-[#2a2a2a]' : 'border-[#2a2a2a] opacity-50')}>
      {/* Summary row */}
      <div className="flex items-center gap-3 px-4 py-3">
        <GripVertical className="w-4 h-4 text-white/20 shrink-0" />
        <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          <div>
            <p className="font-semibold text-white truncate">{plan.name}</p>
            {plan.description && <p className="text-xs text-white/30 truncate">{plan.description}</p>}
          </div>
          <div>
            <p className="font-bold text-white">${plan.price_monthly}<span className="text-white/30 font-normal text-xs">/mo</span></p>
          </div>
          <div className="text-white/50 text-xs space-y-0.5">
            <p>{fmtLimit(plan.max_drivers)} drivers</p>
            <p>{fmtLimit(plan.max_admins)} admin{plan.max_admins === 1 ? '' : 's'}</p>
          </div>
          <div>
            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full',
              plan.is_active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-white/5 text-white/30')}>
              {plan.is_active ? 'Active' : 'Disabled'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={() => onToggle(plan.id, !plan.is_active)} title={plan.is_active ? 'Disable plan' : 'Enable plan'}
            className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/5 transition-colors">
            {plan.is_active ? <ToggleRight className="w-4 h-4 text-emerald-400" /> : <ToggleLeft className="w-4 h-4" />}
          </button>
          <button onClick={() => { setEditing(e => !e); setForm(plan); }}
            className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/5 transition-colors text-xs font-medium px-2">
            Edit
          </button>
          {confirmDel ? (
            <div className="flex items-center gap-1">
              <button onClick={() => onDelete(plan.id)} className="text-[10px] px-2 py-1 rounded-lg bg-red-600 text-white hover:bg-red-500 transition-colors">Confirm</button>
              <button onClick={() => setConfirmDel(false)} className="text-[10px] px-2 py-1 rounded-lg bg-white/5 text-white/40 hover:bg-white/10 transition-colors">Cancel</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDel(true)}
              className="p-1.5 rounded-lg text-white/20 hover:text-red-400 hover:bg-red-500/10 transition-colors">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline edit form */}
      {editing && (
        <div className="border-t border-[#2a2a2a] bg-[#161616] px-4 py-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Name *</label>
              <input value={form.name} onChange={e => setF('name', e.target.value)} className={inp} />
            </div>
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Price / Month ($) *</label>
              <input type="number" min="0" step="0.01" value={form.price_monthly} onChange={e => setF('price_monthly', parseFloat(e.target.value) || 0)} className={inp} />
            </div>
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Description</label>
              <input value={form.description ?? ''} onChange={e => setF('description', e.target.value)} className={inp} />
            </div>
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Max Drivers</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.max_drivers === null}
                    onChange={e => setF('max_drivers', e.target.checked ? null : 10)}
                    className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/50">Unlimited</span>
                </label>
                {form.max_drivers !== null && (
                  <input type="number" min="1" value={form.max_drivers}
                    onChange={e => setF('max_drivers', parseInt(e.target.value) || 1)} className={inp} />
                )}
              </div>
            </div>
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Max Admins</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.max_admins === null}
                    onChange={e => setF('max_admins', e.target.checked ? null : 1)}
                    className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/50">Unlimited</span>
                </label>
                {form.max_admins !== null && (
                  <input type="number" min="1" value={form.max_admins}
                    onChange={e => setF('max_admins', parseInt(e.target.value) || 1)} className={inp} />
                )}
              </div>
            </div>
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Stripe Price ID</label>
              <input value={form.stripe_price_id ?? ''} onChange={e => setF('stripe_price_id', e.target.value || null)} placeholder="price_…" className={inp} />
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors disabled:opacity-50">
              {saving ? <span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-3 h-3" />}
              Save Changes
            </button>
            <button onClick={() => setEditing(false)} className="px-3 py-1.5 rounded-lg bg-white/5 text-white/40 text-xs hover:bg-white/8 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SuperAdminPlans() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [trialSettings, setTrialSettings] = useState<TrialSettings>({ trial_enabled: 'true', trial_duration_days: '30' });
  const [trialSaving, setTrialSaving] = useState(false);
  const [trialSaved, setTrialSaved] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newPlan, setNewPlan] = useState<Omit<Plan, 'id'>>({ ...EMPTY_PLAN });
  const [newErr, setNewErr] = useState('');
  const [newSaving, setNewSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase.from('subscription_plans').select('*').order('position').order('created_at'),
      supabase.from('platform_settings').select('key, value'),
    ]).then(([{ data: p }, { data: s }]) => {
      setPlans((p ?? []) as Plan[]);
      if (s) {
        const map: Record<string, string> = {};
        s.forEach(r => { map[r.key] = r.value; });
        setTrialSettings({
          trial_enabled:       map.trial_enabled ?? 'true',
          trial_duration_days: map.trial_duration_days ?? '30',
        });
      }
      setLoading(false);
    });
  }, []);

  async function savePlan(updated: Plan) {
    const { data, error } = await supabase
      .from('subscription_plans').update({
        name: updated.name, description: updated.description,
        price_monthly: updated.price_monthly, max_drivers: updated.max_drivers,
        max_admins: updated.max_admins, stripe_price_id: updated.stripe_price_id,
        updated_at: new Date().toISOString(),
      }).eq('id', updated.id).select().maybeSingle();
    if (!error && data) setPlans(ps => ps.map(p => p.id === updated.id ? data as Plan : p));
  }

  async function deletePlan(id: string) {
    await supabase.from('subscription_plans').delete().eq('id', id);
    setPlans(ps => ps.filter(p => p.id !== id));
  }

  async function togglePlan(id: string, v: boolean) {
    await supabase.from('subscription_plans').update({ is_active: v }).eq('id', id);
    setPlans(ps => ps.map(p => p.id === id ? { ...p, is_active: v } : p));
  }

  async function addPlan() {
    if (!newPlan.name.trim()) return setNewErr('Plan name is required.');
    setNewSaving(true); setNewErr('');
    const { data, error } = await supabase.from('subscription_plans').insert({
      ...newPlan, position: plans.length + 1,
    }).select().single();
    setNewSaving(false);
    if (error) { setNewErr(error.message); return; }
    setPlans(ps => [...ps, data as Plan]);
    setNewPlan({ ...EMPTY_PLAN });
    setShowNewForm(false);
  }

  async function saveTrialSettings() {
    setTrialSaving(true);
    await Promise.all([
      supabase.from('platform_settings').upsert({ key: 'trial_enabled',       value: trialSettings.trial_enabled }),
      supabase.from('platform_settings').upsert({ key: 'trial_duration_days', value: trialSettings.trial_duration_days }),
    ]);
    setTrialSaving(false);
    setTrialSaved(true);
    setTimeout(() => setTrialSaved(false), 2500);
  }

  const inp = 'bg-[#161616] border border-[#2a2a2a] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40 transition-all w-full';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Subscription Plans</h1>
          <p className="text-white/40 text-sm mt-1">Configure pricing tiers and limits for company subscriptions</p>
        </div>
        <button onClick={() => setShowNewForm(v => !v)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors">
          {showNewForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showNewForm ? 'Cancel' : 'Add Plan'}
        </button>
      </div>

      {/* Trial Settings */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <h2 className="text-sm font-bold text-white">Free Trial Settings</h2>
          {trialSaved && (
            <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-semibold">
              <CheckCircle2 className="w-3 h-3" /> Saved
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-2">Free Trial</label>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setTrialSettings(s => ({ ...s, trial_enabled: s.trial_enabled === 'true' ? 'false' : 'true' }))}
                className={cn(
                  'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors',
                  trialSettings.trial_enabled === 'true' ? 'bg-blue-500' : 'bg-white/10'
                )}
              >
                <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
                  trialSettings.trial_enabled === 'true' ? 'translate-x-5' : 'translate-x-0')} />
              </button>
              <span className="text-sm text-white/60">
                {trialSettings.trial_enabled === 'true' ? 'Enabled' : 'Disabled'}
              </span>
            </div>
          </div>
          {trialSettings.trial_enabled === 'true' && (
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-2">Trial Duration (days)</label>
              <input type="number" min="1" max="365" value={trialSettings.trial_duration_days}
                onChange={e => setTrialSettings(s => ({ ...s, trial_duration_days: e.target.value }))}
                className={inp} style={{ maxWidth: 120 }} />
            </div>
          )}
          <div>
            <button onClick={saveTrialSettings} disabled={trialSaving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors disabled:opacity-50">
              {trialSaving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Settings
            </button>
          </div>
        </div>
      </div>

      {/* New plan form */}
      {showNewForm && (
        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><Plus className="w-4 h-4 text-blue-400" /> New Plan</h3>
          {newErr && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
              <AlertCircle className="w-3.5 h-3.5" /> {newErr}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {([
              { k: 'name',          label: 'Name *',             type: 'text' },
              { k: 'price_monthly', label: 'Price / Month ($) *',type: 'number' },
              { k: 'description',   label: 'Description',        type: 'text' },
            ] as const).map(({ k, label, type }) => (
              <div key={k}>
                <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">{label}</label>
                <input type={type} min={type === 'number' ? 0 : undefined}
                  value={(newPlan as Record<string, unknown>)[k] as string}
                  onChange={e => setNewPlan(f => ({ ...f, [k]: type === 'number' ? (parseFloat(e.target.value) || 0) : e.target.value }))}
                  className={inp} />
              </div>
            ))}
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Max Drivers</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={newPlan.max_drivers === null}
                    onChange={e => setNewPlan(f => ({ ...f, max_drivers: e.target.checked ? null : 10 }))}
                    className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/50">Unlimited</span>
                </label>
                {newPlan.max_drivers !== null && (
                  <input type="number" min="1" value={newPlan.max_drivers ?? ''}
                    onChange={e => setNewPlan(f => ({ ...f, max_drivers: parseInt(e.target.value) || 1 }))}
                    className={inp} />
                )}
              </div>
            </div>
            <div>
              <label className="text-[10px] text-white/40 font-semibold uppercase tracking-wider block mb-1">Max Admins</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={newPlan.max_admins === null}
                    onChange={e => setNewPlan(f => ({ ...f, max_admins: e.target.checked ? null : 1 }))}
                    className="w-3.5 h-3.5 rounded accent-blue-500" />
                  <span className="text-xs text-white/50">Unlimited</span>
                </label>
                {newPlan.max_admins !== null && (
                  <input type="number" min="1" value={newPlan.max_admins ?? ''}
                    onChange={e => setNewPlan(f => ({ ...f, max_admins: parseInt(e.target.value) || 1 }))}
                    className={inp} />
                )}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={addPlan} disabled={newSaving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors disabled:opacity-50">
              {newSaving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Create Plan
            </button>
            <button onClick={() => { setShowNewForm(false); setNewErr(''); }}
              className="px-4 py-2 rounded-xl bg-white/5 text-white/40 text-sm hover:bg-white/8 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Plan list */}
      {loading ? (
        <div className="text-center py-10 text-white/20 text-sm">Loading plans…</div>
      ) : (
        <div className="space-y-2">
          {plans.map(p => (
            <PlanRow key={p.id} plan={p} onSave={savePlan} onDelete={deletePlan} onToggle={togglePlan} />
          ))}
          {plans.length === 0 && (
            <div className="text-center py-10 text-white/20 text-sm">No plans yet — click "Add Plan" to create one.</div>
          )}
        </div>
      )}
    </div>
  );
}
