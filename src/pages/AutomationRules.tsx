import { useState, useEffect, useCallback } from 'react';
import { Plus, Zap, ChevronDown, X, Check, Loader as Loader2, CreditCard as Edit2, Trash2, ToggleLeft, ToggleRight, ArrowRight, CirclePlay as PlayCircle, TriangleAlert as AlertTriangle, Search } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import {
  TRIGGER_EVENTS,
  ACTION_TYPES,
  type AutomationRule,
  type AutomationAction,
} from '../lib/automationEngine';

// ── Constants ──────────────────────────────────────────────────────────────

const NOTIFICATION_TYPES = [
  { value: 'shipment',  label: 'Shipment' },
  { value: 'driver',    label: 'Driver' },
  { value: 'hub',       label: 'Hub' },
  { value: 'transfer',  label: 'Transfer' },
  { value: 'dispatch',  label: 'Dispatch' },
  { value: 'exception', label: 'Exception' },
  { value: 'system',    label: 'System' },
];

const PRIORITIES = [
  { value: 'low',      label: 'Low',      color: 'text-dark-400' },
  { value: 'normal',   label: 'Normal',   color: 'text-sky-400' },
  { value: 'high',     label: 'High',     color: 'text-amber-400' },
  { value: 'critical', label: 'Critical', color: 'text-red-400' },
];

const RECIPIENT_TYPES = [
  { value: 'dispatcher', label: 'Dispatcher' },
  { value: 'admin',      label: 'Admin' },
  { value: 'driver',     label: 'Driver' },
  { value: 'vendor',     label: 'Vendor' },
  { value: 'all',        label: 'All Users' },
];

const SHIPMENT_STATUSES = [
  { value: 'pending',            label: 'Awaiting Acceptance' },
  { value: 'picked_up',          label: 'Picked Up' },
  { value: 'in_transit',         label: 'In Transit' },
  { value: 'out_for_delivery',   label: 'Out for Delivery' },
  { value: 'delivered',          label: 'Delivered' },
  { value: 'cancelled',          label: 'Cancelled' },
];

// ── Default actions for each trigger (pre-fill when adding a rule) ─────────

const DEFAULT_ACTIONS: Record<string, AutomationAction[]> = {
  shipment_created: [
    { type: 'create_notification', params: { title: 'Shipment Created', message: 'Shipment {shipment_number} has been created.', notification_type: 'shipment', priority: 'normal', recipient_type: 'dispatcher' } },
  ],
  driver_assigned: [
    { type: 'create_notification', params: { title: 'Driver Assigned', message: 'Driver {driver_name} has been assigned to shipment {shipment_number}.', notification_type: 'driver', priority: 'normal', recipient_type: 'dispatcher' } },
  ],
  pickup_completed: [
    { type: 'create_notification', params: { title: 'Pickup Completed', message: 'Shipment {shipment_number} has been picked up by {driver_name}.', notification_type: 'shipment', priority: 'normal', recipient_type: 'dispatcher' } },
    { type: 'log_activity', params: { label: 'Automation: Pickup confirmed for {shipment_number}' } },
  ],
  delivery_completed: [
    { type: 'create_notification', params: { title: 'Delivery Completed', message: 'Shipment {shipment_number} was delivered successfully.', notification_type: 'shipment', priority: 'normal', recipient_type: 'dispatcher' } },
    { type: 'log_activity', params: { label: 'Automation: Delivery completed for {shipment_number}' } },
  ],
  hub_arrival: [
    { type: 'create_notification', params: { title: 'Shipment at Hub', message: 'Shipment {shipment_number} has arrived at {hub_name}.', notification_type: 'hub', priority: 'normal', recipient_type: 'dispatcher' } },
    { type: 'update_shipment_status', params: { status: 'in_transit' } },
  ],
  hub_departure: [
    { type: 'create_notification', params: { title: 'Shipment Left Hub', message: 'Shipment {shipment_number} has departed {hub_name}.', notification_type: 'hub', priority: 'normal', recipient_type: 'dispatcher' } },
  ],
  exception_occurred: [
    { type: 'set_priority', params: { title: 'Exception: {shipment_number}', message: 'An exception was recorded for shipment {shipment_number}. Immediate attention required.', recipient_type: 'dispatcher' } },
    { type: 'log_activity', params: { label: 'Automation: Exception flagged for {shipment_number}' } },
  ],
  shipment_delayed: [
    { type: 'create_notification', params: { title: 'Shipment Delayed', message: 'Shipment {shipment_number} is delayed. Dispatch notified.', notification_type: 'dispatch', priority: 'high', recipient_type: 'dispatcher' } },
  ],
  transfer_completed: [
    { type: 'create_notification', params: { title: 'Transfer Completed', message: 'Shipment {shipment_number} transfer has been confirmed.', notification_type: 'transfer', priority: 'normal', recipient_type: 'dispatcher' } },
  ],
  return_scanned: [
    { type: 'create_notification', params: { title: 'Return Scanned', message: 'Shipment {shipment_number} has been returned and scanned.', notification_type: 'shipment', priority: 'high', recipient_type: 'dispatcher' } },
  ],
};

// ── Helpers ────────────────────────────────────────────────────────────────

function mapRow(r: Record<string, unknown>): AutomationRule {
  return {
    id:                 r.id as string,
    tenant_id:          r.tenant_id as string,
    name:               (r.name as string) || '',
    description:        (r.description as string) || null,
    trigger_event:      (r.trigger_event as string) || '',
    trigger_conditions: (r.trigger_conditions as Record<string, string>) ?? {},
    actions:            (r.actions as AutomationAction[]) ?? [],
    active:             r.active !== false,
    run_count:          (r.run_count as number) || 0,
    last_run_at:        (r.last_run_at as string) || null,
    created_by:         (r.created_by as string) || '',
    created_at:         (r.created_at as string) || '',
  };
}

function triggerLabel(event: string) {
  return TRIGGER_EVENTS.find((t) => t.value === event)?.label ?? event;
}

function actionLabel(type: string) {
  return ACTION_TYPES.find((a) => a.value === type)?.label ?? type;
}


function formatDate(iso: string | null) {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

// ── Action editor ──────────────────────────────────────────────────────────

interface ActionEditorProps {
  action: AutomationAction;
  index: number;
  onChange: (a: AutomationAction) => void;
  onRemove: () => void;
}

function ActionEditor({ action, index, onChange, onRemove }: ActionEditorProps) {
  function setParam(k: string, v: string) {
    onChange({ ...action, params: { ...action.params, [k]: v } });
  }

  return (
    <div className="bg-[#080c12] border border-[#1e2836] rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-brand-400 uppercase tracking-wider">
          Action {index + 1}
        </span>
        <button onClick={onRemove} className="text-dark-500 hover:text-red-400 transition-colors">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Action type */}
      <div>
        <label className="block text-[11px] text-dark-400 mb-1">Action Type</label>
        <div className="relative">
          <select
            value={action.type}
            onChange={(e) => onChange({ type: e.target.value, params: {} })}
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-2 pl-3 pr-8 text-xs text-white outline-none focus:border-brand-500/50 transition-all appearance-none"
          >
            {ACTION_TYPES.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
        </div>
        <p className="text-[10px] text-dark-600 mt-1">{ACTION_TYPES.find((a) => a.value === action.type)?.description}</p>
      </div>

      {/* Params for create_notification */}
      {action.type === 'create_notification' && (
        <>
          <div>
            <label className="block text-[11px] text-dark-400 mb-1">Title</label>
            <input value={action.params.title ?? ''} onChange={(e) => setParam('title', e.target.value)}
              placeholder="e.g. Delivery Completed"
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 px-3 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
          </div>
          <div>
            <label className="block text-[11px] text-dark-400 mb-1">Message</label>
            <textarea value={action.params.message ?? ''} onChange={(e) => setParam('message', e.target.value)}
              placeholder="Use {shipment_number}, {driver_name}, {hub_name}, {actor} as variables"
              rows={2}
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 px-3 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all resize-none" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-dark-400 mb-1">Type</label>
              <div className="relative">
                <select value={action.params.notification_type ?? 'shipment'} onChange={(e) => setParam('notification_type', e.target.value)}
                  className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 pl-2 pr-6 text-xs text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                  {NOTIFICATION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-dark-400 mb-1">Priority</label>
              <div className="relative">
                <select value={action.params.priority ?? 'normal'} onChange={(e) => setParam('priority', e.target.value)}
                  className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 pl-2 pr-6 text-xs text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                  {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-dark-400 mb-1">Notify</label>
              <div className="relative">
                <select value={action.params.recipient_type ?? 'dispatcher'} onChange={(e) => setParam('recipient_type', e.target.value)}
                  className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 pl-2 pr-6 text-xs text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                  {RECIPIENT_TYPES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Params for update_shipment_status */}
      {action.type === 'update_shipment_status' && (
        <div>
          <label className="block text-[11px] text-dark-400 mb-1">New Status</label>
          <div className="relative">
            <select value={action.params.status ?? 'in_transit'} onChange={(e) => setParam('status', e.target.value)}
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-2 pl-3 pr-8 text-xs text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
              {SHIPMENT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
          </div>
        </div>
      )}

      {/* Params for log_activity */}
      {action.type === 'log_activity' && (
        <div>
          <label className="block text-[11px] text-dark-400 mb-1">Activity Label</label>
          <input value={action.params.label ?? ''} onChange={(e) => setParam('label', e.target.value)}
            placeholder="e.g. Automation: {shipment_number} picked up"
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 px-3 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
        </div>
      )}

      {/* Params for set_priority */}
      {action.type === 'set_priority' && (
        <>
          <div>
            <label className="block text-[11px] text-dark-400 mb-1">Alert Title</label>
            <input value={action.params.title ?? ''} onChange={(e) => setParam('title', e.target.value)}
              placeholder="e.g. High Priority Alert: {shipment_number}"
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 px-3 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
          </div>
          <div>
            <label className="block text-[11px] text-dark-400 mb-1">Alert Message</label>
            <textarea value={action.params.message ?? ''} onChange={(e) => setParam('message', e.target.value)}
              placeholder="Use {shipment_number}, {driver_name}, {hub_name} as variables"
              rows={2}
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 px-3 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all resize-none" />
          </div>
          <div>
            <label className="block text-[11px] text-dark-400 mb-1">Notify</label>
            <div className="relative">
              <select value={action.params.recipient_type ?? 'dispatcher'} onChange={(e) => setParam('recipient_type', e.target.value)}
                className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-1.5 pl-2 pr-6 text-xs text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                {RECIPIENT_TYPES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Rule Modal ─────────────────────────────────────────────────────────────

interface RuleModalProps {
  rule: AutomationRule | null;
  onClose: () => void;
  onSaved: (rule: AutomationRule) => void;
}

function RuleModal({ rule, onClose, onSaved }: RuleModalProps) {
  const { profile } = useAuth();
  const actorName = profile
    ? `${profile.first_name} ${profile.last_name}`.trim() || profile.email || 'Admin'
    : 'Admin';

  const [name, setName] = useState(rule?.name ?? '');
  const [description, setDescription] = useState(rule?.description ?? '');
  const [triggerEvent, setTriggerEvent] = useState(rule?.trigger_event ?? TRIGGER_EVENTS[0].value);
  const [actions, setActions] = useState<AutomationAction[]>(
    rule?.actions?.length ? rule.actions : DEFAULT_ACTIONS[TRIGGER_EVENTS[0].value] ?? []
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // When trigger changes, pre-fill with default actions if actions are empty
  function handleTriggerChange(event: string) {
    setTriggerEvent(event);
    if (!rule && actions.length === 0) {
      setActions(DEFAULT_ACTIONS[event] ?? []);
    }
  }

  function addAction() {
    setActions((prev) => [...prev, { type: 'create_notification', params: { title: '', message: '', notification_type: 'shipment', priority: 'normal', recipient_type: 'dispatcher' } }]);
  }

  async function handleSave() {
    if (!name.trim()) { setError('Rule name is required.'); return; }
    if (actions.length === 0) { setError('At least one action is required.'); return; }
    setSaving(true);
    setError('');

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      trigger_event: triggerEvent,
      trigger_conditions: {},
      actions,
      active: rule?.active ?? true,
      created_by: rule?.created_by || actorName,
      tenant_id: profile?.tenant_id,
      updated_at: new Date().toISOString(),
    };

    let result;
    if (rule) {
      result = await supabase.from('automation_rules').update(payload).eq('id', rule.id).select().maybeSingle();
    } else {
      result = await supabase.from('automation_rules').insert(payload).select().maybeSingle();
    }

    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    if (result.data) onSaved(mapRow(result.data as Record<string, unknown>));
  }

  // Group trigger events by group
  const triggerGroups = TRIGGER_EVENTS.reduce<Record<string, typeof TRIGGER_EVENTS>>((acc, t) => {
    if (!acc[t.group]) acc[t.group] = [];
    acc[t.group].push(t);
    return acc;
  }, {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center">
              <Zap className="w-4 h-4 text-brand-400" />
            </div>
            <h2 className="text-sm font-semibold text-white">{rule ? 'Edit Rule' : 'New Automation Rule'}</h2>
          </div>
          <button onClick={onClose} className="text-dark-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5 flex-1">
          {error && <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{error}</div>}

          {/* Name + description */}
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] text-dark-400 mb-1.5">Rule Name *</label>
              <input value={name} onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Notify Dispatch on Exception"
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
            </div>
            <div>
              <label className="block text-[11px] text-dark-400 mb-1.5">Description (optional)</label>
              <input value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="What does this rule do?"
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
            </div>
          </div>

          {/* IF block */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">IF</span>
              <span className="text-xs text-dark-400">This event occurs</span>
            </div>
            <div className="relative">
              <select value={triggerEvent} onChange={(e) => handleTriggerChange(e.target.value)}
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-3 pr-8 text-sm text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                {Object.entries(triggerGroups).map(([group, events]) => (
                  <optgroup key={group} label={group}>
                    {events.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
            </div>
          </div>

          {/* Arrow */}
          <div className="flex items-center gap-2">
            <div className="flex-1 h-px bg-[#1e2836]" />
            <ArrowRight className="w-4 h-4 text-dark-600" />
            <div className="flex-1 h-px bg-[#1e2836]" />
          </div>

          {/* THEN block */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-brand-400 bg-brand-500/10 border border-brand-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">THEN</span>
                <span className="text-xs text-dark-400">Execute these actions</span>
              </div>
              <button onClick={addAction}
                className="flex items-center gap-1.5 text-xs text-brand-400 hover:text-brand-300 transition-colors font-semibold">
                <Plus className="w-3.5 h-3.5" /> Add Action
              </button>
            </div>
            <div className="space-y-3">
              {actions.length === 0 ? (
                <div className="text-center py-6 border border-dashed border-[#1e2836] rounded-xl text-dark-500 text-xs">
                  No actions yet. Click "Add Action" to add one.
                </div>
              ) : (
                actions.map((a, i) => (
                  <ActionEditor
                    key={i}
                    action={a}
                    index={i}
                    onChange={(updated) => setActions((prev) => prev.map((x, xi) => xi === i ? updated : x))}
                    onRemove={() => setActions((prev) => prev.filter((_, xi) => xi !== i))}
                  />
                ))
              )}
            </div>
          </div>

          {/* Variable reference */}
          <div className="px-3 py-2.5 bg-[#080c12] border border-[#1e2836] rounded-xl">
            <p className="text-[11px] text-dark-500 mb-1.5 font-semibold">Available variables for message templates:</p>
            <div className="flex flex-wrap gap-1.5">
              {['{shipment_number}', '{order_number}', '{driver_name}', '{hub_name}', '{scan_type}', '{actor}'].map((v) => (
                <span key={v} className="text-[10px] font-mono px-1.5 py-0.5 bg-brand-500/10 text-brand-400 rounded border border-brand-500/20">{v}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-[#1e2836] shrink-0">
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-[#080c12] border border-[#1e2836] text-dark-300 hover:text-white text-sm font-semibold transition-colors">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {rule ? 'Save Changes' : 'Create Rule'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Delete Confirm ─────────────────────────────────────────────────────────

function DeleteConfirm({ rule, onClose, onDeleted }: { rule: AutomationRule; onClose: () => void; onDeleted: (id: string) => void }) {
  const [deleting, setDeleting] = useState(false);
  async function go() {
    setDeleting(true);
    await supabase.from('automation_rules').delete().eq('id', rule.id);
    setDeleting(false);
    onDeleted(rule.id);
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-sm shadow-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <Trash2 className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Delete Rule</p>
            <p className="text-[11px] text-dark-500">{rule.name}</p>
          </div>
        </div>
        <p className="text-xs text-dark-400 mb-5">This rule will be permanently deleted and will no longer fire. Notifications already created by this rule are not affected.</p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-2 rounded-xl bg-[#080c12] border border-[#1e2836] text-dark-300 hover:text-white text-xs font-semibold transition-colors">Cancel</button>
          <button onClick={go} disabled={deleting}
            className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5">
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function AutomationRules() {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editRule, setEditRule] = useState<AutomationRule | null>(null);
  const [deleteRule, setDeleteRule] = useState<AutomationRule | null>(null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');

  useEffect(() => {
    supabase
      .from('automation_rules')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setRules((data ?? []).map((r) => mapRow(r as Record<string, unknown>)));
        setLoading(false);
      });
  }, []);

  const handleToggleActive = useCallback(async (rule: AutomationRule) => {
    const newActive = !rule.active;
    await supabase.from('automation_rules').update({ active: newActive, updated_at: new Date().toISOString() }).eq('id', rule.id);
    setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, active: newActive } : r));
  }, []);

  const filtered = rules.filter((r) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || r.name.toLowerCase().includes(q) || triggerLabel(r.trigger_event).toLowerCase().includes(q);
    const matchesActive = activeFilter === 'all' || (activeFilter === 'active' ? r.active : !r.active);
    return matchesSearch && matchesActive;
  });

  const activeCount = rules.filter((r) => r.active).length;
  const totalRuns = rules.reduce((s, r) => s + r.run_count, 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Automation Rules</h1>
          <p className="text-dark-400 text-sm mt-0.5">
            {activeCount} active rule{activeCount !== 1 ? 's' : ''} · {totalRuns.toLocaleString()} total executions
          </p>
        </div>
        <button
          onClick={() => { setEditRule(null); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition-all shadow-[0_0_20px_rgba(99,102,241,0.06)] hover:shadow-[0_0_28px_rgba(99,102,241,0.01)]"
        >
          <Plus className="w-4 h-4" />
          New Rule
        </button>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-3 px-4 py-3 bg-blue-500/15 border border-blue-500/30 rounded-xl">
        <AlertTriangle className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
        <p className="text-xs text-dark-300">
          Rules fire automatically when matching events occur in the system — barcode scans, deliveries, hub arrivals, transfers, and more.
          Future integrations (email, SMS, push) will plug into these rules without changes.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input type="text" placeholder="Search rules..."
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
        </div>
        <div className="flex items-center gap-2">
          {(['all', 'active', 'inactive'] as const).map((f) => {
            const count = f === 'all' ? rules.length : f === 'active' ? activeCount : rules.length - activeCount;
            return (
              <button key={f} onClick={() => setActiveFilter(f)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border flex items-center gap-1.5',
                  activeFilter === f
                    ? f === 'inactive' ? 'bg-dark-600 text-dark-200 border-dark-500' : 'bg-brand-500 text-white border-brand-500'
                    : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:bg-[#1e2836] hover:text-white',
                )}>
                {f === 'all' ? 'All Rules' : f.charAt(0).toUpperCase() + f.slice(1)}
                <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold',
                  activeFilter === f ? 'bg-white/20 text-white' : 'bg-[#1e2836] text-dark-500'
                )}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rules list */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-28 bg-[#0d1117] border border-[#1e2836] rounded-xl animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Zap className="w-12 h-12 text-white/10 mb-4" />
          <p className="text-white/40 font-semibold">{rules.length === 0 ? 'No automation rules yet.' : 'No rules match your search.'}</p>
          {rules.length === 0 && (
            <button onClick={() => { setEditRule(null); setShowModal(true); }}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              <Plus className="w-4 h-4" /> Create First Rule
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rule) => (
            <div key={rule.id}
              className={cn(
                'bg-[#0d1117] border rounded-xl p-4 transition-all',
                rule.active ? 'border-[#1e2836] hover:border-[#253040]' : 'border-[#1e2836] opacity-60',
              )}>
              <div className="flex items-start justify-between gap-3">
                {/* Rule info */}
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div className={cn('w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
                    rule.active ? 'bg-brand-500/10 border-brand-500/20' : 'bg-dark-800/60 border-dark-700/40')}>
                    <Zap className={cn('w-4 h-4', rule.active ? 'text-brand-400' : 'text-dark-500')} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-white">{rule.name}</p>
                      {!rule.active && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-dark-700/80 text-dark-400 border border-dark-600/50 font-semibold">Inactive</span>
                      )}
                    </div>
                    {rule.description && <p className="text-xs text-dark-500 mt-0.5">{rule.description}</p>}

                    {/* IF → THEN summary */}
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">IF</span>
                      <span className="text-xs text-dark-300">{triggerLabel(rule.trigger_event)}</span>
                      <ArrowRight className="w-3 h-3 text-dark-600" />
                      <span className="text-[10px] font-bold text-brand-400 bg-brand-500/10 border border-brand-500/20 px-2 py-0.5 rounded-full">THEN</span>
                      <span className="text-xs text-dark-300">
                        {rule.actions.map((a, i) => (
                          <span key={i}>{i > 0 ? ', ' : ''}{actionLabel(a.type)}</span>
                        ))}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => { setEditRule(rule); setShowModal(true); }}
                    className="p-1.5 rounded-lg hover:bg-[#1e2836] text-dark-500 hover:text-white transition-colors">
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => setDeleteRule(rule)}
                    className="p-1.5 rounded-lg hover:bg-red-500/10 text-dark-500 hover:text-red-400 transition-colors">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => handleToggleActive(rule)}
                    className="flex items-center gap-1 text-xs font-semibold transition-colors ml-1">
                    {rule.active
                      ? <><ToggleRight className="w-5 h-5 text-emerald-400" /><span className="text-emerald-400 hidden sm:inline">Active</span></>
                      : <><ToggleLeft className="w-5 h-5 text-dark-500" /><span className="text-dark-400 hidden sm:inline">Inactive</span></>
                    }
                  </button>
                </div>
              </div>

              {/* Footer stats */}
              <div className="flex items-center gap-4 mt-3 pt-3 border-t border-[#1e2836] text-[11px] text-dark-500">
                <span className="flex items-center gap-1">
                  <PlayCircle className="w-3 h-3" />
                  {rule.run_count.toLocaleString()} run{rule.run_count !== 1 ? 's' : ''}
                </span>
                <span>Last: {formatDate(rule.last_run_at)}</span>
                <span>Created by {rule.created_by}</span>
                <span className="ml-auto">{rule.actions.length} action{rule.actions.length !== 1 ? 's' : ''}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {showModal && (
        <RuleModal
          rule={editRule}
          onClose={() => { setShowModal(false); setEditRule(null); }}
          onSaved={(saved) => {
            setRules((prev) => {
              const idx = prev.findIndex((r) => r.id === saved.id);
              if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next; }
              return [saved, ...prev];
            });
            setShowModal(false);
            setEditRule(null);
          }}
        />
      )}
      {deleteRule && (
        <DeleteConfirm
          rule={deleteRule}
          onClose={() => setDeleteRule(null)}
          onDeleted={(id) => { setRules((prev) => prev.filter((r) => r.id !== id)); setDeleteRule(null); }}
        />
      )}
    </div>
  );
}
