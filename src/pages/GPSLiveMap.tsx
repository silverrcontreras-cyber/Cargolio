import { useState, useEffect } from 'react';
import {
  Search, Plus, MessageSquare, Phone, Copy, Pencil, Trash2, X,
  Truck, Navigation, Layers, MapPin, Package,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

type DeliveryStatus = 'in_transit' | 'delivered' | 'pending';
type TrackingTab = 'details' | 'tracking' | 'notes';
type VehicleType = 'sedan' | 'truck' | 'sprinter' | 'hatchback';

interface Delivery {
  id: string;
  status: DeliveryStatus;
  progress: number;
  origin: { line1: string; line2: string };
  destination: { line1: string; line2: string };
  recipient: { name: string; role: string; img: string };
  vehicleType: VehicleType;
}

interface RouteStop {
  stop: number;
  customer: string;
  address: string;
  packages: number;
  status: 'delivered' | 'current' | 'upcoming';
  eta: string;
}

interface DriverRoute {
  firstName: string;
  vehicleType: VehicleType;
  vehicleLabel: string;
  stops: RouteStop[];
}

const STATUS_CFG: Record<DeliveryStatus, { label: string; color: string; badge: string }> = {
  in_transit: { label: 'In transit', color: '#3b82f6', badge: 'bg-blue-500/20 text-blue-400 border-blue-500/40' },
  delivered:  { label: 'Delivered',  color: '#10b981', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  pending:    { label: 'Awaiting Acceptance',    color: '#f59e0b', badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
};

const VEHICLE_LABELS: Record<VehicleType, string> = {
  sedan: 'Sedan',
  hatchback: 'Hatchback',
  truck: 'Pickup Truck',
  sprinter: 'Sprinter Van',
};

const DRIVER_ROUTES: Record<string, DriverRoute> = {};

// SVG coordinates
const ORIGIN_SVG = { x: 18, y: 48 };
const TRUCK_SVG  = { x: 42, y: 52 };
const DEST_SVG   = { x: 62, y: 42 };

// ── Vehicle SVG shapes (all centered at 0,0, normalized scale) ──────────────

function SedanSVG({ size = 1 }: { size?: number }) {
  const s = size;
  return (
    <>
      {/* Body — long and low */}
      <rect x={-3.5 * s} y={-0.6 * s} width={7 * s} height={1.6 * s} rx={0.5 * s} fill="white" opacity="0.92" />
      {/* Cabin — centered arch (classic 3-box) */}
      <path d={`M ${-1.6 * s} ${-0.6 * s} Q ${-1.2 * s} ${-2.6 * s} ${0 * s} ${-2.8 * s} Q ${1.2 * s} ${-2.8 * s} ${1.8 * s} ${-0.6 * s} Z`} fill="white" opacity="0.88" />
      {/* Wheels */}
      <circle cx={-2.2 * s} cy={1.8 * s} r={0.95 * s} fill="white" opacity="0.92" />
      <circle cx={2.2 * s}  cy={1.8 * s} r={0.95 * s} fill="white" opacity="0.92" />
    </>
  );
}

function HatchbackSVG({ size = 1 }: { size?: number }) {
  const s = size;
  return (
    <>
      {/* Body — slightly shorter than sedan */}
      <rect x={-3 * s} y={-0.6 * s} width={6 * s} height={1.6 * s} rx={0.5 * s} fill="white" opacity="0.92" />
      {/* Cabin — wider, extends further to rear (no trunk step) */}
      <path d={`M ${-1 * s} ${-0.6 * s} Q ${-0.5 * s} ${-2.6 * s} ${0.8 * s} ${-2.8 * s} Q ${2 * s} ${-2.8 * s} ${2.6 * s} ${-0.6 * s} Z`} fill="white" opacity="0.88" />
      {/* Wheels */}
      <circle cx={-1.9 * s} cy={1.8 * s} r={0.95 * s} fill="white" opacity="0.92" />
      <circle cx={1.9 * s}  cy={1.8 * s} r={0.95 * s} fill="white" opacity="0.92" />
    </>
  );
}

function TruckSVG({ size = 1 }: { size?: number }) {
  const s = size;
  return (
    <>
      {/* Cab — tall boxy section on the left */}
      <rect x={-3.2 * s} y={-2.2 * s} width={3.2 * s} height={3.8 * s} rx={0.5 * s} fill="white" opacity="0.92" />
      {/* Cab windshield (slightly darker window) */}
      <rect x={-3 * s} y={-1.8 * s} width={1.4 * s} height={1.5 * s} rx={0.2 * s} fill="rgba(0,0,0,0.25)" />
      {/* Flatbed — extends behind cab, lower */}
      <rect x={0 * s} y={-0.4 * s} width={3.2 * s} height={2.0 * s} rx={0.3 * s} fill="white" opacity="0.82" />
      {/* Wheels */}
      <circle cx={-2.2 * s} cy={2.2 * s} r={0.95 * s} fill="white" opacity="0.92" />
      <circle cx={1.8 * s}  cy={2.2 * s} r={0.95 * s} fill="white" opacity="0.92" />
    </>
  );
}

function SprinterSVG({ size = 1 }: { size?: number }) {
  const s = size;
  return (
    <>
      {/* Tall boxy body — the defining feature of a sprinter */}
      <rect x={-2.8 * s} y={-3.2 * s} width={5.6 * s} height={4.8 * s} rx={0.5 * s} fill="white" opacity="0.92" />
      {/* Windshield (front-left, vertical) */}
      <rect x={-2.6 * s} y={-2.8 * s} width={1.6 * s} height={2.2 * s} rx={0.2 * s} fill="rgba(0,0,0,0.25)" />
      {/* Side windows (rear cargo - no windows) */}
      <rect x={-0.6 * s} y={-2.8 * s} width={0.8 * s} height={1.2 * s} rx={0.15 * s} fill="rgba(0,0,0,0.2)" />
      {/* Wheels */}
      <circle cx={-1.8 * s} cy={2.4 * s} r={0.95 * s} fill="white" opacity="0.92" />
      <circle cx={1.8 * s}  cy={2.4 * s} r={0.95 * s} fill="white" opacity="0.92" />
    </>
  );
}

function VehicleShape({ type, size = 1 }: { type: VehicleType; size?: number }) {
  if (type === 'sedan')    return <SedanSVG size={size} />;
  if (type === 'hatchback') return <HatchbackSVG size={size} />;
  if (type === 'truck')    return <TruckSVG size={size} />;
  if (type === 'sprinter') return <SprinterSVG size={size} />;
  return <SedanSVG size={size} />;
}

// ── Delivery card ────────────────────────────────────────────────────────────

function DeliveryCard({ d, selected, onSelect }: { d: Delivery; selected: boolean; onSelect: () => void }) {
  const cfg = STATUS_CFG[d.status];
  const isPending = d.status === 'pending';
  const dotColor  = isPending ? '#374151' : cfg.color;
  const progressPct = Math.min(100, Math.max(0, d.progress));
  const truckLeft = `clamp(4%, ${progressPct}%, 96%)`;

  const iconBg    = d.status === 'in_transit' ? 'bg-blue-500/20' : d.status === 'delivered' ? 'bg-emerald-500/15' : 'bg-amber-500/15';
  const iconColor = d.status === 'in_transit' ? 'text-blue-400' : d.status === 'delivered' ? 'text-emerald-400' : 'text-amber-400';

  return (
    <button
      onClick={onSelect}
      className={cn(
        'w-full text-left rounded-2xl border p-4 transition-all',
        selected ? 'bg-[#161616] border-[#242424]' : 'bg-[#0d0d0d] border-[#1f1f1f] hover:bg-[#111111]'
      )}
    >
      <div className="flex items-center gap-3 mb-4">
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
          <Package className={cn('w-5 h-5', iconColor)} />
        </div>
        <span className="flex-1 text-white font-bold text-[15px] tracking-tight">{d.id}</span>
        <span className={cn('text-xs font-semibold px-3 py-1 rounded-full border', cfg.badge)}>{cfg.label}</span>
      </div>

      <div className="flex items-center gap-2.5 mb-4">
        <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
        <div className="flex-1 relative h-[3px] bg-[#1f1f1f] rounded-full">
          {!isPending && progressPct > 0 && (
            <div className="absolute left-0 top-0 h-full rounded-full" style={{ width: `${progressPct}%`, backgroundColor: cfg.color }} />
          )}
          <div className="absolute top-1/2 z-10" style={{ left: truckLeft, transform: 'translateX(-50%) translateY(-50%)' }}>
            <div className="w-7 h-7 rounded-full flex items-center justify-center"
              style={{ backgroundColor: isPending ? '#0d0d0d' : `${cfg.color}22`, border: `1.5px solid ${dotColor}` }}>
              <Truck className="w-3 h-3" style={{ color: dotColor }} />
            </div>
          </div>
        </div>
        <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: progressPct >= 100 ? cfg.color : '#374151' }} />
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4">
        {[d.origin, d.destination].map((addr, i) => (
          <div key={i} className="flex items-start gap-1.5">
            <div className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: dotColor }} />
            <div>
              <p className="text-[11px] text-gray-400 leading-tight">{addr.line1}</p>
              <p className="text-[11px] text-gray-400 leading-tight">{addr.line2}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2.5">
        {d.recipient.img ? (
          <img src={d.recipient.img} alt={d.recipient.name} className="w-9 h-9 rounded-full object-cover shrink-0" />
        ) : (
          <div className="w-9 h-9 rounded-full bg-[#1f1f1f] flex items-center justify-center text-xs font-bold text-gray-500 shrink-0">
            {d.recipient.name.split(' ').map(n => n[0]).join('')}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white leading-tight">{d.recipient.name}</p>
          <p className="text-[11px] text-gray-500">{VEHICLE_LABELS[d.vehicleType]}</p>
        </div>
        {[MessageSquare, Phone].map((Icon, i) => (
          <button key={i}
            className={cn(
              'w-9 h-9 rounded-xl flex items-center justify-center border transition-colors',
              d.status === 'delivered' ? 'bg-emerald-500/15 border-emerald-500/30' : 'bg-[#161616] border-[#2a2a2a]',
              isPending && 'opacity-40'
            )}>
            <Icon className="w-4 h-4" style={{ color: d.status === 'delivered' ? '#10b981' : '#6b7280' }} />
          </button>
        ))}
      </div>
    </button>
  );
}

// ── Tracking panel ───────────────────────────────────────────────────────────

const TRACKING_STEPS: { type: string; label: string; address: string; datetime: string }[] = [];

function TrackingPanel({ orderId, tab, onTabChange, onClose }: {
  orderId: string; tab: TrackingTab; onTabChange: (t: TrackingTab) => void; onClose: () => void;
}) {
  const route = DRIVER_ROUTES[orderId];
  const deliveredCount = route?.stops.filter(s => s.status === 'delivered').length ?? 0;

  return (
    <div className="absolute top-4 left-4 w-[320px] bg-[#0a0a0a]/96 backdrop-blur-md border border-[#1f1f1f] rounded-2xl overflow-hidden shadow-2xl z-20">
      {/* Header */}
      <div className="flex items-center gap-1.5 px-4 py-3 border-b border-[#1f1f1f]">
        <span className="text-white font-bold flex-1 text-sm">{orderId}</span>
        {([Copy, Pencil, Trash2] as React.ElementType[]).map((Icon, i) => (
          <button key={i} className="w-7 h-7 rounded-lg hover:bg-[#1f1f1f] flex items-center justify-center text-gray-500 hover:text-gray-300 transition-colors">
            <Icon className="w-3.5 h-3.5" />
          </button>
        ))}
        <button onClick={onClose} className="w-7 h-7 rounded-lg hover:bg-[#1f1f1f] flex items-center justify-center text-gray-500 hover:text-gray-300 transition-colors ml-1">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 px-4 py-2.5 bg-[#090909] border-b border-[#1f1f1f]">
        {(['details', 'tracking', 'notes'] as TrackingTab[]).map(t => (
          <button key={t} onClick={() => onTabChange(t)}
            className={cn('px-4 py-1.5 rounded-full text-sm font-medium transition-colors',
              tab === t ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-gray-300')}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* ── Details: driver delivery route ── */}
      {tab === 'details' && route && (
        <div className="px-4 py-4 max-h-[400px] overflow-y-auto scrollbar-thin">
          {/* Driver headline */}
          <div className="mb-3">
            <p className="text-white font-bold text-sm">
              {route.firstName} has {route.stops.length} deliveries
            </p>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-[11px] text-gray-500 bg-[#1f1f1f] px-2 py-0.5 rounded-full">
                {route.vehicleLabel}
              </span>
              <span className="text-[11px] text-gray-500">
                {deliveredCount}/{route.stops.length} completed
              </span>
            </div>
          </div>

          {/* Progress bar */}
          <div className="h-1.5 bg-[#1f1f1f] rounded-full mb-4 overflow-hidden">
            <div className="h-full bg-blue-600 rounded-full transition-all"
              style={{ width: `${(deliveredCount / route.stops.length) * 100}%` }} />
          </div>

          {/* Stop list */}
          <div className="space-y-2">
            {route.stops.map((stop) => (
              <div key={stop.stop}
                className={cn(
                  'flex items-start gap-3 p-2.5 rounded-xl transition-colors',
                  stop.status === 'current'   ? 'bg-blue-500/12 border border-blue-500/25' :
                  stop.status === 'delivered' ? 'bg-[#0d0d0d]/60'   : 'bg-[#0a0a0a]'
                )}>
                {/* Status indicator */}
                <div className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-bold',
                  stop.status === 'delivered' ? 'bg-emerald-500/20 text-emerald-400' :
                  stop.status === 'current'   ? 'bg-blue-600 text-white' :
                  'bg-[#1f1f1f] text-gray-600'
                )}>
                  {stop.status === 'delivered' ? (
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : stop.stop}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className={cn('text-xs font-semibold leading-tight',
                    stop.status === 'delivered' ? 'text-gray-500 line-through' :
                    stop.status === 'current'   ? 'text-white' : 'text-gray-300')}>
                    {stop.customer}
                  </p>
                  <p className="text-[11px] text-gray-600 truncate mt-0.5">{stop.address}</p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <Package className="w-2.5 h-2.5 text-gray-700" />
                    <span className="text-[10px] text-gray-700">{stop.packages} pkg</span>
                  </div>
                </div>

                {/* ETA */}
                <div className="shrink-0 text-right">
                  <p className={cn('text-[11px] font-semibold',
                    stop.status === 'current'   ? 'text-blue-400' :
                    stop.status === 'delivered' ? 'text-emerald-500' : 'text-gray-600')}>
                    {stop.eta}
                  </p>
                  {stop.status === 'current' && (
                    <span className="text-[10px] text-blue-500/70">Next stop</span>
                  )}
                  {stop.status === 'upcoming' && (
                    <svg className="w-3 h-3 text-gray-700 mt-0.5 ml-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Tracking tab ── */}
      {tab === 'tracking' && (
        <div className="px-4 py-4">
          {TRACKING_STEPS.map((step, idx) => (
            <div key={idx} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div className={cn('w-10 h-10 rounded-full flex items-center justify-center shrink-0',
                  step.type === 'check' ? 'bg-emerald-500' : 'bg-blue-600')}>
                  {step.type === 'check' ? (
                    <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <Truck className="w-5 h-5 text-white" />
                  )}
                </div>
                {idx < TRACKING_STEPS.length - 1 && (
                  <div className="border-l border-dashed border-[#2a2a2a]" style={{ height: 28, marginTop: 4, marginBottom: 4 }} />
                )}
              </div>
              <div className="pb-5 pt-1">
                <p className="text-white font-semibold text-sm leading-tight">{step.label}</p>
                <p className="text-gray-400 text-xs mt-1">{step.address}</p>
                <p className="text-gray-600 text-xs mt-0.5">{step.datetime}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'notes' && <div className="px-4 py-5 text-xs text-gray-500">No notes added.</div>}
    </div>
  );
}

// ── LA Map SVG ────────────────────────────────────────────────────────────────

// Scattered markers: [svgX, svgY, vehicleType, label]
const MAP_VEHICLES: [number, number, VehicleType, string][] = [
  [55, 32, 'truck',    'Michael'],
  [78, 55, 'sprinter', 'Carlos'],
  [37, 73, 'hatchback','Nina'],
  [86, 28, 'sedan',    'Alex'],
];

function LAMapSVG({ viewBox, mainVehicleType }: { viewBox: string; mainVehicleType: VehicleType }) {
  const MINOR_H = [6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72, 78, 84, 90, 96];
  const MINOR_V = [6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72, 78, 84, 90, 96];

  return (
    <svg className="absolute inset-0 w-full h-full" viewBox={viewBox} preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="laBg" cx="55%" cy="45%" r="65%">
          <stop offset="0%" stopColor="#0a0a0a" />
          <stop offset="100%" stopColor="#050505" />
        </radialGradient>
        <filter id="routeGlow">
          <feGaussianBlur stdDeviation="1.0" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <rect width="100" height="100" fill="url(#laBg)" />

      {/* Pacific Ocean */}
      <path d="M 0 0 L 13 0 C 15 12, 16 24, 14 36 C 13 44, 15 50, 19 53 C 16 61, 13 70, 15 79 C 17 86, 19 92, 17 100 L 0 100 Z" fill="#050505" />
      <path d="M 13 0 C 15 12, 16 24, 14 36 C 13 44, 15 50, 19 53 C 16 61, 13 70, 15 79 C 17 86, 19 92, 17 100"
        fill="none" stroke="#181818" strokeWidth="0.7" />
      <path d="M 14 36 C 13 44, 15 50, 19 53" fill="none" stroke="#1f1f1f" strokeWidth="1.2" />

      {/* Minor streets */}
      {MINOR_H.map(y => <line key={`h${y}`} x1="0" y1={y} x2="100" y2={y} stroke="#141414" strokeWidth="0.2" />)}
      {MINOR_V.map(x => <line key={`v${x}`} x1={x} y1="0" x2={x} y2="100" stroke="#141414" strokeWidth="0.2" />)}

      {/* Hollywood Hills terrain */}
      <path d="M 28 22 C 34 18, 42 16, 52 17 C 60 18, 68 20, 74 22" fill="none" stroke="#1a1a1a" strokeWidth="1.8" />

      {/* Major surface roads */}
      <line x1="0"  y1="36" x2="100" y2="36" stroke="#222222" strokeWidth="0.55" />
      <line x1="0"  y1="62" x2="100" y2="62" stroke="#222222" strokeWidth="0.55" />
      <line x1="0"  y1="76" x2="100" y2="76" stroke="#222222" strokeWidth="0.45" />
      <line x1="36" y1="0"  x2="36"  y2="100" stroke="#222222" strokeWidth="0.55" />
      <line x1="56" y1="0"  x2="56"  y2="100" stroke="#222222" strokeWidth="0.55" />
      <line x1="74" y1="0"  x2="74"  y2="100" stroke="#222222" strokeWidth="0.45" />

      {/* LA River */}
      <path d="M 65 0 C 66 15, 67 30, 68 45 C 69 58, 68 72, 70 100" fill="none" stroke="#181818" strokeWidth="1.2" />

      {/* I-405 */}
      <path d="M 29 0 C 29 18, 30 35, 30 50 C 30 65, 29 80, 28 100" fill="none" stroke="#2e2e2e" strokeWidth="1.1" />
      {/* I-10 */}
      <path d="M 19 52 C 28 52, 38 52, 50 52 C 62 52, 76 51, 100 50" fill="none" stroke="#2e2e2e" strokeWidth="1.1" />
      {/* I-110 */}
      <path d="M 62 25 C 62 35, 63 44, 62 55 C 61 68, 60 82, 60 100" fill="none" stroke="#2e2e2e" strokeWidth="1.1" />
      {/* US-101 */}
      <path d="M 40 0 C 44 8, 50 16, 56 24 C 64 35, 74 42, 100 48" fill="none" stroke="#2e2e2e" strokeWidth="1.0" />
      {/* I-5 */}
      <path d="M 72 0 C 74 18, 76 36, 78 52 C 80 68, 82 84, 84 100" fill="none" stroke="#262626" strokeWidth="0.9" />
      {/* Mulholland */}
      <path d="M 28 26 C 34 22, 42 20, 50 21 C 58 22, 64 24, 70 26 C 76 28, 82 28, 88 26"
        fill="none" stroke="#222222" strokeWidth="0.6" strokeDasharray="2 1.5" />

      {/* Route glow */}
      <path d="M 19 48 C 24 50, 32 52, 42 52" fill="none" stroke="#3b82f6" strokeWidth="3" strokeOpacity="0.12"
        strokeLinecap="round" filter="url(#routeGlow)" />
      {/* Route: Origin → Truck */}
      <path d="M 19 48 C 24 50, 32 52, 42 52" fill="none" stroke="#3b82f6" strokeWidth="1.4" strokeLinecap="round" />
      {/* Route: Truck → Destination */}
      <path d="M 42 52 C 48 51, 55 47, 62 42" fill="none" stroke="white" strokeWidth="1.1"
        strokeLinecap="round" strokeDasharray="2.5 2.0" />

      {/* Scattered vehicle markers */}
      {MAP_VEHICLES.map(([x, y, vtype]) => (
        <g key={`${x}-${y}`} transform={`translate(${x}, ${y})`}>
          <circle r="4.5" fill="#0d0d0d" stroke="#1f1f1f" strokeWidth="0.4" />
          <g transform="scale(0.55)">
            <VehicleShape type={vtype} />
          </g>
        </g>
      ))}

      {/* Main vehicle (on route, larger, blue) */}
      <g transform={`translate(${TRUCK_SVG.x}, ${TRUCK_SVG.y})`}>
        <circle r="6.2" fill="#1d4ed8" />
        <g transform="scale(0.7)">
          <VehicleShape type={mainVehicleType} />
        </g>
      </g>

      {/* Pin dots */}
      <circle cx={ORIGIN_SVG.x} cy={ORIGIN_SVG.y} r="1.3" fill="#3b82f6" />
      <circle cx={DEST_SVG.x}   cy={DEST_SVG.y}   r="1.3" fill="#10b981" />
    </svg>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6;

export default function GPSLiveMap() {
  const [activeFilter, setActiveFilter] = useState<DeliveryStatus>('in_transit');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [trackingTab, setTrackingTab] = useState<TrackingTab>('tracking');
  const [mapView, setMapView] = useState<'map' | 'satellite'>('map');
  const [search, setSearch] = useState('');
  const [showTracking, setShowTracking] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [dbDeliveries, setDbDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    supabase
      .from('delivery_orders')
      .select('id, order_number, status, customer_name, pickup_address, delivery_address, assigned_driver_name')
      .in('status', ['new', 'pending', 'active', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered'])
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (!mounted) return;
        const rows: Delivery[] = (data ?? []).map(r => ({
          id: r.order_number ?? r.id,
          status: (r.status === 'active' || r.status === 'picked_up' || r.status === 'in_transit' || r.status === 'out_for_delivery') ? 'in_transit' as DeliveryStatus
            : r.status === 'delivered' ? 'delivered' as DeliveryStatus
            : 'pending' as DeliveryStatus,
          progress: r.status === 'delivered' ? 100 : r.status === 'in_transit' || r.status === 'out_for_delivery' ? 60 : 0,
          origin: { line1: r.pickup_address ?? '', line2: '' },
          destination: { line1: r.delivery_address ?? '', line2: '' },
          recipient: { name: r.assigned_driver_name ?? 'Unassigned', role: 'Driver', img: '' },
          vehicleType: 'sedan',
        }));
        setDbDeliveries(rows);
        setLoading(false);
      });
    return () => { mounted = false; };
  }, []);

  const DELIVERIES = dbDeliveries;

  const vbSize = 100 / zoom;
  const vbX    = 50 - vbSize / 2;
  const vbY    = 50 - vbSize / 2;
  const viewBox = `${vbX} ${vbY} ${vbSize} ${vbSize}`;

  const toScreen = (sx: number, sy: number) => ({
    left: `${((sx - vbX) / vbSize) * 100}%`,
    top:  `${((sy - vbY) / vbSize) * 100}%`,
  });

  const counts = {
    in_transit: DELIVERIES.filter(d => d.status === 'in_transit').length,
    delivered:  DELIVERIES.filter(d => d.status === 'delivered').length,
    pending:    DELIVERIES.filter(d => d.status === 'pending').length,
  };

  const filtered = DELIVERIES.filter(d => {
    const q = search.toLowerCase();
    return (!q || d.id.toLowerCase().includes(q) || d.recipient.name.toLowerCase().includes(q))
      && d.status === activeFilter;
  });

  const selectedDelivery = DELIVERIES.find(d => d.id === selectedId);
  const mainVehicleType: VehicleType = selectedDelivery?.vehicleType ?? 'sedan';

  const FILTER_TABS = [
    { key: 'pending'    as DeliveryStatus, label: 'Awaiting Acceptance',    on: 'bg-amber-600 text-white',   off: 'text-amber-400 hover:text-amber-300' },
    { key: 'in_transit' as DeliveryStatus, label: 'In Transit',             on: 'bg-blue-600 text-white',    off: 'text-blue-400 hover:text-blue-300' },
    { key: 'delivered'  as DeliveryStatus, label: 'Delivered',              on: 'bg-emerald-600 text-white', off: 'text-emerald-400 hover:text-emerald-300' },
  ];

  const isEmpty = DELIVERIES.length === 0 && !loading;

  return (
    <div className="flex -m-4 lg:-m-6 overflow-hidden" style={{ height: 'calc(100vh - 60px)' }}>
      {/* ── Left panel ── */}
      <div className="w-[340px] shrink-0 bg-[#0a0a0a] border-r border-[#1f1f1f] flex flex-col">
        <div className="px-5 pt-5 pb-3 shrink-0">
          <h1 className="text-2xl font-bold text-white">Deliveries</h1>
        </div>

        <div className="px-4 pb-3 shrink-0">
          <div className="flex items-center gap-2 bg-[#111111] rounded-xl border border-[#1f1f1f] px-3 py-2.5">
            <Search className="w-4 h-4 text-gray-600 shrink-0" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search deliveries"
              className="flex-1 bg-transparent text-sm text-gray-200 placeholder-gray-600 outline-none" />
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-4 pb-3 shrink-0">
          {FILTER_TABS.map(({ key, label, on, off }) => (
            <button key={key} onClick={() => setActiveFilter(key)}
              className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all',
                activeFilter === key ? on : off)}>
              {label} <span>{counts[key]}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-3 scrollbar-thin min-h-0">
          {filtered.map(d => (
            <DeliveryCard key={d.id} d={d} selected={selectedId === d.id}
              onSelect={() => { setSelectedId(d.id); setShowTracking(true); }} />
          ))}
          {filtered.length === 0 && (
            <p className="text-center text-gray-600 text-sm py-8">No deliveries found</p>
          )}
        </div>

        <div className="p-4 border-t border-[#1f1f1f] shrink-0">
          <button className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-500 transition-colors">
            <Plus className="w-5 h-5" />
            Create Delivery
          </button>
        </div>
      </div>

      {/* ── Map area ── */}
      <div className="flex-1 relative overflow-hidden bg-[#050505]">
        {isEmpty ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center mb-4">
              <Navigation className="w-7 h-7 text-white/30" />
            </div>
            <p className="text-sm text-white/50 font-medium">No active deliveries yet.</p>
            <p className="text-xs text-white/30 mt-1">Deliveries will appear on the map once they are created.</p>
          </div>
        ) : (
          <>
            <LAMapSVG viewBox={viewBox} mainVehicleType={mainVehicleType} />

            {/* Origin label */}
            <div className="absolute flex items-center gap-2 bg-[#0a0a0a]/92 backdrop-blur-sm border border-[#1f1f1f] rounded-xl px-3 py-2 shadow-xl pointer-events-none"
              style={{ ...toScreen(ORIGIN_SVG.x, ORIGIN_SVG.y), transform: 'translate(10px, -110%)' }}>
              <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center shrink-0">
                <MapPin className="w-3.5 h-3.5 text-white" />
              </div>
              <div>
                <p className="text-white text-xs font-medium leading-tight whitespace-nowrap">1234 Ocean Ave,</p>
                <p className="text-white text-xs font-medium leading-tight whitespace-nowrap">Santa Monica, CA 90401</p>
              </div>
            </div>

            {/* Destination label */}
            <div className="absolute flex items-center gap-2 bg-[#0a0a0a]/92 backdrop-blur-sm border border-[#1f1f1f] rounded-xl px-3 py-2 shadow-xl pointer-events-none"
              style={{ ...toScreen(DEST_SVG.x, DEST_SVG.y), transform: 'translate(10px, 10px)' }}>
              <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
                <MapPin className="w-3.5 h-3.5 text-white" />
              </div>
              <div>
                <p className="text-white text-xs font-medium leading-tight whitespace-nowrap">555 S Flower St,</p>
                <p className="text-white text-xs font-medium leading-tight whitespace-nowrap">Los Angeles, CA 90071</p>
              </div>
            </div>

            {/* Vehicle type legend — bottom-left */}
            <div className="absolute bottom-4 left-4 flex flex-col gap-1.5">
              {MAP_VEHICLES.map(([, , vtype, label]) => (
                <div key={label}
                  className="flex items-center gap-2 bg-[#0a0a0a]/88 backdrop-blur-sm border border-[#1f1f1f] rounded-lg px-2.5 py-1.5 shadow">
                  <svg viewBox="-6 -5 12 9" width="28" height="18" className="shrink-0">
                    <VehicleShape type={vtype} size={0.65} />
                  </svg>
                  <span className="text-[11px] text-gray-400 font-medium">{label}</span>
                </div>
              ))}
            </div>

            {/* Map view toggle */}
            <div className="absolute top-4 right-4 flex items-center bg-[#0a0a0a]/92 backdrop-blur-sm border border-[#1f1f1f] rounded-xl overflow-hidden shadow-xl">
              {(['map', 'satellite'] as const).map(v => (
                <button key={v} onClick={() => setMapView(v)}
                  className={cn('px-4 py-2 text-sm font-medium transition-colors capitalize',
                    mapView === v ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-200')}>
                  {v.charAt(0).toUpperCase() + v.slice(1)}
                </button>
              ))}
              <div className="w-px h-8 bg-[#1f1f1f]" />
              <button className="px-3 py-2 flex items-center gap-1.5 text-gray-400 hover:text-gray-200 transition-colors">
                <Layers className="w-4 h-4" />
                <span className="text-sm font-medium">Layers</span>
              </button>
            </div>

            {/* Tracking panel */}
            {showTracking && selectedId && (
              <TrackingPanel orderId={selectedId} tab={trackingTab}
                onTabChange={setTrackingTab} onClose={() => setShowTracking(false)} />
            )}

            {/* Zoom + nav controls */}
            <div className="absolute bottom-4 right-4 flex flex-col gap-1.5">
              <button onClick={() => setZoom(1)} title="Reset zoom"
                className="w-10 h-10 rounded-full bg-[#0a0a0a]/92 border border-[#1f1f1f] flex items-center justify-center text-gray-400 hover:text-white transition-colors shadow-lg">
                <Navigation className="w-4 h-4" />
              </button>
              <button onClick={() => setZoom(z => Math.min(MAX_ZOOM, +(z * 1.5).toFixed(3)))}
                disabled={zoom >= MAX_ZOOM}
                className="w-10 h-10 rounded-xl bg-[#0a0a0a]/92 border border-[#1f1f1f] flex items-center justify-center text-white text-xl font-light hover:bg-[#1a2133] disabled:opacity-30 disabled:cursor-not-allowed transition-colors shadow-lg">
                +
              </button>
              <button onClick={() => setZoom(z => Math.max(MIN_ZOOM, +(z / 1.5).toFixed(3)))}
                disabled={zoom <= MIN_ZOOM}
                className="w-10 h-10 rounded-xl bg-[#0a0a0a]/92 border border-[#1f1f1f] flex items-center justify-center text-white text-xl font-light hover:bg-[#1a2133] disabled:opacity-30 disabled:cursor-not-allowed transition-colors shadow-lg">
                −
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
