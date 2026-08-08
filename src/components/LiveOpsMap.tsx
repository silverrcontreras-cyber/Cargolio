import { useEffect, useRef, useState } from 'react';
import { Navigation, Plus, Minus, Layers, Signal } from 'lucide-react';
import { cn } from '../lib/utils';
// ── Types ─────────────────────────────────────────────────────────────────────

export type DriverStatus = 'available' | 'delivering' | 'picking_up' | 'offline';

export interface MapDriver {
  id: string;
  name: string;
  initials: string;
  status: DriverStatus;
  lat: number;
  lng: number;
  vehicle?: string;
  eta?: string;
}

export interface MapLocation {
  id: string;
  type: 'pickup' | 'delivery';
  lat: number;
  lng: number;
  label: string;
  driverId?: string;
}

export interface LiveOpsMapProps {
  drivers: MapDriver[];
  locations: MapLocation[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string | null) => void;
  center?: { lat: number; lng: number };
}

// ── Coordinate helpers ────────────────────────────────────────────────────────

const DEFAULT_BOUNDS = {
  minLat: 33.65, maxLat: 33.98,
  minLng: -118.52, maxLng: -117.77,
};

function toPercent(
  lat: number, lng: number,
  bounds = DEFAULT_BOUNDS,
  zoom = 1, pan = { x: 0, y: 0 },
): { x: number; y: number } {
  const rawX = ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 100;
  const rawY = (1 - (lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * 100;
  return {
    x: rawX * zoom + pan.x,
    y: rawY * zoom + pan.y,
  };
}

// ── Status colors ─────────────────────────────────────────────────────────────

const STATUS_STYLE: Record<DriverStatus, { ring: string; bg: string; dot: string; label: string }> = {
  available:   { ring: 'ring-emerald-400', bg: 'bg-emerald-500',  dot: 'bg-emerald-400',  label: 'Available'    },
  delivering:  { ring: 'ring-slate-400',    bg: 'bg-slate-500',     dot: 'bg-slate-400',     label: 'Delivering'   },
  picking_up:  { ring: 'ring-amber-400',   bg: 'bg-amber-500',    dot: 'bg-amber-400',    label: 'Picking Up'   },
  offline:     { ring: 'ring-red-500',     bg: 'bg-red-600',      dot: 'bg-red-500',      label: 'Offline'      },
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function LiveOpsMap({
  drivers,
  locations,
  selectedDriverId,
  onSelectDriver,
  center: _center,
}: LiveOpsMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom]   = useState(1);
  const [pan, setPan]     = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart]   = useState({ x: 0, y: 0 });
  const [panStart, setPanStart]     = useState({ x: 0, y: 0 });
  const [pulse, setPulse] = useState(true);

  // Track light/dark theme
  const [isLight, setIsLight] = useState(() =>
    document.documentElement.classList.contains('light')
  );
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsLight(document.documentElement.classList.contains('light'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Pulse animation every 3s
  useEffect(() => {
    const t = setInterval(() => setPulse(p => !p), 3000);
    return () => clearInterval(t);
  }, []);

  function zoomIn()  { setZoom(z => Math.min(z + 0.3, 3)); }
  function zoomOut() { setZoom(z => Math.max(z - 0.3, 0.6)); }
  function resetView() { setZoom(1); setPan({ x: 0, y: 0 }); }

  function handleMouseDown(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest('[data-marker]')) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setPanStart({ ...pan });
  }
  function handleMouseMove(e: React.MouseEvent) {
    if (!isDragging) return;
    setPan({
      x: panStart.x + (e.clientX - dragStart.x) * 0.1,
      y: panStart.y + (e.clientY - dragStart.y) * 0.1,
    });
  }
  function handleMouseUp() { setIsDragging(false); }

  // Center map on selected driver
  useEffect(() => {
    if (!selectedDriverId) return;
    const d = drivers.find(d => d.id === selectedDriverId);
    if (!d) return;
    const { x, y } = toPercent(d.lat, d.lng);
    setPan({ x: 50 - x, y: 50 - y });
  }, [selectedDriverId, drivers]);

  // Build route lines: driver → nearby pickup → nearby delivery
  const routes = drivers
    .filter(d => d.status === 'delivering' || d.status === 'picking_up')
    .map(d => {
      const pickup   = locations.find(l => l.type === 'pickup'   && l.driverId === d.id);
      const delivery = locations.find(l => l.type === 'delivery' && l.driverId === d.id);
      return { driver: d, pickup, delivery };
    })
    .filter(r => r.pickup || r.delivery);

  return (
    <div
      className={cn('relative w-full h-full rounded-xl overflow-hidden select-none', isLight ? 'bg-[#DEDEDE]' : 'bg-[#080c12]')}
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
    >
      {/* Map background — city grid pattern */}
      <div className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: isLight ? [
            'linear-gradient(rgba(100,100,100,0.35) 1.5px, transparent 1.5px)',
            'linear-gradient(90deg, rgba(100,100,100,0.35) 1.5px, transparent 1.5px)',
            'linear-gradient(rgba(140,140,140,0.18) 1px, transparent 1px)',
            'linear-gradient(90deg, rgba(140,140,140,0.18) 1px, transparent 1px)',
          ].join(',') : [
            'linear-gradient(rgba(18,28,45,0.9) 1.5px, transparent 1.5px)',
            'linear-gradient(90deg, rgba(18,28,45,0.9) 1.5px, transparent 1.5px)',
            'linear-gradient(rgba(14,22,36,0.4) 1px, transparent 1px)',
            'linear-gradient(90deg, rgba(14,22,36,0.4) 1px, transparent 1px)',
          ].join(','),
          backgroundSize: '80px 80px, 80px 80px, 20px 20px, 20px 20px',
        }}
      />

      {/* City block fills */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {[
          { l: '8%', t: '12%', w: '14%', h: '8%', o: 0.06 },
          { l: '25%', t: '5%', w: '18%', h: '12%', o: 0.05 },
          { l: '60%', t: '8%', w: '16%', h: '10%', o: 0.06 },
          { l: '72%', t: '30%', w: '12%', h: '18%', o: 0.07 },
          { l: '10%', t: '55%', w: '20%', h: '14%', o: 0.05 },
          { l: '40%', t: '60%', w: '15%', h: '20%', o: 0.06 },
          { l: '70%', t: '65%', w: '18%', h: '12%', o: 0.05 },
          /* water/park areas */
          { l: '35%', t: '35%', w: '10%', h: '8%',  o: 0.12, color: isLight ? '100 160 120' : '14 28 56' },
          { l: '80%', t: '45%', w: '14%', h: '22%', o: 0.08, color: isLight ? '100 160 120' : '10 22 40' },
        ].map((b, i) => (
          <div key={i} className="absolute rounded"
            style={{
              left: b.l, top: b.t, width: b.w, height: b.h,
              backgroundColor: `rgba(${b.color ?? (isLight ? '80 80 80' : '18 26 38')}, ${b.o})`,
            }} />
        ))}
      </div>

      {/* SVG route lines */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ overflow: 'visible' }}>
        <defs>
          <marker id="arrowBlue" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="rgba(100,116,139,0.7)" />
          </marker>
          <marker id="arrowAmber" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="rgba(245,158,11,0.7)" />
          </marker>
        </defs>
        {routes.map(({ driver, pickup, delivery }) => {
          const d  = toPercent(driver.lat,   driver.lng,   DEFAULT_BOUNDS, zoom, pan);
          const p  = pickup   ? toPercent(pickup.lat,   pickup.lng,   DEFAULT_BOUNDS, zoom, pan) : null;
          const dv = delivery ? toPercent(delivery.lat, delivery.lng, DEFAULT_BOUNDS, zoom, pan) : null;
          const color = driver.status === 'picking_up' ? 'rgba(245,158,11,0.5)' : 'rgba(100,116,139,0.5)';
          const marker = driver.status === 'picking_up' ? 'arrowAmber' : 'arrowBlue';
          return (
            <g key={driver.id}>
              {p && (
                <line
                  x1={`${d.x}%`} y1={`${d.y}%`} x2={`${p.x}%`} y2={`${p.y}%`}
                  stroke={color} strokeWidth="1.5" strokeDasharray="5,3"
                  markerEnd={`url(#${marker})`}
                />
              )}
              {p && dv && (
                <line
                  x1={`${p.x}%`} y1={`${p.y}%`} x2={`${dv.x}%`} y2={`${dv.y}%`}
                  stroke="rgba(100,116,139,0.4)" strokeWidth="1.5" strokeDasharray="5,3"
                  markerEnd="url(#arrowBlue)"
                />
              )}
            </g>
          );
        })}
      </svg>

      {/* Location markers — pickups & deliveries */}
      {locations.map(loc => {
        const pos = toPercent(loc.lat, loc.lng, DEFAULT_BOUNDS, zoom, pan);
        if (pos.x < -5 || pos.x > 105 || pos.y < -5 || pos.y > 105) return null;
        return (
          <div key={loc.id} data-marker
            className="absolute z-10 pointer-events-none"
            style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: 'translate(-50%, -50%)' }}
          >
            {loc.type === 'pickup' ? (
              <div className="w-3.5 h-3.5 rounded-sm bg-emerald-500 border-2 border-emerald-300 shadow-[0_0_6px_rgba(16,185,129,0.02)]"
                title={`Pickup: ${loc.label}`} />
            ) : (
              <div className="relative" title={`Delivery: ${loc.label}`}>
                <div className="w-3.5 h-3.5 rounded-full bg-slate-500 border-2 border-slate-300 shadow-[0_0_6px_rgba(100,116,139,0.02)]" />
                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent border-t-slate-500" />
              </div>
            )}
          </div>
        );
      })}

      {/* Driver markers */}
      {drivers.map(driver => {
        const pos = toPercent(driver.lat, driver.lng, DEFAULT_BOUNDS, zoom, pan);
        if (pos.x < -5 || pos.x > 105 || pos.y < -5 || pos.y > 105) return null;
        const s = STATUS_STYLE[driver.status];
        const isSelected = selectedDriverId === driver.id;
        const isActive = driver.status === 'delivering' || driver.status === 'picking_up';
        return (
          <div key={driver.id} data-marker
            className="absolute z-20 cursor-pointer"
            style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: 'translate(-50%, -50%)' }}
            onClick={(e) => { e.stopPropagation(); onSelectDriver(isSelected ? null : driver.id); }}
          >
            {/* Pulse ring for active drivers */}
            {isActive && (
              <div className={cn(
                'absolute inset-0 rounded-full ring-2 transition-all duration-1000',
                s.ring,
                pulse ? 'scale-[2.2] opacity-0' : 'scale-100 opacity-40'
              )} style={{ margin: '-4px' }} />
            )}
            <div className={cn(
              'w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-lg transition-all',
              s.bg,
              isSelected
                ? `ring-2 ${isLight ? 'ring-dark-300 ring-offset-[#DEDEDE]' : 'ring-white ring-offset-[#080c12]'} ring-offset-1 scale-125 shadow-[0_0_16px_rgba(0,0,0,0.06)]`
                : 'ring-1 ring-white/20 hover:scale-110'
            )}>
              {driver.initials}
            </div>
            {/* Name tooltip on selected */}
            {isSelected && (
              <div className="absolute left-1/2 -translate-x-1/2 -bottom-7 whitespace-nowrap
                bg-dark-800 border border-dark-600 rounded-lg px-2 py-0.5 text-[10px] font-medium text-white shadow-lg z-30">
                {driver.name}
              </div>
            )}
          </div>
        );
      })}

      {/* Deselect overlay click */}
      {selectedDriverId && (
        <div className="absolute inset-0 z-5" onClick={() => onSelectDriver(null)} />
      )}

      {/* Live status bar — top left */}
      <div className={cn(
        'absolute top-3 left-3 z-30 flex items-center gap-2 px-2.5 py-1.5 rounded-lg backdrop-blur-sm border',
        isLight
          ? 'bg-white/80 border-black/10 text-[#2B2B2B]'
          : 'bg-black/60 border-white/8'
      )}>
        <Signal className={cn('w-3 h-3', isLight ? 'text-emerald-600' : 'text-emerald-400')} />
        <span className={cn('text-[10px] font-semibold', isLight ? 'text-[#565656]' : 'text-white/70')}>Live Operations Map</span>
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
      </div>

      {/* Integration badge — top right (below controls) */}
      <div className="absolute top-3 right-14 z-30">
        <span className="text-[9px] font-semibold px-2 py-1 rounded-md bg-slate-500/15 border border-slate-500/25 text-slate-400">
          GPS Integration Ready
        </span>
      </div>

      {/* Map controls — right */}
      <div className="absolute top-3 right-3 z-30 flex flex-col gap-1">
        <button onClick={zoomIn}
          className={cn(
            'w-7 h-7 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-colors',
            isLight
              ? 'bg-white/80 border-black/10 text-[#565656] hover:text-[#2B2B2B] hover:bg-white'
              : 'bg-black/60 border-white/10 text-white/60 hover:text-white hover:bg-black/80'
          )}>
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button onClick={zoomOut}
          className={cn(
            'w-7 h-7 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-colors',
            isLight
              ? 'bg-white/80 border-black/10 text-[#565656] hover:text-[#2B2B2B] hover:bg-white'
              : 'bg-black/60 border-white/10 text-white/60 hover:text-white hover:bg-black/80'
          )}>
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button onClick={resetView} title="Reset view"
          className={cn(
            'w-7 h-7 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-colors mt-0.5',
            isLight
              ? 'bg-white/80 border-black/10 text-[#565656] hover:text-[#2B2B2B] hover:bg-white'
              : 'bg-black/60 border-white/10 text-white/60 hover:text-white hover:bg-black/80'
          )}>
          <Navigation className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Legend — bottom left */}
      <div className={cn(
        'absolute bottom-3 left-3 z-30 flex flex-col gap-1 px-2.5 py-2 rounded-lg backdrop-blur-sm border',
        isLight ? 'bg-white/80 border-black/10' : 'bg-black/60 border-white/8'
      )}>
        <div className={cn('flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wider mb-0.5', isLight ? 'text-[#848484]' : 'text-white/50')}>
          <Layers className="w-3 h-3" /> Legend
        </div>
        {Object.entries(STATUS_STYLE).map(([key, val]) => (
          <div key={key} className="flex items-center gap-1.5">
            <div className={cn('w-2 h-2 rounded-full', val.dot)} />
            <span className={cn('text-[9px]', isLight ? 'text-[#565656]' : 'text-white/50')}>{val.label}</span>
          </div>
        ))}
        <div className={cn('border-t mt-1 pt-1 flex flex-col gap-1', isLight ? 'border-black/10' : 'border-white/10')}>
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm bg-emerald-500/80" />
            <span className={cn('text-[9px]', isLight ? 'text-[#848484]' : 'text-white/40')}>Pickup</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-slate-500/80" />
            <span className={cn('text-[9px]', isLight ? 'text-[#848484]' : 'text-white/40')}>Delivery</span>
          </div>
        </div>
      </div>

      {/* Driver count bar — bottom right */}
      {drivers.length > 0 && (
      <div className={cn(
        'absolute bottom-3 right-3 z-30 flex items-center gap-2 px-2.5 py-1.5 rounded-lg backdrop-blur-sm border',
        isLight ? 'bg-white/80 border-black/10' : 'bg-black/60 border-white/8'
      )}>
        {(Object.entries(STATUS_STYLE) as [DriverStatus, typeof STATUS_STYLE[DriverStatus]][]).map(([status, style]) => {
          const count = drivers.filter(d => d.status === status).length;
          return (
            <div key={status} className="flex items-center gap-1">
              <div className={cn('w-1.5 h-1.5 rounded-full', style.dot)} />
              <span className={cn('text-[9px] font-bold', isLight ? 'text-[#565656]' : 'text-white/60')}>{count}</span>
            </div>
          );
        })}
      </div>
      )}

      {/* Empty state when no drivers or active deliveries */}
      {drivers.length === 0 && locations.length === 0 && (
        <div className={cn(
          'absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none z-20',
          isLight ? 'text-[#848484]' : 'text-white/30'
        )}>
          <Navigation className="w-8 h-8 mb-2 opacity-40" />
          <p className="text-xs font-medium">No active deliveries yet.</p>
        </div>
      )}
    </div>
  );
}
