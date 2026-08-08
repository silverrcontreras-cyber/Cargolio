import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Navigation, Clock, Truck, MapPin, Package, CircleCheck as CheckCircle2, Camera, PenLine, Loader as Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface ActiveShipment {
  id: string;
  shipment_number: string | null;
  order_number: string;
  status: string;
  customer_name: string | null;
  delivery_address: string | null;
  pickup_address: string | null;
  assigned_driver_name: string | null;
  assigned_driver_id: string | null;
  vehicle_type: string | null;
  estimated_delivery: string | null;
  created_at: string;
}

interface GpsPoint {
  id: string;
  lat: number;
  lng: number;
  address: string | null;
  captured_at: string;
}

interface Pod {
  recipient_signature: string | null;
  delivery_photos: string[] | null;
  recipient_printed_name: string | null;
  delivered_at: string | null;
  gps_address: string | null;
  driver_notes: string | null;
}

interface TimelineEntry {
  id: string;
  event_label: string;
  event_type: string;
  actor_name: string | null;
  created_at: string;
}

const STATUS_BADGE: Record<string, string> = {
  new: 'bg-teal-500/10 text-teal-400', pending: 'bg-amber-500/10 text-amber-400',
  scheduled: 'bg-sky-500/10 text-sky-400', active: 'bg-blue-500/10 text-blue-400',
  in_transit: 'bg-blue-500/10 text-blue-400', out_for_delivery: 'bg-amber-500/10 text-amber-400',
  delivered: 'bg-emerald-500/10 text-emerald-400', completed: 'bg-emerald-500/10 text-emerald-400',
  cancelled: 'bg-red-500/10 text-red-400', failed: 'bg-red-500/10 text-red-400',
};

const STATUS_LABELS: Record<string, string> = {
  new: 'New', pending: 'Awaiting Acceptance', scheduled: 'Scheduled', active: 'In Transit',
  in_transit: 'In Transit', out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled', failed: 'Failed',
};

function fmt(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function VendorLiveTracking() {
  const navigate = useNavigate();
  const { vendor } = useVendorProfile();
  const [shipments, setShipments] = useState<ActiveShipment[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [gps, setGps] = useState<GpsPoint[]>([]);
  const [pod, setPod] = useState<Pod | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadShipments = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('delivery_orders')
      .select('id, shipment_number, order_number, status, customer_name, delivery_address, pickup_address, assigned_driver_name, assigned_driver_id, vehicle_type, estimated_delivery, created_at')
      .eq('vendor_id', vendor.id)
      .in('status', ['active', 'in_transit', 'out_for_delivery', 'delivered', 'completed'])
      .order('created_at', { ascending: false }).limit(50);
    setShipments((data ?? []) as ActiveShipment[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { loadShipments(); }, [loadShipments]);

  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-tracking-rt').on('postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_orders', filter: `vendor_id=eq.${vendor.id}` },
      () => loadShipments()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, loadShipments]);

  const loadDetail = useCallback(async (id: string) => {
    const [g, p, t] = await Promise.all([
      supabase.from('shipment_gps_history').select('id, lat, lng, address, captured_at').eq('shipment_id', id).order('captured_at', { ascending: false }).limit(30),
      supabase.from('proof_of_delivery').select('recipient_signature, delivery_photos, recipient_printed_name, delivered_at, gps_address, driver_notes').eq('delivery_order_id', id).maybeSingle(),
      supabase.from('shipment_activity_log').select('id, event_label, event_type, actor_name, created_at').eq('shipment_id', id).order('created_at', { ascending: true }),
    ]);
    setGps((g.data ?? []) as GpsPoint[]);
    setPod((p.data ?? null) as Pod | null);
    setTimeline((t.data ?? []) as TimelineEntry[]);
  }, []);

  useEffect(() => {
    if (selected) loadDetail(selected);
    else { setGps([]); setPod(null); setTimeline([]); }
  }, [selected, loadDetail]);

  const active = shipments.find(s => s.id === selected);

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Live Tracking</h1>
        <p className="text-white/40 text-sm mt-1">Real-time GPS tracking, driver status, and delivery timeline.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Shipment list */}
        <div className="lg:col-span-1 space-y-2">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-white/30 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading...
            </div>
          ) : shipments.length === 0 ? (
            <div className="bg-white/[0.02] border border-white/10 rounded-xl p-10 text-center">
              <Navigation className="w-8 h-8 text-white/10 mx-auto mb-2" />
              <p className="text-sm text-white/40">No active shipments to track</p>
            </div>
          ) : (
            shipments.map(s => (
              <button key={s.id} onClick={() => setSelected(s.id)}
                className={cn('w-full text-left bg-white/[0.02] border rounded-xl p-3.5 transition-all',
                  selected === s.id ? 'border-teal-400/40 bg-teal-500/5' : 'border-white/10 hover:border-teal-400/20')}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm font-mono font-semibold text-white">{s.shipment_number ?? s.order_number}</span>
                  <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', STATUS_BADGE[s.status] ?? 'bg-white/5 text-white/40')}>
                    {STATUS_LABELS[s.status] ?? s.status}
                  </span>
                </div>
                <p className="text-xs text-white/40 truncate">{s.customer_name ?? s.delivery_address ?? '—'}</p>
                {s.assigned_driver_name && (
                  <p className="text-[11px] text-white/50 mt-1 flex items-center gap-1">
                    <Truck className="w-3 h-3" /> {s.assigned_driver_name}
                  </p>
                )}
              </button>
            ))
          )}
        </div>

        {/* Detail panel */}
        <div className="lg:col-span-2">
          {!active ? (
            <div className="bg-white/[0.02] border border-white/10 rounded-xl p-16 text-center">
              <Navigation className="w-10 h-10 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/40">Select a shipment to view live tracking details</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Header */}
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-base font-bold text-white font-mono">{active.shipment_number ?? active.order_number}</h2>
                    <p className="text-xs text-white/40 mt-0.5">{active.customer_name ?? '—'}</p>
                  </div>
                  <span className={cn('text-xs font-semibold px-2.5 py-1 rounded-full', STATUS_BADGE[active.status] ?? 'bg-white/5 text-white/40')}>
                    {STATUS_LABELS[active.status] ?? active.status}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="bg-white/[0.02] rounded-lg p-3">
                    <p className="text-[10px] font-semibold text-white/40 uppercase mb-1 flex items-center gap-1"><MapPin className="w-3 h-3" /> Pickup</p>
                    <p className="text-xs text-white/80">{active.pickup_address ?? '—'}</p>
                  </div>
                  <div className="bg-white/[0.02] rounded-lg p-3">
                    <p className="text-[10px] font-semibold text-white/40 uppercase mb-1 flex items-center gap-1"><Navigation className="w-3 h-3" /> Delivery</p>
                    <p className="text-xs text-white/80">{active.delivery_address ?? '—'}</p>
                  </div>
                </div>
              </div>

              {/* Driver & ETA */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3.5">
                  <p className="text-[10px] font-semibold text-white/40 uppercase mb-1 flex items-center gap-1"><Truck className="w-3 h-3" /> Driver</p>
                  <p className="text-sm text-white/80">{active.assigned_driver_name ?? 'Unassigned'}</p>
                  {active.vehicle_type && <p className="text-[11px] text-white/40 mt-0.5">{active.vehicle_type}</p>}
                </div>
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3.5">
                  <p className="text-[10px] font-semibold text-white/40 uppercase mb-1 flex items-center gap-1"><Clock className="w-3 h-3" /> ETA</p>
                  <p className="text-sm text-white/80">{active.estimated_delivery ? fmt(active.estimated_delivery) : '—'}</p>
                </div>
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3.5">
                  <p className="text-[10px] font-semibold text-white/40 uppercase mb-1 flex items-center gap-1"><Navigation className="w-3 h-3" /> GPS Pings</p>
                  <p className="text-sm text-white/80">{gps.length} updates</p>
                </div>
              </div>

              {/* GPS History */}
              {gps.length > 0 && (
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-4">
                  <h3 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5" /> GPS History
                  </h3>
                  <div className="space-y-2">
                    {gps.slice(0, 8).map((g, i) => (
                      <div key={g.id} className="flex items-center gap-3 text-xs">
                        <span className={cn('w-2 h-2 rounded-full shrink-0', i === 0 ? 'bg-teal-400' : 'bg-white/20')} />
                        <span className="text-white/70 flex-1 truncate">{g.address ?? `${g.lat.toFixed(4)}, ${g.lng.toFixed(4)}`}</span>
                        <span className="text-white/30">{fmt(g.captured_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Timeline */}
              {timeline.length > 0 && (
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-4">
                  <h3 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3">Delivery Timeline</h3>
                  <div className="relative pl-5">
                    <div className="absolute left-1.5 top-2 bottom-2 w-px bg-white/10" />
                    {timeline.map((a, i) => (
                      <div key={a.id} className="relative pb-4 last:pb-0">
                        <div className={cn('absolute -left-3.5 w-3 h-3 rounded-full border-2',
                          i === timeline.length - 1 ? 'bg-emerald-500 border-emerald-500' : 'bg-white/10 border-white/20')} />
                        <p className="text-sm text-white/80">{a.event_label}</p>
                        <p className="text-[11px] text-white/30">{fmt(a.created_at)}{a.actor_name ? ` • ${a.actor_name}` : ''}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Proof of Delivery */}
              {pod && (
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-4">
                  <h3 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Proof of Delivery
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {pod.recipient_signature && (
                      <div className="bg-white/[0.02] rounded-lg p-3">
                        <p className="text-[10px] font-semibold text-white/40 uppercase mb-2 flex items-center gap-1"><PenLine className="w-3 h-3" /> Signature</p>
                        <img src={pod.recipient_signature} alt="Signature" className="rounded bg-white p-1 max-h-24" />
                      </div>
                    )}
                    <div className="bg-white/[0.02] rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-2">Delivery Details</p>
                      <p className="text-sm text-white/80">{pod.recipient_printed_name ?? '—'}</p>
                      <p className="text-xs text-white/40">{fmt(pod.delivered_at)}</p>
                      {pod.gps_address && <p className="text-xs text-white/40 mt-1">{pod.gps_address}</p>}
                    </div>
                    {pod.delivery_photos && pod.delivery_photos.length > 0 && (
                      <div className="sm:col-span-2 bg-white/[0.02] rounded-lg p-3">
                        <p className="text-[10px] font-semibold text-white/40 uppercase mb-2 flex items-center gap-1"><Camera className="w-3 h-3" /> Photos</p>
                        <div className="flex gap-2 flex-wrap">
                          {pod.delivery_photos.map((url, i) => <img key={i} src={url} alt={`Photo ${i + 1}`} className="w-24 h-24 rounded-lg object-cover" />)}
                        </div>
                      </div>
                    )}
                    {pod.driver_notes && (
                      <div className="sm:col-span-2 bg-white/[0.02] rounded-lg p-3">
                        <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Driver Notes</p>
                        <p className="text-sm text-white/70">{pod.driver_notes}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <button onClick={() => navigate(`/vendor/shipments?id=${active.id}`)}
                className="text-xs text-teal-400 hover:text-teal-300 flex items-center gap-1">
                <Package className="w-3 h-3" /> View full shipment details
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
