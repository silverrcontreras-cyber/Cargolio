import { useEffect, useState, useCallback } from 'react';
import { ClipboardList, MapPin, Package, Truck, Download, Loader as Loader2, CircleCheck as CheckCircle2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';
import { downloadManifestPdf } from '../../lib/pdfDownload';

interface Manifest {
  id: string;
  route_number: string;
  status: string;
  driver_name: string | null;
  driver_id: string | null;
  pickup_location: string | null;
  total_stops: number;
  total_boxes: number;
  total_weight_lbs: number | null;
  estimated_time_minutes: number | null;
  estimated_miles: number | null;
  created_at: string;
}

interface RouteStop {
  id: string;
  stop_number: number;
  delivery_address: string;
  customer_name: string | null;
  customer_phone: string | null;
  boxes: number | null;
  weight_lbs: number | null;
  status: string;
  notes: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-white/5 text-white/40', awaiting_driver: 'bg-amber-500/10 text-amber-400',
  accepted: 'bg-sky-500/10 text-sky-400', in_progress: 'bg-blue-500/10 text-blue-400',
  completed: 'bg-emerald-500/10 text-emerald-400', cancelled: 'bg-red-500/10 text-red-400',
};

function fmt(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function VendorManifests() {
  const { vendor } = useVendorProfile();
  const [manifests, setManifests] = useState<Manifest[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [stopsLoading, setStopsLoading] = useState(false);

  const load = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('routes')
      .select('id, route_number, status, driver_name, driver_id, pickup_location, total_stops, total_boxes, total_weight_lbs, estimated_time_minutes, estimated_miles, created_at')
      .eq('vendor_id', vendor.id)
      .order('created_at', { ascending: false }).limit(100);
    setManifests((data ?? []) as Manifest[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-manifests-rt').on('postgres_changes',
      { event: '*', schema: 'public', table: 'routes', filter: `vendor_id=eq.${vendor.id}` },
      () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, load]);

  async function toggleExpand(id: string) {
    const newId = expanded === id ? null : id;
    setExpanded(newId);
    setStops([]);
    if (newId) {
      setStopsLoading(true);
      const { data } = await supabase.from('route_stops')
        .select('id, stop_number, delivery_address, customer_name, customer_phone, boxes, weight_lbs, status, notes')
        .eq('route_id', newId).order('stop_number', { ascending: true });
      setStops((data ?? []) as RouteStop[]);
      setStopsLoading(false);
    }
  }

  function handleDownload(m: Manifest) {
    downloadManifestPdf({
      routeNumber: m.route_number,
      driverName: m.driver_name ?? 'Unassigned',
      pickupLocation: m.pickup_location ?? '—',
      stops: stops.length > 0 && expanded === m.id ? stops : [],
      createdAt: m.created_at,
    });
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Manifests</h1>
        <p className="text-white/40 text-sm mt-1">View assigned manifests, track progress, and download PDFs.</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-white/30 text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading manifests...
        </div>
      ) : manifests.length === 0 ? (
        <div className="bg-white/[0.02] border border-white/10 rounded-xl p-12 text-center">
          <ClipboardList className="w-10 h-10 text-white/10 mx-auto mb-3" />
          <p className="text-sm text-white/40">No manifests assigned to your company yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {manifests.map(m => (
            <div key={m.id} className="bg-white/[0.02] border border-white/10 rounded-xl overflow-hidden">
              <button onClick={() => toggleExpand(m.id)}
                className="w-full px-4 py-3.5 flex items-center gap-3 hover:bg-white/[0.02] transition-colors text-left">
                <div className="w-10 h-10 rounded-lg bg-teal-500/10 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-5 h-5 text-teal-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-mono font-semibold text-white">{m.route_number}</p>
                  <p className="text-xs text-white/40 truncate">
                    {m.total_stops} stops • {m.total_boxes} boxes • {fmt(m.created_at)}
                  </p>
                </div>
                <div className="hidden sm:flex items-center gap-4 shrink-0">
                  {m.driver_name && (
                    <span className="flex items-center gap-1 text-xs text-white/50">
                      <Truck className="w-3 h-3" /> {m.driver_name}
                    </span>
                  )}
                  <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', STATUS_BADGE[m.status] ?? 'bg-white/5 text-white/40')}>
                    {m.status.replace(/_/g, ' ')}
                  </span>
                </div>
              </button>

              {expanded === m.id && (
                <div className="border-t border-white/10 p-4 bg-black/20 space-y-4">
                  {/* Summary */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-white/[0.02] rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Pickup</p>
                      <p className="text-xs text-white/80 flex items-center gap-1"><MapPin className="w-3 h-3 shrink-0" /> {m.pickup_location ?? '—'}</p>
                    </div>
                    <div className="bg-white/[0.02] rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Est. Time</p>
                      <p className="text-xs text-white/80">{m.estimated_time_minutes ? `${m.estimated_time_minutes} min` : '—'}</p>
                    </div>
                    <div className="bg-white/[0.02] rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Est. Miles</p>
                      <p className="text-xs text-white/80">{m.estimated_miles ? `${m.estimated_miles} mi` : '—'}</p>
                    </div>
                    <div className="bg-white/[0.02] rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-white/40 uppercase mb-1">Total Weight</p>
                      <p className="text-xs text-white/80">{m.total_weight_lbs ? `${m.total_weight_lbs} lbs` : '—'}</p>
                    </div>
                  </div>

                  {/* Stops */}
                  <div>
                    <h4 className="text-xs font-semibold text-white/60 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5" /> Packages on Manifest
                    </h4>
                    {stopsLoading ? (
                      <p className="text-xs text-white/30 py-3 text-center">Loading stops...</p>
                    ) : stops.length === 0 ? (
                      <p className="text-xs text-white/30 py-3">No stops on this manifest</p>
                    ) : (
                      <div className="space-y-1.5">
                        {stops.map(s => (
                          <div key={s.id} className="flex items-center gap-3 bg-white/[0.02] border border-white/5 rounded-lg px-3 py-2">
                            <span className="w-6 h-6 rounded-full bg-teal-500/10 text-teal-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {s.stop_number}
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-white/80 truncate">{s.delivery_address}</p>
                              {s.customer_name && <p className="text-[11px] text-white/40">{s.customer_name}</p>}
                            </div>
                            {s.boxes != null && <span className="text-xs text-white/40">{s.boxes} boxes</span>}
                            {s.weight_lbs != null && <span className="text-xs text-white/40">{s.weight_lbs} lbs</span>}
                            {s.status === 'delivered' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button onClick={() => handleDownload(m)}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-500/10 text-teal-400 text-xs font-semibold hover:bg-teal-500/20 transition-colors">
                    <Download className="w-3.5 h-3.5" /> Download Manifest PDF
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
