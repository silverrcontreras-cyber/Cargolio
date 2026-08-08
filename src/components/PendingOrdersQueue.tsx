import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X, Clock, ChevronDown, MoveVertical as MoreVertical, Plane, ShoppingBag, Pill, Building2, Package, FileText, Truck, Star, RefreshCw, CirclePause as PauseCircle, Ban, Eye, UserCheck, Navigation, CircleCheck as CheckCircle, Zap, MapPin, Phone, User, Weight, Ruler, Hash, ClipboardList, Car, NotebookPen, Send, CheckCheck, TriangleAlert as AlertTriangle, RotateCcw, Undo2, FileCheck as FileCheck2, ImageOff, PenLine } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

// ── Types ─────────────────────────────────────────────────────────────────────

export type DeliveryType = 'airport' | 'food' | 'medication' | 'facility' | 'package' | 'documents' | 'freight';
export type PriorityType = 'rush' | 'high' | 'normal' | 'low';

export interface DriverAttempt {
  driverId: string;
  driverName: string;
  result: 'declined' | 'timeout' | 'current' | 'next';
  rating?: number;
  distanceMiles?: number;
  etaMinutes?: number;
  photo?: string;
}

export type CargoSize = 'small' | 'medium' | 'large' | 'oversized';
export type SpecialHandling = 'fragile' | 'refrigerated' | 'heavy' | 'hazmat' | 'liftgate' | 'signature' | 'white_glove';

export interface CargoDetails {
  emoji: string;
  description: string;
  quantity: string;
  size: CargoSize;
  weightLbs?: number;
  dimensions?: string;
  handling?: SpecialHandling[];
}

export interface PendingOrder {
  id: string;
  orderNumber: string;
  shipmentNumber: string;
  deliveryType: DeliveryType;
  priority: PriorityType;
  vendorName: string;
  vendorContact: string;
  vendorPhone: string;
  pickupAddress: string;
  scheduledPickupTime: string;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  cargo: CargoDetails;
  attempts: DriverAttempt[];
  countdownStarted: number;
  pickupDistanceMiles: number;
  deliveryDistanceMiles: number;
  estimatedDriveMinutes: number;
  /** Instructions from the vendor for the driver */
  driverInstructions?: string;
  /** For non-pending tabs: the current delivery status label */
  statusLabel?: string;
  /** For non-pending tabs: CSS color class for the status label */
  statusColor?: string;
  /** ISO timestamp when the order was created (for dispatch wait timer) */
  createdAt?: string;
  /** ISO timestamp when a driver was assigned (for driver acceptance timer) */
  assignedAt?: string;
  /** ISO timestamp when the driver accepted the assignment (stops acceptance timer) */
  acceptedAt?: string;
}

// ── Queue variant config ───────────────────────────────────────────────────────

export interface QueueVariant {
  /** Panel header title */
  title: string;
  /** Small subtitle shown after order count */
  subtitle?: string;
  /** Tailwind classes for the header icon background */
  iconBg: string;
  /** Tailwind classes for the header icon color */
  iconColor: string;
  /** Border color class for the outer panel */
  borderColor: string;
  /** bg-gradient-from color for the header strip */
  headerGradient: string;
  /** Badge bg/text/border classes for the count pill */
  badgeCls: string;
  /** Whether to show the "Accept timer" control */
  showTimer?: boolean;
  /** Whether to show the status column instead of countdown */
  showStatusCol?: boolean;
  /** Empty state message */
  emptyText?: string;
  /** Render custom action buttons for each row. Receives the order. */
  renderActions?: (order: PendingOrder) => React.ReactNode;
  /** Replace the "Driver / Attempts" column with a plain assigned-driver display */
  simpleDriver?: boolean;
  /** Identifies which order tab this variant is for (drives per-tab action buttons) */
  tabKey?: string;
}

interface Props {
  orders: PendingOrder[];
  timerSeconds: number;
  onTimerChange: (s: number) => void;
  onClose: () => void;
  /** Called instead of navigating to /dispatch when Assign is clicked. */
  onAssign?: (orderId: string) => void;
  /** Called when the dispatcher unassigns a driver from an order. */
  onUnassign?: (orderId: string) => void;
  /** Called when the dispatcher marks an order as accepted/active. */
  onAccept?: (orderId: string) => void;
  /** Called when the dispatcher returns an attempted order to the vendor. */
  onReturnToVendor?: (orderId: string) => void;
  /** Optional variant config. Defaults to the classic Pending styling. */
  variant?: QueueVariant;
  /** When true, all action buttons are hidden. Clicking a row shows details with an "Open in Live Dispatch" link. */
  readOnly?: boolean;
  /** Highlight a specific order row (e.g., the one just navigated from Dashboard). */
  highlightOrderId?: string;
  /** Called when the dispatcher cancels an order with a reason. */
  onCancelOrder?: (orderId: string, reason: string) => void;
  /** If provided, overrides the default row-click behavior (opening the detail popup). */
  onRowClick?: (order: PendingOrder) => void;
}

// ── Config ────────────────────────────────────────────────────────────────────

const TYPE_CFG: Record<DeliveryType, { icon: React.ElementType; label: string; color: string; bg: string }> = {
  airport:    { icon: Plane,       label: 'Airport',    color: 'text-sky-400',     bg: 'bg-sky-500/10'     },
  food:       { icon: ShoppingBag, label: 'Food',       color: 'text-orange-400',  bg: 'bg-orange-500/10'  },
  medication: { icon: Pill,        label: 'Medication', color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  facility:   { icon: Building2,   label: 'Facility',   color: 'text-violet-400',  bg: 'bg-violet-500/10'  },
  package:    { icon: Package,     label: 'Package',    color: 'text-blue-400',    bg: 'bg-blue-500/10'    },
  documents:  { icon: FileText,    label: 'Documents',  color: 'text-amber-400',   bg: 'bg-amber-500/10'   },
  freight:    { icon: Truck,       label: 'Freight',    color: 'text-rose-400',    bg: 'bg-rose-500/10'    },
};

const PRIORITY_CFG: Record<PriorityType, { label: string; cls: string }> = {
  rush:   { label: 'Rush',   cls: 'bg-red-500/20 text-red-300 border-red-500/30'          },
  high:   { label: 'High',   cls: 'bg-orange-500/20 text-orange-300 border-orange-500/30' },
  normal: { label: 'Normal', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/25'       },
  low:    { label: 'Low',    cls: 'bg-slate-500/15 text-slate-400 border-slate-500/25'    },
};

const TIMER_OPTIONS = [
  { label: '1 min',  value: 60  },
  { label: '2 min',  value: 120 },
  { label: '3 min',  value: 180 },
  { label: '4 min',  value: 240 },
  { label: '5 min',  value: 300 },
  { label: '10 min', value: 600 },
];

const SIZE_CFG: Record<CargoSize, { label: string; cls: string }> = {
  small:     { label: 'S',  cls: 'text-slate-400'  },
  medium:    { label: 'M',  cls: 'text-blue-400'   },
  large:     { label: 'L',  cls: 'text-amber-400'  },
  oversized: { label: 'XL', cls: 'text-orange-400' },
};

const HANDLING_CFG: Record<SpecialHandling, { label: string; cls: string }> = {
  fragile:      { label: 'Fragile',     cls: 'text-red-400'    },
  refrigerated: { label: 'Refrig.',     cls: 'text-sky-400'    },
  heavy:        { label: 'Heavy',       cls: 'text-orange-400' },
  hazmat:       { label: 'Hazmat',      cls: 'text-yellow-400' },
  liftgate:     { label: 'Liftgate',    cls: 'text-violet-400' },
  signature:    { label: 'Sig. Req',    cls: 'text-amber-400'  },
  white_glove:  { label: 'White Glove', cls: 'text-rose-300'   },
};

// ── Default variant (Pending) ─────────────────────────────────────────────────

export const PENDING_VARIANT: QueueVariant = {
  title:          'Awaiting Acceptance',
  subtitle:       'Assigned to driver — waiting for acceptance',
  iconBg:         'bg-amber-500/15 border-amber-500/20',
  iconColor:      'text-amber-400',
  borderColor:    'border-amber-500/20',
  headerGradient: 'from-amber-500/6',
  badgeCls:       'bg-amber-500/15 text-amber-300 border-amber-500/25',
  showTimer:      true,
  showStatusCol:  false,
  emptyText:      'No awaiting acceptance orders',
  tabKey:         'pending',
};

export const NEW_ORDERS_VARIANT: QueueVariant = {
  title:          'New Orders',
  subtitle:       'Click Assign to dispatch to nearest driver',
  iconBg:         'bg-blue-500/15 border-blue-500/20',
  iconColor:      'text-blue-400',
  borderColor:    'border-blue-500/20',
  headerGradient: 'from-blue-500/6',
  badgeCls:       'bg-blue-500/15 text-blue-300 border-blue-500/25',
  showTimer:      false,
  showStatusCol:  false,
  simpleDriver:   true,
  emptyText:      'No new orders',
  tabKey:         'new',
};

export const ACTIVE_ORDERS_VARIANT: QueueVariant = {
  title:          'In Transit',
  subtitle:       'In progress with assigned driver',
  iconBg:         'bg-emerald-500/15 border-emerald-500/20',
  iconColor:      'text-emerald-400',
  borderColor:    'border-emerald-500/20',
  headerGradient: 'from-emerald-500/6',
  badgeCls:       'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  showTimer:      false,
  showStatusCol:  false,
  simpleDriver:   true,
  emptyText:      'No active orders',
  tabKey:         'active',
};

export const ATTEMPTED_ORDERS_VARIANT: QueueVariant = {
  title:          'Attempted / Failed Orders',
  subtitle:       'Delivery was attempted but not completed',
  iconBg:         'bg-orange-500/15 border-orange-500/20',
  iconColor:      'text-orange-400',
  borderColor:    'border-orange-500/20',
  headerGradient: 'from-orange-500/6',
  badgeCls:       'bg-orange-500/15 text-orange-300 border-orange-500/25',
  showTimer:      false,
  showStatusCol:  false,
  simpleDriver:   true,
  emptyText:      'No attempted orders',
  tabKey:         'attempted',
};

export const SCHEDULED_ORDERS_VARIANT: QueueVariant = {
  title:          'Scheduled Orders',
  subtitle:       'Future deliveries — assign driver, auto-dispatches at scheduled time',
  iconBg:         'bg-violet-500/15 border-violet-500/20',
  iconColor:      'text-violet-400',
  borderColor:    'border-violet-500/20',
  headerGradient: 'from-violet-500/6',
  badgeCls:       'bg-violet-500/15 text-violet-300 border-violet-500/25',
  showTimer:      false,
  showStatusCol:  false,
  simpleDriver:   true,
  emptyText:      'No scheduled orders',
  tabKey:         'scheduled',
};

export const COMPLETED_ORDERS_VARIANT: QueueVariant = {
  title:          'Completed Orders',
  subtitle:       'Successfully delivered',
  iconBg:         'bg-slate-500/15 border-slate-500/20',
  iconColor:      'text-slate-400',
  borderColor:    'border-slate-500/20',
  headerGradient: 'from-slate-500/6',
  badgeCls:       'bg-slate-500/15 text-slate-300 border-slate-500/25',
  showTimer:      false,
  showStatusCol:  false,
  simpleDriver:   true,
  emptyText:      'No completed orders',
  tabKey:         'completed',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── Count-up timer ────────────────────────────────────────────────────────────

function useCountUp(startMs: number | null, stopMs: number | null) {
  const [elapsedMs, setElapsedMs] = useState(() =>
    startMs ? (stopMs ?? Date.now()) - startMs : 0
  );
  useEffect(() => {
    if (!startMs) { setElapsedMs(0); return; }
    const tick = () => setElapsedMs((stopMs ?? Date.now()) - startMs);
    tick();
    if (stopMs) return; // stopped — no interval needed
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startMs, stopMs]);
  return Math.max(0, elapsedMs);
}

function fmtElapsed(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h >= 1) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function timerColor(ms: number) {
  const totalSec = Math.floor(ms / 1000);
  if (totalSec >= 3600) return { text: 'text-red-400', pulse: true };
  if (totalSec >= 600) return { text: 'text-amber-400', pulse: false };
  return { text: 'text-emerald-400', pulse: false };
}

function CountUpCell({ createdAt, assignedAt, acceptedAt }: {
  createdAt?: string;
  assignedAt?: string;
  acceptedAt?: string;
}) {
  const createdMs = createdAt ? new Date(createdAt).getTime() : null;
  const assignedMs = assignedAt ? new Date(assignedAt).getTime() : null;
  const acceptedMs = acceptedAt ? new Date(acceptedAt).getTime() : null;

  // Phase 2: driver assigned but not yet accepted
  const phase2Active = !!assignedMs && !acceptedMs;
  const phase2Ms = useCountUp(phase2Active ? assignedMs : null, acceptedMs);

  // Phase 1: waiting for dispatch (no driver assigned yet)
  const phase1Active = !!createdMs && !assignedMs;
  const phase1Ms = useCountUp(phase1Active ? createdMs : null, assignedMs);

  if (phase2Active) {
    const c = timerColor(phase2Ms);
    return (
      <span className={cn('inline-flex flex-col items-start gap-0.5 font-mono text-sm font-bold', c.text)}>
        <span className="inline-flex items-center gap-1">
          <Clock className={cn('w-3.5 h-3.5 shrink-0', c.pulse && 'animate-pulse')} />
          {fmtElapsed(phase2Ms)}
        </span>
        <span className="text-[11px] font-semibold text-white/35 pl-4.5">Accept</span>
      </span>
    );
  }

  if (phase1Active) {
    const c = timerColor(phase1Ms);
    return (
      <span className={cn('inline-flex flex-col items-start gap-0.5 font-mono text-sm font-bold', c.text)}>
        <span className="inline-flex items-center gap-1">
          <Clock className={cn('w-3.5 h-3.5 shrink-0', c.pulse && 'animate-pulse')} />
          {fmtElapsed(phase1Ms)}
        </span>
        <span className="text-[11px] font-semibold text-white/35 pl-4.5">Waiting</span>
      </span>
    );
  }

  // Driver accepted or no timestamps — show static
  if (acceptedMs && assignedMs) {
    const diff = acceptedMs - assignedMs;
    return (
      <span className={cn('inline-flex items-center gap-1 font-mono text-xs font-bold text-emerald-400')}>
        <CheckCircle className="w-3.5 h-3.5 shrink-0" />
        {fmtElapsed(diff)}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-white/25">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      00:00
    </span>
  );
}

// ── Row action menu ───────────────────────────────────────────────────────────

function RowMenu({ orderId, onAssign }: { orderId: string; onAssign?: (id: string) => void }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  useEffect(() => {
    function onOut(e: MouseEvent) {
      const target = e.target as Node;
      if (btnRef.current && !btnRef.current.contains(target)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', onOut);
    return () => document.removeEventListener('mousedown', onOut);
  }, [open]);

  function handleOpen() {
    if (!btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
    setOpen(v => !v);
  }

  function handleAssign() {
    setOpen(false);
    if (onAssign) { onAssign(orderId); } else { navigate(`/dispatch?assign=${orderId}`); }
  }

  return (
    <>
      <button
        ref={btnRef}
        onClick={handleOpen}
        className="w-6 h-6 rounded-md bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white/70 transition-all">
        <MoreVertical className="w-3 h-3" />
      </button>
      {open && createPortal(
        <div
          style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 99999 }}
          className="w-44 bg-[#0d1117] border border-blue-500/20 rounded-xl shadow-2xl overflow-hidden"
        >
          {[
            { icon: Eye,         label: 'View Details',      danger: false, action: () => setOpen(false) },
            { icon: RefreshCw,   label: 'Retry Auto Assign', danger: false, action: () => setOpen(false) },
            { icon: PauseCircle, label: 'Pause Auto Assign', danger: false, action: () => setOpen(false) },
            { icon: Ban,         label: 'Cancel Delivery',   danger: true,  action: () => setOpen(false) },
          ].map(item => (
            <button key={item.label} onClick={item.action}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-2 text-[11px] font-medium transition-colors text-left hover:bg-white/5',
                item.danger ? 'text-red-400 hover:text-red-300' : 'text-white/60 hover:text-white',
              )}>
              <item.icon className="w-3 h-3 shrink-0" />
              {item.label}
            </button>
          ))}
          <div className="border-t border-white/5 px-3 py-2">
            <button
              onClick={handleAssign}
              className="w-full flex items-center gap-2 text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition-colors">
              <UserCheck className="w-3 h-3 shrink-0" />
              Assign Manually
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ── Confirm dialog ────────────────────────────────────────────────────────────

function ConfirmDialog({
  title, message, confirmLabel = 'Confirm', onConfirm, onCancel, warning = false,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  warning?: boolean;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative z-10 w-full max-w-sm bg-[#0d1117] border border-white/10 rounded-2xl p-6 shadow-[0_24px_60px_rgba(0,0,0,0.02)]">
        <div className="flex items-start gap-3 mb-4">
          <div className={cn(
            'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
            warning ? 'bg-amber-500/15' : 'bg-red-500/15',
          )}>
            <AlertTriangle className={cn('w-4 h-4', warning ? 'text-amber-400' : 'text-red-400')} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">{title}</h3>
            <p className="text-xs text-white/50 leading-relaxed mt-1">{message}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-white/60 hover:text-white hover:bg-white/8 transition-all">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={cn(
              'flex-1 py-2 rounded-xl text-xs font-semibold transition-all',
              warning
                ? 'bg-amber-500/20 border border-amber-500/30 text-amber-300 hover:bg-amber-500/30'
                : 'bg-red-500/20 border border-red-500/30 text-red-300 hover:bg-red-500/30',
            )}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── POD viewer modal ──────────────────────────────────────────────────────────

interface PODRecord {
  recipientSignature: string;
  recipientPrintedName: string;
  deliveryPhotos: string[];
  pickupPhotos: string[];
  deliveredAt?: string;
  driverNotes: string;
  gpsAddress: string;
}

function PODViewerModal({ order, onClose }: { order: PendingOrder; onClose: () => void }) {
  const [pod, setPod] = useState<PODRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [photoIdx, setPhotoIdx] = useState(0);

  useEffect(() => {
    async function fetchPOD() {
      setLoading(true);
      const { data } = await supabase
        .from('proof_of_delivery')
        .select('recipient_signature,recipient_printed_name,delivery_photos,pickup_photos,delivered_at,driver_notes,gps_address')
        .eq('delivery_order_id', order.id)
        .maybeSingle();
      if (data) {
        setPod({
          recipientSignature: data.recipient_signature ?? '',
          recipientPrintedName: data.recipient_printed_name ?? '',
          deliveryPhotos: data.delivery_photos ?? [],
          pickupPhotos: data.pickup_photos ?? [],
          deliveredAt: data.delivered_at,
          driverNotes: data.driver_notes ?? '',
          gpsAddress: data.gps_address ?? '',
        });
      }
      setLoading(false);
    }
    fetchPOD();
  }, [order.id]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const allPhotos = [...(pod?.deliveryPhotos ?? []), ...(pod?.pickupPhotos ?? [])];

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] bg-[#080d14] border border-white/10 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.02)] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06] bg-gradient-to-r from-emerald-500/5 to-transparent shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 flex items-center justify-center">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Proof of Delivery</p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[11px] font-mono text-white/50">{order.orderNumber}</span>
                {order.shipmentNumber && (
                  <span className="text-[11px] font-mono text-blue-400/60">{order.shipmentNumber}</span>
                )}
              </div>
            </div>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw className="w-5 h-5 text-white/20 animate-spin" />
            </div>
          ) : !pod ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <ImageOff className="w-8 h-8 text-white/15" />
              <p className="text-sm text-white/30">No proof of delivery recorded for this order.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-5">

              {/* Order summary */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Order Number',    value: order.orderNumber },
                  { label: 'Tracking Number', value: order.shipmentNumber || '—' },
                  { label: 'Recipient',       value: order.recipientName },
                  { label: 'Delivered At',    value: pod.deliveredAt ? new Date(pod.deliveredAt).toLocaleString() : '—' },
                  { label: 'Delivery Address',value: order.deliveryAddress },
                  { label: 'GPS Location',    value: pod.gpsAddress || '—' },
                ].map(f => (
                  <div key={f.label} className="bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-white/25 mb-0.5">{f.label}</p>
                    <p className="text-xs text-white/80 leading-snug">{f.value}</p>
                  </div>
                ))}
              </div>

              {/* Recipient name captured on delivery */}
              {pod.recipientPrintedName && (
                <div className="bg-emerald-500/5 border border-emerald-500/15 rounded-xl px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400/60 mb-1">Received By (Printed)</p>
                  <p className="text-sm font-semibold text-white/90">{pod.recipientPrintedName}</p>
                </div>
              )}

              {/* Signature */}
              {pod.recipientSignature ? (
                <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <PenLine className="w-3.5 h-3.5 text-white/30" />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">Recipient Signature</p>
                  </div>
                  <div className="bg-white rounded-xl overflow-hidden flex items-center justify-center" style={{ minHeight: 120 }}>
                    <img
                      src={pod.recipientSignature}
                      alt="Recipient signature"
                      className="max-w-full max-h-[160px] object-contain"
                    />
                  </div>
                </div>
              ) : (
                <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-4 flex items-center gap-3">
                  <PenLine className="w-4 h-4 text-white/15" />
                  <p className="text-xs text-white/25">No signature captured</p>
                </div>
              )}

              {/* Delivery photos */}
              {allPhotos.length > 0 ? (
                <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-4">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/30 mb-3">
                    Delivery Photos ({allPhotos.length})
                  </p>
                  <div className="relative">
                    <div className="rounded-xl overflow-hidden bg-black/40 flex items-center justify-center" style={{ minHeight: 200 }}>
                      <img
                        src={allPhotos[photoIdx]}
                        alt={`Delivery photo ${photoIdx + 1}`}
                        className="max-w-full max-h-[280px] object-contain"
                      />
                    </div>
                    {allPhotos.length > 1 && (
                      <div className="flex items-center justify-center gap-2 mt-2">
                        {allPhotos.map((_, i) => (
                          <button
                            key={i}
                            onClick={() => setPhotoIdx(i)}
                            className={cn(
                              'w-2 h-2 rounded-full transition-all',
                              i === photoIdx ? 'bg-white/70 scale-125' : 'bg-white/20 hover:bg-white/40',
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-4 flex items-center gap-3">
                  <ImageOff className="w-4 h-4 text-white/15" />
                  <p className="text-xs text-white/25">No photos captured</p>
                </div>
              )}

              {/* Driver notes */}
              {pod.driverNotes && (
                <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/25 mb-1.5">Driver Notes</p>
                  <p className="text-xs text-white/70 leading-relaxed">{pod.driverNotes}</p>
                </div>
              )}

            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── Cargo cell ────────────────────────────────────────────────────────────────

function CargoCell({ cargo }: { cargo: CargoDetails }) {
  const size = SIZE_CFG[cargo.size];
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <p className="text-[15px] font-semibold text-white/90 leading-snug whitespace-nowrap">
        {cargo.emoji} {cargo.quantity} {cargo.description}
      </p>
      <div className="flex items-center gap-2">
        <span className={cn('text-[13px] font-bold', size.cls)}>{size.label}</span>
        {cargo.weightLbs != null && (
          <span className="text-[13px] text-white/45">{cargo.weightLbs} lb</span>
        )}
        {cargo.dimensions && (
          <span className="text-[13px] text-white/40 font-mono">{cargo.dimensions}</span>
        )}
      </div>
      {cargo.handling && cargo.handling.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {cargo.handling.map(h => (
            <span key={h} className={cn('text-[11px] font-semibold', HANDLING_CFG[h].cls)}>
              {HANDLING_CFG[h].label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Order detail modal ────────────────────────────────────────────────────────

const VEHICLE_CFG: Record<DeliveryType, string> = {
  airport:    'Car / SUV',
  food:       'Car / Van',
  medication: 'Car',
  facility:   'Van / Truck',
  package:    'Car / Van',
  documents:  'Car',
  freight:    'Box Truck / Semi',
};

function DetailRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-5 h-5 rounded-md bg-white/5 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className="w-2.5 h-2.5 text-white/40" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] text-white/30 uppercase tracking-wider font-bold leading-none mb-0.5">{label}</p>
        <p className="text-[12px] text-white/80 leading-snug">{value}</p>
      </div>
    </div>
  );
}

function SectionCard({ title, color, children }: { title: string; color: string; children: React.ReactNode }) {
  return (
    <div className={cn('bg-white/[0.03] border rounded-xl p-4', color)}>
      <p className="text-[10px] font-bold uppercase tracking-widest text-white/30 mb-3">{title}</p>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

function OrderDetailModal({
  order, onClose, onNotesSaved, onOpenInDispatch, onCancelOrder,
}: {
  order: PendingOrder;
  onClose: () => void;
  onNotesSaved: (orderId: string, notes: string) => void;
  onOpenInDispatch?: (orderId: string) => void;
  onCancelOrder?: (orderId: string, reason: string) => void;
}) {
  const navigate  = useNavigate();
  const typeCfg = TYPE_CFG[order.deliveryType];
  const priCfg  = PRIORITY_CFG[order.priority];
  const TypeIcon = typeCfg.icon;
  const sizeCfg = SIZE_CFG[order.cargo.size];
  const currentAttempt = order.attempts.find(a => a.result === 'current');
  const totalMiles = (order.pickupDistanceMiles + order.deliveryDistanceMiles).toFixed(1);

  const [noteText, setNoteText]   = useState(order.driverInstructions ?? '');
  const [saving, setSaving]       = useState(false);
  const [saved, setSaved]         = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [cancelOpen, setCancelOpen]     = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling]     = useState(false);
  const cancelRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setNoteText(order.driverInstructions ?? '');
    setSaved(false);
  }, [order.id, order.driverInstructions]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (cancelOpen) { setCancelOpen(false); setCancelReason(''); }
        else onClose();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, cancelOpen]);

  useEffect(() => {
    if (cancelOpen) setTimeout(() => cancelRef.current?.focus(), 50);
  }, [cancelOpen]);

  async function handleSaveNotes() {
    if (saving) return;
    setSaving(true);
    const { error } = await supabase
      .from('delivery_orders')
      .update({ special_instructions: noteText.trim() || null })
      .eq('id', order.id);
    setSaving(false);
    if (!error) {
      onNotesSaved(order.id, noteText.trim());
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    }
  }

  function handleConfirmCancel() {
    if (cancelling || !cancelReason.trim()) return;
    setCancelling(true);
    // Optimistic update: close modal and move order in UI immediately
    onCancelOrder?.(order.id, cancelReason.trim());
    onClose();
    // Persist to DB in background
    supabase
      .from('delivery_orders')
      .update({
        status: 'cancelled',
        cancellation_reason: cancelReason.trim(),
        cancelled_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .then(({ error }) => {
        if (error) console.error('[handleConfirmCancel] DB error:', error);
      });
  }

  const isDirty = noteText !== (order.driverInstructions ?? '');

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[900px] max-h-[90vh]
        bg-[#080d14] border border-white/10 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.02)]
        flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06] shrink-0
          bg-gradient-to-r from-white/[0.03] to-transparent">
          <div className="flex items-center gap-3">
            <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center', typeCfg.bg)}>
              <TypeIcon className={cn('w-4 h-4', typeCfg.color)} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white font-mono">{order.orderNumber}</span>
                {order.shipmentNumber && (
                  <span className="text-[11px] text-blue-400/70 font-mono">{order.shipmentNumber}</span>
                )}
                <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded border', priCfg.cls)}>
                  {priCfg.label}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={cn('text-[11px] font-semibold', typeCfg.color)}>{typeCfg.label} Delivery</span>
                <span className="text-[10px] text-white/25">•</span>
                <span className="text-[11px] text-white/35">{totalMiles} mi total</span>
                <span className="text-[10px] text-white/25">•</span>
                <span className="text-[11px] text-white/35">{order.estimatedDriveMinutes}m est.</span>
              </div>
            </div>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center
              text-white/30 hover:text-white transition-all shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Two-column body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">

          {/* ── Left: Order details ── */}
          <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4
            border-r border-white/[0.06]">

            {/* Vendor / Pickup */}
            <SectionCard title="Vendor — Pickup" color="border-blue-500/15">
              <DetailRow icon={Building2} label="Vendor" value={order.vendorName} />
              <DetailRow icon={User}     label="Contact" value={order.vendorContact} />
              <DetailRow icon={Phone}    label="Phone" value={order.vendorPhone} />
              <DetailRow icon={MapPin}   label="Pickup Address" value={order.pickupAddress} />
            </SectionCard>

            {/* Recipient / Delivery */}
            <SectionCard title="Recipient — Delivery" color="border-emerald-500/15">
              <DetailRow icon={User}   label="Recipient" value={order.recipientName} />
              <DetailRow icon={Phone}  label="Phone" value={order.recipientPhone} />
              <DetailRow icon={MapPin} label="Delivery Address" value={order.deliveryAddress} />
            </SectionCard>

            {/* Cargo & Vehicle */}
            <SectionCard title="Cargo & Vehicle" color="border-amber-500/15">
              <DetailRow icon={Package} label="Description" value={`${order.cargo.emoji} ${order.cargo.quantity} × ${order.cargo.description}`} />
              <DetailRow icon={Hash}    label="Size" value={`${sizeCfg.label} — ${order.cargo.size}`} />
              {order.cargo.weightLbs != null && (
                <DetailRow icon={Weight} label="Weight" value={`${order.cargo.weightLbs} lbs`} />
              )}
              {order.cargo.dimensions && (
                <DetailRow icon={Ruler} label="Dimensions" value={order.cargo.dimensions} />
              )}
              {order.cargo.handling && order.cargo.handling.length > 0 && (
                <DetailRow icon={ClipboardList} label="Special Handling"
                  value={order.cargo.handling.map(h => HANDLING_CFG[h].label).join(', ')} />
              )}
              <DetailRow icon={Car} label="Recommended Vehicle" value={VEHICLE_CFG[order.deliveryType]} />
            </SectionCard>

            {/* Driver */}
            {currentAttempt && (
              <SectionCard title="Assigned Driver" color="border-violet-500/15">
                <DetailRow icon={User}  label="Driver" value={currentAttempt.driverName} />
                {currentAttempt.rating != null && (
                  <DetailRow icon={Star} label="Rating" value={`${currentAttempt.rating.toFixed(1)} / 5.0`} />
                )}
                {currentAttempt.distanceMiles != null && (
                  <DetailRow icon={MapPin} label="Driver Distance" value={`${currentAttempt.distanceMiles.toFixed(1)} mi away`} />
                )}
                {currentAttempt.etaMinutes != null && (
                  <DetailRow icon={Clock} label="ETA to Pickup" value={`${currentAttempt.etaMinutes} minutes`} />
                )}
              </SectionCard>
            )}
          </div>

          {/* ── Right: Notes panel ── */}
          <div className="w-[300px] shrink-0 flex flex-col bg-white/[0.015]">

            {/* Notes header */}
            <div className="px-4 pt-4 pb-3 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <NotebookPen className="w-3.5 h-3.5 text-white/40" />
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Order Notes
                </span>
              </div>
              <p className="text-[10px] text-white/25 mt-1 leading-snug">
                Visible to driver and dispatcher
              </p>
            </div>

            {/* Textarea */}
            <div className="flex-1 p-4 flex flex-col gap-3 overflow-hidden">
              <textarea
                ref={textareaRef}
                value={noteText}
                onChange={e => { setNoteText(e.target.value); setSaved(false); }}
                placeholder="Leave pickup instructions, access codes, special requests, or anything the driver and dispatcher should know…"
                className="flex-1 w-full bg-white/[0.04] border border-white/[0.08] rounded-xl
                  px-3 py-2.5 text-[12px] text-white/80 placeholder:text-white/20
                  leading-relaxed resize-none outline-none
                  focus:border-blue-500/40 focus:bg-white/[0.06] transition-colors
                  min-h-[160px]"
              />

              {/* Character count + save */}
              <div className="flex items-center justify-between gap-2">
                <span className={cn(
                  'text-[10px] transition-colors',
                  noteText.length > 800 ? 'text-amber-400/70' : 'text-white/20',
                )}>
                  {noteText.length} chars
                </span>

                <button
                  onClick={handleSaveNotes}
                  disabled={saving || (!isDirty && !saved)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                    saved
                      ? 'bg-emerald-500/15 border border-emerald-500/25 text-emerald-400'
                      : isDirty
                        ? 'bg-blue-500/20 border border-blue-500/30 text-blue-300 hover:bg-blue-500/30'
                        : 'bg-white/5 border border-white/10 text-white/25 cursor-not-allowed',
                  )}>
                  {saved
                    ? <><CheckCheck className="w-3 h-3" /> Saved</>
                    : saving
                      ? <><RefreshCw className="w-3 h-3 animate-spin" /> Saving…</>
                      : <><Send className="w-3 h-3" /> Save Note</>
                  }
                </button>
              </div>

              {/* Hint */}
              <p className="text-[10px] text-white/15 leading-snug">
                Notes are saved to this order and will appear each time the order is opened.
              </p>
            </div>
          </div>

        </div>

        {/* Footer: Cancel Order / Open in Live Dispatch */}
        {(onCancelOrder || onOpenInDispatch) && !cancelOpen && (
          <div className="px-5 py-3 border-t border-white/[0.06] shrink-0 flex items-center justify-between gap-3 bg-white/[0.015]">
            <div className="flex items-center gap-2">
              {onCancelOrder && (
                <button
                  onClick={() => setCancelOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20
                    hover:bg-red-500/20 text-red-400 hover:text-red-300 text-[11px] font-semibold transition-all active:scale-95"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Cancel Order
                </button>
              )}
            </div>
            {onOpenInDispatch ? (
              <div className="flex items-center gap-3">
                <p className="text-[11px] text-white/30">View-only — all dispatch actions happen in Live Dispatch</p>
                <button
                  onClick={() => navigate(`/deliveries/${order.id}`)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-dark-700 border border-dark-600 hover:bg-dark-600 text-white/70 hover:text-white text-[11px] font-semibold transition-all active:scale-95"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Open Shipment File
                </button>
                <button
                  onClick={() => onOpenInDispatch(order.id)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-400 text-white text-[11px] font-semibold transition-all active:scale-95 shadow-[0_2px_12px_rgba(59,130,246,0.01)]"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Open in Live Dispatch
                </button>
              </div>
            ) : <div />}
          </div>
        )}

        {/* Inline cancellation reason panel */}
        {cancelOpen && (
          <div className="px-5 py-4 border-t border-red-500/20 shrink-0 flex flex-col gap-3 bg-red-500/[0.04]">
            <div className="flex items-center gap-2">
              <Ban className="w-4 h-4 text-red-400 shrink-0" />
              <p className="text-[13px] font-bold text-red-300 uppercase tracking-wide">Reason for Canceling?</p>
            </div>
            <textarea
              ref={cancelRef}
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              placeholder="Describe why this order is being cancelled…"
              rows={3}
              className="w-full bg-white/[0.04] border border-red-500/25 focus:border-red-500/50 rounded-xl
                px-3 py-2.5 text-[12px] text-white/80 placeholder:text-white/20
                leading-relaxed resize-none outline-none transition-colors"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => { setCancelOpen(false); setCancelReason(''); }}
                className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10
                  text-[11px] font-semibold text-white/50 hover:text-white transition-all"
              >
                Back
              </button>
              <button
                onClick={handleConfirmCancel}
                disabled={!cancelReason.trim() || cancelling}
                className={cn(
                  'flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[11px] font-bold transition-all active:scale-95',
                  cancelReason.trim() && !cancelling
                    ? 'bg-red-500 hover:bg-red-400 text-white shadow-[0_2px_12px_rgba(239,68,68,0.09)]'
                    : 'bg-white/5 border border-white/10 text-white/25 cursor-not-allowed',
                )}
              >
                {cancelling
                  ? <><RefreshCw className="w-3 h-3 animate-spin" /> Cancelling…</>
                  : <><CheckCheck className="w-3 h-3" /> Confirm Cancel</>
                }
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

function OrderRow({
  order, onAssign, onUnassign, onAccept, onReturnToVendor,
  onRowClick, showStatusCol, simpleDriver, renderActions, tabKey, highlighted,
}: {
  order: PendingOrder;
  onAssign?: (id: string) => void;
  onUnassign?: (id: string) => void;
  onAccept?: (id: string) => void;
  onReturnToVendor?: (id: string) => void;
  onRowClick: (order: PendingOrder) => void;
  showStatusCol?: boolean;
  simpleDriver?: boolean;
  renderActions?: (order: PendingOrder) => React.ReactNode;
  tabKey?: string;
  highlighted?: boolean;
}) {
  const navigate = useNavigate();
  const rowRef = useRef<HTMLDivElement>(null);
  const typeCfg = TYPE_CFG[order.deliveryType];
  const priCfg  = PRIORITY_CFG[order.priority];
  const TypeIcon = typeCfg.icon;

  useEffect(() => {
    if (highlighted && rowRef.current) {
      rowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlighted]);

  const [confirm, setConfirm] = useState<null | 'unassign_pending' | 'unassign_active'>(null);
  const [podOpen, setPodOpen] = useState(false);

  const currentAttempt = order.attempts.find(a => a.result === 'current');
  const nextDriver     = order.attempts.find(a => a.result === 'next');
  const prevAttempts   = order.attempts.filter(a => a.result === 'declined' || a.result === 'timeout');

  function doAssign() {
    if (onAssign) onAssign(order.id);
    else navigate(`/dispatch?assign=${order.id}`);
  }

  function renderActionButtons() {
    if (renderActions) return renderActions(order);

    const AssignBtn = ({ label = 'Assign' }: { label?: string }) => (
      <button
        onClick={doAssign}
        className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-[11px] font-bold transition-all active:scale-95 shrink-0 shadow-[0_1px_8px_rgba(59,130,246,0.09)]">
        <UserCheck className="w-3 h-3" />
        {label}
      </button>
    );

    const UnassignBtn = ({ onClick }: { onClick: () => void }) => (
      <button
        onClick={onClick}
        title="Unassign driver"
        className="flex items-center gap-0.5 px-2.5 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/20 text-red-400 text-[11px] font-bold transition-all active:scale-95 shrink-0">
        <Ban className="w-3 h-3" />
      </button>
    );

    const ReassignBtn = () => (
      <button
        onClick={doAssign}
        title="Reassign driver"
        className="flex items-center gap-0.5 px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/20 text-amber-300 text-[11px] font-bold transition-all active:scale-95 shrink-0">
        <RotateCcw className="w-3 h-3" />
      </button>
    );

    const AcceptBtn = () => (
      <button
        onClick={() => onAccept?.(order.id)}
        title="Accept / mark active"
        className="flex items-center gap-0.5 px-2.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-bold transition-all active:scale-95 shrink-0 shadow-[0_1px_8px_rgba(16,185,129,0.09)]">
        <CheckCircle className="w-3 h-3" />
      </button>
    );

    // ── New Orders ──
    if (tabKey === 'new') {
      if (currentAttempt) {
        return (
          <>
            <UnassignBtn onClick={() => onUnassign?.(order.id)} />
            <ReassignBtn />
          </>
        );
      }
      return (
        <AssignBtn />
      );
    }

    // ── Pending Orders ──
    if (tabKey === 'pending') {
      if (currentAttempt) {
        return (
          <>
            <UnassignBtn onClick={() => setConfirm('unassign_pending')} />
            <ReassignBtn />
            <AcceptBtn />
          </>
        );
      }
      return <><AssignBtn /><RowMenu orderId={order.id} onAssign={onAssign} /></>;
    }

    // ── Active Orders ──
    if (tabKey === 'active') {
      return (
        <>
          <UnassignBtn onClick={() => setConfirm('unassign_active')} />
          <ReassignBtn />
        </>
      );
    }

    // ── Attempted Orders ──
    if (tabKey === 'attempted') {
      return (
        <>
          <ReassignBtn />
          <button
            onClick={() => onReturnToVendor?.(order.id)}
            title="Return to vendor"
            className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/20 text-orange-300 text-[11px] font-bold transition-all active:scale-95 shrink-0">
            <Undo2 className="w-3 h-3" />
          </button>
        </>
      );
    }

    // ── Scheduled Orders ──
    if (tabKey === 'scheduled') {
      if (currentAttempt) {
        return (
          <>
            <UnassignBtn onClick={() => onUnassign?.(order.id)} />
            <ReassignBtn />
          </>
        );
      }
      return <AssignBtn />;
    }

    // ── Completed Orders ──
    if (tabKey === 'completed') {
      return (
        <button
          onClick={() => setPodOpen(true)}
          className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-500/15 hover:bg-slate-500/25 border border-slate-500/20 text-slate-300 text-[11px] font-bold transition-all active:scale-95 shrink-0">
          <FileCheck2 className="w-3 h-3" />
          <span>POD</span>
        </button>
      );
    }

    // ── Default (legacy / all tab) ──
    return currentAttempt ? (
      <>
        <UnassignBtn onClick={() => onUnassign?.(order.id)} />
        <AcceptBtn />
      </>
    ) : (
      <>
        <AssignBtn />
        <RowMenu orderId={order.id} onAssign={onAssign} />
      </>
    );
  }

  // 8 columns: Order | Type | Vendor+Pickup | Recipient+Delivery | Cargo | Driver | Timer | Actions
  return (
    <>
      <div ref={rowRef}
        className={cn(
          'grid items-start border-b border-white/[0.04] hover:bg-white/[0.03] transition-colors cursor-pointer',
          highlighted && 'bg-blue-500/[0.07] shadow-[inset_3px_0_0_rgba(96,165,250,0.14)]',
        )}
        style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,0.85fr) minmax(0,1.35fr) minmax(0,1.35fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(0,90px)', columnGap: '18px' }}
        onClick={() => onRowClick(order)}>

        {/* Order # / Shipment # */}
        <div className="px-2 py-2">
          <p className="text-[15px] font-bold text-white font-mono leading-snug">{order.orderNumber}</p>
          <p className="text-[13px] text-blue-400/80 font-mono leading-snug">{order.shipmentNumber}</p>
        </div>

        {/* Type + Priority */}
        <div className="px-2 py-2 flex flex-col gap-1">
          <div className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md w-fit', typeCfg.bg)}>
            <TypeIcon className={cn('w-3 h-3 shrink-0', typeCfg.color)} />
            <span className={cn('text-[11px] font-bold', typeCfg.color)}>{typeCfg.label}</span>
          </div>
          <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded border leading-tight w-fit', priCfg.cls)}>
            {priCfg.label}
          </span>
        </div>

        {/* Vendor + Pickup Address */}
        <div className="px-2 py-2 min-w-0">
          <p className="text-[15px] font-semibold text-white/90 leading-snug truncate">{order.vendorName || 'Unknown'}</p>
          <p className="text-[13px] text-white/50 leading-snug truncate">{order.pickupAddress}</p>
        </div>

        {/* Recipient + Delivery Address */}
        <div className="px-2 py-2 min-w-0">
          <p className="text-[15px] font-semibold text-white/90 leading-snug truncate">{order.recipientName}</p>
          <p className="text-[13px] text-white/50 leading-snug truncate">{order.deliveryAddress}</p>
        </div>

        {/* Cargo */}
        <div className="px-2 py-2">
          <CargoCell cargo={order.cargo} />
        </div>

        {/* Driver / Attempts + inline actions */}
        <div className="px-2 py-2" onClick={e => e.stopPropagation()}>
          {simpleDriver ? (
            currentAttempt ? (
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <p className="text-[15px] font-semibold text-white/90 truncate">{currentAttempt.driverName}</p>
              </div>
            ) : (
              <button
                onClick={(e) => { e.stopPropagation(); onAssign?.(order.id); }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[13px] font-bold
                  bg-blue-500/15 text-blue-300 border-blue-500/30 hover:bg-blue-500/25 hover:border-blue-500/50
                  transition-colors cursor-pointer"
              >
                <UserCheck className="w-3 h-3" /> Assign
              </button>
            )
          ) : currentAttempt ? (
            <>
              <div className="flex items-center gap-1 mb-0.5">
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse shrink-0" />
                <p className="text-[15px] font-semibold text-white/90 truncate">{currentAttempt.driverName}</p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {currentAttempt.rating != null && (
                  <span className="flex items-center gap-0.5 text-[13px] text-amber-400">
                    <Star className="w-3 h-3 fill-amber-400" />{currentAttempt.rating.toFixed(1)}
                  </span>
                )}
                {currentAttempt.etaMinutes != null && (
                  <span className="text-[13px] text-white/45">ETA {currentAttempt.etaMinutes}m</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                {prevAttempts.map((a, i) => (
                  <span key={i} className={cn(
                    'text-[13px]',
                    a.result === 'declined' ? 'text-red-400/65' : 'text-amber-400/65',
                  )}>
                    {a.driverName.split(' ')[0]}{a.result === 'declined' ? ' ✕' : ' ⏳'}
                  </span>
                ))}
                {nextDriver && (
                  <span className="text-[13px] text-slate-400/65">{nextDriver.driverName.split(' ')[0]}</span>
                )}
              </div>
            </>
          ) : (
            <button
              onClick={(e) => { e.stopPropagation(); onAssign?.(order.id); }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[13px] font-bold
                bg-blue-500/15 text-blue-300 border-blue-500/30 hover:bg-blue-500/25 hover:border-blue-500/50
                transition-colors cursor-pointer"
            >
              <UserCheck className="w-3 h-3" /> Assign
            </button>
          )}
          {(() => {
            const actions = renderActionButtons();
            return actions && (
              <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                {actions}
              </div>
            );
          })()}
        </div>

        {/* Timer OR Status */}
        <div className="px-2 py-2">
          {showStatusCol ? (
            order.statusLabel ? (
              <span className={cn('text-[13px] font-semibold capitalize', order.statusColor ?? 'text-white/50')}>
                {order.statusLabel}
              </span>
            ) : (
              <span className="text-[13px] text-white/25">—</span>
            )
          ) : (
            <CountUpCell createdAt={order.createdAt} assignedAt={order.assignedAt} acceptedAt={order.acceptedAt} />
          )}
        </div>

      </div>

      {/* Confirmation dialogs */}
      {confirm === 'unassign_pending' && (
        <ConfirmDialog
          title="Unassign Driver"
          message="Are you sure you want to unassign this driver? The order will be moved back to New Orders."
          confirmLabel="Unassign"
          onConfirm={() => { setConfirm(null); onUnassign?.(order.id); }}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === 'unassign_active' && (
        <ConfirmDialog
          title="Unassign Active Driver"
          message="Driver is on an active delivery. Are you sure you want to unassign this driver?"
          confirmLabel="Unassign"
          onConfirm={() => { setConfirm(null); onUnassign?.(order.id); }}
          onCancel={() => setConfirm(null)}
          warning
        />
      )}

      {/* POD viewer */}
      {podOpen && <PODViewerModal order={order} onClose={() => setPodOpen(false)} />}
    </>
  );
}

// ── Column header ─────────────────────────────────────────────────────────────

function ColHeader({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('px-2 py-2 text-[11px] font-bold text-white/30 uppercase tracking-widest', className)}>
      {children}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function PendingOrdersQueue({ orders, timerSeconds, onTimerChange, onClose, onAssign, onUnassign, onAccept, onReturnToVendor, variant, readOnly, highlightOrderId, onCancelOrder, onRowClick: onRowClickProp }: Props) {
  const navigate = useNavigate();
  const [timerOpen, setTimerOpen] = useState(false);
  const timerRef = useRef<HTMLDivElement>(null);
  const [detailOrder, setDetailOrder] = useState<PendingOrder | null>(null);

  const v = variant ?? PENDING_VARIANT;
  const effectiveRenderActions = readOnly ? () => null : v.renderActions;

  const renderCountRef = useRef(0);
  renderCountRef.current += 1;

  useEffect(() => {
    return () => {};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onOut(e: MouseEvent) {
      if (timerRef.current && !timerRef.current.contains(e.target as Node)) setTimerOpen(false);
    }
    if (timerOpen) document.addEventListener('mousedown', onOut);
    return () => document.removeEventListener('mousedown', onOut);
  }, [timerOpen]);

  const selectedTimer = TIMER_OPTIONS.find(o => o.value === timerSeconds) ?? TIMER_OPTIONS[2];

  // Resolve the header icon from the variant's iconColor
  const HeaderIcon = v.showStatusCol ? Zap : Clock;

  return (
    <div style={{ animation: 'pendingQueueIn 0.28s cubic-bezier(0.16,1,0.3,1) both' }}>
      <style>{`
        @keyframes pendingQueueIn {
          from { opacity: 0; transform: translateY(-8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div className={cn(
        'bg-[#060a10] border rounded-2xl overflow-hidden',
        'shadow-[0_4px_32px_rgba(0,0,0,0.01),0_0_0_1px_rgba(245,158,11,0.01)]',
        v.borderColor,
      )}>

        {/* ── Header ── */}
        <div className={cn(
          'flex items-center gap-3 px-4 py-2.5 border-b border-white/[0.06]',
          'bg-gradient-to-r to-transparent',
          v.headerGradient,
        )}>
          <div className={cn('w-6 h-6 rounded-lg border flex items-center justify-center shrink-0', v.iconBg)}>
            <HeaderIcon className={cn('w-3 h-3', v.iconColor)} />
          </div>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <h2 className="text-xs font-bold text-white">{v.title}</h2>
            <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded-full border', v.badgeCls)}>
              {orders.length}
            </span>
            {v.subtitle && (
              <span className="text-[12px] font-medium text-white/40 hidden sm:inline">{v.subtitle}</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Timer — only for pending variant */}
            {v.showTimer && (
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-white/30 hidden md:inline">Accept timer:</span>
                <div ref={timerRef} className="relative">
                  <button
                    onClick={() => setTimerOpen(v2 => !v2)}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10
                      hover:border-amber-500/30 text-[10px] font-semibold text-white/70 transition-all">
                    {selectedTimer.label}
                    <ChevronDown className={cn('w-3 h-3 text-white/30 transition-transform', timerOpen && 'rotate-180')} />
                  </button>
                  {timerOpen && (
                    <div className="absolute right-0 top-full mt-1 z-50 w-28 bg-[#0d1117] border border-blue-500/20 rounded-xl shadow-2xl overflow-hidden">
                      {TIMER_OPTIONS.map(opt => (
                        <button key={opt.value}
                          onClick={() => { onTimerChange(opt.value); setTimerOpen(false); }}
                          className={cn(
                            'w-full text-left px-3 py-1.5 text-[11px] font-medium transition-colors hover:bg-white/5',
                            opt.value === timerSeconds ? 'text-amber-300 bg-amber-500/10' : 'text-white/60',
                          )}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* View all */}
            <button
              onClick={() => navigate('/dispatch?filter=all')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10
                hover:border-blue-500/30 text-[11px] font-semibold text-white/50 hover:text-white/80 transition-all">
              <Navigation className="w-3 h-3" />
              View All
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/25 hover:text-white transition-all">
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* ── Column headers ── */}
        <div className="grid border-b border-white/[0.04] bg-white/[0.015]"
          style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,0.85fr) minmax(0,1.35fr) minmax(0,1.35fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(0,90px)', columnGap: '18px' }}>
          <ColHeader>Order</ColHeader>
          <ColHeader>Type</ColHeader>
          <ColHeader>Vendor</ColHeader>
          <ColHeader>Recipient</ColHeader>
          <ColHeader>Cargo</ColHeader>
          <ColHeader>{v.simpleDriver ? 'Driver' : 'Driver / Attempts'}</ColHeader>
          <ColHeader>{v.showStatusCol ? 'Status' : 'Timer'}</ColHeader>
        </div>

        {/* ── Rows ── */}
        <div>
          <div>
            {orders.length === 0 ? (
              <div className="py-8 text-center">
                {v.showStatusCol
                  ? <CheckCircle className="w-6 h-6 text-white/10 mx-auto mb-1.5" />
                  : <Clock className="w-6 h-6 text-white/10 mx-auto mb-1.5" />
                }
                <p className="text-xs text-white/25">{v.emptyText ?? 'No orders'}</p>
              </div>
            ) : (
              orders.map(order => (
                <OrderRow
                  key={order.id}
                  order={order}
                  onAssign={readOnly ? undefined : onAssign}
                  onUnassign={readOnly ? undefined : onUnassign}
                  onAccept={readOnly ? undefined : onAccept}
                  onReturnToVendor={readOnly ? undefined : onReturnToVendor}
                  onRowClick={onRowClickProp ?? setDetailOrder}
                  showStatusCol={v.showStatusCol}
                  simpleDriver={v.simpleDriver}
                  renderActions={effectiveRenderActions}
                  tabKey={v.tabKey}
                  highlighted={highlightOrderId === order.id}
                />
              ))
            )}
          </div>
        </div>
      </div>

      {detailOrder && (
        <OrderDetailModal
          order={detailOrder}
          onClose={() => setDetailOrder(null)}
          onOpenInDispatch={readOnly ? (id) => { navigate(`/dispatch?assign=${id}`); setDetailOrder(null); } : undefined}
          onCancelOrder={onCancelOrder}
          onNotesSaved={(id, notes) => {
            setDetailOrder(prev => prev && prev.id === id
              ? { ...prev, driverInstructions: notes || undefined }
              : prev
            );
          }}
        />
      )}
    </div>
  );
}
