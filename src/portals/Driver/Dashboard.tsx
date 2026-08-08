import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { Package, CircleCheck as CheckCircle2, Clock, MapPin, TrendingUp, Truck, ChevronRight, CircleAlert as AlertCircle, Loader as Loader2, Camera, PenLine, CalendarClock, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import PODCapture from '../../components/PODCapture';

// ── Types ─────────────────────────────────────────────────────────────────────

interface DriverOrder {
  id: string;
  order_number: string;
  shipment_number: string;
  status: string;
  customer_name: string;
  recipient_name: string;
  pickup_address: string;
  delivery_address: string;
  revenue: number;
  created_at: string;
  picked_up_at: string | null;
  completed_at: string | null;
  is_scheduled?: boolean;
  scheduled_at?: string | null;
  assigned_driver_name?: string | null;
}

interface PODRecord {
  id: string;
  delivery_order_id: string;
  pickup_photos: string[];
  delivery_photos: string[];
  recipient_signature?: string;
}

type PODModal = { orderId: string; orderNumber: string; captureType: 'pickup' | 'delivery'; existingPodId?: string } | null;

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_MAP: Record<string, { label: string; icon: React.ElementType; cls: string }> = {
  pending:            { label: 'Awaiting Acceptance',     icon: Clock,         cls: 'bg-amber-500/10 text-amber-400'   },
  pending_acceptance: { label: 'Awaiting',    icon: Clock,         cls: 'bg-brand-500/10 text-brand-400'   },
  picked_up:          { label: 'Picked Up',   icon: Package,       cls: 'bg-sky-500/10 text-sky-400'       },
  in_transit:         { label: 'In Transit',  icon: Truck,         cls: 'bg-brand-500/10 text-brand-400'   },
  out_for_delivery:   { label: 'Out for Del.',icon: Truck,         cls: 'bg-indigo-500/10 text-indigo-400' },
  delivered:          { label: 'Delivered',   icon: CheckCircle2,  cls: 'bg-emerald-500/10 text-emerald-400'},
  completed:          { label: 'Completed',   icon: CheckCircle2,  cls: 'bg-emerald-500/10 text-emerald-400'},
};

function getStatus(s: string) {
  return STATUS_MAP[s] ?? STATUS_MAP.pending;
}

// ── Sample deliveries (fallback when no DB data) ──────────────────────────────

const SAMPLE_ORDERS: DriverOrder[] = [
  {
    id: 'demo-1',
    order_number: 'CGO-782350',
    shipment_number: 'CGO-2026-00000001',
    status: 'in_transit',
    customer_name: 'Kevin Murphy',
    recipient_name: 'Kevin Murphy',
    pickup_address: '12312 Venice Blvd, Los Angeles, CA',
    delivery_address: '4716 Lincoln Blvd, Marina Del Rey, CA',
    revenue: 29.99,
    created_at: new Date().toISOString(),
    picked_up_at: null,
    completed_at: null,
  },
  {
    id: 'demo-2',
    order_number: 'CGO-782351',
    shipment_number: 'CGO-2026-00000002',
    status: 'pending_acceptance',
    customer_name: 'Delta Passenger',
    recipient_name: 'Delta Passenger',
    pickup_address: 'Delta Airlines – Long Beach Airport (LGB)',
    delivery_address: '2847 Elm Ave, Long Beach, CA',
    revenue: 50.00,
    created_at: new Date().toISOString(),
    picked_up_at: null,
    completed_at: null,
  },
  {
    id: 'demo-3',
    order_number: 'CGO-782349',
    shipment_number: 'CGO-2026-00000003',
    status: 'delivered',
    customer_name: 'Laura Garcia',
    recipient_name: 'Laura Garcia',
    pickup_address: '6333 W 3rd St, Los Angeles, CA',
    delivery_address: '7550 Melrose Ave, Los Angeles, CA',
    revenue: 45.75,
    created_at: new Date(Date.now() - 3600000).toISOString(),
    picked_up_at: new Date(Date.now() - 2700000).toISOString(),
    completed_at: new Date(Date.now() - 1800000).toISOString(),
  },
];

// ── Main ──────────────────────────────────────────────────────────────────────

export default function DriverDashboard() {
  const { user, profile } = useAuth();
  const firstName    = profile?.first_name || 'Driver';
  const fullName     = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
  const tenantColor  = profile?.tenant?.primary_color ?? '#3b82f6';

  const [orders,  setOrders]  = useState<DriverOrder[]>([]);
  const [pods,    setPods]    = useState<PODRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [podModal, setPodModal] = useState<PODModal>(null);

  // ── Fetch driver's orders ──────────────────────────────────────────────────

  async function fetchOrders() {
    if (!user) { setOrders(SAMPLE_ORDERS); setLoading(false); return; }
    setLoading(true);

    // Fetch orders assigned to this driver by name or by user id
    const { data, error } = await supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, status, customer_name, recipient_name, pickup_address, delivery_address, revenue, created_at, picked_up_at, completed_at, scheduled_at, assigned_driver_name')
      .or(`assigned_driver_id.eq.${user.id},assigned_driver_name.eq.${fullName}`)
      .not('status', 'in', '(cancelled,failed)')
      .order('created_at', { ascending: false })
      .limit(20);

    if (error || !data || data.length === 0) {
      setOrders(SAMPLE_ORDERS);
    } else {
      setOrders(data as DriverOrder[]);
    }

    // Fetch existing POD records for these order IDs
    const orderIds = (data ?? SAMPLE_ORDERS).map(o => o.id);
    if (orderIds.length > 0) {
      const { data: podData } = await supabase
        .from('proof_of_delivery')
        .select('id, delivery_order_id, pickup_photos, delivery_photos')
        .in('delivery_order_id', orderIds);
      if (podData) setPods(podData as PODRecord[]);
    }

    setLoading(false);
  }

  useEffect(() => { fetchOrders(); }, [user?.id, fullName]);

  // ── Stats ─────────────────────────────────────────────────────────────────

  const todayOrders = orders.filter(o => {
    const d = new Date(o.created_at);
    const t = new Date();
    return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
  });
  const scheduledOrders = orders.filter(o => o.scheduled_at && !['delivered', 'completed', 'cancelled', 'failed'].includes(o.status));
  const activeOrders = orders.filter(o => !o.scheduled_at && !['delivered', 'completed', 'cancelled', 'failed'].includes(o.status));

  const completed  = orders.filter(o => ['delivered', 'completed'].includes(o.status));
  const active     = orders.filter(o => ['pending_acceptance', 'picked_up', 'in_transit', 'out_for_delivery'].includes(o.status));
  const todayEarnings = completed.reduce((s, o) => s + (o.revenue ?? 0), 0);

  const stats = [
    { label: 'Today',     value: String(todayOrders.length),          icon: Package,      color: tenantColor  },
    { label: 'Completed', value: String(completed.length),            icon: CheckCircle2, color: '#10b981'    },
    { label: 'Active',    value: String(active.length),               icon: Truck,        color: '#f59e0b'    },
    { label: 'Earnings',  value: `$${todayEarnings.toFixed(2)}`,      icon: TrendingUp,   color: '#8b5cf6'    },
  ];

  // ── Order actions ─────────────────────────────────────────────────────────

  function getPOD(orderId: string) {
    return pods.find(p => p.delivery_order_id === orderId) ?? null;
  }

  function handleStartDelivery(order: DriverOrder) {
    const existingPod = getPOD(order.id);
    setPodModal({
      orderId: order.id,
      orderNumber: order.order_number,
      captureType: 'pickup',
      existingPodId: existingPod?.id,
    });
  }

  function handleMarkDelivered(order: DriverOrder) {
    const existingPod = getPOD(order.id);
    setPodModal({
      orderId: order.id,
      orderNumber: order.order_number,
      captureType: 'delivery',
      existingPodId: existingPod?.id,
    });
  }

  async function handlePODComplete() {
    setPodModal(null);
    await fetchOrders();
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-5 py-4">
      <div>
        <h1 className="text-xl font-bold text-white">Good morning, {firstName}!</h1>
        <p className="text-white/40 text-sm mt-0.5">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        {stats.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white/4 border border-white/8 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-white/40">{label}</p>
              <Icon className="w-4 h-4" style={{ color }} />
            </div>
            <p className="text-2xl font-bold text-white">{value}</p>
          </div>
        ))}
      </div>

      {/* Scheduled Deliveries */}
      {scheduledOrders.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-sky-400/80 uppercase tracking-wider mb-3 flex items-center gap-2">
            <CalendarClock className="w-4 h-4" />
            Scheduled Deliveries
          </h2>
          <p className="text-xs text-white/40 mb-3">Future deliveries — review details now, dispatch button unlocks at the scheduled time.</p>
          <div className="space-y-2">
            {scheduledOrders.map(order => (
              <div key={order.id} className="bg-sky-500/5 border border-sky-500/20 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-semibold text-white font-mono">{order.order_number}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium flex items-center gap-1 bg-sky-500/15 text-sky-300 border border-sky-500/25">
                        <CalendarClock className="w-3 h-3" /> Scheduled
                      </span>
                    </div>
                    <p className="text-xs text-white/60 font-medium mb-1">
                      {order.recipient_name || order.customer_name}
                    </p>
                    <div className="flex items-center gap-1.5 text-white/40 text-xs">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.delivery_address.split(',')[0]}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-white">${Number(order.revenue).toFixed(2)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-1 mb-3 px-0.5">
                  <div className="flex items-start gap-2 text-[11px] text-white/40">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1 shrink-0" />
                    <span className="truncate">{order.pickup_address.split(',')[0]}</span>
                  </div>
                  <div className="flex items-start gap-2 text-[11px] text-white/40 ml-0.5">
                    <ChevronRight className="w-3 h-3 text-white/20 shrink-0" />
                  </div>
                  <div className="flex items-start gap-2 text-[11px] text-white/40">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1 shrink-0" />
                    <span className="truncate">{order.delivery_address.split(',')[0]}</span>
                  </div>
                </div>
                {order.scheduled_at && (
                  <div className="flex items-center gap-2 mb-3 text-xs text-sky-300/80">
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span className="font-medium">
                      {new Date(order.scheduled_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                      {` at ${new Date(order.scheduled_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium bg-white/5 text-white/30 border border-white/8">
                    <Lock className="w-3.5 h-3.5" />
                    Dispatch unlocks at scheduled time
                  </div>
                  <button className="px-4 py-2 rounded-xl text-xs font-medium text-white/40 hover:text-white bg-white/5 hover:bg-white/10 transition-colors">
                    Navigate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Deliveries */}
      <div>
        <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider mb-3">
          My Deliveries
        </h2>

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-5 h-5 text-white/30 animate-spin" />
          </div>
        ) : (
          <div className="space-y-2">
            {activeOrders.map(order => {
              const s       = getStatus(order.status);
              const Icon    = s.icon;
              const pod     = getPOD(order.id);
              const isDone  = ['delivered', 'completed'].includes(order.status);
              const isActive = ['in_transit', 'out_for_delivery', 'picked_up'].includes(order.status);
              const isPending = ['pending', 'pending_acceptance'].includes(order.status);
              const hasPickupPOD  = (pod?.pickup_photos?.length ?? 0) > 0;
              const hasDeliverPOD = (pod?.delivery_photos?.length ?? 0) > 0;

              return (
                <div key={order.id} className="bg-white/4 border border-white/8 rounded-2xl p-4">
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-semibold text-white font-mono">{order.order_number}</span>
                        <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-medium flex items-center gap-1', s.cls)}>
                          <Icon className="w-3 h-3" /> {s.label}
                        </span>
                      </div>
                      <p className="text-xs text-white/60 font-medium mb-1">
                        {order.recipient_name || order.customer_name}
                      </p>
                      <div className="flex items-center gap-1.5 text-white/40 text-xs">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{order.delivery_address.split(',')[0]}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-white">${Number(order.revenue).toFixed(2)}</p>
                    </div>
                  </div>

                  {/* Route preview */}
                  <div className="grid grid-cols-1 gap-1 mb-3 px-0.5">
                    <div className="flex items-start gap-2 text-[11px] text-white/40">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1 shrink-0" />
                      <span className="truncate">{order.pickup_address.split(',')[0]}</span>
                    </div>
                    <div className="flex items-start gap-2 text-[11px] text-white/40 ml-0.5">
                      <ChevronRight className="w-3 h-3 text-white/20 shrink-0" />
                    </div>
                    <div className="flex items-start gap-2 text-[11px] text-white/40">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1 shrink-0" />
                      <span className="truncate">{order.delivery_address.split(',')[0]}</span>
                    </div>
                  </div>

                  {/* POD status chips */}
                  {(hasPickupPOD || hasDeliverPOD || isDone) && (
                    <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                      {hasPickupPOD && (
                        <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">
                          <Camera className="w-2.5 h-2.5" /> Pickup Photo
                        </span>
                      )}
                      {hasDeliverPOD && (
                        <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                          <Camera className="w-2.5 h-2.5" /> Delivery Photo
                        </span>
                      )}
                      {isDone && pod?.recipient_signature && (
                        <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 border border-violet-500/20 font-medium">
                          <PenLine className="w-2.5 h-2.5" /> Signature
                        </span>
                      )}
                    </div>
                  )}

                  {/* Action buttons */}
                  {!isDone && (
                    <div className="flex gap-2 mt-1">
                      {isPending && (
                        <button
                          onClick={() => handleStartDelivery(order)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors"
                          style={{ background: tenantColor + '20', border: `1px solid ${tenantColor}40`, color: tenantColor }}
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Start Delivery
                        </button>
                      )}
                      {isActive && (
                        <button
                          onClick={() => handleMarkDelivered(order)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25 transition-colors"
                        >
                          <PenLine className="w-3.5 h-3.5" />
                          Complete Delivery
                        </button>
                      )}
                      <button className="px-4 py-2 rounded-xl text-xs font-medium text-white/40 hover:text-white bg-white/5 hover:bg-white/10 transition-colors">
                        Navigate
                      </button>
                    </div>
                  )}

                  {isDone && (
                    <div className="flex items-center gap-2 mt-1 px-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="text-xs text-emerald-400 font-medium">Delivery Completed</span>
                      {!pod && (
                        <span className="ml-auto flex items-center gap-1 text-[10px] text-amber-400">
                          <AlertCircle className="w-3 h-3" /> No POD
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* POD Capture Modal */}
      {podModal && (
        <PODCapture
          orderId={podModal.orderId}
          orderNumber={podModal.orderNumber}
          captureType={podModal.captureType}
          existingPodId={podModal.existingPodId}
          onComplete={handlePODComplete}
          onClose={() => setPodModal(null)}
        />
      )}
    </div>
  );
}
