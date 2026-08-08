import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, Phone, MessageSquare, CircleCheck as CheckCircle2, Clock, Loader as Loader2, Mail } from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface DriverInfo {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  vehicle_type: string | null;
  vehicle_plate: string | null;
  status: string;
  avatar_url: string | null;
}

interface ShipmentForDriver {
  id: string;
  shipment_number: string | null;
  order_number: string;
  status: string;
  assigned_driver_id: string | null;
  assigned_driver_name: string | null;
}

const DRIVER_STATUS: Record<string, { label: string; color: string; dot: string }> = {
  online: { label: 'Online', color: 'text-emerald-400', dot: 'bg-emerald-400' },
  busy: { label: 'On Delivery', color: 'text-amber-400', dot: 'bg-amber-400' },
  on_break: { label: 'On Break', color: 'text-sky-400', dot: 'bg-sky-400' },
  offline: { label: 'Offline', color: 'text-white/40', dot: 'bg-white/30' },
};

export default function VendorDrivers() {
  const navigate = useNavigate();
  const { vendor } = useVendorProfile();
  const [shipments, setShipments] = useState<ShipmentForDriver[]>([]);
  const [drivers, setDrivers] = useState<DriverInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('delivery_orders')
      .select('id, shipment_number, order_number, status, assigned_driver_id, assigned_driver_name')
      .eq('vendor_id', vendor.id)
      .not('assigned_driver_id', 'is', null)
      .order('created_at', { ascending: false }).limit(100);
    const shipList = (data ?? []) as ShipmentForDriver[];
    setShipments(shipList);

    const driverIds = [...new Set(shipList.map(s => s.assigned_driver_id).filter(Boolean))] as string[];
    if (driverIds.length > 0) {
      const { data: drvData } = await supabase.from('drivers')
        .select('id, name, phone, email, vehicle_type, vehicle_plate, status, avatar_url')
        .in('id', driverIds);
      setDrivers((drvData ?? []) as DriverInfo[]);
    } else {
      setDrivers([]);
    }
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-drivers-rt').on('postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_orders', filter: `vendor_id=eq.${vendor.id}` },
      () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, load]);

  function driverShipments(driverId: string): ShipmentForDriver[] {
    return shipments.filter(s => s.assigned_driver_id === driverId);
  }

  function messageDriver(_driverName: string | null) {
    navigate('/vendor/chat');
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Drivers</h1>
        <p className="text-white/40 text-sm mt-1">View assigned drivers, contact information, and live status.</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-white/30 text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading...
        </div>
      ) : drivers.length === 0 ? (
        <div className="bg-white/[0.02] border border-white/10 rounded-xl p-12 text-center">
          <Truck className="w-10 h-10 text-white/10 mx-auto mb-3" />
          <p className="text-sm text-white/40">No drivers assigned to your shipments yet</p>
          <p className="text-xs text-white/30 mt-1">Drivers appear here once a shipment is assigned.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {drivers.map(d => {
            const st = DRIVER_STATUS[d.status] ?? DRIVER_STATUS.offline;
            const activeShipments = driverShipments(d.id).filter(s => ['active', 'in_transit', 'out_for_delivery'].includes(s.status));
            return (
              <div key={d.id} className="bg-white/[0.02] border border-white/10 rounded-xl p-4 hover:border-teal-400/20 transition-colors">
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-12 h-12 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0">
                    {d.avatar_url
                      ? <img src={d.avatar_url} alt={d.name} className="w-full h-full rounded-xl object-cover" />
                      : <span className="text-teal-300 font-bold text-sm">{d.name?.split(' ').map(n => n[0]).join('').slice(0, 2) ?? '?'}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{d.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={cn('w-2 h-2 rounded-full', st.dot)} />
                      <span className={cn('text-xs font-medium', st.color)}>{st.label}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 mb-3">
                  {d.phone && (
                    <a href={`tel:${d.phone}`} className="flex items-center gap-2 text-xs text-white/60 hover:text-white">
                      <Phone className="w-3.5 h-3.5 text-white/30" /> {d.phone}
                    </a>
                  )}
                  {d.email && (
                    <a href={`mailto:${d.email}`} className="flex items-center gap-2 text-xs text-white/60 hover:text-white">
                      <Mail className="w-3.5 h-3.5 text-white/30" /> {d.email}
                    </a>
                  )}
                  {d.vehicle_type && (
                    <p className="flex items-center gap-2 text-xs text-white/50">
                      <Truck className="w-3.5 h-3.5 text-white/30" /> {d.vehicle_type}{d.vehicle_plate ? ` • ${d.vehicle_plate}` : ''}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/5">
                  <span className="text-xs text-white/40">
                    {activeShipments.length > 0
                      ? <span className="flex items-center gap-1 text-amber-400"><Clock className="w-3 h-3" /> {activeShipments.length} active</span>
                      : <span className="flex items-center gap-1 text-white/30"><CheckCircle2 className="w-3 h-3" /> No active deliveries</span>}
                  </span>
                  <button onClick={() => messageDriver(d.name)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500/10 text-teal-400 text-xs font-semibold hover:bg-teal-500/20 transition-colors">
                    <MessageSquare className="w-3.5 h-3.5" /> Message
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
