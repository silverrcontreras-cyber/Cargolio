import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Truck, DollarSign, CircleCheck as CheckCircle2, TriangleAlert as AlertTriangle, Clock, Send, Navigation2, MessageCircle, X, Navigation, MapPin, Paperclip, Pin, CalendarClock, TrendingUp, TrendingDown, Inbox, Phone, MessageSquare, RefreshCw, Ban, Printer, Package, Weight, Ruler, User, IdCard, Car, Hash, Activity, Building2, UserCheck, ClipboardList, DollarSign as Dollar, Receipt, BadgeDollarSign, Timer, Route, Milestone, CircleCheck as CheckCircle, Circle, Thermometer, ShieldCheck, CircleAlert as AlertCircle, CheckCheck, Smile, Users, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import GoogleLiveMap, { type GpsMapDriver, type GpsMapLocation, type GpsDriverStatus } from '../components/GoogleLiveMap';
import type { Driver, Delivery } from '../data/mockData';
import ScheduledOrderPanel, { type ScheduledOrder } from '../components/ScheduledOrderPanel';
import PendingOrdersQueue, {
  PENDING_VARIANT, NEW_ORDERS_VARIANT, ACTIVE_ORDERS_VARIANT,
  ATTEMPTED_ORDERS_VARIANT, SCHEDULED_ORDERS_VARIANT, COMPLETED_ORDERS_VARIANT,
  type QueueVariant, type PendingOrder,
} from '../components/PendingOrdersQueue';

const CANCELLED_ORDERS_VARIANT: QueueVariant = {
  title:          'Cancelled Orders',
  subtitle:       'Orders that were cancelled',
  iconBg:         'bg-blue-500/15 border-blue-500/20',
  iconColor:      'text-blue-400',
  borderColor:    'border-blue-500/20',
  headerGradient: 'from-blue-500/6',
  badgeCls:       'bg-blue-500/15 text-blue-300 border-blue-500/25',
  showTimer:      false,
  showStatusCol:  false,
  simpleDriver:   true,
  emptyText:      'No cancelled orders',
  tabKey:         'cancelled',
};
import { usePendingOrders, dbRowToPendingOrder } from '../lib/pendingOrders';
import { useRegionalSettings, type RegionalSettings } from '../lib/regionalSettings';

// ── Types ─────────────────────────────────────────────────────────────────────

interface DashboardStats {
  newOrders: number;
  pendingOrders: number;
  activeDeliveries: number;
  attemptedOrders: number;
  scheduledOrders: number;
  completedDeliveries: number;
  cancelledOrders: number;
  totalRevenue: number;
  totalDrivers: number;
  totalCustomers: number;
  openTickets: number;
  unreadNotifications: number;
  pendingDriverApps: number;
}


interface ChatMessage {
  id: string;
  driverId: string;
  sender: 'dispatcher' | 'driver';
  text: string;
  ts: Date;
}

type CardId = 'new' | 'pending' | 'active' | 'attempted' | 'scheduled' | 'completed' | 'cancelled' | 'revenue' | 'alerts' | null;

// ── Helpers ───────────────────────────────────────────────────────────────────

let _regional: RegionalSettings | null = null;
export function setDashboardRegionalSettings(s: RegionalSettings) { _regional = s; }

function fmt$(n: number) {
  if (_regional) {
    try {
      return new Intl.NumberFormat(_regional.locale, {
        style: 'currency', currency: _regional.currency,
        maximumFractionDigits: _regional.currencyDecimals,
      }).format(n);
    } catch { /* fall through */ }
  }
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

function fmtAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const EMPTY_STATS: DashboardStats = {
  newOrders: 0, pendingOrders: 0, activeDeliveries: 0, attemptedOrders: 0,
  scheduledOrders: 0, completedDeliveries: 0, cancelledOrders: 0, totalRevenue: 0,
  totalDrivers: 0, totalCustomers: 0, openTickets: 0, unreadNotifications: 0, pendingDriverApps: 0,
};

const DRIVER_STATUS_STYLE: Record<GpsDriverStatus, { dot: string; badge: string; label: string; light: string; glow: string }> = {
  available:  { dot: 'bg-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20', label: 'Online',     light: 'text-emerald-400', glow: 'shadow-[0_0_12px_rgba(52,211,153,0.01)]'  },
  delivering: { dot: 'bg-blue-400',    badge: 'bg-blue-500/15 text-blue-300 border-blue-500/20',          label: 'Delivering', light: 'text-blue-400',    glow: 'shadow-[0_0_12px_rgba(96,165,250,0.01)]'  },
  picking_up: { dot: 'bg-amber-400',   badge: 'bg-amber-500/15 text-amber-300 border-amber-500/20',       label: 'On Break',   light: 'text-amber-400',   glow: 'shadow-[0_0_12px_rgba(251,191,36,0.01)]'  },
  offline:    { dot: 'bg-red-500',     badge: 'bg-red-500/15 text-red-300 border-red-500/20',             label: 'Offline',    light: 'text-red-400',     glow: 'shadow-[0_0_12px_rgba(239,68,68,0.01)]'   },
};

const SEED_MESSAGES: ChatMessage[] = [];

// ── KPI Card ──────────────────────────────────────────────────────────────────

interface KpiCardProps {
  icon: React.ElementType;
  title: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  trendColor?: string;
  accentColor: string;
  iconBg: string;
  iconColor: string;
  valueColor: string;
  active: boolean;
  onClick: () => void;
}

function KpiCard({ icon: Icon, title, value, trend, trendUp, trendColor, accentColor, iconBg, iconColor, valueColor, active, onClick }: KpiCardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative group flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[#0d1117] border transition-all duration-200',
        'hover:scale-[1.02] hover:-translate-y-0.5 active:scale-[0.98]',
        'shadow-[0_2px_12px_rgba(0,0,0,0.01)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.01)]',
        active ? `${accentColor}` : accentColor,
      )}
    >
      <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all', iconBg, active && 'scale-110')}>
        <Icon className={cn('w-3.5 h-3.5', iconColor)} />
      </div>
      <p className={cn('text-2xl font-black leading-none tabular-nums tracking-tight', valueColor)}>{value}</p>
      <p className="text-[13px] text-dark-500 font-semibold leading-tight text-center">{title}</p>
      {trend && (
        <div className={cn('flex items-center gap-0.5 text-[9px] font-semibold', trendColor ?? (trendUp ? 'text-emerald-400' : 'text-red-400'))}>
          {trendUp ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
          <span>{trend}</span>
        </div>
      )}
    </button>
  );
}

// ── Driver Detail Drawer ───────────────────────────────────────────────────────

const TIMELINE_STEPS = [
  { key: 'created',   label: 'Order Created'   },
  { key: 'assigned',  label: 'Driver Assigned'  },
  { key: 'en_route',  label: 'Driver En Route'  },
  { key: 'at_pickup', label: 'At Pickup'        },
  { key: 'picked_up', label: 'Picked Up'        },
  { key: 'delivering',label: 'Delivering'       },
  { key: 'delivered', label: 'Delivered'        },
];

function getTimelineProgress(delivery: Delivery | null): number {
  if (!delivery) return 0;
  const statusMap: Record<string, number> = {
    pending: 1, pending_acceptance: 1,
    picked_up: 3, in_transit: 4, out_for_delivery: 5,
    delivered: 6,
  };
  return statusMap[delivery.status] ?? 0;
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2 py-1.5 border-b border-white/5 last:border-0">
      <span className="text-[10px] text-dark-500 font-medium shrink-0 uppercase tracking-wide">{label}</span>
      <span className={cn('text-[11px] text-white/80 text-right leading-snug', mono && 'font-mono text-brand-300')}>{value}</span>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[9px] font-bold text-dark-500 uppercase tracking-widest mb-2 mt-3 first:mt-0">{children}</p>
  );
}

interface DriverDrawerProps {
  driver: Driver;
  delivery: Delivery | null;
  onClose: () => void;
}

function DriverDetailDrawer({ driver, delivery, onClose }: DriverDrawerProps) {
  const mapStatus: GpsDriverStatus =
    driver.status === 'online' ? 'available' :
    driver.status === 'busy'   ? 'delivering' :
    driver.status === 'on_break' ? 'picking_up' :
    'offline';
  const s = DRIVER_STATUS_STYLE[mapStatus];
  const timelineProgress = getTimelineProgress(delivery);

  const driverPay = delivery
    ? (delivery.driverPayout?.type === 'percentage'
        ? delivery.amount * (delivery.driverPayout.value / 100)
        : delivery.driverPayout?.value ?? delivery.amount * 0.7)
    : 0;
  const estimatedProfit = delivery ? delivery.amount - driverPay : 0;

  const eta = delivery
    ? new Date(delivery.estimatedDelivery).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    : '—';

  const pickupTime = delivery?.pickupTime
    ? new Date(delivery.pickupTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    : '—';

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-40"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed top-0 right-0 h-full z-50 flex flex-col w-[440px] max-w-[95vw]
        bg-[#0b0f17] border-l border-blue-500/30
        shadow-[-20px_0_60px_rgba(0,0,0,0.02)]
        animate-[slideInRight_0.25s_ease-out]">

        {/* ── Header ── */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-blue-500/20 shrink-0
          bg-gradient-to-r from-blue-500/8 to-transparent">
          {/* Avatar */}
          <div className={cn(
            'w-11 h-11 rounded-xl bg-dark-700 flex items-center justify-center text-sm font-bold text-white shrink-0 relative',
            s.glow
          )}>
            {driver.name.split(' ').map(n => n[0]).join('')}
            <span className={cn('absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0b0f17]', s.dot)} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-white leading-tight">{driver.name}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', s.badge)}>{s.label}</span>
              <span className="text-[10px] text-dark-500 font-mono">#{driver.id.toUpperCase()}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/40 hover:text-white transition-all shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* ── Scrollable Body ── */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-1">

          {/* Driver Information */}
          <SectionLabel>Driver Information</SectionLabel>
          <div className="bg-dark-800/40 rounded-xl px-3 py-1 border border-white/5">
            <InfoRow label="Driver ID"    value={driver.id.toUpperCase()} mono />
            <InfoRow label="Vehicle"      value={driver.vehicleType} />
            <InfoRow label="License Plate" value={driver.vehiclePlate} mono />
            <InfoRow label="Phone"        value={driver.phone} />
            <InfoRow label="Email"        value={driver.email} />
            <InfoRow label="Joined"       value={new Date(driver.joinedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })} />
            <InfoRow label="Rating"       value={`${driver.rating} / 5.0 ★`} />
            <InfoRow label="Total Deliveries" value={driver.totalDeliveries.toLocaleString()} />
            <InfoRow label="Earnings Today"   value={fmt$(driver.earningsToday)} />
          </div>

          {/* Current Delivery */}
          <SectionLabel>Current Delivery</SectionLabel>
          {delivery ? (
            <>
              {/* Tracking Number */}
              <div className="bg-blue-500/8 border border-blue-500/25 rounded-xl px-3 py-2.5 mb-2">
                <p className="text-[9px] text-dark-500 font-semibold uppercase tracking-wider mb-0.5">Tracking Number</p>
                <p className="text-sm font-black text-blue-300 font-mono tracking-wider">{delivery.trackingNumber}</p>
              </div>

              <div className="bg-dark-800/40 rounded-xl px-3 py-1 border border-white/5">
                <InfoRow label="Vendor"         value={delivery.vendorName} />
                <InfoRow label="Pickup Address" value={delivery.pickupAddress} />
                <InfoRow label="Recipient"      value={delivery.customerName} />
                <InfoRow label="Drop-off Address" value={delivery.deliveryAddress} />
                <InfoRow label="Pickup Time"    value={pickupTime} />
                <InfoRow label="Est. Arrival"   value={eta} />
                <InfoRow label="Distance"       value={`${driver.distanceMiles ?? '—'} mi remaining`} />
                <InfoRow label="Current Stop"   value={delivery.pickupAddress.split(',')[0]} />
                <InfoRow label="Delivery Type"  value="Standard" />
                <InfoRow label="Shipment Status" value={delivery.status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())} />
              </div>

              {/* Progress Timeline */}
              <SectionLabel>Progress Timeline</SectionLabel>
              <div className="bg-dark-800/40 rounded-xl px-3 py-3 border border-white/5">
                {TIMELINE_STEPS.map((step, i) => {
                  const done = i < timelineProgress;
                  const active = i === timelineProgress;
                  return (
                    <div key={step.key} className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div className={cn(
                          'w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-all',
                          done    ? 'bg-emerald-500/20 border border-emerald-500/60' :
                          active  ? 'bg-blue-500/20 border-2 border-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.01)]' :
                                    'bg-dark-700 border border-dark-600'
                        )}>
                          {done   ? <CheckCircle className="w-3 h-3 text-emerald-400" /> :
                           active ? <Circle className="w-2 h-2 text-blue-400 fill-blue-400" /> :
                                    <Circle className="w-2 h-2 text-dark-600" />}
                        </div>
                        {i < TIMELINE_STEPS.length - 1 && (
                          <div className={cn('w-px flex-1 my-0.5', done ? 'bg-emerald-500/30 h-4' : 'bg-dark-700 h-4')} />
                        )}
                      </div>
                      <p className={cn(
                        'text-xs pb-1 pt-0.5 leading-snug',
                        done   ? 'text-emerald-400' :
                        active ? 'text-white font-semibold' :
                                 'text-dark-600'
                      )}>{step.label}</p>
                    </div>
                  );
                })}
              </div>

              {/* Mini Route Map */}
              <SectionLabel>Route Map</SectionLabel>
              <div className="bg-dark-800/40 rounded-xl border border-white/5 overflow-hidden" style={{ height: 140 }}>
                <div className="relative w-full h-full bg-[#0a0e16]">
                  {/* Simplified route visualization */}
                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 440 140" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.8" />
                        <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.9" />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity="0.8" />
                      </linearGradient>
                      <filter id="glow">
                        <feGaussianBlur stdDeviation="2" result="coloredBlur"/>
                        <feMerge><feMergeNode in="coloredBlur"/><feMergeNode in="SourceGraphic"/></feMerge>
                      </filter>
                    </defs>
                    {/* Grid lines */}
                    {[30,60,90,110].map(y => (
                      <line key={y} x1="0" y1={y} x2="440" y2={y} stroke="#ffffff08" strokeWidth="1" />
                    ))}
                    {[80,160,240,320,400].map(x => (
                      <line key={x} x1={x} y1="0" x2={x} y2="140" stroke="#ffffff08" strokeWidth="1" />
                    ))}
                    {/* Route path */}
                    <path d="M 60,100 C 120,80 180,60 250,55 C 320,50 370,40 380,35" stroke="url(#routeGrad)" strokeWidth="2.5" fill="none" filter="url(#glow)" strokeDasharray="6 3" />
                    {/* Pickup marker */}
                    <circle cx="60" cy="100" r="6" fill="#10b981" opacity="0.9" />
                    <circle cx="60" cy="100" r="10" fill="#10b98130" />
                    {/* Driver marker */}
                    <circle cx="250" cy="55" r="7" fill="#3b82f6" opacity="0.9" />
                    <circle cx="250" cy="55" r="12" fill="#3b82f620" />
                    {/* Drop-off marker */}
                    <circle cx="380" cy="35" r="6" fill="#6366f1" opacity="0.9" />
                    <circle cx="380" cy="35" r="10" fill="#6366f130" />
                  </svg>
                  {/* Labels */}
                  <div className="absolute bottom-2 left-2 text-[9px] text-emerald-400 font-bold flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-emerald-500" />Pickup
                  </div>
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[9px] text-blue-400 font-bold flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-blue-500" />Driver
                  </div>
                  <div className="absolute bottom-2 right-2 text-[9px] text-violet-400 font-bold flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-violet-500" />Drop-off
                  </div>
                  <div className="absolute top-2 right-2 text-[9px] text-white/40 font-mono">ETA {eta}</div>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-dark-800/40 rounded-xl px-3 py-4 border border-white/5 text-center">
              <Navigation2 className="w-5 h-5 text-dark-600 mx-auto mb-1.5" />
              <p className="text-xs text-dark-500">No active delivery assigned</p>
            </div>
          )}

          {/* Package Information */}
          <SectionLabel>Package Information</SectionLabel>
          <div className="bg-dark-800/40 rounded-xl px-3 py-1 border border-white/5">
            <InfoRow label="Package Count"  value={delivery ? '1 package' : '—'} />
            <InfoRow label="Weight"         value={delivery ? `${delivery.weight} lbs` : '—'} />
            <InfoRow label="Dimensions"     value={delivery ? '12 × 10 × 8 in' : '—'} />
            <InfoRow label="Special Instructions" value={delivery?.driverNotes ?? 'None'} />
          </div>
          {/* Flags */}
          {delivery && (
            <div className="flex gap-2 flex-wrap mt-1">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-400 font-medium">
                <ShieldCheck className="w-3 h-3" /> Signature Required
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/20 text-[10px] text-red-400 font-medium">
                <AlertCircle className="w-3 h-3" /> Fragile
              </div>
              {delivery.weight > 20 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[10px] text-blue-400 font-medium">
                  <Thermometer className="w-3 h-3" /> Temperature Controlled
                </div>
              )}
            </div>
          )}

          {/* Financial Summary */}
          <SectionLabel>Financial Summary</SectionLabel>
          <div className="bg-dark-800/40 rounded-xl px-3 py-1 border border-white/5">
            <InfoRow label="Customer Charge" value={delivery ? fmt$(delivery.amount) : '—'} />
            <InfoRow label="Driver Pay"       value={delivery ? fmt$(driverPay) : '—'} />
            <InfoRow label="Est. Profit"      value={delivery ? fmt$(estimatedProfit) : '—'} />
            <InfoRow label="Tips"             value="$0" />
            <InfoRow label="Reimbursements"   value="$0" />
          </div>

          {/* Footer */}
          <SectionLabel>Record Info</SectionLabel>
          <div className="bg-dark-800/40 rounded-xl px-3 py-1 border border-white/5 mb-2">
            <InfoRow label="Created By"   value="Dispatcher" />
            <InfoRow label="Created Date" value={delivery ? new Date(delivery.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : new Date(driver.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} />
            <InfoRow label="Last Updated" value={fmtAgo(delivery?.createdAt ?? driver.joinedAt)} />
          </div>
        </div>

        {/* ── Quick Actions ── */}
        <div className="shrink-0 border-t border-blue-500/20 px-4 py-3 bg-gradient-to-t from-[#0b0f17] to-transparent">
          <p className="text-[9px] font-bold text-dark-500 uppercase tracking-widest mb-2">Quick Actions</p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: Phone,      label: 'Call Driver',    cls: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20' },
              { icon: MessageSquare, label: 'Message',     cls: 'bg-blue-500/10 border-blue-500/20 text-blue-400 hover:bg-blue-500/20'             },
              { icon: ClipboardList, label: 'View Delivery', cls: 'bg-violet-500/10 border-violet-500/20 text-violet-400 hover:bg-violet-500/20'   },
              { icon: RefreshCw,  label: 'Reassign',       cls: 'bg-amber-500/10 border-amber-500/20 text-amber-400 hover:bg-amber-500/20'         },
              { icon: Ban,        label: 'Cancel',         cls: 'bg-red-500/10 border-red-500/20 text-red-400 hover:bg-red-500/20'                 },
              { icon: Printer,    label: 'Print',          cls: 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'                       },
            ].map(a => (
              <button key={a.label} className={cn(
                'flex flex-col items-center gap-1 py-2 rounded-xl border text-center transition-all',
                a.cls
              )}>
                <a.icon className="w-3.5 h-3.5" />
                <span className="text-[9px] font-semibold leading-tight">{a.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}


// ── Main Dashboard ────────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const pendingCtx = usePendingOrders();
  const { orders: pendingOrders, timerSeconds: pendingTimerSeconds, setTimerSeconds: setPendingTimerSeconds } = pendingCtx;
  const { settings: regionalSettings } = useRegionalSettings();
  const chatEndRef  = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDashboardRegionalSettings(regionalSettings);
  }, [regionalSettings]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const [stats, setStats]           = useState<DashboardStats>(EMPTY_STATS);
  const [loading, setLoading]       = useState(true);
  const [activeCard, setActiveCardState] = useState<CardId>(null);
  const activeCardRef = useRef<CardId>(null);
  function setActiveCard(id: CardId) {
    activeCardRef.current = id;
    setActiveCardState(id);
  }
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [drawerDriverId, setDrawerDriverId]     = useState<string | null>(null);
  const [chatDriverId, setChatDriverId] = useState('');
  const [chatFlash, setChatFlash]       = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(SEED_MESSAGES);
  const [chatInput, setChatInput] = useState('');
  const [driverFilter, setDriverFilter] = useState<string | null>(null);
  const [realDrivers, setRealDrivers] = useState<Array<{ id: string; full_name: string; status: string; vehicle_plate: string; vehicle_types: string[]; active: boolean; email: string; phone: string; created_at: string; current_lat: number | null; current_lng: number | null; current_heading: number | null; current_speed: number | null; gps_accuracy: number | null; last_gps_at: string | null }>>([]);
  const [mapDrivers, setMapDrivers] = useState<GpsMapDriver[]>([]);
  const [mapLocations, setMapLocations] = useState<GpsMapLocation[]>([]);
  const [trackedOrder, setTrackedOrder] = useState<PendingOrder | null>(null);
  const [orderPanel, setOrderPanel] = useState<ScheduledOrder | null>(null);
  const [panelCard, setPanelCard] = useState<CardId>(null);
  const [panelOrders, setPanelOrders] = useState<PendingOrder[]>([]);

  // ── Shipment tracking (real DB lookup by tracking number or id) ────────────
  const trackParam = searchParams.get('track');
  useEffect(() => {
    if (!trackParam) { setTrackedOrder(null); return; }
    const upper = trackParam.toUpperCase();
    supabase.from('delivery_orders')
      .select('id, order_number, shipment_number, status, vendor_company, pickup_contact_name, pickup_contact_phone, pickup_address, scheduled_at, customer_name, customer_phone, recipient_name, recipient_phone, delivery_address, item_description, package_size, weight, priority, special_instructions, assigned_driver_name, created_at')
      .or(`order_number.eq.${upper},id.eq.${trackParam}`)
      .limit(1)
      .single()
      .then(({ data }) => { setTrackedOrder(data ? dbRowToPendingOrder(data as Record<string, unknown>) : null); });
  }, [trackParam]);
  const trackedDelivery: Delivery | null = null;
  const trackedDriver: Driver | null = null;
  // suppress unused warnings — kept for reference by tracking banner below
  void trackedDelivery; void trackedDriver;

  function clearTracking() {
    setSearchParams({});
    setSelectedDriverId(null);
  }

  const isNewWorkspace = !loading
    && stats.newOrders === 0 && stats.pendingOrders === 0
    && stats.activeDeliveries === 0 && stats.completedDeliveries === 0
    && stats.totalDrivers === 0;

  // ── Load stats ─────────────────────────────────────────────────────────────
  async function loadStats() {
    const [
      { count: newOrders },
      { count: pendingOrders },
      { count: activeDeliveries },
      { count: attemptedOrders },
      { count: scheduledOrders },
      { count: completedDeliveries },
      { count: cancelledOrders },
      { data: revenueData },
      { count: totalDrivers },
      { count: totalCustomers },
      { count: openTickets },
      { count: unreadNotifications },
      { count: pendingDriverApps },
    ] = await Promise.all([
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).eq('status', 'new'),
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).in('status', ['attempted', 'failed']),
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).eq('status', 'scheduled'),
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).eq('status', 'completed'),
      supabase.from('delivery_orders').select('*', { count: 'exact', head: true }).eq('status', 'cancelled'),
      supabase.from('delivery_orders').select('revenue').eq('status', 'completed'),
      supabase.from('driver_profiles').select('*', { count: 'exact', head: true }),
      supabase.from('customers').select('*', { count: 'exact', head: true }),
      supabase.from('support_tickets').select('*', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
      supabase.from('notifications').select('*', { count: 'exact', head: true }).eq('is_read', false),
      supabase.from('driver_applications').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    const totalRevenue = (revenueData ?? []).reduce((s, r) => s + (r.revenue ?? 0), 0);
    setStats({
      newOrders: newOrders ?? 0, pendingOrders: pendingOrders ?? 0,
      activeDeliveries: activeDeliveries ?? 0, attemptedOrders: attemptedOrders ?? 0,
      scheduledOrders: scheduledOrders ?? 0,
      completedDeliveries: completedDeliveries ?? 0,
      cancelledOrders: cancelledOrders ?? 0,
      totalRevenue,
      totalDrivers: totalDrivers ?? 0, totalCustomers: totalCustomers ?? 0,
      openTickets: openTickets ?? 0, unreadNotifications: unreadNotifications ?? 0,
      pendingDriverApps: pendingDriverApps ?? 0,
    });
  }

  async function loadDrivers() {
    const { data } = await supabase.from('driver_profiles')
      .select('id, full_name, status, vehicle_plate, vehicle_types, active, email, phone, created_at, current_lat, current_lng, current_heading, current_speed, gps_accuracy, last_gps_at')
      .order('created_at', { ascending: false });
    const rows = (data ?? []) as Array<{ id: string; full_name: string; status: string; vehicle_plate: string; vehicle_types: string[]; active: boolean; email: string; phone: string; created_at: string; current_lat: number | null; current_lng: number | null; current_heading: number | null; current_speed: number | null; gps_accuracy: number | null; last_gps_at: string | null }>;
    setRealDrivers(rows);
    // Build driver markers from rows that have coordinates
    const drivers: GpsMapDriver[] = rows
      .filter(d => d.current_lat != null && d.current_lng != null)
      .map(d => {
        const status: GpsDriverStatus =
          d.status === 'online' || d.status === 'available' ? 'available' :
          d.status === 'delivering' ? 'delivering' :
          d.status === 'on_break' ? 'picking_up' : 'offline';
        const initials = (d.full_name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
        return {
          id: d.id, name: d.full_name, initials, status,
          lat: d.current_lat!, lng: d.current_lng!,
          vehicle: d.vehicle_plate || undefined,
          heading: d.current_heading ?? null,
          speed: d.current_speed ?? null,
          lastGpsAt: d.last_gps_at ?? null,
        };
      });
    setMapDrivers(drivers);
  }

  async function loadMapData() {
    // Fetch active shipments with coordinates for the Live Operations Map
    const { data } = await supabase
      .from('delivery_orders')
      .select('id, order_number, status, pickup_address, delivery_address, pickup_lat, pickup_lng, delivery_lat, delivery_lng, assigned_driver_id')
      .in('status', ['new', 'pending', 'scheduled', 'active', 'in_transit'])
      .order('created_at', { ascending: false })
      .limit(100);
    const rows = (data ?? []) as Array<{ id: string; order_number: string; status: string; pickup_address: string; delivery_address: string; pickup_lat: number | null; pickup_lng: number | null; delivery_lat: number | null; delivery_lng: number | null; assigned_driver_id: string | null }>;
    const locations: GpsMapLocation[] = [];
    for (const r of rows) {
      if (r.pickup_lat != null && r.pickup_lng != null) {
        locations.push({ id: `${r.id}-pickup`, type: 'pickup', lat: r.pickup_lat, lng: r.pickup_lng, label: r.order_number, driverId: r.assigned_driver_id ?? undefined });
      }
      if (r.delivery_lat != null && r.delivery_lng != null) {
        locations.push({ id: `${r.id}-delivery`, type: 'delivery', lat: r.delivery_lat, lng: r.delivery_lng, label: r.order_number, driverId: r.assigned_driver_id ?? undefined });
      }
    }
    setMapLocations(locations);
  }

  useEffect(() => {
    loadStats().finally(() => setLoading(false));
    loadDrivers();
    loadMapData();
    const ch = supabase.channel('dashboard-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_orders' }, () => {
        loadStats();
        loadMapData();
        if (panelCard && panelCard !== 'pending') {
          const statuses = STATUS_MAP[panelCard!];
          if (statuses) {
            supabase
              .from('delivery_orders')
              .select('id, order_number, shipment_number, status, vendor_company, pickup_contact_name, pickup_contact_phone, pickup_address, scheduled_at, customer_name, customer_phone, recipient_name, recipient_phone, delivery_address, item_description, package_size, weight, priority, special_instructions, assigned_driver_name, created_at')
              .in('status', statuses)
              .order('created_at', { ascending: false })
              .limit(50)
              .then(({ data }) => {
                setPanelOrders((data ?? []).map(r => dbRowToPendingOrder(r as Record<string, unknown>)));
              });
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_profiles' }, () => { loadStats(); loadDrivers(); loadMapData(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelCard]);

  const STATUS_MAP: Record<string, string[]> = {
    new: ['new'],
    active: ['active'],
    attempted: ['attempted', 'failed'],
    scheduled: ['scheduled'],
    completed: ['completed'],
    cancelled: ['cancelled'],
  };

  async function handleCardClick(id: CardId) {
    if (id === 'alerts') { navigate('/notifications'); return; }
    if (id === 'revenue') { navigate('/reports?filter=today'); return; }

    if (panelCard === id) {
      setPanelCard(null);
      setActiveCard(null);
      return;
    }

    setPanelCard(id);
    setActiveCard(id);

    // Pending panel uses live context — no fetch needed
    if (id === 'pending') return;

    const statuses = STATUS_MAP[id!];
    if (!statuses) return;

    setPanelOrders([]);
    const { data } = await supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, status, vendor_company, pickup_contact_name, pickup_contact_phone, pickup_address, scheduled_at, customer_name, customer_phone, recipient_name, recipient_phone, delivery_address, item_description, package_size, weight, priority, special_instructions, assigned_driver_name, created_at')
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(50);
    setPanelOrders((data ?? []).map(r => dbRowToPendingOrder(r as Record<string, unknown>)));
  }



  // ── Driver panel (real driver_profiles with live status) ────────────────────
  const drawerDriverRow = realDrivers.find(d => d.id === drawerDriverId) ?? null;
  const drawerDriver: Driver | null = drawerDriverRow ? {
    id: drawerDriverRow.id, name: drawerDriverRow.full_name, email: drawerDriverRow.email,
    phone: drawerDriverRow.phone, status: (drawerDriverRow.status === 'online' ? 'online' : drawerDriverRow.status === 'delivering' ? 'busy' : drawerDriverRow.status === 'on_break' ? 'on_break' : 'offline') as Driver['status'],
    active: drawerDriverRow.active, vehicleType: drawerDriverRow.vehicle_types?.[0] ?? '—',
    vehicleCategory: 'sedan', vehiclePlate: drawerDriverRow.vehicle_plate || '—',
    rating: 0, totalDeliveries: 0, earningsToday: 0, joinedAt: drawerDriverRow.created_at,
  } : null;
  const drawerDelivery: Delivery | null = null;

  const driverStatusCounts = {
    online:     realDrivers.filter(d => d.status === 'online' || d.status === 'available').length,
    delivering: realDrivers.filter(d => d.status === 'delivering').length,
    onBreak:    realDrivers.filter(d => d.status === 'on_break').length,
    offline:    realDrivers.filter(d => d.status === 'offline').length,
  };

  const FILTER_STATUS_MAP: Record<string, string[]> = {
    Online: ['online', 'available'], Delivering: ['delivering'], 'On Break': ['on_break'], Offline: ['offline'],
  };
  const filteredDriverRows = driverFilter
    ? realDrivers.filter(d => FILTER_STATUS_MAP[driverFilter].includes(d.status))
    : realDrivers;

  // ── Chat ───────────────────────────────────────────────────────────────────
  const driverMessages = messages.filter(m => m.driverId === chatDriverId);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [driverMessages.length]);

  function openChatWithDriver(driverId: string) {
    setChatDriverId(driverId);
    setSelectedDriverId(driverId);
    setChatFlash(true);
    setChatExpanded(true);
    setTimeout(() => setChatFlash(false), 600);
    // Focus the input after paint
    requestAnimationFrame(() => chatInputRef.current?.focus());
  }

  function minimizeChat() {
    setChatExpanded(false);
  }

  function sendMessage() {
    const text = chatInput.trim();
    if (!text || !chatDriverId) return;
    setMessages(ms => [...ms, { id: `m-${Date.now()}`, driverId: chatDriverId, sender: 'dispatcher', text, ts: new Date() }]);
    setChatInput('');
  }

  // ── Cards config ───────────────────────────────────────────────────────────
  const alertsCount = stats.openTickets + stats.pendingDriverApps;

  const kpiCards = [
    { id: 'new'       as CardId, icon: Truck,          title: 'New Orders',        value: stats.newOrders,           trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-blue-500/40',    iconBg: 'bg-blue-500/15',     iconColor: 'text-blue-400',    valueColor: 'text-white'        },
    { id: 'pending'   as CardId, icon: Clock,          title: 'Awaiting Acceptance', value: pendingOrders.length,      trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-amber-500/50',   iconBg: 'bg-amber-500/15',    iconColor: 'text-amber-400',   valueColor: 'text-amber-400'   },
    { id: 'active'    as CardId, icon: Truck,          title: 'In Transit',         value: stats.activeDeliveries,    trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-emerald-500/45', iconBg: 'bg-emerald-500/15',  iconColor: 'text-emerald-400', valueColor: 'text-emerald-400' },
    { id: 'scheduled' as CardId, icon: CalendarClock,  title: 'Scheduled Orders',  value: stats.scheduledOrders,     trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-violet-500/45',  iconBg: 'bg-violet-500/15',   iconColor: 'text-violet-400',  valueColor: 'text-violet-400'  },
    { id: 'attempted' as CardId, icon: AlertTriangle,  title: 'Attempted Orders',  value: stats.attemptedOrders,     trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-amber-500/50',   iconBg: 'bg-amber-500/15',    iconColor: 'text-amber-400',   valueColor: 'text-amber-400'   },
    { id: 'completed' as CardId, icon: CheckCircle2,   title: 'Completed Orders',  value: stats.completedDeliveries, trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-slate-600/60',   iconBg: 'bg-slate-500/15',    iconColor: 'text-slate-400',   valueColor: 'text-white'        },
    { id: 'cancelled' as CardId, icon: Ban,            title: 'Cancelled Orders',  value: stats.cancelledOrders,     trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-blue-500/40',    iconBg: 'bg-blue-500/15',     iconColor: 'text-blue-400',    valueColor: 'text-white'        },
    { id: 'revenue'   as CardId, icon: DollarSign,     title: 'Total Revenue',     value: fmt$(stats.totalRevenue),  trend: undefined, trendUp: undefined, trendColor: undefined, accentColor: 'border-emerald-500/45', iconBg: 'bg-emerald-500/15',  iconColor: 'text-emerald-400', valueColor: 'text-emerald-400' },
    { id: 'alerts'    as CardId, icon: AlertTriangle,  title: 'Alerts',            value: alertsCount,               trend: undefined, trendUp: undefined, trendColor: undefined,  accentColor: 'border-red-500/50',     iconBg: 'bg-red-500/15',      iconColor: 'text-red-400',     valueColor: 'text-red-400'     },
  ];

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className={cn(
      'flex flex-col gap-3 pt-8 px-4',
      panelCard ? 'overflow-y-auto h-full' : 'h-full overflow-hidden',
    )}>

      {/* ── 10 KPI Cards ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-9 gap-2 shrink-0">
        {loading
          ? Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="h-[100px] rounded-2xl bg-dark-900 border border-dark-700/60 animate-pulse" />
            ))
          : kpiCards.map(c => (
              <KpiCard key={c.id} {...c} active={activeCard === c.id} onClick={() => handleCardClick(c.id)} />
            ))
        }
      </div>

      {/* ── Main Command Area: Map + Right Panel ─────────────────────────────── */}
      {/* ── Scheduled order detail panel ─────────────────────────────────────── */}
      {orderPanel && (
        <ScheduledOrderPanel
          order={orderPanel}
          onClose={() => setOrderPanel(null)}
        />
      )}

      {/* ── Tracking card ────────────────────────────────────────────────────── */}
      {trackedOrder && (
        <div className="bg-[#0d1117] border border-brand-500/30 rounded-xl px-4 py-3 flex items-center gap-4 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-brand-500/15 border border-brand-500/25 flex items-center justify-center shrink-0">
            <Navigation className="w-4 h-4 text-brand-400" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <span className="text-xs font-bold text-white font-mono">{trackedOrder.orderNumber}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/5 text-white/40">
                {trackedOrder.statusLabel ?? 'Awaiting Acceptance'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
              <span className="text-xs text-white/70 font-medium truncate">{trackedOrder.recipientName || '—'}</span>
              <span className="flex items-center gap-1 text-[10px] text-white/30">
                <MapPin className="w-2.5 h-2.5" />{trackedOrder.deliveryAddress}
              </span>
            </div>
          </div>
          <button onClick={clearTracking}
            className="shrink-0 w-6 h-6 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* ── Inline order panel — same component for every card ──────────────── */}
      {panelCard && (() => {
        const VARIANT_MAP: Record<string, QueueVariant> = {
          new: NEW_ORDERS_VARIANT,
          pending: PENDING_VARIANT,
          active: ACTIVE_ORDERS_VARIANT,
          attempted: ATTEMPTED_ORDERS_VARIANT,
          scheduled: SCHEDULED_ORDERS_VARIANT,
          completed: COMPLETED_ORDERS_VARIANT,
          cancelled: CANCELLED_ORDERS_VARIANT,
        };
        const variant = VARIANT_MAP[panelCard!] ?? PENDING_VARIANT;
        const orders = panelCard === 'pending' ? pendingOrders : panelOrders;
        return (
          <PendingOrdersQueue
            orders={orders}
            timerSeconds={pendingTimerSeconds}
            onTimerChange={setPendingTimerSeconds}
            onClose={() => { setPanelCard(null); setActiveCard(null); }}
            readOnly
            variant={variant}
            onRowClick={(order) => navigate(`/deliveries/${order.id}`)}
          />
        );
      })()}

      {/* ── Main Command Area: Map + Right Panel ─────────────────────────────── */}
      <div className={cn('flex gap-3 flex-1 min-h-0', panelCard ? 'mt-0' : 'mt-8')}>

        {/* Live Dispatch Map — blue accent border */}
        <div className="gps-map-panel flex-1 min-w-0 rounded-2xl overflow-hidden bg-[#0d1117] border border-blue-500/30
          shadow-[0_0_0_1px_rgba(59,130,246,0.02),0_4px_24px_rgba(0,0,0,0.01)]">
          <GoogleLiveMap
            drivers={mapDrivers}
            locations={mapLocations}
            selectedDriverId={selectedDriverId}
            onSelectDriver={setSelectedDriverId}
          />
        </div>

        {/* Right Command Panel */}
        <div className="flex flex-col gap-3 shrink-0 min-h-0" style={{ width: 290 }}>

          {/* Driver Activity — compact header when chat is expanded, full list otherwise */}
          {chatExpanded && chatDriverId ? (() => {
            const d = realDrivers.find(dr => dr.id === chatDriverId);
            const statusKey: GpsDriverStatus =
              d ? ((d.status === 'online' || d.status === 'available') ? 'available' :
                   d.status === 'delivering' ? 'delivering' :
                   d.status === 'on_break' ? 'picking_up' : 'offline') : 'offline';
            const s = DRIVER_STATUS_STYLE[statusKey];
            const initials = d ? (d.full_name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : '?';
            return (
              <div className="bg-[#0a0a0a] border border-white/[0.07] rounded-2xl overflow-hidden flex flex-col shrink-0 shadow-[0_8px_32px_rgba(0,0,0,0.02)]">
                <div className="flex items-center gap-2.5 px-3 py-2.5">
                  <div className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 relative',
                    statusKey === 'offline' ? 'bg-white/8 text-white/40' : 'bg-white/10 text-white/80'
                  )}>
                    {initials}
                    <span className={cn('absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0a0a0a]', s.dot)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{d?.full_name ?? 'Unknown'}</p>
                    <span className={cn('text-[9px] font-bold px-2 py-0.5 rounded-full border inline-block mt-0.5', s.badge)}>{s.label}</span>
                  </div>
                  <button
                    onClick={() => setChatExpanded(false)}
                    title="Show full driver list"
                    className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/60 hover:text-white flex items-center justify-center transition-all shrink-0">
                    <ChevronUp className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })() : (
            <div className="bg-[#0a0a0a] border border-white/[0.07] rounded-2xl overflow-hidden flex flex-col
              shadow-[0_8px_32px_rgba(0,0,0,0.02)]"
            style={{ height: 320 }}>

            <div className="flex items-center justify-between px-4 py-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-blue-500/15 flex items-center justify-center">
                  <Users className="w-3.5 h-3.5 text-blue-400" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">Total Drivers</h2>
                  <p className="text-[10px] text-white/40 font-medium leading-tight mt-0.5">{stats.totalDrivers} drivers in fleet</p>
                </div>
              </div>
              <button onClick={() => navigate('/drivers')}
                className="text-[11px] text-blue-400 hover:text-blue-300 transition-colors font-semibold flex items-center gap-0.5">
                View All <ChevronRight className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2 px-3 pb-3 shrink-0">
              {[
                { label: 'Online',     value: driverStatusCounts.online,     dot: 'bg-emerald-400', ring: 'ring-emerald-500/20' },
                { label: 'Delivering', value: driverStatusCounts.delivering, dot: 'bg-blue-400',    ring: 'ring-blue-500/20'    },
                { label: 'On Break',   value: driverStatusCounts.onBreak,    dot: 'bg-amber-400',   ring: 'ring-amber-500/20'   },
                { label: 'Offline',    value: driverStatusCounts.offline,    dot: 'bg-red-500',     ring: 'ring-red-500/20'     },
              ].map(s => {
                const active = driverFilter === s.label;
                return (
                  <button key={s.label}
                    onClick={() => setDriverFilter(active ? null : s.label)}
                    className={cn(
                      'flex flex-col items-center py-2.5 px-1 rounded-xl ring-1 transition-all',
                      active ? `bg-white/10 ${s.ring}` : 'bg-white/[0.04] ring-white/5 hover:bg-white/[0.07]'
                    )}>
                    <span className="text-lg font-black text-white leading-none mb-1">{s.value}</span>
                    <div className="flex items-center gap-1">
                      <div className={cn('w-1.5 h-1.5 rounded-full shrink-0', s.dot)} />
                      <span className="text-[9px] font-medium text-white/40 leading-none">{s.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="h-px bg-white/[0.06] shrink-0 mx-3" />

            {/* Driver list */}
            <div className="flex-1 overflow-y-auto scrollbar-dark py-1">
              {filteredDriverRows.length === 0 ? (
                <div className="flex items-center justify-center h-full text-xs text-white/30 py-6">
                  No drivers {driverFilter?.toLowerCase()}
                </div>
              ) : filteredDriverRows.map(d => {
                const statusKey: GpsDriverStatus =
                  (d.status === 'online' || d.status === 'available') ? 'available' :
                  d.status === 'delivering' ? 'delivering' :
                  d.status === 'on_break' ? 'picking_up' :
                  'offline';
                const s = DRIVER_STATUS_STYLE[statusKey];
                const isChatActive = chatDriverId === d.id;
                const isSelected   = selectedDriverId === d.id;
                const initials = (d.full_name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                return (
                  <button key={d.id}
                    onClick={() => openChatWithDriver(d.id)}
                    onDoubleClick={e => { e.preventDefault(); setDrawerDriverId(d.id); }}
                    title="Click to chat · Double-click for details"
                    className={cn(
                      'w-full flex items-center gap-3 px-3 py-3 text-left transition-all group border-b border-white/[0.05] last:border-b-0',
                      isChatActive ? 'bg-blue-500/10' :
                      isSelected   ? 'bg-white/[0.04]' :
                                     'hover:bg-white/[0.04]'
                    )}>
                    <div className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 relative',
                      isChatActive ? 'bg-blue-500/30 text-blue-200 ring-2 ring-blue-500/40' :
                      statusKey === 'offline' ? 'bg-white/8 text-white/40' : 'bg-white/10 text-white/80'
                    )}>
                      {initials}
                      <span className={cn('absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0a0a0a]', s.dot)} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={cn(
                        'text-xs font-semibold truncate',
                        isChatActive ? 'text-white' : 'text-white/80 group-hover:text-white'
                      )}>{d.full_name}</p>
                      <p className="text-[10px] text-white/35 truncate">{d.vehicle_plate || '—'}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={cn('text-[9px] font-bold px-2 py-0.5 rounded-full border', s.badge)}>{s.label}</span>
                      <MessageCircle className={cn(
                        'w-3.5 h-3.5 transition-colors',
                        isChatActive ? 'text-blue-400' : 'text-white/15 group-hover:text-white/50'
                      )} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Dispatch Chat */}
          <div ref={chatPanelRef} className={cn(
            'bg-[#0a0a0a] border rounded-2xl overflow-hidden flex flex-col flex-1 min-h-0 transition-all duration-300',
            chatFlash
              ? 'border-blue-400/50 shadow-[0_0_0_2px_rgba(96,165,250,0.04),0_8px_32px_rgba(0,0,0,0.02)]'
              : 'border-white/[0.07] shadow-[0_8px_32px_rgba(0,0,0,0.02)]'
          )}>

            <div className="flex items-center justify-between px-4 py-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-blue-500/15 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-3.5 h-3.5 text-blue-400" />
                </div>
                <h2 className="text-sm font-bold text-white shrink-0">Dispatch Chat</h2>
                {chatDriverId ? (
                  <span className="text-[11px] text-white/40 truncate font-medium">
                    — {realDrivers.find(d => d.id === chatDriverId)?.full_name ?? ''}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[10px] text-white/40 font-medium">Live</span>
                {chatExpanded && chatDriverId ? (
                  <button
                    onClick={minimizeChat}
                    title="Minimize chat"
                    className="ml-1 w-6 h-6 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/60 hover:text-white flex items-center justify-center transition-all">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="h-px bg-white/[0.06] shrink-0 mx-3" />

            <div className="flex-1 overflow-y-auto scrollbar-dark px-3 py-3 space-y-3 min-h-0">
              {!chatDriverId ? (
                <div className="flex flex-col items-center justify-center h-full gap-2 text-center">
                  <div className="w-10 h-10 rounded-2xl bg-white/[0.04] flex items-center justify-center mb-1">
                    <MessageCircle className="w-5 h-5 text-white/15" />
                  </div>
                  <p className="text-xs text-white/30 font-medium">Select a driver above to chat</p>
                </div>
              ) : driverMessages.length === 0 ? (
                <div className="flex items-center justify-center h-full text-white/20 text-xs">No messages yet</div>
              ) : (
                <>
                  <div className="flex justify-center">
                    <span className="text-[10px] text-white/25 bg-white/[0.04] px-3 py-1 rounded-full">Today</span>
                  </div>
                  {driverMessages.map(msg => {
                    const isDispatch = msg.sender === 'dispatcher';
                    const initials = isDispatch
                      ? 'D'
                      : (realDrivers.find(d => d.id === msg.driverId)?.full_name ?? '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                    return (
                      <div key={msg.id}
                        className={cn('flex gap-2 items-end', isDispatch ? 'flex-row-reverse' : '')}>
                        <div className={cn(
                          'w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 mb-0.5',
                          isDispatch ? 'bg-blue-500/25 text-blue-300' : 'bg-white/10 text-white/60'
                        )}>
                          {initials}
                        </div>
                        <div className={cn(
                          'max-w-[78%] px-3 py-2 rounded-2xl text-xs',
                          isDispatch
                            ? 'bg-blue-600 text-white rounded-br-sm shadow-[0_2px_8px_rgba(37,99,235,0.01)]'
                            : 'bg-white/[0.08] text-white/85 rounded-bl-sm'
                        )}>
                          <p className="leading-snug">{msg.text}</p>
                          <div className={cn('flex items-center gap-1 mt-1', isDispatch ? 'justify-end' : '')}>
                            <span className={cn('text-[9px]', isDispatch ? 'text-white/50' : 'text-white/30')}>
                              {msg.ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {isDispatch && <CheckCheck className="w-2.5 h-2.5 text-white/50" />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="h-px bg-white/[0.06] shrink-0 mx-3" />
            <div className="px-3 py-2.5 flex items-center gap-2 shrink-0">
              <button className="text-white/25 hover:text-white/60 transition-colors shrink-0" disabled={!chatDriverId}>
                <Paperclip className="w-4 h-4" />
              </button>
              <input
                ref={chatInputRef}
                type="text"
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
                placeholder={chatDriverId ? 'Type a message...' : 'Select a driver to chat...'}
                disabled={!chatDriverId}
                className="flex-1 bg-transparent text-xs text-white/85 placeholder-white/25 outline-none disabled:opacity-40 disabled:cursor-not-allowed"
              />
              <button className="text-white/25 hover:text-white/60 transition-colors shrink-0" disabled={!chatDriverId}>
                <Smile className="w-4 h-4" />
              </button>
              <button
                onClick={sendMessage}
                disabled={!chatInput.trim() || !chatDriverId}
                className="w-8 h-8 rounded-full bg-blue-500 hover:bg-blue-400 disabled:bg-white/8 disabled:text-white/20 text-white flex items-center justify-center transition-all shadow-[0_2px_8px_rgba(37,99,235,0.01)] disabled:shadow-none shrink-0">
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Empty workspace notice */}
      {!loading && isNewWorkspace && (
        <div className="text-center py-1 shrink-0">
          <p className="text-xs text-white/20 flex items-center justify-center gap-2">
            <Inbox className="w-3.5 h-3.5" /> Your workspace is empty and ready — no sample data loaded.
          </p>
        </div>
      )}

      {/* ── Driver Detail Drawer ─────────────────────────────────────────────── */}
      {drawerDriver && (
        <DriverDetailDrawer
          driver={drawerDriver}
          delivery={drawerDelivery}
          onClose={() => setDrawerDriverId(null)}
        />
      )}

      {/* Suppress unused import warning */}
      <div className="hidden"><Pin className="w-0 h-0" /><User className="w-0 h-0" /><IdCard className="w-0 h-0" /><Car className="w-0 h-0" /><Hash className="w-0 h-0" /><Activity className="w-0 h-0" /><Building2 className="w-0 h-0" /><UserCheck className="w-0 h-0" /><Dollar className="w-0 h-0" /><Receipt className="w-0 h-0" /><BadgeDollarSign className="w-0 h-0" /><Timer className="w-0 h-0" /><Route className="w-0 h-0" /><Milestone className="w-0 h-0" /><Weight className="w-0 h-0" /><Ruler className="w-0 h-0" /><Package className="w-0 h-0" /></div>
    </div>
  );
}
