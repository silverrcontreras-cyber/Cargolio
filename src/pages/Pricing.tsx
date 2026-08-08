import { useState, useEffect, useCallback } from 'react';
import { Plus, Search, X, Trash2, DollarSign, Truck, Building2, CreditCard as Edit2, ChevronRight, Check, Settings, Save, Info } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { cn } from '../lib/utils';
import { useAuth } from '../lib/auth';

// ── Rate type definitions ──────────────────────────────────────────────────────

interface RateDef {
  type: string;
  label: string;
  unit: string;
  zone?: boolean;
  pct?: boolean;
  mult?: boolean;
}

const VENDOR_RATE_DEFS: RateDef[] = [
  { type: 'per_mile',        label: 'Per Mile',         unit: '/mi'   },
  { type: 'per_hour',        label: 'Per Hour',         unit: '/hr'   },
  { type: 'flat_rate',       label: 'Flat Rate',        unit: 'flat'  },
  { type: 'zone_pricing',    label: 'Zone Pricing',     unit: 'zone',  zone: true },
  { type: 'per_stop',        label: 'Per Stop',         unit: '/stop' },
  { type: 'per_package',     label: 'Per Package',      unit: '/pkg'  },
  { type: 'airport_bag',     label: 'Airport Bag',      unit: '/bag'  },
  { type: 'waiting_time',    label: 'Waiting Time',     unit: '/hr'   },
  { type: 'fuel_surcharge',  label: 'Fuel Surcharge',   unit: '%',     pct: true  },
  { type: 'extra_stops',     label: 'Extra Stops',      unit: '/stop' },
  { type: 'holiday_rate',    label: 'Holiday Rate',     unit: '×',     mult: true },
  { type: 'after_hours',     label: 'After Hours',      unit: '×',     mult: true },
  { type: 'minimum_charge',  label: 'Minimum Charge',   unit: 'min'   },
  { type: 'custom_contract', label: 'Custom Contract',  unit: 'flat'  },
];

const DRIVER_RATE_DEFS: RateDef[] = [
  { type: 'per_mile',    label: 'Per Mile',     unit: '/mi'   },
  { type: 'per_hour',    label: 'Per Hour',     unit: '/hr'   },
  { type: 'flat_rate',   label: 'Flat Rate',    unit: 'flat'  },
  { type: 'zone_pay',    label: 'Zone Pay',     unit: 'zone',  zone: true },
  { type: 'per_stop',    label: 'Per Stop',     unit: '/stop' },
  { type: 'per_package', label: 'Per Package',  unit: '/pkg'  },
  { type: 'airport_bag', label: 'Airport Bag',  unit: '/bag'  },
  { type: 'waiting_time',label: 'Waiting Time', unit: '/hr'   },
  { type: 'bonus',       label: 'Bonus',        unit: 'flat'  },
  { type: 'holiday_pay', label: 'Holiday Pay',  unit: '×',     mult: true },
  { type: 'overtime',    label: 'Overtime',     unit: '/hr'   },
  { type: 'custom_pay',  label: 'Custom Pay',   unit: 'flat'  },
];

interface DefaultGroupItem {
  type: string;
  label: string;
  unit: string;
  pct?: boolean;
  mult?: boolean;
}

const DEFAULT_GROUPS: { label: string; items: DefaultGroupItem[] }[] = [
  {
    label: 'Base Rates',
    items: [
      { type: 'per_mile',  label: 'Per Mile',  unit: '/mi'   },
      { type: 'per_hour',  label: 'Per Hour',  unit: '/hr'   },
      { type: 'flat_rate', label: 'Flat Rate', unit: 'flat'  },
    ],
  },
  {
    label: 'Special Charges',
    items: [
      { type: 'waiting_time',   label: 'Waiting Time',   unit: '/hr'   },
      { type: 'fuel_surcharge', label: 'Fuel Surcharge', unit: '%',    pct: true  },
      { type: 'extra_stops',    label: 'Extra Stops',    unit: '/stop' },
    ],
  },
  {
    label: 'Modifiers',
    items: [
      { type: 'holiday_rate',   label: 'Holiday Rate',   unit: '×', mult: true },
      { type: 'after_hours',    label: 'After Hours',    unit: '×', mult: true },
      { type: 'minimum_charge', label: 'Minimum Charge', unit: 'min'            },
    ],
  },
];

// ── Types ─────────────────────────────────────────────────────────────────────

interface Zone { name: string; price: number }

interface RateRule {
  id: string;
  profile_id: string;
  vendor_name?: string | null;
  rate_type: string;
  enabled: boolean;
  amount: number;
  config: { zones?: Zone[] };
  notes?: string | null;
  sort_order: number;
}

interface VendorProfile {
  id: string;
  vendor_name: string;
  vendor_ref?: string | null;
  effective_date?: string | null;
  expiry_date?: string | null;
  notes?: string | null;
  rules: RateRule[];
}

interface DriverProfile {
  id: string;
  driver_id?: string | null;
  driver_name: string;
  notes?: string | null;
  rules: RateRule[];
}

interface DefaultRate {
  id?: string;
  rate_type: string;
  enabled: boolean;
  amount: number;
  config: { zones?: Zone[] };
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function fmt$(n: number) {
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtRule(rule: RateRule, defs: RateDef[]) {
  const def = defs.find(d => d.type === rule.rate_type);
  if (!def) return fmt$(rule.amount);
  if (def.zone) {
    const n = rule.config?.zones?.length ?? 0;
    return `${n} zone${n !== 1 ? 's' : ''}`;
  }
  if (def.pct) return `${rule.amount}%`;
  if (def.mult) return `${rule.amount}×`;
  return `${fmt$(rule.amount)} ${def.unit}`;
}

function sortRules(rules: RateRule[]) {
  return [...rules].sort((a, b) => a.sort_order - b.sort_order);
}

// ── Zone Editor ───────────────────────────────────────────────────────────────

function ZoneEditor({ zones, onChange }: { zones: Zone[]; onChange: (z: Zone[]) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between mb-0.5">
        <span className="text-[10px] text-white/35 uppercase tracking-wider">Zones</span>
        <button type="button" onClick={() => onChange([...zones, { name: '', price: 0 }])}
          className="text-[10px] text-blue-400 hover:text-blue-300 font-semibold transition-colors">
          + Add Zone
        </button>
      </div>
      {zones.length === 0 && (
        <p className="text-xs text-white/20 py-2 text-center">No zones defined</p>
      )}
      {zones.map((z, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            value={z.name}
            onChange={e => onChange(zones.map((zz, ii) => ii === i ? { ...zz, name: e.target.value } : zz))}
            placeholder="Zone name"
            className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/25 focus:outline-none focus:border-blue-500/50"
          />
          <div className="relative w-24">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-white/30">$</span>
            <input
              type="number" step="0.01"
              value={z.price || ''}
              onChange={e => onChange(zones.map((zz, ii) => ii === i ? { ...zz, price: parseFloat(e.target.value) || 0 } : zz))}
              placeholder="0.00"
              className="w-full bg-white/5 border border-white/10 rounded-lg pl-5 pr-2 py-1.5 text-xs text-white placeholder-white/25 focus:outline-none focus:border-blue-500/50"
            />
          </div>
          <button type="button" onClick={() => onChange(zones.filter((_, ii) => ii !== i))}
            className="text-white/25 hover:text-red-400 transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

// ── Toggle ────────────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle}
      className={cn('relative flex-none w-9 h-5 rounded-full transition-colors', on ? 'bg-blue-500' : 'bg-white/12')}>
      <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0.5')} />
    </button>
  );
}

// ── Add / Edit Rule Modal ─────────────────────────────────────────────────────

interface RuleModalProps {
  mode: 'vendor' | 'driver';
  profileId: string;
  existing: RateRule | null;
  vendorNames: string[];
  onSave: (rule: Partial<RateRule>) => Promise<void>;
  onClose: () => void;
}

function RuleModal({ mode, profileId, existing, vendorNames, onSave, onClose }: RuleModalProps) {
  const defs = mode === 'vendor' ? VENDOR_RATE_DEFS : DRIVER_RATE_DEFS;
  const [rateType, setRateType] = useState(existing?.rate_type ?? defs[0].type);
  const [amount, setAmount] = useState(existing?.amount ?? 0);
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [zones, setZones] = useState<Zone[]>(existing?.config?.zones ?? []);
  const [vendorScope, setVendorScope] = useState(existing?.vendor_name ?? '');
  const [saving, setSaving] = useState(false);

  const def = defs.find(d => d.type === rateType);

  async function handleSave() {
    setSaving(true);
    await onSave({
      id: existing?.id,
      profile_id: profileId,
      rate_type: rateType,
      enabled,
      amount: def?.zone ? 0 : amount,
      vendor_name: mode === 'driver' ? (vendorScope.trim() || null) : undefined,
      config: def?.zone ? { zones } : {},
      notes: notes.trim() || null,
      sort_order: existing?.sort_order ?? 0,
    });
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-blue-500/40 rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-500/40">
          <h3 className="text-sm font-bold text-white">{existing ? 'Edit' : 'Add'} Rate Rule</h3>
          <button onClick={onClose} className="text-white/40 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3.5 max-h-[70vh] overflow-y-auto">
          <div>
            <label className="block text-[10px] text-white/35 uppercase tracking-wider mb-1.5">Rate Type</label>
            <select value={rateType} onChange={e => setRateType(e.target.value)}
              className="w-full bg-white/5 border border-white/12 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500/50">
              {defs.map(d => (
                <option key={d.type} value={d.type} className="bg-[#0d1117]">{d.label}</option>
              ))}
            </select>
          </div>

          {mode === 'driver' && (
            <div>
              <label className="block text-[10px] text-white/35 uppercase tracking-wider mb-1.5">
                Vendor scope <span className="normal-case text-white/20">(blank = all vendors)</span>
              </label>
              <input
                value={vendorScope}
                onChange={e => setVendorScope(e.target.value)}
                list="rl-vendor-names"
                placeholder="e.g. Delta Airlines"
                className="w-full bg-white/5 border border-white/12 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/25 focus:outline-none focus:border-blue-500/50"
              />
              <datalist id="rl-vendor-names">
                {vendorNames.map(v => <option key={v} value={v} />)}
              </datalist>
            </div>
          )}

          {!def?.zone && (
            <div>
              <label className="block text-[10px] text-white/35 uppercase tracking-wider mb-1.5">
                Amount{def?.pct ? ' (%)' : def?.mult ? ' (multiplier — 1.5 = 50% more)' : ' ($)'}
              </label>
              <div className="relative">
                {!def?.pct && !def?.mult && (
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-white/30">$</span>
                )}
                <input
                  type="number" step="0.01"
                  value={amount || ''}
                  onChange={e => setAmount(parseFloat(e.target.value) || 0)}
                  placeholder={def?.mult ? '1.00' : '0.00'}
                  className={cn(
                    'w-full bg-white/5 border border-white/12 rounded-xl py-2.5 text-sm text-white placeholder-white/25 focus:outline-none focus:border-blue-500/50',
                    (!def?.pct && !def?.mult) ? 'pl-7 pr-3' : 'px-3',
                  )}
                />
                {(def?.pct || def?.mult) && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-white/30">{def.unit}</span>
                )}
              </div>
            </div>
          )}

          {def?.zone && <ZoneEditor zones={zones} onChange={setZones} />}

          <div>
            <label className="block text-[10px] text-white/35 uppercase tracking-wider mb-1.5">Notes</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional notes…"
              className="w-full bg-white/5 border border-white/12 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/25 focus:outline-none focus:border-blue-500/50" />
          </div>

          <div className="flex items-center justify-between py-1">
            <span className="text-sm text-white/60">Enable rule</span>
            <Toggle on={enabled} onToggle={() => setEnabled(v => !v)} />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-blue-500/40 flex items-center justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/8 text-white/60 text-sm font-semibold transition-all">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all disabled:opacity-50 shadow-[0_0_16px_rgba(59,130,246,0.01)]">
            {saving
              ? <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              : <Save className="w-3.5 h-3.5" />}
            {existing ? 'Update' : 'Add Rule'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Rule Card ─────────────────────────────────────────────────────────────────

function RuleCard({ rule, defs, onToggle, onEdit, onDelete }: {
  rule: RateRule;
  defs: RateDef[];
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const def = defs.find(d => d.type === rule.rate_type);
  return (
    <div className={cn(
      'group flex items-center gap-3 px-4 py-3 rounded-xl border transition-all',
      rule.enabled
        ? 'bg-blue-500/[0.04] border-blue-500/40 hover:bg-blue-500/[0.07]'
        : 'bg-white/[0.02] border-white/6 hover:bg-white/[0.04]',
    )}>
      <button onClick={onToggle} className="shrink-0">
        <div className={cn(
          'w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all',
          rule.enabled ? 'border-blue-400 bg-blue-400' : 'border-white/20',
        )}>
          {rule.enabled && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
        </div>
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-white/90">{def?.label ?? rule.rate_type}</span>
          {rule.vendor_name && (
            <span className="text-[10px] text-blue-300 bg-blue-500/10 border border-blue-500/20 px-1.5 py-0.5 rounded-full leading-none">
              {rule.vendor_name}
            </span>
          )}
        </div>
        <span className={cn('text-xs', rule.enabled ? 'text-blue-300' : 'text-white/30')}>
          {fmtRule(rule, defs)}
        </span>
        {rule.notes && <p className="text-[10px] text-white/25 mt-0.5 truncate">{rule.notes}</p>}
      </div>

      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
        <button onClick={onEdit}
          className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-white/40 hover:text-white/80 transition-all">
          <Edit2 className="w-3 h-3" />
        </button>
        <button onClick={onDelete}
          className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/5 hover:bg-red-500/15 text-white/40 hover:text-red-400 transition-all">
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

// ── Vendor Rate Panel ─────────────────────────────────────────────────────────

interface VendorPanelProps {
  profile: VendorProfile;
  onAddRule: () => void;
  onEditRule: (r: RateRule) => void;
  onDeleteRule: (id: string) => void;
  onToggleRule: (r: RateRule) => void;
  onDeleteProfile: () => void;
  onUpdateProfile: (u: Partial<VendorProfile>) => Promise<void>;
}

function VendorRatePanel({ profile, onAddRule, onEditRule, onDeleteRule, onToggleRule, onDeleteProfile, onUpdateProfile }: VendorPanelProps) {
  const [editing, setEditing] = useState(false);
  const [effDate, setEffDate] = useState(profile.effective_date ?? '');
  const [expDate, setExpDate] = useState(profile.expiry_date ?? '');
  const [notes, setNotes] = useState(profile.notes ?? '');

  useEffect(() => {
    setEffDate(profile.effective_date ?? '');
    setExpDate(profile.expiry_date ?? '');
    setNotes(profile.notes ?? '');
    setEditing(false);
  }, [profile.id]);

  async function saveProfile() {
    await onUpdateProfile({
      effective_date: effDate || null,
      expiry_date: expDate || null,
      notes: notes.trim() || null,
    });
    setEditing(false);
  }

  const active = profile.rules.filter(r => r.enabled).length;

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-blue-500/40 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">{profile.vendor_name}</h3>
              <p className="text-xs text-white/35">{active} active rule{active !== 1 ? 's' : ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={() => setEditing(v => !v)}
              className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-all">
              <Edit2 className="w-3 h-3" />
            </button>
            <button onClick={onDeleteProfile}
              className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/5 hover:bg-red-500/15 text-white/40 hover:text-red-400 transition-all">
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {editing ? (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-white/30 mb-1">Effective Date</label>
                <input type="date" value={effDate} onChange={e => setEffDate(e.target.value)}
                  className="w-full bg-white/5 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500/50" />
              </div>
              <div>
                <label className="block text-[10px] text-white/30 mb-1">Expiry Date</label>
                <input type="date" value={expDate} onChange={e => setExpDate(e.target.value)}
                  className="w-full bg-white/5 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500/50" />
              </div>
            </div>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
              placeholder="Contract notes…"
              className="w-full bg-white/5 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs text-white/70 placeholder-white/25 focus:outline-none focus:border-blue-500/50 resize-none" />
            <div className="flex gap-2">
              <button onClick={saveProfile} className="flex-1 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold transition-all">Save</button>
              <button onClick={() => setEditing(false)} className="flex-1 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/50 text-xs font-semibold transition-all">Cancel</button>
            </div>
          </div>
        ) : (profile.effective_date || profile.notes) ? (
          <div className="mt-2 space-y-0.5">
            {profile.effective_date && (
              <p className="text-xs text-white/30">
                Effective {profile.effective_date}{profile.expiry_date ? ` · Expires ${profile.expiry_date}` : ''}
              </p>
            )}
            {profile.notes && <p className="text-xs text-white/30 truncate">{profile.notes}</p>}
          </div>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {profile.rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-center">
            <DollarSign className="w-8 h-8 text-white/8 mb-2" />
            <p className="text-sm text-white/30">No billing rates defined</p>
            <p className="text-xs text-white/20 mt-1">Company defaults apply until rules are added</p>
          </div>
        ) : (
          profile.rules.map(rule => (
            <RuleCard key={rule.id} rule={rule} defs={VENDOR_RATE_DEFS}
              onToggle={() => onToggleRule(rule)}
              onEdit={() => onEditRule(rule)}
              onDelete={() => onDeleteRule(rule.id)} />
          ))
        )}
      </div>

      <div className="px-4 py-3 border-t border-blue-500/40 shrink-0">
        <button onClick={onAddRule}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-500/10 hover:bg-blue-500/18 border border-blue-500/30 hover:border-blue-500/50 text-blue-400 text-sm font-semibold transition-all">
          <Plus className="w-4 h-4" />Add Billing Rule
        </button>
      </div>
    </div>
  );
}

// ── Driver Rate Panel ─────────────────────────────────────────────────────────

interface DriverPanelProps {
  profile: DriverProfile;
  vendorNames: string[];
  onAddRule: () => void;
  onEditRule: (r: RateRule) => void;
  onDeleteRule: (id: string) => void;
  onToggleRule: (r: RateRule) => void;
  onDeleteProfile: () => void;
}

function DriverRatePanel({ profile, vendorNames: _vendorNames, onAddRule, onEditRule, onDeleteRule, onToggleRule, onDeleteProfile }: DriverPanelProps) {
  const grouped: Record<string, RateRule[]> = {};
  profile.rules.forEach(r => {
    const key = r.vendor_name || 'All Vendors';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(r);
  });
  const groupKeys = Object.keys(grouped).sort((a, b) =>
    a === 'All Vendors' ? -1 : b === 'All Vendors' ? 1 : a.localeCompare(b)
  );

  const active = profile.rules.filter(r => r.enabled).length;
  const vendorCount = new Set(profile.rules.filter(r => r.vendor_name).map(r => r.vendor_name)).size;

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-blue-500/40 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center text-blue-400 text-sm font-black shrink-0">
              {profile.driver_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">{profile.driver_name}</h3>
              <p className="text-xs text-white/35">
                {active} active rule{active !== 1 ? 's' : ''}
                {vendorCount > 0 ? ` · ${vendorCount} vendor scope${vendorCount !== 1 ? 's' : ''}` : ''}
              </p>
            </div>
          </div>
          <button onClick={onDeleteProfile}
            className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/5 hover:bg-red-500/15 text-white/40 hover:text-red-400 transition-all shrink-0">
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {profile.rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-center">
            <DollarSign className="w-8 h-8 text-white/8 mb-2" />
            <p className="text-sm text-white/30">No pay rules defined</p>
            <p className="text-xs text-white/20 mt-1">Company defaults apply until rules are added</p>
          </div>
        ) : (
          groupKeys.map(group => (
            <div key={group}>
              <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5 px-1">{group}</p>
              <div className="space-y-2">
                {grouped[group].map(rule => (
                  <RuleCard key={rule.id} rule={rule} defs={DRIVER_RATE_DEFS}
                    onToggle={() => onToggleRule(rule)}
                    onEdit={() => onEditRule(rule)}
                    onDelete={() => onDeleteRule(rule.id)} />
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="px-4 py-3 border-t border-blue-500/40 shrink-0">
        <button onClick={onAddRule}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-500/10 hover:bg-blue-500/18 border border-blue-500/30 hover:border-blue-500/50 text-blue-400 text-sm font-semibold transition-all">
          <Plus className="w-4 h-4" />Add Pay Rule
        </button>
      </div>
    </div>
  );
}

// ── Company Defaults Tab ──────────────────────────────────────────────────────

function CompanyDefaultsTab({
  defaults,
  onSaveAll,
}: {
  defaults: DefaultRate[];
  onSaveAll: (updates: DefaultRate[]) => Promise<void>;
}) {
  const allTypes = DEFAULT_GROUPS.flatMap(g => g.items.map(i => i.type));

  const [local, setLocal] = useState<DefaultRate[]>(() =>
    allTypes.map(type => defaults.find(d => d.rate_type === type) ?? { rate_type: type, enabled: false, amount: 0, config: {} })
  );
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLocal(allTypes.map(type => defaults.find(d => d.rate_type === type) ?? { rate_type: type, enabled: false, amount: 0, config: {} }));
    setDirty(new Set());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaults]);

  function update(type: string, field: 'amount' | 'enabled', value: number | boolean) {
    setLocal(prev => prev.map(d => d.rate_type === type ? { ...d, [field]: value } : d));
    setDirty(prev => new Set([...prev, type]));
  }

  async function saveAll() {
    const toSave = [...dirty].map(type => local.find(x => x.rate_type === type)).filter((d): d is DefaultRate => !!d);
    setSaving(true);
    await onSaveAll(toSave);
    setSaving(false);
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-6 py-5 space-y-6">
        <div className="flex items-start gap-3 px-4 py-3 bg-blue-500/8 border border-blue-500/40 rounded-xl">
          <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <p className="text-xs text-white/50 leading-relaxed">
            <span className="text-blue-300 font-semibold">Company Default Rates</span> apply to all vendors and
            drivers unless a specific rate profile overrides them. They are the final fallback in the priority chain.
          </p>
        </div>

        {DEFAULT_GROUPS.map(group => (
          <div key={group.label}>
            <h3 className="text-xs font-bold text-white/40 uppercase tracking-wider mb-3">{group.label}</h3>
            <div className="bg-[#0d1117] border border-blue-500/40 rounded-xl overflow-hidden divide-y divide-blue-500/40">
              {group.items.map(item => {
                const d = local.find(x => x.rate_type === item.type);
                if (!d) return null;
                const isDirty = dirty.has(item.type);
                return (
                  <div key={item.type}
                    className={cn(
                      'group flex items-center gap-4 px-4 py-3.5 transition-all',
                      d.enabled
                        ? 'bg-blue-500/[0.04] hover:bg-blue-500/[0.07]'
                        : 'bg-white/[0.025] hover:bg-blue-500/[0.04]',
                    )}>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className={cn('text-sm font-semibold leading-tight', d.enabled ? 'text-white' : 'text-white/60')}>{item.label}</span>
                        {isDirty && (
                          <span className="text-[9px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded-full leading-none">unsaved</span>
                        )}
                      </div>
                      <span className="text-[10px] text-white/30 mt-0.5 block">
                        {item.pct ? 'Percentage surcharge' : item.mult ? 'Rate multiplier' : 'Per-unit rate'}
                      </span>
                    </div>
                    <div className="relative w-28">
                      {!item.pct && !item.mult && (
                        <span className={cn('absolute left-2.5 top-1/2 -translate-y-1/2 text-xs', d.enabled ? 'text-white/40' : 'text-white/20')}>$</span>
                      )}
                      <input type="number" step="0.01"
                        value={d.amount || ''}
                        onChange={e => update(item.type, 'amount', parseFloat(e.target.value) || 0)}
                        disabled={!d.enabled}
                        placeholder={item.mult ? '1.00' : '0.00'}
                        className={cn(
                          'w-full bg-white/5 border border-white/10 rounded-lg py-1.5 text-sm font-semibold text-white placeholder-white/20 focus:outline-none focus:border-blue-500/55 transition-all',
                          !item.pct && !item.mult ? 'pl-5 pr-2' : 'px-2.5 pr-6',
                          d.enabled ? 'border-white/10 focus:border-blue-500/55' : 'opacity-35 cursor-not-allowed',
                        )}
                      />
                      {(item.pct || item.mult) && (
                        <span className={cn('absolute right-2.5 top-1/2 -translate-y-1/2 text-xs', d.enabled ? 'text-white/40' : 'text-white/20')}>{item.unit}</span>
                      )}
                    </div>
                    <Toggle on={d.enabled} onToggle={() => update(item.type, 'enabled', !d.enabled)} />
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <div>
          <h3 className="text-xs font-bold text-white/40 uppercase tracking-wider mb-3">Rule Priority</h3>
          <div className="bg-[#0d1117] border border-blue-500/40 rounded-xl overflow-hidden divide-y divide-blue-500/40">
            {[
              { n: 1, label: 'Vendor-specific Rate',  desc: 'Custom billing rules on a vendor profile',                              color: 'emerald' as const },
              { n: 2, label: 'Driver-specific Rate',  desc: 'Custom pay rules on a driver profile (optionally vendor-scoped)',       color: 'blue'    as const },
              { n: 3, label: 'Company Default Rate',  desc: 'These defaults — the final fallback for all unmatched vendors/drivers', color: 'slate'   as const },
            ].map(item => (
              <div key={item.n} className="flex items-center gap-3 px-4 py-3">
                <span className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0',
                  item.color === 'emerald' ? 'bg-emerald-500/20 text-emerald-400' :
                  item.color === 'blue'    ? 'bg-blue-500/20 text-blue-400'       :
                                            'bg-white/8 text-white/40',
                )}>{item.n}</span>
                <div>
                  <p className="text-sm font-semibold text-white/80">{item.label}</p>
                  <p className="text-xs text-white/30">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {dirty.size > 0 && (
          <div className="sticky bottom-4">
            <button onClick={saveAll} disabled={saving}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-bold text-sm transition-all shadow-[0_0_24px_rgba(59,130,246,0.09)] disabled:opacity-60">
              {saving
                ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <Save className="w-4 h-4" />}
              Save {dirty.size} change{dirty.size !== 1 ? 's' : ''}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── New Profile Modal ─────────────────────────────────────────────────────────

function NewProfileModal({ mode, onSave, onClose }: {
  mode: 'vendor' | 'driver';
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!name.trim()) return;
    setSaving(true);
    await onSave(name.trim());
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-blue-500/40 rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-500/40">
          <h3 className="text-sm font-bold text-white">
            New {mode === 'vendor' ? 'Vendor' : 'Driver'} Rate Profile
          </h3>
          <button onClick={onClose} className="text-white/40 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4">
          <label className="block text-[10px] text-white/35 uppercase tracking-wider mb-1.5">
            {mode === 'vendor' ? 'Vendor Name' : 'Driver Name'}
          </label>
          <input
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSave()}
            placeholder={mode === 'vendor' ? 'e.g. Delta Airlines' : 'e.g. John Smith'}
            className="w-full bg-white/5 border border-white/12 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/25 focus:outline-none focus:border-blue-500/50"
          />
        </div>
        <div className="px-5 py-3.5 border-t border-blue-500/40 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/8 text-white/60 text-sm font-semibold transition-all">Cancel</button>
          <button onClick={handleSave} disabled={!name.trim() || saving}
            className="px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all disabled:opacity-50 shadow-[0_0_16px_rgba(59,130,246,0.06)]">
            Create Profile
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

type PageTab = 'vendor' | 'driver' | 'defaults';

export default function Pricing() {
  const { user } = useAuth();
  const [tab, setTab] = useState<PageTab>('vendor');

  const [vendorProfiles, setVendorProfiles] = useState<VendorProfile[]>([]);
  const [driverProfiles, setDriverProfiles] = useState<DriverProfile[]>([]);
  const [companyDefaults, setCompanyDefaults] = useState<DefaultRate[]>([]);

  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const selectedVendor = vendorProfiles.find(v => v.id === selectedVendorId) ?? null;
  const selectedDriver = driverProfiles.find(d => d.id === selectedDriverId) ?? null;

  const [vendorSearch, setVendorSearch] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [tenantId, setTenantId] = useState<string | null>(null);

  const [showNewVendor, setShowNewVendor] = useState(false);
  const [showNewDriver, setShowNewDriver] = useState(false);
  const [ruleModal, setRuleModal] = useState<{
    mode: 'vendor' | 'driver';
    profileId: string;
    existing: RateRule | null;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase.from('user_profiles').select('tenant_id').eq('id', user.id).maybeSingle()
      .then(({ data }) => setTenantId(data?.tenant_id ?? null));
  }, [user]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [{ data: vp }, { data: dp }, { data: cd }] = await Promise.all([
      supabase.from('vendor_rate_profiles').select('*, rules:vendor_rate_rules(*)').order('vendor_name'),
      supabase.from('driver_rate_profiles').select('*, rules:driver_rate_rules(*)').order('driver_name'),
      supabase.from('company_default_rates').select('*'),
    ]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setVendorProfiles(((vp ?? []) as any[]).map((p: VendorProfile) => ({ ...p, rules: sortRules(p.rules ?? []) })));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setDriverProfiles(((dp ?? []) as any[]).map((p: DriverProfile) => ({ ...p, rules: sortRules(p.rules ?? []) })));
    setCompanyDefaults((cd ?? []) as DefaultRate[]);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Profile CRUD ──────────────────────────────────────────────────────────────

  async function createVendorProfile(name: string) {
    if (!tenantId) return;
    const { data } = await supabase.from('vendor_rate_profiles')
      .insert({ tenant_id: tenantId, vendor_name: name })
      .select('id').maybeSingle();
    setShowNewVendor(false);
    await loadData();
    if (data?.id) setSelectedVendorId(data.id as string);
  }

  async function createDriverProfile(name: string) {
    if (!tenantId) return;
    const { data } = await supabase.from('driver_rate_profiles')
      .insert({ tenant_id: tenantId, driver_name: name })
      .select('id').maybeSingle();
    setShowNewDriver(false);
    await loadData();
    if (data?.id) setSelectedDriverId(data.id as string);
  }

  async function deleteVendorProfile(id: string) {
    if (!confirm('Delete this vendor rate profile and all its rules?')) return;
    await supabase.from('vendor_rate_profiles').delete().eq('id', id);
    setSelectedVendorId(null);
    await loadData();
  }

  async function deleteDriverProfile(id: string) {
    if (!confirm('Delete this driver rate profile and all its rules?')) return;
    await supabase.from('driver_rate_profiles').delete().eq('id', id);
    setSelectedDriverId(null);
    await loadData();
  }

  async function updateVendorProfile(id: string, updates: Partial<VendorProfile>) {
    await supabase.from('vendor_rate_profiles').update(updates).eq('id', id);
    await loadData();
  }

  // ── Rule CRUD ─────────────────────────────────────────────────────────────────

  async function saveRule(mode: 'vendor' | 'driver', rule: Partial<RateRule>) {
    if (!tenantId) return;
    const table = mode === 'vendor' ? 'vendor_rate_rules' : 'driver_rate_rules';
    if (rule.id) {
      await supabase.from(table).update({
        rate_type: rule.rate_type,
        enabled: rule.enabled,
        amount: rule.amount,
        config: rule.config,
        notes: rule.notes,
        ...(mode === 'driver' ? { vendor_name: rule.vendor_name } : {}),
      }).eq('id', rule.id);
    } else {
      await supabase.from(table).insert({
        tenant_id: tenantId,
        profile_id: rule.profile_id,
        rate_type: rule.rate_type,
        enabled: rule.enabled,
        amount: rule.amount,
        config: rule.config ?? {},
        notes: rule.notes,
        sort_order: rule.sort_order ?? 0,
        ...(mode === 'driver' ? { vendor_name: rule.vendor_name } : {}),
      });
    }
    setRuleModal(null);
    await loadData();
  }

  async function toggleRule(mode: 'vendor' | 'driver', rule: RateRule) {
    const table = mode === 'vendor' ? 'vendor_rate_rules' : 'driver_rate_rules';
    await supabase.from(table).update({ enabled: !rule.enabled }).eq('id', rule.id);
    await loadData();
  }

  async function deleteRule(mode: 'vendor' | 'driver', id: string) {
    const table = mode === 'vendor' ? 'vendor_rate_rules' : 'driver_rate_rules';
    await supabase.from(table).delete().eq('id', id);
    await loadData();
  }

  // ── Company defaults ──────────────────────────────────────────────────────────

  async function saveAllDefaults(updates: DefaultRate[]) {
    if (!tenantId) return;
    for (const d of updates) {
      await supabase.from('company_default_rates').upsert(
        { tenant_id: tenantId, rate_type: d.rate_type, enabled: d.enabled, amount: d.amount, config: d.config ?? {} },
        { onConflict: 'tenant_id,rate_type' }
      );
    }
    await loadData();
  }

  // ── Derived ───────────────────────────────────────────────────────────────────

  const filteredVendors = vendorProfiles.filter(v =>
    v.vendor_name.toLowerCase().includes(vendorSearch.toLowerCase())
  );
  const filteredDrivers = driverProfiles.filter(d =>
    d.driver_name.toLowerCase().includes(driverSearch.toLowerCase())
  );
  const allVendorNames = vendorProfiles.map(v => v.vendor_name);

  const TABS: { id: PageTab; label: string; icon: typeof Building2; count?: number }[] = [
    { id: 'vendor',   label: 'Vendor Rates',    icon: Building2, count: vendorProfiles.length },
    { id: 'driver',   label: 'Driver Rates',    icon: Truck,     count: driverProfiles.length },
    { id: 'defaults', label: 'Company Defaults',icon: Settings },
  ];

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-6 pt-4 pb-0">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h1 className="text-xl font-black text-white tracking-tight">Rates</h1>
            <p className="text-xs text-white/30 mt-0.5">Single source of truth for billing and pay calculations</p>
          </div>
          {tab === 'vendor' && (
            <button onClick={() => setShowNewVendor(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all shadow-[0_0_20px_rgba(59,130,246,0.01)] whitespace-nowrap">
              <Plus className="w-4 h-4" />New Vendor Rate
            </button>
          )}
          {tab === 'driver' && (
            <button onClick={() => setShowNewDriver(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all shadow-[0_0_20px_rgba(59,130,246,0.01)] whitespace-nowrap">
              <Plus className="w-4 h-4" />New Driver Rate
            </button>
          )}
        </div>

        {/* Tab bar */}
        <div className="flex items-center gap-0.5 border-b border-blue-500/40 pb-px">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px',
                tab === t.id ? 'border-blue-400 text-white' : 'border-transparent text-white/35 hover:text-white/60',
              )}>
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className={cn(
                  'text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums',
                  tab === t.id ? 'bg-blue-500/20 text-blue-300' : 'bg-white/8 text-white/30',
                )}>{t.count}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">

        {/* ── Vendor Rates ───────────────────────────────────────────────────── */}
        {tab === 'vendor' && (
          <>
            <div className={cn(
              'flex flex-col border-r border-blue-500/40',
              selectedVendor ? 'hidden xl:flex w-72' : 'flex-1 xl:flex-none xl:w-72',
            )}>
              <div className="px-3 py-2.5 border-b border-blue-500/40 shrink-0">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25" />
                  <input value={vendorSearch} onChange={e => setVendorSearch(e.target.value)}
                    placeholder="Search vendors…"
                    className="w-full bg-white/5 border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-white/25 focus:outline-none focus:border-blue-500/40" />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <div className="w-5 h-5 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                  </div>
                ) : filteredVendors.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 text-center px-4">
                    <Building2 className="w-8 h-8 text-white/8 mb-2" />
                    <p className="text-sm text-white/30">No vendor rate profiles</p>
                    <p className="text-xs text-white/20 mt-1">Click "New Vendor Rate" to add one</p>
                  </div>
                ) : (
                  filteredVendors.map(v => {
                    const active = v.rules.filter(r => r.enabled).length;
                    const sel = selectedVendorId === v.id;
                    return (
                      <button key={v.id} onClick={() => setSelectedVendorId(sel ? null : v.id)}
                        className={cn(
                          'w-full flex items-center gap-3 px-3 py-3 rounded-xl border text-left transition-all',
                          sel
                            ? 'bg-blue-500/8 border-blue-500/55 shadow-[0_0_0_1px_rgba(59,130,246,0.04)]'
                            : 'bg-white/[0.025] border-blue-500/40 hover:bg-blue-500/[0.04] hover:border-blue-500/55',
                        )}>
                        <div className="w-8 h-8 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center shrink-0">
                          <Building2 className="w-3.5 h-3.5 text-blue-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{v.vendor_name}</p>
                          <p className="text-[10px] text-white/35">
                            {active > 0 ? `${active} active rule${active !== 1 ? 's' : ''}` : 'Using defaults'}
                          </p>
                        </div>
                        <ChevronRight className={cn('w-3.5 h-3.5 text-white/20 shrink-0 transition-transform', sel && 'rotate-90')} />
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {selectedVendor ? (
              <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <VendorRatePanel
                  profile={selectedVendor}
                  onAddRule={() => setRuleModal({ mode: 'vendor', profileId: selectedVendor.id, existing: null })}
                  onEditRule={r => setRuleModal({ mode: 'vendor', profileId: selectedVendor.id, existing: r })}
                  onDeleteRule={id => deleteRule('vendor', id)}
                  onToggleRule={r => toggleRule('vendor', r)}
                  onDeleteProfile={() => deleteVendorProfile(selectedVendor.id)}
                  onUpdateProfile={u => updateVendorProfile(selectedVendor.id, u)}
                />
              </div>
            ) : (
              <div className="hidden xl:flex flex-1 items-center justify-center">
                <div className="text-center">
                  <Building2 className="w-12 h-12 text-white/8 mx-auto mb-3" />
                  <p className="text-sm text-white/25">Select a vendor to view its rate profile</p>
                </div>
              </div>
            )}
          </>
        )}

        {/* ── Driver Rates ───────────────────────────────────────────────────── */}
        {tab === 'driver' && (
          <>
            <div className={cn(
              'flex flex-col border-r border-blue-500/40',
              selectedDriver ? 'hidden xl:flex w-72' : 'flex-1 xl:flex-none xl:w-72',
            )}>
              <div className="px-3 py-2.5 border-b border-blue-500/40 shrink-0">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-white/25" />
                  <input value={driverSearch} onChange={e => setDriverSearch(e.target.value)}
                    placeholder="Search drivers…"
                    className="w-full bg-white/5 border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-white/25 focus:outline-none focus:border-blue-500/40" />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <div className="w-5 h-5 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                  </div>
                ) : filteredDrivers.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 text-center px-4">
                    <Truck className="w-8 h-8 text-white/8 mb-2" />
                    <p className="text-sm text-white/30">No driver pay profiles</p>
                    <p className="text-xs text-white/20 mt-1">Click "New Driver Rate" to add one</p>
                  </div>
                ) : (
                  filteredDrivers.map(d => {
                    const active = d.rules.filter(r => r.enabled).length;
                    const vcnt = new Set(d.rules.filter(r => r.vendor_name).map(r => r.vendor_name)).size;
                    const sel = selectedDriverId === d.id;
                    return (
                      <button key={d.id} onClick={() => setSelectedDriverId(sel ? null : d.id)}
                        className={cn(
                          'w-full flex items-center gap-3 px-3 py-3 rounded-xl border text-left transition-all',
                          sel
                            ? 'bg-blue-500/8 border-blue-500/55 shadow-[0_0_0_1px_rgba(59,130,246,0.04)]'
                            : 'bg-white/[0.025] border-blue-500/40 hover:bg-blue-500/[0.04] hover:border-blue-500/55',
                        )}>
                        <div className="w-8 h-8 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center text-blue-400 text-xs font-black shrink-0">
                          {d.driver_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{d.driver_name}</p>
                          <p className="text-[10px] text-white/35">
                            {active > 0 ? `${active} rule${active !== 1 ? 's' : ''}` : 'Using defaults'}
                            {vcnt > 0 ? ` · ${vcnt} vendor${vcnt !== 1 ? 's' : ''}` : ''}
                          </p>
                        </div>
                        <ChevronRight className={cn('w-3.5 h-3.5 text-white/20 shrink-0 transition-transform', sel && 'rotate-90')} />
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {selectedDriver ? (
              <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <DriverRatePanel
                  profile={selectedDriver}
                  vendorNames={allVendorNames}
                  onAddRule={() => setRuleModal({ mode: 'driver', profileId: selectedDriver.id, existing: null })}
                  onEditRule={r => setRuleModal({ mode: 'driver', profileId: selectedDriver.id, existing: r })}
                  onDeleteRule={id => deleteRule('driver', id)}
                  onToggleRule={r => toggleRule('driver', r)}
                  onDeleteProfile={() => deleteDriverProfile(selectedDriver.id)}
                />
              </div>
            ) : (
              <div className="hidden xl:flex flex-1 items-center justify-center">
                <div className="text-center">
                  <Truck className="w-12 h-12 text-white/8 mx-auto mb-3" />
                  <p className="text-sm text-white/25">Select a driver to view pay rules</p>
                </div>
              </div>
            )}
          </>
        )}

        {/* ── Company Defaults ───────────────────────────────────────────────── */}
        {tab === 'defaults' && (
          <CompanyDefaultsTab defaults={companyDefaults} onSaveAll={saveAllDefaults} />
        )}
      </div>

      {/* Modals */}
      {showNewVendor && (
        <NewProfileModal mode="vendor" onSave={createVendorProfile} onClose={() => setShowNewVendor(false)} />
      )}
      {showNewDriver && (
        <NewProfileModal mode="driver" onSave={createDriverProfile} onClose={() => setShowNewDriver(false)} />
      )}
      {ruleModal && (
        <RuleModal
          mode={ruleModal.mode}
          profileId={ruleModal.profileId}
          existing={ruleModal.existing}
          vendorNames={allVendorNames}
          onSave={rule => saveRule(ruleModal.mode, rule)}
          onClose={() => setRuleModal(null)}
        />
      )}
    </div>
  );
}
