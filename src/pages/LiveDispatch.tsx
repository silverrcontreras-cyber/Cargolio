import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  MessageSquare, PhoneCall, UserCheck,
  Zap, X, CheckCheck, Ban,
  MapPin, ChevronRight, User, Map as MapIcon, ChevronDown,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  type Delivery, type Driver, type DriverRequest,
} from '../data/mockData';
import { supabase } from '../lib/supabase';
import { usePendingOrders } from '../lib/pendingOrders';
import PendingOrdersQueue, { PENDING_VARIANT, NEW_ORDERS_VARIANT, ACTIVE_ORDERS_VARIANT, ATTEMPTED_ORDERS_VARIANT, SCHEDULED_ORDERS_VARIANT, COMPLETED_ORDERS_VARIANT, type QueueVariant } from '../components/PendingOrdersQueue';
import type { PendingOrder, DeliveryType, PriorityType } from '../components/PendingOrdersQueue';
import { AIDispatchRecommendationPanel } from '../components/AIDispatchPanel';
import type { AIDriverCandidate, AIDispatchRecommendation, ShipmentInput, DriverInput } from '../lib/aiDispatch';
import { saveRecommendation, recordAcceptance } from '../lib/aiDispatch';
import { useAuth } from '../lib/auth';
import GoogleLiveMap, { type GpsMapLocation, type GpsDriverStatus, type RealtimeStatus } from '../components/GoogleLiveMap';

// ── Helpers ───────────────────────────────────────────────────────────────────

function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(h));
}


// ── Vehicle badge ─────────────────────────────────────────────────────────────

const VEHICLE_CFG: Record<string, { label: string; cls: string }> = {
  sedan: { label: 'SEDAN', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/25' },
  suv:   { label: 'SUV',   cls: 'bg-violet-500/15 text-violet-300 border-violet-500/25' },
  truck: { label: 'TRUCK', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/25' },
  van:   { label: 'VAN',   cls: 'bg-teal-500/15 text-teal-300 border-teal-500/25' },
};

function VehicleBadge({ category }: { category: string }) {
  const cfg = VEHICLE_CFG[category] ?? VEHICLE_CFG.sedan;
  return (
    <span className={cn('text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-widest border', cfg.cls)}>
      {cfg.label}
    </span>
  );
}


// ── Driver status ─────────────────────────────────────────────────────────────

const STATUS_DOT: Record<string, string> = {
  online:   'bg-emerald-500',
  busy:     'bg-orange-500',
  on_break: 'bg-amber-500',
  offline:  'bg-dark-500',
};
const STATUS_TEXT_COLOR: Record<string, string> = {
  online:   'text-emerald-400',
  busy:     'text-orange-400',
  on_break: 'text-amber-400',
  offline:  'text-dark-500',
};

// ── Driver contact popover ────────────────────────────────────────────────────

function DriverMenu({ driver }: { driver: Driver }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={e => { e.stopPropagation(); setOpen(v => !v); }}
        className={cn('text-sm font-semibold transition-colors hover:text-brand-400', open ? 'text-brand-400' : 'text-white')}
      >
        {driver.name}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1.5 z-50 w-48 rounded-xl bg-dark-800 border border-dark-700/60 shadow-2xl overflow-hidden">
            <div className="px-3 py-2 border-b border-dark-700/50">
              <p className="text-xs font-semibold text-white">{driver.name}</p>
              <p className="text-[10px] text-dark-400">{driver.phone}</p>
            </div>
            <a href={`tel:${driver.phone}`} onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-3 py-2 hover:bg-dark-700/60 transition-colors">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                <PhoneCall className="w-3 h-3 text-emerald-400" />
              </div>
              <span className="text-xs text-white">Call</span>
            </a>
            <a href={`sms:${driver.phone}`} onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-3 py-2 hover:bg-dark-700/60 transition-colors">
              <div className="w-6 h-6 rounded-lg bg-brand-500/10 flex items-center justify-center shrink-0">
                <MessageSquare className="w-3 h-3 text-brand-400" />
              </div>
              <span className="text-xs text-white">Text</span>
            </a>
          </div>
        </>
      )}
    </div>
  );
}

// ── Types ─────────────────────────────────────────────────────────────────────

type OrderFilter = 'all' | 'new' | 'pending' | 'active' | 'attempted' | 'scheduled' | 'completed' | 'cancelled';

interface Assignment { deliveryId: string; driverId: string; }

function etaMinutes(distMiles: number): number {
  return Math.max(1, Math.round(distMiles / 35 * 60));
}

// ── Delivery → PendingOrder adapter ──────────────────────────────────────────

function inferDeliveryType(vendorName: string, pickupAddress: string): DeliveryType {
  const text = (vendorName + ' ' + pickupAddress).toLowerCase();
  if (/airport|terminal|airline|flight|gate/.test(text))        return 'airport';
  if (/hospital|clinic|pharmacy|medical|rx|health/.test(text))  return 'medication';
  if (/restaurant|kitchen|food|pizza|burger|cafe|grill/.test(text)) return 'food';
  if (/warehouse|freight|shipping|logistics|cargo/.test(text))  return 'freight';
  if (/office|facility|building|corporate|industrial/.test(text)) return 'facility';
  if (/doc|legal|notary|contract|form/.test(text))              return 'documents';
  return 'package';
}

function inferPriority(amount: number): PriorityType {
  if (amount >= 200) return 'rush';
  if (amount >= 100) return 'high';
  if (amount >= 40)  return 'normal';
  return 'low';
}

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  pending:            { label: 'New',          color: 'text-emerald-400' },
  pending_acceptance: { label: 'Awaiting',     color: 'text-cyan-400'    },
  picked_up:          { label: 'Picked Up',    color: 'text-blue-400'    },
  in_transit:         { label: 'In Transit',   color: 'text-indigo-400'  },
  out_for_delivery:   { label: 'Out for Del.', color: 'text-violet-400'  },
  delivered:          { label: 'Delivered',    color: 'text-emerald-400' },
  cancelled:          { label: 'Cancelled',    color: 'text-red-400'     },
  failed:             { label: 'Failed',       color: 'text-rose-400'    },
};

function deliveryToPendingOrder(d: Delivery, assignedDriverName?: string): PendingOrder {
  const st = STATUS_LABEL[d.status] ?? STATUS_LABEL.pending;
  const weightLbs = d.weight > 0 ? parseFloat((d.weight).toFixed(1)) : undefined;
  return {
    id:                   d.id,
    orderNumber:          d.trackingNumber || d.id.slice(0, 8).toUpperCase(),
    shipmentNumber:       d.shipmentNumber ?? '',
    deliveryType:         inferDeliveryType(d.vendorName ?? '', d.pickupAddress ?? ''),
    priority:             inferPriority(d.amount ?? 0),
    vendorName:           d.vendorName || 'Unknown',
    vendorContact:        '',
    vendorPhone:          '',
    pickupAddress:        d.pickupAddress || '',
    scheduledPickupTime:  d.createdAt || new Date().toISOString(),
    recipientName:        d.customerName || '',
    recipientPhone:       d.customerPhone || '',
    deliveryAddress:      d.deliveryAddress || '',
    cargo: {
      emoji:       '📦',
      description: d.vendorName || 'Package',
      quantity:    '1',
      size:        'medium',
      weightLbs,
      handling:    [],
    },
    attempts: assignedDriverName ? [{
      driverId:   d.driverId ?? 'assigned',
      driverName: assignedDriverName,
      result:     'current',
    }] : [],
    countdownStarted:       new Date(d.createdAt || Date.now()).getTime(),
    pickupDistanceMiles:    0,
    deliveryDistanceMiles:  0,
    estimatedDriveMinutes:  0,
    statusLabel:            st.label,
    statusColor:            st.color,
    createdAt:              d.createdAt || undefined,
    assignedAt:             d.assignedAt || undefined,
    acceptedAt:            d.acceptedAt || undefined,
  };
}

type DriverStatusFilter = 'all' | 'available' | 'active' | 'busy' | 'offline';

// ── Main ──────────────────────────────────────────────────────────────────────

export default function LiveDispatch() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const pendingCtx = usePendingOrders();
  const { profile } = useAuth();
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [driverRequests, setDriverRequests] = useState<DriverRequest[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [now, setNow] = useState(Date.now());
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');

  // AI dispatch state — tracks the last saved recommendation ID for recordAcceptance
  const latestAiDecisionRef = useRef<string | null>(null);

  const loadDeliveries = useCallback(() => {
    supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, status, customer_name, pickup_address, delivery_address, assigned_driver_name, revenue, created_at, assigned_at, accepted_at, pickup_lat, pickup_lng, delivery_lat, delivery_lng')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        const mapped: Delivery[] = (data ?? []).map((r: Record<string, unknown>) => ({
          id: r.id as string,
          trackingNumber: (r.order_number as string) ?? '',
          shipmentNumber: (r.shipment_number as string) ?? undefined,
          status: (r.status as Delivery['status']) ?? 'pending',
          customerName: (r.customer_name as string) ?? '',
          customerPhone: '',
          pickupAddress: (r.pickup_address as string) ?? '',
          pickupCoords: (r.pickup_lat != null && r.pickup_lng != null) ? { lat: r.pickup_lat as number, lng: r.pickup_lng as number } : { lat: 0, lng: 0 },
          deliveryAddress: (r.delivery_address as string) ?? '',
          deliveryCoords: (r.delivery_lat != null && r.delivery_lng != null) ? { lat: r.delivery_lat as number, lng: r.delivery_lng as number } : undefined,
          driverName: (r.assigned_driver_name as string) ?? undefined,
          vendorId: '',
          vendorName: '',
          estimatedDelivery: '',
          amount: (r.revenue as number) ?? 0,
          weight: 0,
          createdAt: (r.created_at as string) ?? undefined,
          assignedAt: (r.assigned_at as string) ?? undefined,
          acceptedAt: (r.accepted_at as string) ?? undefined,
        }));
        setDeliveries(mapped);
      });
  }, []);

  const loadDrivers = useCallback(() => {
    supabase
      .from('driver_profiles')
      .select('id, full_name, vehicle_plate, vehicle_types, active, status, current_lat, current_lng, current_heading, current_speed, gps_accuracy, last_gps_at')
      .then(({ data }) => {
        const mapped: Driver[] = (data ?? []).map((r: Record<string, unknown>) => {
          const types = (r.vehicle_types as string[] | null) ?? [];
          const rawStatus = (r.status as string | null) ?? 'offline';
          const status: Driver['status'] =
            rawStatus === 'online' || rawStatus === 'available' ? 'online' :
            rawStatus === 'delivering' ? 'busy' :
            rawStatus === 'on_break' ? 'on_break' :
            'offline';
          return {
            id: r.id as string,
            name: (r.full_name as string) || 'Driver',
            email: '',
            phone: '',
            status,
            vehicleType: types[0] ?? '',
            vehicleCategory: 'sedan',
            vehiclePlate: (r.vehicle_plate as string) ?? '',
            rating: 0,
            totalDeliveries: 0,
            earningsToday: 0,
            joinedAt: '',
            currentLocation: (r.current_lat != null && r.current_lng != null) ? { lat: r.current_lat as number, lng: r.current_lng as number } : undefined,
            currentHeading: (r.current_heading as number | null) ?? null,
            currentSpeed: (r.current_speed as number | null) ?? null,
            lastGpsAt: (r.last_gps_at as string | null) ?? null,
          };
        });
        setDrivers(mapped);
      });
  }, []);

  useEffect(() => {
    loadDeliveries();
    loadDrivers();
    const ch = supabase.channel('live-dispatch-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_orders' }, () => {
        loadDeliveries();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_profiles' }, () => {
        loadDrivers();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setRealtimeStatus('error');
      });
    return () => { supabase.removeChannel(ch); };
  }, [loadDeliveries, loadDrivers]);

  const [orderFilter, setOrderFilter] = useState<OrderFilter>('new');
  const [driverFilter, setDriverFilter] = useState<DriverStatusFilter>('all');
  // Tick every second so timer-based sorting stays fresh
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const [activeDriverIds, setActiveDriverIds] = useState<Set<string>>(new Set());
  const [autoAssign, setAutoAssign] = useState(false);
  const [showAllDrivers, setShowAllDrivers] = useState(false);
  const [showAllRequests, setShowAllRequests] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [selectedMapDriver, setSelectedMapDriver] = useState<string | null>(null);

  // State for the pending order assign panel
  const [assignPanelOrderId, setAssignPanelOrderId] = useState<string | null>(null);
  const [confirmOfflineDriverId, setConfirmOfflineDriverId] = useState<string | null>(null);
  const assignPanelOrder: PendingOrder | null = (() => {
    if (!assignPanelOrderId) return null;
    // Check pending context first (already-pending orders)
    const fromCtx = pendingCtx.orders.find(o => o.id === assignPanelOrderId);
    if (fromCtx) return fromCtx;
    // Fall back to the deliveries state (new/active/etc.)
    const delivery = deliveries.find(d => d.id === assignPanelOrderId);
    if (!delivery) return null;
    const driverName = assignments.find(a => a.deliveryId === delivery.id)
      ? drivers.find(d => d.id === assignments.find(a => a.deliveryId === delivery.id)?.driverId)?.name ?? delivery.driverName
      : delivery.driverName;
    return deliveryToPendingOrder(delivery, driverName);
  })();

  // Auto-select delivery from ?assign= param (coming from Pending Orders Queue)
  const assignParam = searchParams.get('assign');
  const driverParam = searchParams.get('driver');
  const filterParam = searchParams.get('filter');
  const [highlightedDriverId, setHighlightedDriverId] = useState<string | null>(null);
  const highlightedDriverRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!assignParam) return;
    const existing = deliveries.find(d => d.id === assignParam);
    if (existing) {
      const targetFilter: OrderFilter =
        existing.status === 'pending' ? 'pending' :
        existing.status === 'new' ? 'new' : 'all';
      setOrderFilter(targetFilter);
      setAssignPanelOrderId(assignParam);
    } else if (deliveries.length > 0 || pendingCtx.orders.length > 0) {
      setOrderFilter('pending');
      // If it matches a pending order, open its panel
      const pendingMatch = pendingCtx.orders.find(o => o.id === assignParam);
      if (pendingMatch) setAssignPanelOrderId(assignParam);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignParam, deliveries.length, pendingCtx.orders.length]);

  // Auto-highlight driver from ?driver= param (coming from Drivers page)
  useEffect(() => {
    if (!driverParam) return;
    setHighlightedDriverId(driverParam);
    setShowAllDrivers(true);
    const scrollTimer = setTimeout(() => {
      highlightedDriverRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
    const clearTimer = setTimeout(() => setHighlightedDriverId(null), 6000);
    return () => { clearTimeout(scrollTimer); clearTimeout(clearTimer); };
  }, [driverParam]);

  // Apply filter from URL param (e.g. /dispatch?filter=all)
  useEffect(() => {
    const validFilters: OrderFilter[] = ['all', 'new', 'pending', 'active', 'attempted', 'scheduled', 'completed', 'cancelled'];
    if (filterParam && validFilters.includes(filterParam as OrderFilter)) {
      setOrderFilter(filterParam as OrderFilter);
    }
  }, [filterParam]);

  // ── Derived ────────────────────────────────────────────────────────────────

  const { sortedOnline, allDriversSorted } = useMemo(() => {
    const pivot = assignPanelOrderId
      ? (deliveries.find(d => d.id === assignPanelOrderId)?.pickupCoords
         ?? (pendingCtx.orders.find(o => o.id === assignPanelOrderId)
             ? { lat: 0, lng: 0 }
             : null))
      : null;

    function dist(driver: Driver) {
      if (pivot && driver.currentLocation) return haversineMiles(pivot, driver.currentLocation);
      return driver.distanceMiles ?? 99;
    }

    const allBase = [...drivers];

    const all = allBase
      .map(d => ({
        driver: {
          ...d,
          // Drivers with an active assignment are shown as "active" for display purposes
          status: (activeDriverIds.has(d.id) && d.status === 'online')
            ? ('busy' as Driver['status'])
            : d.status,
        },
        distMiles: dist(d),
        isActive: activeDriverIds.has(d.id),
      }))
      .sort((a, b) => a.distMiles - b.distMiles);

    return {
      sortedOnline: all.filter(x => x.driver.status === 'online'),
      allDriversSorted: all,
    };
  }, [assignPanelOrderId, deliveries, drivers, activeDriverIds]);

  const counts = useMemo(() => ({
    all:       deliveries.length,
    new:       deliveries.filter(d => d.status === 'new').length,
    pending:   deliveries.filter(d => d.status === 'pending').length,
    active:    deliveries.filter(d => ['picked_up','in_transit','out_for_delivery'].includes(d.status)).length,
    attempted: deliveries.filter(d => d.status === 'failed').length,
    scheduled: deliveries.filter(d => d.status === 'scheduled').length,
    completed: deliveries.filter(d => d.status === 'delivered').length,
    cancelled: deliveries.filter(d => d.status === 'cancelled').length,
  }), [deliveries]);

  const filteredDeliveries = deliveries.filter(d => {
    if (orderFilter === 'new')       return d.status === 'new';
    if (orderFilter === 'pending')   return d.status === 'pending';
    if (orderFilter === 'active')    return ['picked_up','in_transit','out_for_delivery'].includes(d.status);
    if (orderFilter === 'attempted') return d.status === 'failed';
    if (orderFilter === 'scheduled') return d.status === 'scheduled';
    if (orderFilter === 'completed') return d.status === 'delivered';
    if (orderFilter === 'cancelled') return d.status === 'cancelled';
    return true;
  });

  const pendingRequests = driverRequests.filter(r => r.status === 'pending');

  function getAssignedDriver(id: string) {
    const a = assignments.find(x => x.deliveryId === id);
    return a ? drivers.find(d => d.id === a.driverId) : undefined;
  }

  function doAssign(deliveryId: string, driverId: string, aiAccepted?: { decisionId: string; rec: AIDispatchRecommendation }) {
    const name = drivers.find(d => d.id === driverId)?.name
;
    // Previous driver for this delivery (if reassigning) should be freed
    const prevAssignment = assignments.find(a => a.deliveryId === deliveryId);
    if (prevAssignment) {
      setActiveDriverIds(prev => { const s = new Set(prev); s.delete(prevAssignment.driverId); return s; });
    }
    setActiveDriverIds(prev => new Set([...prev, driverId]));
    setAssignments(prev => [...prev.filter(a => a.deliveryId !== deliveryId), { deliveryId, driverId }]);
    setDeliveries(prev => prev.map(d =>
      d.id === deliveryId ? { ...d, driverId, driverName: name, status: 'pending' } : d
    ));
    supabase
      .from('delivery_orders')
      .update({ status: 'pending', assigned_driver_name: name ?? null, assigned_at: new Date().toISOString() })
      .eq('id', deliveryId)
      .then(({ error }) => { if (error) console.error('[doAssign] DB update error:', error); });

    // Update driver status to 'assigned' (awaiting acceptance)
    supabase
      .from('driver_profiles')
      .update({ status: 'assigned' })
      .eq('id', driverId)
      .then(({ error }) => { if (error) console.error('[doAssign] driver status update error:', error); });

    // Record AI acceptance if this was an AI-recommended assignment
    if (aiAccepted) {
      const isTopRecommendation = aiAccepted.rec.recommendedDriver?.driverId === driverId;
      recordAcceptance(
        aiAccepted.decisionId,
        isTopRecommendation,
        name ?? '',
        driverId,
        profile ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.email || 'Dispatcher' : 'Dispatcher',
      ).catch(() => {/* non-fatal */});
    }
  }

  // Assign a driver to an order from the assign panel
  function assignDriverToPendingOrder(driverId: string, aiContext?: { decisionId: string; rec: AIDispatchRecommendation }) {
    if (!assignPanelOrderId) return;
    const driver = drivers.find(d => d.id === driverId)
      ?? allDriversSorted.find(x => x.driver.id === driverId)?.driver
;
    if (!driver) return;

    const inCtx = pendingCtx.orders.some(o => o.id === assignPanelOrderId);

    if (inCtx) {
      // Already in pending context — update attempts there
      const order = pendingCtx.orders.find(o => o.id === assignPanelOrderId);
      const prev = order?.attempts.find(a => a.result === 'current');
      if (prev) setActiveDriverIds(s => { const n = new Set(s); n.delete(prev.driverId); return n; });
      setActiveDriverIds(s => new Set([...s, driverId]));
      pendingCtx.assignOrder(assignPanelOrderId, driverId, driver.name);
    } else {
      // Order is from deliveries — move it to pending status in state + DB
      doAssign(assignPanelOrderId, driverId, aiContext);
      // Also add to pending context immediately (real-time will catch it too, but this is instant)
      const delivery = deliveries.find(d => d.id === assignPanelOrderId);
      if (delivery) {
        pendingCtx.addOrder(deliveryToPendingOrder(
          { ...delivery, driverId, driverName: driver.name, status: 'pending' },
          driver.name
        ));
      }
    }

    // Find next oldest unassigned shipment so dispatcher can continue rapidly
    const assignedId = assignPanelOrderId;
    const nextUnassigned = deliveries
      .filter(d => d.id !== assignedId && !d.driverId && d.status === 'new')
      .sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return aTime - bTime;
      })[0];

    setAssignPanelOrderId(nextUnassigned ? nextUnassigned.id : null);
  }

  // Remove/unassign the currently assigned driver from a pending order
  function unassignDriverFromPendingOrder() {
    if (!assignPanelOrderId) return;
    const order = pendingCtx.orders.find(o => o.id === assignPanelOrderId);
    if (!order) return;
    const current = order.attempts.find(a => a.result === 'current');
    if (current) {
      setActiveDriverIds(s => { const n = new Set(s); n.delete(current.driverId); return n; });
      pendingCtx.declineOrder(assignPanelOrderId, current.driverId);
    }
    setAssignPanelOrderId(null);
  }

  function acceptRequest(reqId: string) {
    const req = driverRequests.find(r => r.id === reqId);
    if (!req) return;
    setDriverRequests(prev => prev.map(r =>
      r.id === reqId ? { ...r, status: 'accepted' }
      : r.deliveryId === req.deliveryId && r.status === 'pending' ? { ...r, status: 'rejected' }
      : r
    ));
    doAssign(req.deliveryId, req.driverId);
    setDeliveries(prev => prev.map(d => d.id === req.deliveryId ? { ...d, status: 'in_transit' } : d));
  }
  function rejectRequest(reqId: string) {
    setDriverRequests(prev => prev.map(r => r.id === reqId ? { ...r, status: 'rejected' } : r));
  }

  // Auto-assign: new DB orders
  function runAutoAssign() {
    const unassigned = deliveries.filter(d => d.status === 'new' && !d.driverId);
    if (!unassigned.length) return;
    const used = new Set<string>();
    setDeliveries(prev => {
      const updated = [...prev];
      const newA = [...assignments];
      for (const del of unassigned) {
        const pick = sortedOnline.find(x => !used.has(x.driver.id));
        if (!pick) continue;
        used.add(pick.driver.id);
        const i = updated.findIndex(d => d.id === del.id);
        if (i !== -1) updated[i] = { ...updated[i], driverId: pick.driver.id, driverName: pick.driver.name, status: 'pending' };
        newA.push({ deliveryId: del.id, driverId: pick.driver.id });
        supabase
          .from('delivery_orders')
          .update({ status: 'pending', assigned_driver_name: pick.driver.name, assigned_at: new Date().toISOString() })
          .eq('id', del.id)
          .then(({ error }) => { if (error) console.error('[runAutoAssign] DB update error:', error); });
        // Update driver status to 'assigned'
        supabase.from('driver_profiles').update({ status: 'assigned' }).eq('id', pick.driver.id)
          .then(({ error }) => { if (error) console.error('[runAutoAssign] driver status error:', error); });
      }
      setAssignments(newA);
      return updated;
    });
  }

  // Auto-assign: pending orders from context (closest online driver, round-robin)
  function runAutoAssignPending() {
    const online = allDriversSorted.filter(x => x.driver.status === 'online');
    if (!online.length) return;
    let idx = 0;
    for (const order of pendingCtx.orders) {
      if (idx >= online.length) idx = 0;
      const { driver } = online[idx++];
      pendingCtx.assignOrder(order.id, driver.id, driver.name);
    }
  }

  const TABS: { key: OrderFilter; label: string; count: number }[] = [
    { key: 'all',       label: 'All',                  count: counts.all       },
    { key: 'new',       label: 'New Orders',           count: counts.new       },
    { key: 'pending',   label: 'Awaiting Acceptance',  count: counts.pending   },
    { key: 'active',    label: 'In Transit',           count: counts.active    },
    { key: 'scheduled', label: 'Scheduled',            count: counts.scheduled },
    { key: 'attempted', label: 'Attempted',            count: counts.attempted },
    { key: 'completed', label: 'Completed',            count: counts.completed },
    { key: 'cancelled', label: 'Cancelled',            count: counts.cancelled },
  ];

  const CANCELLED_VARIANT: QueueVariant = {
    title:          'Cancelled Orders',
    subtitle:       'Orders that were cancelled',
    iconBg:         'bg-red-500/15 border-red-500/20',
    iconColor:      'text-red-400',
    borderColor:    'border-red-500/20',
    headerGradient: 'from-red-500/6',
    badgeCls:       'bg-red-500/15 text-red-300 border-red-500/25',
    showTimer:      false,
    showStatusCol:  false,
    simpleDriver:   true,
    emptyText:      'No cancelled orders',
  };

  const ALL_ORDERS_VARIANT: QueueVariant = {
    title:          'All Orders',
    subtitle:       'Every order across all statuses',
    iconBg:         'bg-white/10 border-white/15',
    iconColor:      'text-white/60',
    borderColor:    'border-white/10',
    headerGradient: 'from-white/3',
    badgeCls:       'bg-white/10 text-white/60 border-white/15',
    showTimer:      false,
    showStatusCol:  true,
    simpleDriver:   true,
    emptyText:      'No orders found',
  };

  const VARIANT_MAP: Record<OrderFilter, QueueVariant> = {
    all:       ALL_ORDERS_VARIANT,
    new:       NEW_ORDERS_VARIANT,
    pending:   PENDING_VARIANT,
    active:    ACTIVE_ORDERS_VARIANT,
    attempted: ATTEMPTED_ORDERS_VARIANT,
    scheduled: SCHEDULED_ORDERS_VARIANT,
    completed: COMPLETED_ORDERS_VARIANT,
    cancelled: CANCELLED_VARIANT,
  };

  // Driver status filter logic
  const driverStatusCounts = useMemo(() => {
    const list = allDriversSorted;
    return {
      all:       list.length,
      available: list.filter(x => x.driver.status === 'online' && !x.isActive).length,
      active:    list.filter(x => x.isActive).length,
      busy:      list.filter(x => x.driver.status === 'busy' || x.driver.status === 'on_break').length,
      offline:   list.filter(x => x.driver.status === 'offline').length,
    };
  }, [allDriversSorted]);

  const filteredDrivers = useMemo(() => {
    const list = allDriversSorted;
    switch (driverFilter) {
      case 'available': return list.filter(x => x.driver.status === 'online' && !x.isActive);
      case 'active':    return list.filter(x => x.isActive);
      case 'busy':      return list.filter(x => x.driver.status === 'busy' || x.driver.status === 'on_break');
      case 'offline':   return list.filter(x => x.driver.status === 'offline');
      default:          return list;
    }
  }, [allDriversSorted, driverFilter]);

  const displayedDrivers = showAllDrivers ? filteredDrivers : filteredDrivers.slice(0, 8);
  const displayedRequests = showAllRequests ? pendingRequests : pendingRequests.slice(0, 3);

  // Count active deliveries per driver (for workload display in assignment mode)
  const driverActiveCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assignments) {
      map.set(a.driverId, (map.get(a.driverId) ?? 0) + 1);
    }
    return map;
  }, [assignments]);



  // Build ShipmentInput for the currently-selected order (for AI panel)
  const aiShipment: ShipmentInput | null = useMemo(() => {
    if (!assignPanelOrderId) return null;
    const d = deliveries.find(x => x.id === assignPanelOrderId)
      ?? pendingCtx.orders.find(x => x.id === assignPanelOrderId);
    if (!d) return null;
    if ('pickupAddress' in d && typeof d.pickupAddress === 'string') {
      return {
        id: d.id,
        shipmentNumber: (d as Delivery).shipmentNumber ?? '',
        orderNumber: (d as Delivery).trackingNumber ?? d.id.slice(0, 8),
        pickupAddress: (d as Delivery).pickupAddress ?? '',
        deliveryAddress: (d as Delivery).deliveryAddress ?? '',
        revenue: (d as Delivery).amount ?? 0,
      };
    }
    // PendingOrder shape
    const po = d as PendingOrder;
    return {
      id: po.id,
      shipmentNumber: po.shipmentNumber,
      orderNumber: po.orderNumber,
      pickupAddress: po.pickupAddress,
      deliveryAddress: po.deliveryAddress,
    };
  }, [assignPanelOrderId, deliveries, pendingCtx.orders]);

  // Build DriverInput array for AI scoring
  const aiDrivers: DriverInput[] = useMemo(() => {
    return [...drivers].map(d => ({
      id: d.id,
      name: d.name,
      vehicleCategory: d.vehicleCategory,
      vehicleType: d.vehicleType,
      vehiclePlate: d.vehiclePlate,
      rating: d.rating,
      distanceMiles: d.distanceMiles ?? 99,
      status: activeDriverIds.has(d.id) ? 'busy' : d.status,
      totalDeliveries: d.totalDeliveries,
    }));
  }, [drivers, activeDriverIds]);

  // Handle AI driver selection
  function handleAISelect(candidate: AIDriverCandidate, rec: AIDispatchRecommendation) {
    if (!assignPanelOrderId) return;
    const actorName = profile
      ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.email || 'Dispatcher'
      : 'Dispatcher';

    // Save decision then assign
    const doSave = async () => {
      let decisionId: string | null = null;
      if (profile?.tenant_id) {
        decisionId = await saveRecommendation(rec, profile.tenant_id, actorName);
      }
      latestAiDecisionRef.current = decisionId;
      assignDriverToPendingOrder(candidate.driverId, decisionId ? { decisionId, rec } : undefined);
    };
    doSave().catch(() => {
      // Fallback: assign without saving
      assignDriverToPendingOrder(candidate.driverId);
    });
  }

  // All tabs use DB deliveries converted to the same shape, sorted oldest-first (red → yellow → blue)
  const queueOrders: PendingOrder[] = useMemo(() => {
    const result = filteredDeliveries.map(d => {
      const driverName = getAssignedDriver(d.id)?.name ?? d.driverName;
      return deliveryToPendingOrder(d, driverName);
    });
    // Sort by dispatch wait time descending (oldest/red first)
    result.sort((a, b) => {
      const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      const aAge = now - aCreated;
      const bAge = now - bCreated;
      return bAge - aAge;
    });
    return result;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderFilter, filteredDeliveries, assignments, drivers, now]);

  return (
    <div className="flex flex-col gap-0 -mt-1">

      {/* Manual assignment banner */}
      {assignParam && (
        <div className="flex items-center gap-3 px-4 py-2.5 mb-3 rounded-xl bg-blue-500/8 border border-blue-500/20">
          <div className="w-6 h-6 rounded-lg bg-blue-500/15 flex items-center justify-center shrink-0">
            <UserCheck className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <p className="text-xs text-blue-300 font-medium flex-1">
            Manual assignment mode — select a driver for the pending order below.
          </p>
          <button
            onClick={() => window.history.replaceState(null, '', '/dispatch')}
            className="text-blue-400/50 hover:text-blue-300 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── Two-column layout ──────────────────────────────────────────────── */}
      <div className="flex gap-4 items-start">

        {/* ── Left: Tab bar + Orders panel ─────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex flex-col gap-4">

          {/* Tab bar */}
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
              {TABS.map(({ key, label, count }) => (
                <button
                  key={key}
                  onClick={() => setOrderFilter(key)}
                  className={cn(
                    'flex items-center gap-1 px-2.5 py-2 text-[11px] font-semibold transition-all border-r border-[#1e2836] last:border-r-0 whitespace-nowrap',
                    orderFilter === key
                      ? 'bg-brand-500 text-white'
                      : 'text-dark-400 hover:text-white hover:bg-[#141c28]',
                  )}
                >
                  {label}
                  <span className={cn(
                    'text-[10px] font-bold px-1 py-0.5 rounded-full min-w-[16px] text-center leading-none',
                    orderFilter === key ? 'bg-white/20 text-white' : 'bg-dark-800 text-dark-400',
                  )}>
                    {count}
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowMap(v => !v)}
              className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold rounded-xl bg-[#0d1117] border border-[#1e2836] text-dark-300 hover:text-white hover:bg-[#141c28] transition-colors"
            >
              <MapIcon className="w-3.5 h-3.5" />
              {showMap ? 'Hide Map' : 'Show Live Map'}
              <ChevronDown className={cn('w-3 h-3 transition-transform', showMap && 'rotate-180')} />
            </button>
          </div>

          {/* Live GPS Map */}
          {showMap && (
            <div className="h-[400px] rounded-xl overflow-hidden border border-[#1e2836]">
              <GoogleLiveMap
                drivers={drivers
                  .filter(d => d.currentLocation)
                  .map(d => {
                    const isActive = activeDriverIds.has(d.id);
                    const status: GpsDriverStatus =
                      d.status === 'online' && !isActive ? 'available' :
                      isActive ? 'delivering' :
                      d.status === 'on_break' ? 'picking_up' : 'offline';
                    return {
                      id: d.id,
                      name: d.name,
                      initials: d.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase(),
                      status,
                      lat: d.currentLocation!.lat,
                      lng: d.currentLocation!.lng,
                      vehicle: d.vehiclePlate || undefined,
                      heading: d.currentHeading ?? null,
                      speed: d.currentSpeed ?? null,
                      lastGpsAt: d.lastGpsAt ?? null,
                    };
                  })}
                locations={deliveries
                  .filter(d => (d.pickupCoords && d.pickupCoords.lat !== 0) || (d.deliveryCoords && d.deliveryCoords.lat !== 0))
                  .flatMap(d => {
                    const locs: GpsMapLocation[] = [];
                    if (d.pickupCoords && d.pickupCoords.lat !== 0) locs.push({ id: `${d.id}-pickup`, type: 'pickup' as const, lat: d.pickupCoords.lat, lng: d.pickupCoords.lng, label: d.pickupAddress });
                    if (d.deliveryCoords && d.deliveryCoords.lat !== 0) locs.push({ id: `${d.id}-delivery`, type: 'delivery' as const, lat: d.deliveryCoords.lat, lng: d.deliveryCoords.lng, label: d.deliveryAddress });
                    return locs;
                  })}
                selectedDriverId={selectedMapDriver}
                onSelectDriver={setSelectedMapDriver}
                realtimeStatus={realtimeStatus}
              />
            </div>
          )}

          {/* Orders panel */}
          <div key={orderFilter}>
            <PendingOrdersQueue
              orders={queueOrders}
              timerSeconds={pendingCtx.timerSeconds}
              onTimerChange={pendingCtx.setTimerSeconds}
              onClose={() => {}}
              onAssign={(id) => setAssignPanelOrderId(assignPanelOrderId === id ? null : id)}
              onRowClick={(order) => navigate(`/deliveries/${order.id}`)}
              onUnassign={(id) => {
                const keepScheduled = orderFilter === 'scheduled';
                const newStatus = keepScheduled ? 'scheduled' : 'new';
                setDeliveries(prev => prev.map(d =>
                  d.id === id ? { ...d, driverId: undefined, driverName: undefined, status: newStatus } : d
                ));
                setAssignments(prev => prev.filter(a => a.deliveryId !== id));
                supabase.from('delivery_orders').update({ status: newStatus, assigned_driver_name: null, assigned_at: null }).eq('id', id)
                  .then(({ error }) => { if (error) console.error('[onUnassign] DB error:', error); });
                // Reset driver status to 'online'
                const unassignedDriverId = deliveries.find(d => d.id === id)?.driverId;
                if (unassignedDriverId) {
                  supabase.from('driver_profiles').update({ status: 'online' }).eq('id', unassignedDriverId)
                    .then(({ error }) => { if (error) console.error('[onUnassign] driver status error:', error); });
                }
              }}
              onAccept={(id) => {
                setDeliveries(prev => prev.map(d =>
                  d.id === id ? { ...d, status: 'active' } : d
                ));
                supabase.from('delivery_orders').update({ status: 'active', accepted_at: new Date().toISOString() }).eq('id', id)
                  .then(({ error }) => { if (error) console.error('[onAccept] DB error:', error); });
                // Update driver status to 'en_route_to_pickup'
                const acceptedDriverId = deliveries.find(d => d.id === id)?.driverId;
                if (acceptedDriverId) {
                  supabase.from('driver_profiles').update({ status: 'en_route_to_pickup' }).eq('id', acceptedDriverId)
                    .then(({ error }) => { if (error) console.error('[onAccept] driver status error:', error); });
                }
              }}
              onReturnToVendor={(id) => {
                setDeliveries(prev => prev.map(d =>
                  d.id === id ? { ...d, driverId: undefined, driverName: undefined, status: 'new' } : d
                ));
                setAssignments(prev => prev.filter(a => a.deliveryId !== id));
                supabase.from('delivery_orders').update({ status: 'new', assigned_driver_name: null, assigned_at: null }).eq('id', id)
                  .then(({ error }) => { if (error) console.error('[onReturnToVendor] DB error:', error); });
                // Reset driver status to 'online'
                const returnedDriverId = deliveries.find(d => d.id === id)?.driverId;
                if (returnedDriverId) {
                  supabase.from('driver_profiles').update({ status: 'online' }).eq('id', returnedDriverId)
                    .then(({ error }) => { if (error) console.error('[onReturnToVendor] driver status error:', error); });
                }
              }}
              variant={VARIANT_MAP[orderFilter]}
              highlightOrderId={assignPanelOrderId ?? assignParam ?? undefined}
              onCancelOrder={(id) => {
                // Remove from pending context (if it was a pending order)
                pendingCtx.removeOrder(id);
                // Update the deliveries list — status drives all tab filters and counters
                setDeliveries(prev => prev.map(d =>
                  d.id === id ? { ...d, status: 'cancelled' as Delivery['status'] } : d
                ));
                setAssignments(prev => prev.filter(a => a.deliveryId !== id));
                setActiveDriverIds(prev => {
                  const removed = assignments.find(a => a.deliveryId === id);
                  if (!removed) return prev;
                  const s = new Set(prev);
                  s.delete(removed.driverId);
                  return s;
                });
                setOrderFilter('cancelled');
              }}
            />
          </div>
        </div>

        {/* ── Right: Stats → Driver Requests → Drivers ─────────────────────── */}
        <div className="w-[320px] shrink-0 flex flex-col gap-4">

          {/* Auto-Assign Drivers toggle */}
          <div className="flex items-center gap-3 px-4 py-2.5 bg-[#0d1117] border border-[#1e2836] rounded-xl">
            <div className="w-7 h-7 rounded-lg bg-brand-500/15 flex items-center justify-center shrink-0">
              <Zap className="w-3.5 h-3.5 text-brand-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white leading-none">Auto-Assign Drivers</p>
              <p className="text-[10px] text-dark-500 mt-0.5">Match the closest driver automatically</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {autoAssign && (
                <button
                  onClick={(orderFilter === 'pending' || orderFilter === 'new') ? runAutoAssignPending : runAutoAssign}
                  className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-brand-500 text-white hover:bg-brand-400 transition-colors"
                >
                  Run
                </button>
              )}
              <button
                onClick={() => setAutoAssign(v => !v)}
                className={cn(
                  'relative w-11 h-6 rounded-full transition-all duration-300 shrink-0',
                  autoAssign ? 'bg-brand-500' : 'bg-dark-700',
                )}
              >
                <span className={cn(
                  'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-all duration-300',
                  autoAssign ? 'left-[22px]' : 'left-0.5',
                )} />
              </button>
            </div>
          </div>

          {/* AI Dispatch Assistant panel — shown when an order is selected */}
          {assignPanelOrderId && aiShipment && (
            <AIDispatchRecommendationPanel
              shipment={aiShipment}
              drivers={aiDrivers}
              otherShipments={deliveries
                .filter(d => d.id !== assignPanelOrderId && d.status === 'new')
                .map(d => ({
                  id: d.id,
                  shipmentNumber: d.shipmentNumber ?? '',
                  orderNumber: d.trackingNumber ?? d.id.slice(0, 8),
                  pickupAddress: d.pickupAddress ?? '',
                  deliveryAddress: d.deliveryAddress ?? '',
                  revenue: d.amount ?? 0,
                }))
              }
              onSelectDriver={handleAISelect}
              onDismiss={() => setAssignPanelOrderId(null)}
            />
          )}

          {/* Dispatch Stats */}
          <div className="bg-[#0d1117] border border-blue-500/40 rounded-2xl p-3">
            <h3 className="text-xs font-bold text-white mb-2">Dispatch Stats</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { label: 'New Orders', value: counts.new,       color: 'text-brand-400'   },
                { label: 'Pending Acceptance', value: counts.pending,   color: 'text-amber-400'   },
                { label: 'In Transit',  value: counts.active,    color: 'text-orange-400'  },
                { label: 'Completed',  value: counts.completed, color: 'text-emerald-400' },
              ].map(s => (
                <div key={s.label} className="bg-[#0d1117] border border-blue-500/40 rounded-2xl py-3 px-2 flex items-center justify-between shadow-[0_2px_12px_rgba(0,0,0,0.01)]">
                  <p className="text-[10px] text-dark-500">{s.label}</p>
                  <p className={cn('text-lg font-bold leading-none', s.color)}>{s.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Driver Requests */}
          <div className="bg-[#0d1117] border border-blue-500/40 rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2836]">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">Driver Requests</h3>
                {pendingRequests.length > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
                    {pendingRequests.length} pending
                  </span>
                )}
              </div>
            </div>
            {pendingRequests.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-dark-600">No pending requests</div>
            ) : (
              <>
                <div className="divide-y divide-[#141c28]">
                  {displayedRequests.map(req => {
                    const driver   = drivers.find(d => d.id === req.driverId);
                    const delivery = deliveries.find(d => d.id === req.deliveryId);
                    if (!driver || !delivery) return null;
                    const dist = driver.currentLocation
                      ? haversineMiles(delivery.pickupCoords, driver.currentLocation).toFixed(1)
                      : driver.distanceMiles;
                    const initials = driver.name.split(' ').map(n => n[0]).join('');
                    const colors   = ['bg-blue-500/20 text-blue-300', 'bg-rose-500/20 text-rose-300', 'bg-violet-500/20 text-violet-300'];
                    const colorIdx = Math.abs(driver.id.charCodeAt(driver.id.length - 1)) % colors.length;
                    return (
                      <div key={req.id} className="px-4 py-3.5">
                        <div className="flex items-start gap-3 mb-2.5">
                          <div className={cn('w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0', colors[colorIdx])}>
                            {initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-white">{driver.name}</span>
                              <VehicleBadge category={driver.vehicleCategory} />
                              <span className="text-[10px] text-dark-500">{dist} mi away</span>
                            </div>
                            <p className="text-[11px] text-dark-500 mt-0.5">
                              Requesting <span className="text-dark-300 font-medium">{delivery.trackingNumber}</span>
                            </p>
                            <p className="text-[10px] text-dark-600 mt-0.5">
                              {delivery.pickupAddress.split(',')[0]} → {delivery.deliveryAddress.split(',')[0]}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => acceptRequest(req.id)}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 text-xs font-semibold hover:bg-emerald-500/25 transition-colors"
                          >
                            <CheckCheck className="w-3.5 h-3.5" /> Accept
                          </button>
                          <button
                            onClick={() => rejectRequest(req.id)}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 text-xs font-semibold hover:bg-red-500/20 transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {pendingRequests.length > 3 && (
                  <button
                    onClick={() => setShowAllRequests(v => !v)}
                    className="w-full flex items-center justify-center gap-1 px-4 py-2.5 border-t border-[#1e2836] text-xs text-brand-400 hover:text-brand-300 transition-colors"
                  >
                    {showAllRequests ? 'Show less' : `View all requests (${pendingRequests.length})`}
                    <ChevronRight className={cn('w-3 h-3 transition-transform', showAllRequests && 'rotate-90')} />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Drivers */}
          <div className="bg-[#0d1117] border border-blue-500/40 rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2836]">
              <h3 className="text-sm font-bold text-white">{assignPanelOrderId ? 'Assignment Mode' : 'Drivers'}</h3>
              {assignPanelOrderId ? (
                <button onClick={() => setAssignPanelOrderId(null)} className="text-dark-600 hover:text-dark-400 transition-colors">
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                  <span className="text-[10px] text-emerald-400 font-semibold">{driverStatusCounts.available} available</span>
                </div>
              )}
            </div>

            {/* Assignment Mode order banner */}
            {assignPanelOrder && (
              <div className="px-4 py-3 border-b border-[#1e2836] bg-brand-500/[0.06]">
                <p className="text-[11px] font-mono text-brand-400 font-semibold">{assignPanelOrder.orderNumber} {assignPanelOrder.shipmentNumber ? '· ' + assignPanelOrder.shipmentNumber : ''}</p>
                <div className="flex items-start gap-1.5 mt-1.5">
                  <MapPin className="w-3 h-3 text-brand-400 mt-0.5 shrink-0" />
                  <p className="text-[10px] text-dark-400 leading-snug">{assignPanelOrder.pickupAddress}</p>
                </div>
                <div className="flex items-start gap-1.5 mt-1">
                  <MapPin className="w-3 h-3 text-emerald-400 mt-0.5 shrink-0" />
                  <p className="text-[10px] text-dark-400 leading-snug">{assignPanelOrder.deliveryAddress}</p>
                </div>
                {assignPanelOrder.attempts.some(a => a.result === 'current') && (
                  <button
                    onClick={unassignDriverFromPendingOrder}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 mt-2 rounded-lg border border-red-500/25 bg-red-500/8 text-red-400 text-[11px] font-semibold hover:bg-red-500/15 transition-colors"
                  >
                    <X className="w-3 h-3" /> Remove Current Driver
                  </button>
                )}
              </div>
            )}

            {/* Status filter bar — hidden in assignment mode */}
            {!assignPanelOrderId && (() => {
              const DRIVER_TABS: { key: DriverStatusFilter; label: string; dot: string; countKey: keyof typeof driverStatusCounts }[] = [
                { key: 'all',       label: 'All',       dot: 'bg-white/30',    countKey: 'all'       },
                { key: 'available', label: 'Available', dot: 'bg-emerald-400', countKey: 'available' },
                { key: 'active',    label: 'Active',    dot: 'bg-blue-400',    countKey: 'active'    },
                { key: 'busy',      label: 'Busy',      dot: 'bg-amber-400',   countKey: 'busy'      },
                { key: 'offline',   label: 'Offline',   dot: 'bg-dark-500',    countKey: 'offline'   },
              ];
              return (
                <div className="grid grid-cols-5 border-b border-[#1e2836]">
                  {DRIVER_TABS.map(tab => {
                    const isActiveTab = driverFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        onClick={() => { setDriverFilter(tab.key); setShowAllDrivers(false); }}
                        className={cn(
                          'flex flex-col items-center gap-0.5 py-2.5 px-1 transition-all border-r border-[#1e2836] last:border-r-0',
                          isActiveTab ? 'bg-brand-500/12' : 'hover:bg-white/4',
                        )}
                      >
                        <span className={cn('text-sm font-black leading-none', isActiveTab ? 'text-white' : 'text-dark-400')}>
                          {driverStatusCounts[tab.countKey]}
                        </span>
                        <div className="flex items-center gap-1">
                          <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', tab.dot)} />
                          <span className={cn('text-[9px] font-semibold leading-none', isActiveTab ? 'text-dark-200' : 'text-dark-600')}>
                            {tab.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Driver list — assignment mode vs normal mode */}
            {assignPanelOrderId ? (
              allDriversSorted.length === 0 ? (
                <div className="px-4 py-6 text-center">
                  <User className="w-6 h-6 text-dark-700 mx-auto mb-2" />
                  <p className="text-xs text-dark-500">No drivers available</p>
                </div>
              ) : (
                <div className="divide-y divide-[#141c28] max-h-[600px] overflow-y-auto">
                  {allDriversSorted.map(({ driver, distMiles, isActive }, idx) => {
                    const isOffline = driver.status === 'offline';
                    const isAvailable = driver.status === 'online' && !isActive;
                    const dot = isActive ? 'bg-blue-400' : isAvailable ? 'bg-emerald-500' : STATUS_DOT[driver.status] ?? 'bg-dark-600';
                    const statusText = isActive ? 'text-blue-400' : isAvailable ? 'text-emerald-400' : STATUS_TEXT_COLOR[driver.status] ?? 'text-dark-500';
                    const statusLabel = isActive ? 'active' : isAvailable ? 'available' : ({ busy: 'busy', on_break: 'on break', offline: 'offline' } as Record<string,string>)[driver.status] ?? '';
                    const eta = etaMinutes(distMiles);
                    const activeCount = driverActiveCount.get(driver.id) ?? 0;
                    return (
                      <div key={driver.id} className={cn('px-4 py-3 transition-colors', isOffline && 'opacity-70')}>
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] text-dark-600 w-4 text-center shrink-0 font-mono">#{idx + 1}</span>
                          <div className={cn(
                            'w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                            isActive ? 'bg-blue-500/15 text-blue-300' : isAvailable ? 'bg-emerald-500/12 text-emerald-300' : 'bg-dark-800 text-dark-400',
                          )}>
                            {driver.name.split(' ').map(n => n[0]).join('')}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <DriverMenu driver={driver} />
                              <VehicleBadge category={driver.vehicleCategory} />
                            </div>
                            <p className="text-[10px] text-dark-600 mt-0.5 truncate">{driver.vehicleType} · {driver.vehiclePlate}</p>
                          </div>
                          <div className="flex flex-col items-end gap-0.5 shrink-0">
                            <div className="flex items-center gap-1">
                              <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dot)} />
                              <span className="text-xs font-semibold text-dark-200">{distMiles.toFixed(1)} mi</span>
                            </div>
                            <span className={cn('text-[9px] font-semibold', statusText)}>{statusLabel}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 mt-2 ml-7">
                          <span className="text-[10px] text-dark-500">ETA: <span className="text-dark-300 font-semibold">{eta} min</span></span>
                          <span className="text-[10px] text-dark-500">Active: <span className="text-dark-300 font-semibold">{activeCount}</span></span>
                          <span className="text-[10px] text-dark-500">Workload: <span className={cn('font-semibold', activeCount >= 3 ? 'text-orange-400' : activeCount >= 1 ? 'text-amber-400' : 'text-emerald-400')}>{activeCount === 0 ? 'Light' : activeCount >= 3 ? 'Heavy' : 'Medium'}</span></span>
                        </div>
                        <button
                          onClick={() => {
                            if (isOffline) {
                              setConfirmOfflineDriverId(driver.id);
                            } else {
                              assignDriverToPendingOrder(driver.id);
                            }
                          }}
                          className={cn(
                            'w-full mt-2 py-1.5 rounded-lg text-xs font-bold transition-all',
                            isOffline
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                              : 'bg-brand-500/15 text-brand-300 border border-brand-500/30 hover:bg-brand-500/25',
                          )}
                        >
                          {isOffline ? 'Assign Offline Driver' : 'Assign'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )
            ) : displayedDrivers.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <User className="w-6 h-6 text-dark-700 mx-auto mb-2" />
                <p className="text-xs text-dark-500">No drivers in this category</p>
              </div>
            ) : (
              <div className="divide-y divide-[#141c28]">
                {displayedDrivers.map(({ driver, distMiles, isActive }, idx) => {
                  const isAvailable = driver.status === 'online' && !isActive;
                  const dot = isActive    ? 'bg-blue-400'
                            : isAvailable ? 'bg-emerald-500'
                            : STATUS_DOT[driver.status] ?? 'bg-dark-600';
                  const statusText = isActive    ? 'text-blue-400'
                                   : isAvailable ? 'text-emerald-400'
                                   : STATUS_TEXT_COLOR[driver.status] ?? 'text-dark-500';
                  const statusLabel = isActive    ? 'active'
                                    : isAvailable ? 'available'
                                    : ({ busy: 'busy', on_break: 'on break', offline: 'offline' } as Record<string,string>)[driver.status] ?? '';
                  return (
                    <div
                      key={driver.id}
                      ref={driver.id === highlightedDriverId ? highlightedDriverRef : undefined}
                      className={cn(
                        'flex items-center gap-3 px-4 py-3 transition-colors',
                        !isAvailable && !isActive ? 'opacity-55' : '',
                        isActive ? 'bg-blue-500/[0.04]' : '',
                        driver.id === highlightedDriverId && 'bg-blue-500/15 ring-2 ring-blue-400/60 animate-pulse',
                      )}
                    >
                      <span className="text-[10px] text-dark-600 w-4 text-center shrink-0 font-mono">#{idx + 1}</span>
                      <div className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                        isActive    ? 'bg-blue-500/15 text-blue-300'
                        : isAvailable ? 'bg-emerald-500/12 text-emerald-300'
                        : 'bg-dark-800 text-dark-400',
                      )}>
                        {driver.name.split(' ').map(n => n[0]).join('')}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <DriverMenu driver={driver} />
                          <VehicleBadge category={driver.vehicleCategory} />
                        </div>
                        <p className="text-[10px] text-dark-600 mt-0.5 truncate">
                          {driver.vehicleType} · {driver.vehiclePlate}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="flex items-center justify-end gap-1 mb-0.5">
                          <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dot)} />
                          <span className="text-xs font-semibold text-dark-200">{distMiles.toFixed(1)} mi</span>
                        </div>
                        <span className={cn('text-[9px] font-semibold', statusText)}>{statusLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!assignPanelOrderId && (
              <button
                onClick={() => setShowAllDrivers(v => !v)}
                className="w-full flex items-center justify-center gap-1 px-4 py-2.5 border-t border-[#1e2836] text-xs text-brand-400 hover:text-brand-300 transition-colors"
              >
                {showAllDrivers ? 'Show fewer drivers' : `View all drivers (${filteredDrivers.length})`}
                <ChevronRight className={cn('w-3 h-3 transition-transform', showAllDrivers && 'rotate-180')} />
              </button>
            )}
          </div>

        </div>
      </div>

      {/* ── Offline Driver Confirmation ──────────────────────────────────── */}
      {confirmOfflineDriverId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl p-6 max-w-sm mx-4">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-sm font-bold text-white">Assign Offline Driver?</p>
            </div>
            <p className="text-xs text-dark-400 leading-relaxed mb-5">
              This driver is currently offline. Are you sure you want to assign this shipment? The driver will need to come online and accept the assignment.
            </p>
            <div className="flex items-center gap-3 justify-end">
              <button
                onClick={() => setConfirmOfflineDriverId(null)}
                className="px-4 py-2 rounded-lg bg-dark-800 text-dark-300 text-xs font-medium hover:bg-dark-700 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  assignDriverToPendingOrder(confirmOfflineDriverId);
                  setConfirmOfflineDriverId(null);
                }}
                className="px-4 py-2 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-400 transition-colors"
              >
                Assign Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
