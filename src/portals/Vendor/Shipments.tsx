import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Package, Truck, MapPin, Clock, Navigation, Camera, PenLine,
  Barcode, ChevronDown, ChevronRight, Search, CircleCheck as CheckCircle2,
  Copy, Circle as XCircle,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';
import { useRegionalSettings, type RegionalSettings } from '../../lib/regionalSettings';

interface Shipment {
  id: string;
  order_number: string;
  shipment_number: string | null;
  tracking_number: string | null;
  status: string;
  customer_name: string | null;
  customer_phone: string | null;
  pickup_address: string | null;
  delivery_address: string | null;
  assigned_driver_name: string | null;
  assigned_driver_id: string | null;
  vehicle_type: string | null;
  revenue: number | null;
  weight: string | null;
  item_description: string | null;
  package_size: string | null;
  package_count: number | null;
  special_instructions: string | null;
  priority: string | null;
  estimated_delivery: string | null;
  created_at: string;
  scheduled_at: string | null;
  picked_up_at: string | null;
  completed_at: string | null;
  cancellation_reason: string | null;
}

interface ActivityEntry {
  id: string;
  event_label: string;
  event_type: string;
  actor_name: string | null;
  created_at: string;
}

interface PackageItem {
  id: string;
  sequence: number;
  description: string | null;
  weight: string | null;
  barcode_value: string | null;
  qr_value: string | null;
  status: string | null;
}

interface BarcodeScan {
  id: string;
  barcode_value: string;
  scan_type: string | null;
  scan_result: string | null;
  scanned_by: string | null;
  location_label: string | null;
  scanned_at: string;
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

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'transit', label: 'In Transit' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'draft', label: 'Drafts' },
];

const STATUS_BADGE: Record<string, string> = {
  new: 'bg-brand-500/10 text-brand-400', pending: 'bg-amber-500/10 text-amber-400',
  scheduled: 'bg-sky-500/10 text-sky-400', active: 'bg-blue-500/10 text-blue-400',
  in_transit: 'bg-blue-500/10 text-blue-400', out_for_delivery: 'bg-amber-500/10 text-amber-400',
  delivered: 'bg-emerald-500/10 text-emerald-400', completed: 'bg-emerald-500/10 text-emerald-400',
  cancelled: 'bg-red-500/10 text-red-400', failed: 'bg-red-500/10 text-red-400', attempted: 'bg-orange-500/10 text-orange-400',
};

const STATUS_LABELS: Record<string, string> = {
  new: 'New', pending: 'Pending', scheduled: 'Scheduled', active: 'Active', in_transit: 'In Transit',
  out_for_delivery: 'Out for Delivery', delivered: 'Delivered', completed: 'Completed',
  cancelled: 'Cancelled', failed: 'Failed', attempted: 'Attempted',
};

let _regional: RegionalSettings | null = null;

function formatDate(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  if (_regional) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = String(d.getFullYear());
    const f = _regional.dateFormat;
    let datePart: string;
    if (f === 'YYYY-MM-DD') datePart = `${yyyy}-${mm}-${dd}`;
    else if (f === 'DD/MM/YYYY') datePart = `${dd}/${mm}/${yyyy}`;
    else datePart = `${mm}/${dd}/${yyyy}`;
    const timePart = _regional.timeFormat === '24h'
      ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
      : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    return `${datePart} ${timePart}`;
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function VendorShipments() {
  const { vendor } = useVendorProfile();
  const { settings: regionalSettings } = useRegionalSettings();
  useEffect(() => { _regional = regionalSettings; }, [regionalSettings]);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(searchParams.get('id'));
  const [detail, setDetail] = useState<{
    activity: ActivityEntry[]; packages: PackageItem[]; barcodes: BarcodeScan[]; gps: GpsPoint[]; pod: Pod | null;
  } | null>(null);

  const loadShipments = useCallback(async () => {
    if (!vendor?.id) return;
    let q = supabase.from('delivery_orders')
      .select('id, order_number, shipment_number, tracking_number, status, customer_name, customer_phone, pickup_address, delivery_address, assigned_driver_name, assigned_driver_id, vehicle_type, revenue, weight, item_description, package_size, package_count, special_instructions, priority, estimated_delivery, created_at, scheduled_at, picked_up_at, completed_at, cancellation_reason, is_draft')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(200);
    const { data } = await q;
    setShipments((data ?? []) as Shipment[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { loadShipments(); }, [loadShipments]);

  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-shipments-rt').on('postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_orders', filter: `vendor_id=eq.${vendor.id}` },
      () => loadShipments()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, loadShipments]);

  async function loadDetail(id: string) {
    const [act, pkg, bar, gps, pod] = await Promise.all([
      supabase.from('shipment_activity_log').select('id, event_label, event_type, actor_name, created_at').eq('shipment_id', id).order('created_at', { ascending: true }),
      supabase.from('shipment_packages').select('id, sequence, description, weight, barcode_value, qr_value, status').eq('shipment_id', id).order('sequence', { ascending: true }),
      supabase.from('shipment_barcode_history').select('id, barcode_value, scan_type, scan_result, scanned_by, location_label, scanned_at').eq('shipment_id', id).order('scanned_at', { ascending: false }),
      supabase.from('shipment_gps_history').select('id, lat, lng, address, captured_at').eq('shipment_id', id).order('captured_at', { ascending: false }).limit(20),
      supabase.from('proof_of_delivery').select('recipient_signature, delivery_photos, recipient_printed_name, delivered_at, gps_address, driver_notes').eq('delivery_order_id', id).maybeSingle(),
    ]);
    setDetail({
      activity: (act.data ?? []) as ActivityEntry[],
      packages: (pkg.data ?? []) as PackageItem[],
      barcodes: (bar.data ?? []) as BarcodeScan[],
      gps: (gps.data ?? []) as GpsPoint[],
      pod: (pod.data ?? null) as Pod | null,
    });
  }

  function toggleExpand(id: string) {
    const newId = expanded === id ? null : id;
    setExpanded(newId);
    setDetail(null);
    if (newId) loadDetail(newId);
  }

  const filtered = shipments.filter(s => {
    if (filter === 'pending' && !['new', 'pending', 'scheduled'].includes(s.status)) return false;
    if (filter === 'transit' && !['active', 'in_transit', 'out_for_delivery'].includes(s.status)) return false;
    if (filter === 'delivered' && !['delivered', 'completed'].includes(s.status)) return false;
    if (filter === 'draft') return false;
    if (search) {
      const q = search.toUpperCase();
      return (s.order_number?.toUpperCase().includes(q) || s.shipment_number?.toUpperCase().includes(q) || s.customer_name?.toUpperCase().includes(q) || s.delivery_address?.toUpperCase().includes(q));
    }
    return true;
  });

  async function cancelShipment(id: string) {
    if (!confirm('Cancel this shipment? This cannot be undone.')) return;
    await supabase.from('delivery_orders').update({ status: 'cancelled', cancellation_reason: 'Cancelled by vendor' }).eq('id', id);
    loadShipments();
  }

  async function duplicateShipment(s: Shipment) {
    const { data } = await supabase.from('delivery_orders').insert({
      customer_name: s.customer_name, customer_phone: s.customer_phone,
      pickup_address: s.pickup_address, delivery_address: s.delivery_address,
      vendor_id: vendor?.id, item_description: s.item_description,
      package_size: s.package_size, weight: s.weight,
      special_instructions: s.special_instructions, priority: s.priority,
      status: 'new',
    }).select('id').maybeSingle();
    if (data) loadShipments();
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Shipments</h1>
        <p className="text-white/40 text-sm mt-1">Track and manage all your shipments.</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by tracking number, recipient, or address"
            className="w-full bg-dark-900 border border-dark-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40" />
        </div>
        <div className="flex gap-1 bg-dark-900 border border-dark-700 rounded-lg p-1">
          {STATUS_FILTERS.map(f => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={cn('px-3 py-1.5 rounded-md text-xs font-semibold transition-all',
                filter === f.key ? 'bg-brand-500/15 text-brand-400' : 'text-white/50 hover:text-white')}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-white/30 text-sm">Loading shipments...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-12 text-center">
          <Package className="w-10 h-10 text-white/10 mx-auto mb-3" />
          <p className="text-sm text-white/40">No shipments found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(s => (
            <div key={s.id} className="bg-dark-900 border border-dark-700 rounded-xl overflow-hidden">
              <button onClick={() => toggleExpand(s.id)} className="w-full px-4 py-3.5 flex items-center gap-3 hover:bg-white/4 transition-colors text-left">
                {expanded === s.id ? <ChevronDown className="w-4 h-4 text-white/40 shrink-0" /> : <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />}
                <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                  <Package className="w-4.5 h-4.5 text-white/30" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-semibold text-white">{s.shipment_number ?? s.order_number}</span>
                    {s.tracking_number && <span className="text-[10px] font-mono text-brand-400">{s.tracking_number}</span>}
                  </div>
                  <p className="text-xs text-white/40 truncate mt-0.5">{s.customer_name ?? s.delivery_address ?? '—'}</p>
                </div>
                <div className="hidden sm:flex items-center gap-4 shrink-0">
                  {s.assigned_driver_name && (
                    <span className="flex items-center gap-1 text-xs text-white/50">
                      <Truck className="w-3 h-3" />{s.assigned_driver_name}
                    </span>
                  )}
                  {s.estimated_delivery && (
                    <span className="flex items-center gap-1 text-xs text-white/50">
                      <Clock className="w-3 h-3" />{s.estimated_delivery}
                    </span>
                  )}
                </div>
                <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0', STATUS_BADGE[s.status] ?? 'bg-white/5 text-white/40')}>
                  {STATUS_LABELS[s.status] ?? s.status}
                </span>
              </button>

              {expanded === s.id && (
                <div className="border-t border-dark-700 p-4 space-y-5 bg-dark-950/40">
                  {/* Pickup & Delivery Info */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider mb-2 flex items-center gap-1"><MapPin className="w-3 h-3" /> Pickup</p>
                      <p className="text-sm text-white/80">{s.pickup_address ?? '—'}</p>
                    </div>
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider mb-2 flex items-center gap-1"><Navigation className="w-3 h-3" /> Delivery</p>
                      <p className="text-sm text-white/80">{s.delivery_address ?? '—'}</p>
                    </div>
                  </div>

                  {/* Driver & ETA */}
                  <div className="grid sm:grid-cols-4 gap-3">
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Driver</p>
                      <p className="text-sm text-white/80 flex items-center gap-1.5"><Truck className="w-3.5 h-3.5 text-white/30" />{s.assigned_driver_name ?? 'Unassigned'}</p>
                    </div>
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">ETA</p>
                      <p className="text-sm text-white/80 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-white/30" />{s.estimated_delivery ?? formatDate(s.completed_at) ?? '—'}</p>
                    </div>
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Package Count</p>
                      <p className="text-sm text-white/80">{s.package_count ?? 1}</p>
                    </div>
                    <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Weight</p>
                      <p className="text-sm text-white/80">{s.weight ? `${s.weight} lbs` : '—'}</p>
                    </div>
                  </div>

                  {s.special_instructions && (
                    <div className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-amber-400/70 uppercase tracking-wider mb-1">Special Instructions</p>
                      <p className="text-sm text-white/70">{s.special_instructions}</p>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {['new', 'pending', 'scheduled'].includes(s.status) && (
                      <button onClick={() => cancelShipment(s.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 text-xs font-semibold hover:bg-red-500/20 transition-colors">
                        <XCircle className="w-3.5 h-3.5" /> Cancel Shipment
                      </button>
                    )}
                    <button onClick={() => duplicateShipment(s)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500/10 text-teal-400 text-xs font-semibold hover:bg-teal-500/20 transition-colors">
                      <Copy className="w-3.5 h-3.5" /> Duplicate
                    </button>
                    <button onClick={() => navigate('/vendor/tracking')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-400 text-xs font-semibold hover:bg-blue-500/20 transition-colors">
                      <Navigation className="w-3.5 h-3.5" /> Track Live
                    </button>
                  </div>

                  {/* Shipment Timeline */}
                  <div>
                    <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3">Timeline</h4>
                    {detail?.activity.length ? (
                      <div className="relative pl-5">
                        <div className="absolute left-1.5 top-2 bottom-2 w-px bg-dark-700" />
                        {detail.activity.map((a, i) => (
                          <div key={a.id} className="relative pb-4 last:pb-0">
                            <div className={cn('absolute -left-3.5 w-3 h-3 rounded-full border-2', i === detail.activity.length - 1 ? 'bg-emerald-500 border-emerald-500' : 'bg-dark-700 border-dark-600')} />
                            <p className="text-sm text-white/80">{a.event_label}</p>
                            <p className="text-[11px] text-white/30">{formatDate(a.created_at)}{a.actor_name ? ` • ${a.actor_name}` : ''}</p>
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-xs text-white/30">No timeline events yet</p>}
                  </div>

                  {/* GPS Tracking */}
                  {detail && detail.gps.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3 flex items-center gap-1.5"><Navigation className="w-3.5 h-3.5" /> GPS History</h4>
                      <div className="space-y-1.5">
                        {detail.gps.slice(0, 5).map(g => (
                          <div key={g.id} className="flex items-center gap-3 text-xs text-white/50">
                            <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                            <span className="flex-1 truncate">{g.address ?? `${g.lat.toFixed(4)}, ${g.lng.toFixed(4)}`}</span>
                            <span className="text-white/30">{formatDate(g.captured_at)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Package Manifest */}
                  {detail && detail.packages.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3">Package Manifest</h4>
                      <div className="space-y-1.5">
                        {detail.packages.map(p => (
                          <div key={p.id} className="flex items-center gap-3 bg-dark-800/40 border border-dark-700/50 rounded-lg px-3 py-2">
                            <Package className="w-3.5 h-3.5 text-white/30 shrink-0" />
                            <span className="text-sm text-white/80 flex-1">Pkg #{p.sequence}: {p.description ?? 'No description'}</span>
                            {p.weight && <span className="text-xs text-white/40">{p.weight} lbs</span>}
                            {p.barcode_value && <span className="text-[10px] font-mono text-brand-400">{p.barcode_value}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Barcode History */}
                  {detail && detail.barcodes.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3 flex items-center gap-1.5"><Barcode className="w-3.5 h-3.5" /> Barcode Scans</h4>
                      <div className="space-y-1.5">
                        {detail.barcodes.slice(0, 8).map(b => (
                          <div key={b.id} className="flex items-center gap-3 text-xs">
                            <Barcode className="w-3 h-3 text-white/30 shrink-0" />
                            <span className="font-mono text-white/70">{b.barcode_value}</span>
                            <span className="text-white/30">{b.scan_type ?? 'scan'}</span>
                            {b.location_label && <span className="text-white/30">{b.location_label}</span>}
                            <span className="text-white/30 ml-auto">{formatDate(b.scanned_at)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Proof of Delivery */}
                  {detail?.pod && (
                    <div>
                      <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-3 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> Proof of Delivery</h4>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {detail.pod.recipient_signature && (
                          <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                            <p className="text-[10px] font-semibold text-white/40 uppercase mb-2 flex items-center gap-1"><PenLine className="w-3 h-3" /> Signature</p>
                            <img src={detail.pod.recipient_signature} alt="Signature" className="rounded bg-white p-1 max-h-24" />
                          </div>
                        )}
                        <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                          <p className="text-[10px] font-semibold text-white/40 uppercase mb-2">Delivery Details</p>
                          <p className="text-sm text-white/80">{detail.pod.recipient_printed_name ?? '—'}</p>
                          <p className="text-xs text-white/40">{formatDate(detail.pod.delivered_at)}</p>
                          {detail.pod.gps_address && <p className="text-xs text-white/40 mt-1">{detail.pod.gps_address}</p>}
                        </div>
                        {detail.pod.delivery_photos && detail.pod.delivery_photos.length > 0 && (
                          <div className="sm:col-span-2 bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                            <p className="text-[10px] font-semibold text-white/40 uppercase mb-2 flex items-center gap-1"><Camera className="w-3 h-3" /> Delivery Photos</p>
                            <div className="flex gap-2 flex-wrap">
                              {detail.pod.delivery_photos.map((url, i) => <img key={i} src={url} alt={`Photo ${i + 1}`} className="w-24 h-24 rounded-lg object-cover" />)}
                            </div>
                          </div>
                        )}
                        {detail.pod.driver_notes && (
                          <div className="sm:col-span-2 bg-dark-800/40 border border-dark-700/50 rounded-lg p-3">
                            <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Driver Notes</p>
                            <p className="text-sm text-white/70">{detail.pod.driver_notes}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
