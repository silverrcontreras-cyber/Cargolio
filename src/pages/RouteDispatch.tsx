import { useState, useEffect, useMemo, useCallback } from 'react';
import { Route as RouteIcon, Package, Truck, TriangleAlert as AlertTriangle, X, Plus, ChevronRight, MapPin, Weight, Wifi, CircleCheck as CheckCircle2, Search } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import type { Driver } from '../data/mockData';
import { AIRouteOptimizationPanel } from '../components/AIDispatchPanel';
import type { ShipmentInput, DriverInput } from '../lib/aiDispatch';

// ── Types ──────────────────────────────────────────────────────────────────────

interface DispatchRoute {
  id: string;
  route_number: string;
  pickup_location: string;
  status: 'draft' | 'awaiting_driver' | 'broadcast' | 'accepted' | 'in_progress' | 'completed' | 'cancelled';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  vehicle_required: string;
  driver_id: string | null;
  driver_name: string | null;
  driver_pay: number;
  estimated_time_minutes: number;
  estimated_miles: number;
  total_stops: number;
  total_boxes: number;
  total_weight_lbs: number;
  is_broadcast: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface RouteStop {
  id: string;
  route_id: string;
  stop_number: number;
  delivery_address: string;
  customer_name: string;
  customer_phone: string;
  boxes: number;
  weight_lbs: number;
  status: 'pending' | 'current' | 'delivered' | 'failed';
  notes: string;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const VEHICLE_CAPACITIES: Record<string, { label: string; maxWeightLbs: number; maxBoxes: number; tier: number }> = {
  sedan: { label: 'Sedan',     maxWeightLbs: 300,   maxBoxes: 15,  tier: 0 },
  suv:   { label: 'SUV',       maxWeightLbs: 600,   maxBoxes: 40,  tier: 1 },
  van:   { label: 'Cargo Van', maxWeightLbs: 2000,  maxBoxes: 150, tier: 2 },
  truck: { label: 'Box Truck', maxWeightLbs: 5000,  maxBoxes: 400, tier: 3 },
};

const PRIORITY_META: Record<string, { label: string; cls: string }> = {
  low:    { label: 'Low',    cls: 'bg-dark-700/50 text-dark-400 border-dark-600/30' },
  medium: { label: 'Medium', cls: 'bg-sky-500/10 text-sky-400 border-sky-500/20' },
  high:   { label: 'High',   cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  urgent: { label: 'Urgent', cls: 'bg-red-500/10 text-red-400 border-red-500/20' },
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft:           { label: 'Draft',           cls: 'bg-dark-700/50 text-dark-400 border-dark-600/30' },
  awaiting_driver: { label: 'Awaiting Driver', cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  broadcast:       { label: 'Broadcast',       cls: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
  accepted:        { label: 'Accepted',        cls: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20' },
  in_progress:     { label: 'In Progress',     cls: 'bg-brand-500/10 text-brand-400 border-brand-500/20' },
  completed:       { label: 'Completed',       cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  cancelled:       { label: 'Cancelled',       cls: 'bg-dark-700/50 text-dark-400 border-dark-600/30' },
};

const VEHICLE_BADGE_CLS: Record<string, string> = {
  van:   'bg-teal-500/10 text-teal-400 border-teal-500/20',
  truck: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  suv:   'bg-violet-500/10 text-violet-400 border-violet-500/20',
  sedan: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
};

function vehicleCanHandle(driverCat: string, required: string) {
  return (VEHICLE_CAPACITIES[driverCat]?.tier ?? 0) >= (VEHICLE_CAPACITIES[required]?.tier ?? 0);
}

function fmtMin(mins: number) {
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ── Stop dot ──────────────────────────────────────────────────────────────────

const STOP_COLOR: Record<string, string> = {
  pending:   'bg-dark-700 text-dark-400',
  current:   'bg-brand-500 text-white',
  delivered: 'bg-emerald-500 text-white',
  failed:    'bg-red-500 text-white',
};

function StopDot({ n, status, sm }: { n: number; status: string; sm?: boolean }) {
  return (
    <span className={cn(
      'rounded-full flex items-center justify-center font-bold shrink-0',
      sm ? 'w-5 h-5 text-[9px]' : 'w-6 h-6 text-[10px]',
      STOP_COLOR[status] ?? STOP_COLOR.pending
    )}>
      {n}
    </span>
  );
}

// ── Capacity Warning Modal ────────────────────────────────────────────────────

function CapacityWarningModal({ route, driver, onChooseAnother, onCancel }: {
  route: DispatchRoute; driver: Driver; onChooseAnother: () => void; onCancel: () => void;
}) {
  const req = VEHICLE_CAPACITIES[route.vehicle_required];
  const drv = VEHICLE_CAPACITIES[driver.vehicleCategory];
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70">
      <div className="bg-dark-900 border border-red-500/30 rounded-2xl p-6 w-full max-w-sm shadow-2xl">
        <div className="flex flex-col items-center text-center gap-4">
          <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center">
            <AlertTriangle className="w-7 h-7 text-red-400" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Vehicle Capacity Warning</h3>
            <p className="text-sm text-dark-400 mt-1">
              This route requires a <span className="text-white font-semibold">{req?.label ?? route.vehicle_required}</span>.
            </p>
          </div>
          <div className="w-full grid grid-cols-2 gap-3">
            <div className="bg-dark-800/60 rounded-xl p-3 border border-dark-700/30 text-left">
              <p className="text-[10px] text-dark-500 mb-1">Driver's Vehicle</p>
              <p className="text-sm font-semibold text-white">{drv?.label ?? driver.vehicleCategory}</p>
              <p className="text-xs text-dark-400 mt-0.5">{drv?.maxBoxes ?? '?'} boxes max</p>
            </div>
            <div className="bg-red-500/5 rounded-xl p-3 border border-red-500/20 text-left">
              <p className="text-[10px] text-dark-500 mb-1">Route Requires</p>
              <p className="text-sm font-semibold text-white">{req?.label ?? route.vehicle_required}</p>
              <p className="text-xs text-red-400 mt-0.5">{route.total_boxes} boxes</p>
            </div>
          </div>
          <p className="text-xs text-red-400 font-semibold px-3 py-2 bg-red-500/10 rounded-lg w-full border border-red-500/20">
            Assignment Blocked — Vehicle too small for this route
          </p>
          <div className="flex gap-3 w-full">
            <button onClick={onChooseAnother} className="flex-1 py-2.5 rounded-xl bg-brand-500 text-dark-950 text-sm font-bold hover:bg-brand-400 transition-colors">
              Choose Another Driver
            </button>
            <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl bg-dark-800 text-dark-300 text-sm font-medium hover:bg-dark-700 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── No Vehicle Modal ──────────────────────────────────────────────────────────

function NoVehicleModal({ route, drivers, onBroadcast, onClose }: {
  route: DispatchRoute; drivers: Driver[]; onBroadcast: () => void; onClose: () => void;
}) {
  const req = VEHICLE_CAPACITIES[route.vehicle_required];
  const counts = Object.entries(VEHICLE_CAPACITIES).map(([k, cap]) => ({
    label: cap.label,
    count: drivers.filter(d => d.vehicleCategory === k && d.status === 'online').length,
    isReq: k === route.vehicle_required,
  }));
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70">
      <div className="bg-dark-900 border border-amber-500/30 rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">No {req?.label ?? route.vehicle_required}s Available</h3>
            <p className="text-xs text-dark-400">Route requires a {req?.label}.</p>
          </div>
        </div>
        <div className="bg-dark-800/60 rounded-xl border border-dark-700/30 p-3">
          <p className="text-xs font-medium text-dark-300 mb-2">Currently Online</p>
          <div className="grid grid-cols-2 gap-2">
            {counts.map(({ label, count, isReq }) => (
              <div key={label} className={cn('flex justify-between px-2.5 py-1.5 rounded-lg text-xs', isReq ? 'bg-red-500/10 border border-red-500/20' : 'bg-dark-900/50')}>
                <span className={isReq ? 'text-red-300' : 'text-dark-400'}>{label}s</span>
                <span className={cn('font-bold', count === 0 ? 'text-red-400' : 'text-emerald-400')}>{count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-dark-400 uppercase tracking-wider">Recommendations</p>
          <button onClick={onBroadcast} className="w-full py-2 rounded-lg bg-violet-500/15 border border-violet-500/25 text-violet-300 text-sm font-medium hover:bg-violet-500/25 transition-colors text-left px-3">
            Broadcast to All Qualified Drivers
          </button>
          {['Notify Offline Van Drivers', 'Use Third-Party Provider', 'Delay Route'].map(label => (
            <button key={label} onClick={onClose} className="w-full py-2 rounded-lg bg-dark-800 border border-dark-700/30 text-dark-300 text-sm font-medium hover:bg-dark-700 transition-colors text-left px-3">
              {label}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="flex items-center gap-1.5 text-xs text-dark-500 hover:text-dark-300 transition-colors mx-auto">
          <X className="w-3.5 h-3.5" /> Dismiss
        </button>
      </div>
    </div>
  );
}

// ── Create Route Drawer ───────────────────────────────────────────────────────

const EMPTY_STOP = { address: '', customer: '', phone: '', boxes: '1', wt: '0' };
type StopForm = typeof EMPTY_STOP;

function CreateRouteDrawer({ onSave, onClose }: {
  onSave: (r: Omit<DispatchRoute, 'id' | 'created_at' | 'updated_at'>, stops: Omit<RouteStop, 'id' | 'route_id' | 'created_at'>[]) => void;
  onClose: () => void;
}) {
  const [pickup, setPickup] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [vehicle, setVehicle] = useState('van');
  const [pay, setPay] = useState('');
  const [hours, setHours] = useState('');
  const [miles, setMiles] = useState('');
  const [notes, setNotes] = useState('');
  const [stops, setStops] = useState<StopForm[]>([{ ...EMPTY_STOP }]);
  const [saving, setSaving] = useState(false);

  const validStops = stops.filter(s => s.address.trim());
  const totalBoxes = stops.reduce((s, st) => s + (parseInt(st.boxes) || 0), 0);
  const totalWt = stops.reduce((s, st) => s + (parseFloat(st.wt) || 0), 0);

  function upStop(i: number, k: keyof StopForm, v: string) {
    setStops(prev => prev.map((s, idx) => idx === i ? { ...s, [k]: v } : s));
  }

  function handleSubmit() {
    if (!pickup.trim() || validStops.length === 0) return;
    setSaving(true);
    const rn = `R-${Math.floor(1000 + Math.random() * 9000)}`;
    onSave(
      {
        route_number: rn, pickup_location: pickup,
        status: 'awaiting_driver', priority, vehicle_required: vehicle,
        driver_id: null, driver_name: null,
        driver_pay: parseFloat(pay) || 0,
        estimated_time_minutes: Math.round((parseFloat(hours) || 0) * 60),
        estimated_miles: parseFloat(miles) || 0,
        total_stops: validStops.length,
        total_boxes: totalBoxes,
        total_weight_lbs: totalWt,
        is_broadcast: false,
        notes,
      },
      validStops.map((s, i) => ({
        stop_number: i + 1,
        delivery_address: s.address,
        customer_name: s.customer,
        customer_phone: s.phone,
        boxes: parseInt(s.boxes) || 1,
        weight_lbs: parseFloat(s.wt) || 0,
        status: 'pending' as const,
        notes: '',
        route_id: '',
      }))
    );
  }

  const inputCls = 'w-full bg-[#080c12] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all';
  const selectCls = 'w-full bg-[#080c12] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white outline-none focus:border-brand-500/50 transition-all';
  const miniInputCls = 'w-full bg-[#080c12] border border-[#1e2836] rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/50';

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50" onClick={onClose} />
      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-lg bg-[#0d1117] border-l border-[#1e2836] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2836] shrink-0">
          <div>
            <h3 className="text-base font-bold text-white">Create Route</h3>
            <p className="text-xs text-dark-400 mt-0.5">Batch multiple stops into one driver assignment</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-[#080c12] flex items-center justify-center text-dark-400 hover:text-white hover:bg-[#141c28] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-5">
          {/* Route basics */}
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-dark-300 block mb-1">Pickup Location *</label>
              <input value={pickup} onChange={e => setPickup(e.target.value)} placeholder="Warehouse or vendor address..." className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-dark-300 block mb-1">Priority</label>
                <select value={priority} onChange={e => setPriority(e.target.value as 'low' | 'medium' | 'high' | 'urgent')} className={selectCls}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-dark-300 block mb-1">Vehicle Required</label>
                <select value={vehicle} onChange={e => setVehicle(e.target.value)} className={selectCls}>
                  <option value="sedan">Sedan (300 lbs / 15 boxes)</option>
                  <option value="suv">SUV (600 lbs / 40 boxes)</option>
                  <option value="van">Cargo Van (2,000 lbs / 150 boxes)</option>
                  <option value="truck">Box Truck (5,000 lbs / 400 boxes)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-dark-300 block mb-1">Driver Pay ($)</label>
                <input type="number" value={pay} onChange={e => setPay(e.target.value)} placeholder="0" className={inputCls} />
              </div>
              <div>
                <label className="text-xs font-medium text-dark-300 block mb-1">Est. Hours</label>
                <input type="number" value={hours} onChange={e => setHours(e.target.value)} placeholder="0" className={inputCls} />
              </div>
              <div>
                <label className="text-xs font-medium text-dark-300 block mb-1">Est. Miles</label>
                <input type="number" value={miles} onChange={e => setMiles(e.target.value)} placeholder="0" className={inputCls} />
              </div>
            </div>
          </div>

          {/* Stops */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-xs font-semibold text-white">Delivery Stops</p>
                <p className="text-[10px] text-dark-500 mt-0.5">{validStops.length} stop{validStops.length !== 1 ? 's' : ''} · {totalBoxes} boxes · {totalWt.toFixed(1)} lbs</p>
              </div>
              <button onClick={() => setStops(s => [...s, { ...EMPTY_STOP }])} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-brand-500/10 border border-brand-500/20 text-brand-400 text-xs font-medium hover:bg-brand-500/20 transition-colors">
                <Plus className="w-3.5 h-3.5" /> Add Stop
              </button>
            </div>
            <div className="space-y-3">
              {stops.map((stop, i) => (
                <div key={i} className="bg-[#080c12] border border-[#1e2836] rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <StopDot n={i + 1} status="pending" sm />
                    {stops.length > 1 && (
                      <button onClick={() => setStops(s => s.filter((_, idx) => idx !== i))} className="text-dark-600 hover:text-red-400 transition-colors">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input value={stop.address} onChange={e => upStop(i, 'address', e.target.value)} placeholder="Delivery address *" className={miniInputCls} />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={stop.customer} onChange={e => upStop(i, 'customer', e.target.value)} placeholder="Customer name" className={miniInputCls} />
                    <input value={stop.phone} onChange={e => upStop(i, 'phone', e.target.value)} placeholder="Phone" className={miniInputCls} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-1.5 bg-[#080c12] border border-[#1e2836] rounded-lg px-2.5 py-1.5">
                      <Package className="w-3 h-3 text-dark-500 shrink-0" />
                      <input type="number" value={stop.boxes} onChange={e => upStop(i, 'boxes', e.target.value)} className="flex-1 bg-transparent text-xs text-white outline-none min-w-0" placeholder="Boxes" />
                      <span className="text-[10px] text-dark-600">boxes</span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-[#080c12] border border-[#1e2836] rounded-lg px-2.5 py-1.5">
                      <Weight className="w-3 h-3 text-dark-500 shrink-0" />
                      <input type="number" value={stop.wt} onChange={e => upStop(i, 'wt', e.target.value)} className="flex-1 bg-transparent text-xs text-white outline-none min-w-0" placeholder="Weight" />
                      <span className="text-[10px] text-dark-600">lbs</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-dark-300 block mb-1">Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Special instructions..." className="w-full bg-[#080c12] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 resize-none" />
          </div>
        </div>

        <div className="px-5 py-4 border-t border-[#1e2836] flex gap-3 shrink-0">
          <button onClick={handleSubmit} disabled={saving || !pickup.trim() || validStops.length === 0} className="flex-1 py-2.5 rounded-xl bg-brand-500 text-dark-950 text-sm font-bold hover:bg-brand-400 disabled:opacity-50 transition-colors">
            {saving ? 'Creating...' : 'Create Route'}
          </button>
          <button onClick={onClose} className="px-5 py-2.5 rounded-xl bg-[#080c12] text-dark-300 text-sm font-medium hover:bg-[#141c28] transition-colors">Cancel</button>
        </div>
      </div>
    </>
  );
}

// ── Route Detail Panel ────────────────────────────────────────────────────────

function RouteDetailPanel({ route, stops, drivers, onClose, onAssign, onBroadcast, onNoVehicle }: {
  route: DispatchRoute;
  stops: RouteStop[];
  drivers: Driver[];
  onClose: () => void;
  onAssign: (route: DispatchRoute, driver: Driver) => void;
  onBroadcast: (route: DispatchRoute) => void;
  onNoVehicle: (route: DispatchRoute) => void;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const statusMeta = STATUS_META[route.status] ?? STATUS_META.draft;
  const priorityMeta = PRIORITY_META[route.priority] ?? PRIORITY_META.medium;
  const cap = VEHICLE_CAPACITIES[route.vehicle_required];
  const canAssign = !['in_progress', 'completed', 'cancelled'].includes(route.status);
  const qualifiedOnline = drivers.filter(d =>
    (d.status === 'online' || d.status === 'busy') && vehicleCanHandle(d.vehicleCategory, route.vehicle_required)
  );
  const completedStops = stops.filter(s => s.status === 'delivered').length;

  function handleAssignClick() {
    if (qualifiedOnline.length === 0) { onNoVehicle(route); }
    else { setShowPicker(v => !v); }
  }

  const STATS = [
    { label: 'Stops',  value: String(route.total_stops),        color: 'text-brand-400' },
    { label: 'Boxes',  value: String(route.total_boxes),         color: 'text-sky-400' },
    { label: 'Weight', value: `${route.total_weight_lbs} lbs`,   color: 'text-amber-400' },
    { label: 'Time',   value: fmtMin(route.estimated_time_minutes), color: 'text-white' },
    { label: 'Miles',  value: `${route.estimated_miles} mi`,    color: 'text-white' },
    { label: 'Pay',    value: `$${route.driver_pay}`,           color: 'text-emerald-400' },
  ];

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md bg-dark-900 border-l border-dark-700/50 flex flex-col shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex items-start gap-3 px-5 py-4 border-b border-dark-700/40 shrink-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-bold text-white font-mono">{route.route_number}</span>
              <span className={cn('text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase tracking-wider', statusMeta.cls)}>{statusMeta.label}</span>
              <span className={cn('text-[10px] px-2 py-0.5 rounded-full border font-semibold', priorityMeta.cls)}>{priorityMeta.label}</span>
            </div>
            <p className="text-xs text-dark-400 mt-1 flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 shrink-0 text-brand-400/60" />
              {route.pickup_location}
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-dark-800 flex items-center justify-center text-dark-400 hover:text-white hover:bg-dark-700 transition-colors shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-3 border-b border-dark-700/40 shrink-0">
          {STATS.map(({ label, value, color }, i) => (
            <div key={label} className={cn('flex flex-col items-center py-3', i % 3 !== 2 && 'border-r border-dark-700/40', i < 3 && 'border-b border-dark-700/40')}>
              <p className={cn('text-sm font-bold', color)}>{value}</p>
              <p className="text-[10px] text-dark-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Vehicle + driver strip */}
        <div className="px-5 py-2.5 border-b border-dark-700/40 flex items-center gap-3 shrink-0">
          <Truck className="w-3.5 h-3.5 text-dark-500 shrink-0" />
          <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wider border', VEHICLE_BADGE_CLS[route.vehicle_required] ?? VEHICLE_BADGE_CLS.sedan)}>
            {cap?.label ?? route.vehicle_required}
          </span>
          {route.driver_name ? (
            <div className="ml-auto flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400 text-[9px] font-bold">
                {route.driver_name.split(' ').map(n => n[0]).join('')}
              </div>
              <span className="text-xs text-white font-medium">{route.driver_name}</span>
            </div>
          ) : route.is_broadcast ? (
            <div className="ml-auto flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-violet-400 animate-pulse" />
              <span className="text-xs text-violet-400 font-medium">Broadcast Active</span>
            </div>
          ) : (
            <span className="ml-auto text-xs text-dark-600 italic">Unassigned</span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">

          {/* Progress bar */}
          {route.status === 'in_progress' && stops.length > 0 && (
            <div className="px-5 py-3 border-b border-dark-700/30">
              <div className="flex justify-between text-xs text-dark-400 mb-1.5">
                <span>Route Progress</span>
                <span className="text-white font-semibold">{completedStops} / {stops.length} stops</span>
              </div>
              <div className="h-1.5 rounded-full bg-dark-800 overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${stops.length > 0 ? (completedStops / stops.length) * 100 : 0}%` }} />
              </div>
            </div>
          )}

          {/* Notes */}
          {route.notes && (
            <div className="px-5 pt-4">
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-200/80 leading-relaxed">{route.notes}</p>
              </div>
            </div>
          )}

          {/* Stops list */}
          <div className="px-5 py-4 space-y-2">
            <p className="text-xs font-semibold text-dark-400 uppercase tracking-wider mb-3">
              Delivery Stops
              <span className="text-brand-400 normal-case font-normal ml-2">
                {stops.length > 0 ? `(${stops.length} stops)` : `(${route.total_stops} planned)`}
              </span>
            </p>
            {stops.map(stop => (
              <div key={stop.id} className={cn(
                'flex items-start gap-3 p-3 rounded-xl border transition-colors',
                stop.status === 'current'   ? 'bg-brand-500/5 border-brand-500/20' :
                stop.status === 'delivered' ? 'bg-emerald-500/5 border-emerald-500/10 opacity-60' :
                stop.status === 'failed'    ? 'bg-red-500/5 border-red-500/20' :
                'bg-dark-800/40 border-dark-700/20'
              )}>
                <StopDot n={stop.stop_number} status={stop.status} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-white font-medium leading-snug">{stop.delivery_address}</p>
                  {stop.customer_name && (
                    <p className="text-[10px] text-dark-500 mt-0.5">
                      {stop.customer_name}{stop.customer_phone && ` · ${stop.customer_phone}`}
                    </p>
                  )}
                  <p className="text-[10px] text-dark-600 mt-0.5">{stop.boxes} boxes · {stop.weight_lbs} lbs</p>
                </div>
                <span className={cn(
                  'text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full shrink-0',
                  stop.status === 'current'   ? 'bg-brand-500/20 text-brand-300' :
                  stop.status === 'delivered' ? 'bg-emerald-500/20 text-emerald-400' :
                  stop.status === 'failed'    ? 'bg-red-500/20 text-red-400' :
                  'bg-dark-700/50 text-dark-500'
                )}>
                  {stop.status}
                </span>
              </div>
            ))}
            {stops.length === 0 && (
              <p className="text-xs text-dark-600 italic text-center py-4">
                {route.total_stops} stops planned — full stop list loads on assignment
              </p>
            )}
          </div>

          {/* Driver picker */}
          {showPicker && (
            <div className="px-5 pb-4 space-y-2">
              <p className="text-xs font-semibold text-dark-300 uppercase tracking-wider">
                Select Driver — {qualifiedOnline.length} qualified online
              </p>
              {drivers.filter(d => d.status === 'online' || d.status === 'busy').map(driver => {
                const ok = vehicleCanHandle(driver.vehicleCategory, route.vehicle_required);
                const dCap = VEHICLE_CAPACITIES[driver.vehicleCategory];
                return (
                  <button
                    key={driver.id}
                    onClick={() => {
                      if (ok) setShowPicker(false);
                      onAssign(route, driver);
                    }}
                    className={cn(
                      'w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-left',
                      ok ? 'bg-dark-800/40 border-dark-700/30 hover:bg-dark-800 hover:border-dark-600/50' :
                           'bg-dark-800/20 border-dark-700/20'
                    )}
                  >
                    <div className={cn('w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0', ok ? 'bg-emerald-500/10 text-emerald-400' : 'bg-dark-800 text-dark-500')}>
                      {driver.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-sm font-medium truncate', ok ? 'text-white' : 'text-dark-500')}>{driver.name}</p>
                      <p className="text-xs text-dark-600">{driver.vehicleType} · {dCap?.maxBoxes ?? '?'} boxes max</p>
                    </div>
                    {ok ? (
                      <span className="text-[10px] text-emerald-400 font-medium shrink-0">Eligible</span>
                    ) : (
                      <span className="text-[10px] text-red-400/70 font-medium shrink-0">Too small</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer actions */}
        {canAssign && (
          <div className="px-5 py-4 border-t border-dark-700/40 space-y-2 shrink-0">
            {!route.is_broadcast && (
              <button onClick={handleAssignClick} className="w-full py-2.5 rounded-xl bg-brand-500 text-dark-950 text-sm font-bold hover:bg-brand-400 transition-colors">
                {showPicker ? 'Cancel Selection' : 'Assign Driver'}
              </button>
            )}
            {!route.is_broadcast && (
              <button onClick={() => onBroadcast(route)} className="w-full py-2 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-300 text-sm font-medium hover:bg-violet-500/20 transition-colors flex items-center justify-center gap-2">
                <Wifi className="w-4 h-4" />
                Broadcast Route
              </button>
            )}
            {route.is_broadcast && (
              <div className="flex items-center justify-center gap-2 py-2 text-sm text-violet-400">
                <Wifi className="w-4 h-4 animate-pulse" />
                Awaiting first qualified driver to accept
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// ── Route Row (full-width single line) ────────────────────────────────────────

function RouteRow({ route, onClick }: { route: DispatchRoute; onClick: () => void }) {
  const statusMeta = STATUS_META[route.status] ?? STATUS_META.draft;
  const cap = VEHICLE_CAPACITIES[route.vehicle_required];
  const updated = route.updated_at ? new Date(route.updated_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  return (
    <button onClick={onClick} className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-4 py-3 hover:border-[#253040] hover:bg-[#10161f] transition-all text-left group flex items-center gap-4">
      {/* Route ID */}
      <div className="w-28 shrink-0 min-w-0">
        <p className="text-sm font-bold text-white font-mono group-hover:text-brand-300 transition-colors truncate">{route.route_number}</p>
      </div>

      {/* Status badge */}
      <div className="w-32 shrink-0">
        <span className={cn('text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase tracking-wider whitespace-nowrap', statusMeta.cls)}>{statusMeta.label}</span>
      </div>

      {/* Vehicle */}
      <div className="w-24 shrink-0 hidden md:block">
        <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wider border whitespace-nowrap', VEHICLE_BADGE_CLS[route.vehicle_required] ?? VEHICLE_BADGE_CLS.sedan)}>
          {cap?.label ?? route.vehicle_required}
        </span>
      </div>

      {/* Stops */}
      <div className="w-16 shrink-0 hidden sm:block text-center">
        <p className="text-sm font-bold text-white">{route.total_stops}</p>
        <p className="text-[9px] text-dark-600">stops</p>
      </div>

      {/* Distance */}
      <div className="w-16 shrink-0 hidden lg:block text-center">
        <p className="text-sm font-bold text-white">{route.estimated_miles}</p>
        <p className="text-[9px] text-dark-600">mi</p>
      </div>

      {/* Est. time */}
      <div className="w-20 shrink-0 hidden lg:block text-center">
        <p className="text-sm font-bold text-white">{fmtMin(route.estimated_time_minutes)}</p>
        <p className="text-[9px] text-dark-600">time</p>
      </div>

      {/* Pay */}
      <div className="w-16 shrink-0 text-center">
        <p className="text-sm font-bold text-emerald-400">${route.driver_pay}</p>
        <p className="text-[9px] text-dark-600">pay</p>
      </div>

      {/* Driver */}
      <div className="flex-1 min-w-0 shrink-0">
        {route.driver_name ? (
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400 text-[9px] font-bold shrink-0">
              {route.driver_name.split(' ').map(n => n[0]).join('')}
            </div>
            <span className="text-xs text-white font-medium truncate">{route.driver_name}</span>
          </div>
        ) : route.is_broadcast ? (
          <div className="flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5 text-violet-400 animate-pulse shrink-0" />
            <span className="text-xs text-violet-400 font-medium">Broadcast Live</span>
          </div>
        ) : (
          <span className="text-xs text-dark-600 italic">Unassigned</span>
        )}
      </div>

      {/* Last updated */}
      <div className="w-28 shrink-0 hidden xl:block text-right">
        <p className="text-[10px] text-dark-500">{updated}</p>
      </div>

      {/* Actions */}
      <div className="w-8 shrink-0 flex justify-end">
        <ChevronRight className="w-4 h-4 text-dark-600 group-hover:text-brand-400 transition-colors" />
      </div>
    </button>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

type FilterKey = 'all' | 'awaiting' | 'active' | 'broadcast' | 'completed';

export default function RouteDispatch() {
  const [routes, setRoutes] = useState<DispatchRoute[]>([]);
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [capWarn, setCapWarn] = useState<{ route: DispatchRoute; driver: Driver } | null>(null);
  const [noVehicleRoute, setNoVehicleRoute] = useState<DispatchRoute | null>(null);

  const selected = routes.find(r => r.id === selectedId) ?? null;

  const loadRoutes = useCallback(async () => {
    const { data } = await supabase.from('routes').select('*').order('created_at', { ascending: false });
    if (data) setRoutes(data as DispatchRoute[]);
    setLoading(false);
  }, []);

  useEffect(() => { loadRoutes(); }, [loadRoutes]);

  // Realtime: auto-update when routes change (create/assign/status/complete)
  useEffect(() => {
    const channel = supabase.channel('routes-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'routes' }, () => { loadRoutes(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadRoutes]);

  useEffect(() => {
    supabase.from('driver_profiles')
      .select('id, full_name, vehicle_plate, vehicle_types, active')
      .then(({ data }) => {
        if (!data) return;
        setDrivers(data.map((r: Record<string, unknown>) => {
          const types = (r.vehicle_types as string[] | null) ?? [];
          return {
            id: r.id as string,
            name: (r.full_name as string) || 'Driver',
            email: '', phone: '',
            status: 'offline' as Driver['status'],
            vehicleType: types[0] ?? '',
            vehicleCategory: (types[0] ?? 'sedan') as Driver['vehicleCategory'],
            vehiclePlate: (r.vehicle_plate as string) ?? '',
            rating: 0, totalDeliveries: 0, earningsToday: 0, joinedAt: '',
          };
        }));
      });
  }, []);

  useEffect(() => {
    if (!selectedId) { setStops([]); return; }
    supabase.from('route_stops').select('*').eq('route_id', selectedId).order('stop_number').then(({ data }) => {
      if (data) setStops(data as RouteStop[]);
    });
  }, [selectedId]);

  async function handleCreate(
    routeData: Omit<DispatchRoute, 'id' | 'created_at' | 'updated_at'>,
    stopsData: Omit<RouteStop, 'id' | 'route_id' | 'created_at'>[]
  ) {
    const { data: nr, error } = await supabase.from('routes')
      .insert({ ...routeData, updated_at: new Date().toISOString() })
      .select().maybeSingle();
    if (error || !nr) { setShowCreate(false); return; }
    if (stopsData.length > 0) {
      await supabase.from('route_stops').insert(stopsData.map(s => ({ ...s, route_id: nr.id })));
    }
    setRoutes(prev => [nr as DispatchRoute, ...prev]);
    setShowCreate(false);
    setSelectedId(nr.id);
  }

  function handleAssign(route: DispatchRoute, driver: Driver) {
    if (!vehicleCanHandle(driver.vehicleCategory, route.vehicle_required)) {
      setCapWarn({ route, driver });
      return;
    }
    const patch = { driver_id: driver.id, driver_name: driver.name, status: 'accepted' as const, updated_at: new Date().toISOString() };
    supabase.from('routes').update(patch).eq('id', route.id);
    setRoutes(prev => prev.map(r => r.id === route.id ? { ...r, ...patch } : r));
    setSelectedId(null);
  }

  function handleBroadcast(route: DispatchRoute) {
    const patch = { is_broadcast: true, status: 'broadcast' as const, updated_at: new Date().toISOString() };
    supabase.from('routes').update(patch).eq('id', route.id);
    setRoutes(prev => prev.map(r => r.id === route.id ? { ...r, ...patch } : r));
    setNoVehicleRoute(null);
  }

  const filtered = routes.filter(r => {
    if (filter === 'awaiting')  { if (!(r.status === 'awaiting_driver')) return false; }
    else if (filter === 'active')    { if (!(['in_progress','accepted'].includes(r.status))) return false; }
    else if (filter === 'broadcast') { if (!(r.is_broadcast || r.status === 'broadcast')) return false; }
    else if (filter === 'completed') { if (!(r.status === 'completed' || r.status === 'cancelled')) return false; }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matches =
        r.route_number.toLowerCase().includes(q) ||
        (r.driver_name ?? '').toLowerCase().includes(q) ||
        r.pickup_location.toLowerCase().includes(q);
      if (!matches) return false;
    }
    return true;
  });

  const FILTERS: { key: FilterKey; label: string; badge: number }[] = [
    { key: 'all',       label: 'All Routes',      badge: routes.length },
    { key: 'awaiting',  label: 'Awaiting Driver',  badge: routes.filter(r => r.status === 'awaiting_driver').length },
    { key: 'active',    label: 'In Progress',      badge: routes.filter(r => ['in_progress','accepted'].includes(r.status)).length },
    { key: 'broadcast', label: 'Broadcast Live',   badge: routes.filter(r => r.status === 'broadcast').length },
    { key: 'completed', label: 'Completed',        badge: routes.filter(r => r.status === 'completed' || r.status === 'cancelled').length },
  ];

  // Build AI inputs from unassigned routes (for route optimization)
  const aiShipments: ShipmentInput[] = useMemo(() =>
    routes
      .filter(r => r.status === 'awaiting_driver' || r.status === 'draft')
      .map(r => ({
        id: r.id,
        shipmentNumber: r.route_number,
        orderNumber: r.route_number,
        pickupAddress: r.pickup_location,
        deliveryAddress: r.route_number, // routes don't have a single delivery address
        weight: r.total_weight_lbs,
        vehicleType: r.vehicle_required,
        revenue: r.driver_pay,
      })).filter((_, i) => i < 20), // cap at 20 for perf
  [routes]);

  const aiDrivers: DriverInput[] = useMemo(() =>
    drivers.map(d => ({
      id: d.id,
      name: d.name,
      vehicleCategory: d.vehicleCategory,
      vehicleType: d.vehicleType,
      vehiclePlate: d.vehiclePlate,
      rating: d.rating,
      distanceMiles: d.distanceMiles ?? 5,
      status: d.status,
      totalDeliveries: d.totalDeliveries,
    })),
  [drivers]);

  return (
    <div className="space-y-5">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Route Dispatch</h1>
          <p className="text-dark-400 text-sm mt-0.5">Batch multiple delivery stops into single driver assignments</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-dark-950 text-sm font-bold hover:bg-brand-400 transition-colors">
          <Plus className="w-4 h-4" />
          Create Route
        </button>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Awaiting Driver', value: routes.filter(r => r.status === 'awaiting_driver').length, color: 'text-amber-400',   border: 'border-amber-500/20' },
          { label: 'In Progress',     value: routes.filter(r => r.status === 'in_progress').length,     color: 'text-brand-400',   border: 'border-brand-500/20' },
          { label: 'Broadcast Live',  value: routes.filter(r => r.status === 'broadcast').length,        color: 'text-violet-400',  border: 'border-violet-500/20' },
          { label: 'Completed',       value: routes.filter(r => r.status === 'completed').length,        color: 'text-emerald-400', border: 'border-emerald-500/20' },
        ].map(({ label, value, color, border }) => (
          <div key={label} className={cn('bg-[#040507] border rounded-xl px-4 py-3 text-center', border)}>
            <p className={cn('text-3xl font-bold leading-none', color)}>{value}</p>
            <p className="text-[10px] text-dark-500 mt-1.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Filter tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {FILTERS.map(({ key, label, badge }) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={cn(
                'flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold transition-all border-r border-[#1e2836] last:border-r-0 whitespace-nowrap',
                filter === key ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]',
              )}
            >
              {label}
              <span className={cn(
                'text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center leading-none',
                filter === key ? 'bg-white/20 text-white' : 'bg-dark-800 text-dark-400',
              )}>
                {badge}
              </span>
            </button>
          ))}
        </div>
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-600" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search route ID, driver, address…"
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors"
          />
        </div>
      </div>

      {/* AI Route Optimization — shown when there are unassigned routes */}
      {aiShipments.length > 1 && (
        <AIRouteOptimizationPanel
          shipments={aiShipments}
          drivers={aiDrivers}
          onSelectGroup={() => setShowCreate(true)}
        />
      )}

      {/* Route list — full-width rows */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 bg-[#0d1117] border border-[#1e2836] rounded-xl gap-4">
          <div className="w-16 h-16 rounded-2xl bg-dark-800 border border-dark-700/40 flex items-center justify-center">
            <RouteIcon className="w-8 h-8 text-dark-600" />
          </div>
          <div className="text-center">
            <p className="text-xl font-bold text-white">No Batch Deliveries Yet</p>
            <p className="text-sm text-dark-400 mt-2 max-w-sm">Create your first batch delivery to start assigning multiple deliveries to drivers.</p>
          </div>
          <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-500 text-dark-950 text-sm font-bold hover:bg-brand-400 transition-colors shadow-lg shadow-brand-500/20">
            <Plus className="w-4 h-4" />
            + Create Batch Delivery
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(route => <RouteRow key={route.id} route={route} onClick={() => setSelectedId(route.id)} />)}
        </div>
      )}

      {/* Overlays */}
      {selected && (
        <RouteDetailPanel
          route={selected} stops={stops} drivers={drivers}
          onClose={() => setSelectedId(null)}
          onAssign={handleAssign}
          onBroadcast={handleBroadcast}
          onNoVehicle={r => { setNoVehicleRoute(r); setSelectedId(null); }}
        />
      )}
      {showCreate && <CreateRouteDrawer onSave={handleCreate} onClose={() => setShowCreate(false)} />}
      {capWarn && (
        <CapacityWarningModal
          route={capWarn.route} driver={capWarn.driver}
          onChooseAnother={() => setCapWarn(null)}
          onCancel={() => { setCapWarn(null); setSelectedId(null); }}
        />
      )}
      {noVehicleRoute && (
        <NoVehicleModal
          route={noVehicleRoute} drivers={drivers}
          onBroadcast={() => handleBroadcast(noVehicleRoute)}
          onClose={() => setNoVehicleRoute(null)}
        />
      )}

      {/* Assignment success toast */}
      {!selected && routes.some(r => r.status === 'accepted' && r.updated_at > new Date(Date.now() - 5000).toISOString()) && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-dark-800 border border-dark-700/50 shadow-2xl text-sm font-medium text-white">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          Driver assigned successfully
        </div>
      )}
    </div>
  );
}
