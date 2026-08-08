import { useEffect, useRef, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Package, MapPin, User, Truck, Clock,
  CircleCheck as CheckCircle2, Circle, CircleAlert as AlertCircle,
  Building2, FileText, Image as ImageIcon, PenLine, Navigation,
  Loader as Loader2, Hash, Shield, ScanBarcode, Paperclip,
  Activity, Radio, Box, FileDown, Tag, Printer, ChevronDown,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import ShippingLabelModal, { type LabelPackage, type LabelPrintSettings } from '../components/ShippingLabel';
import ShipmentDocPrint, { type DocType, type DocPackage } from '../components/ShipmentDocPrint';
import { generateMasterBarcode, generatePackageBarcode, PKG_STATUS_LABELS, SCAN_TYPE_LABELS } from '../lib/barcodeUtils';
import { AIDispatchRecommendationPanel } from '../components/AIDispatchPanel';
import type { ShipmentInput, DriverInput } from '../lib/aiDispatch';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

interface DeliveryOrder {
  id: string;
  order_number: string;
  shipment_number: string;
  tracking_number: string;
  shipment_type: string;
  status: string;
  customer_name: string;
  customer_phone: string;
  pickup_address: string;
  delivery_address: string;
  vendor_company: string;
  pickup_contact_name: string;
  pickup_contact_phone: string;
  recipient_name: string;
  recipient_phone: string;
  assigned_driver_id: string | null;
  assigned_driver_name: string | null;
  vehicle_type: string;
  revenue: number;
  notes: string;
  internal_notes: string;
  item_description: string;
  package_size: string;
  weight: string;
  package_count: number;
  package_mode: string;
  priority: string;
  special_instructions: string;
  cancellation_reason: string | null;
  billing_reference: string | null;
  invoice_id: string | null;
  route_id: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  assigned_at: string | null;
  accepted_at: string | null;
  picked_up_at: string | null;
  scheduled_at: string | null;
  deliver_by: string | null;
  tenant_id: string;
  master_barcode: string | null;
  master_qr: string | null;
  arrived_pickup_at: string | null;
  arrived_delivery_at: string | null;
}

interface ProofOfDelivery {
  id: string;
  pickup_photos: string[];
  pickup_at: string | null;
  recipient_signature: string;
  recipient_printed_name: string;
  delivery_photos: string[];
  delivered_at: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_address: string;
  driver_notes: string;
  confirmation_status: string;
}

interface ShipmentPackage {
  id: string;
  sequence: number;
  description: string;
  quantity: number;
  weight: string | null;
  length: string | null;
  width: string | null;
  height: string | null;
  notes: string | null;
  barcode_value: string | null;
  qr_value: string | null;
  status: string;
}

interface ActivityEntry {
  id: string;
  event_type: string;
  event_label: string;
  old_value: string | null;
  new_value: string | null;
  actor_name: string;
  actor_type: string;
  created_at: string;
}

interface GpsPoint {
  id: string;
  lat: number;
  lng: number;
  address: string | null;
  speed_mph: number | null;
  source: string;
  captured_at: string;
}

interface BarcodeEvent {
  id: string;
  barcode_value: string;
  scan_type: string;
  scan_result: string;
  scanned_by: string;
  scanned_by_type: string;
  location_label: string | null;
  notes: string | null;
  scanned_at: string;
  package_id: string | null;
}

interface Attachment {
  id: string;
  file_name: string;
  file_type: string;
  file_size: number;
  file_url: string;
  category: string;
  uploaded_by: string;
  notes: string | null;
  created_at: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

function fmtDuration(ms: number | null) {
  if (ms == null || ms < 0 || !isFinite(ms)) return '—';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function diffMs(a: string | null, b: string | null) {
  if (!a || !b) return null;
  return new Date(a).getTime() - new Date(b).getTime();
}

function fmtBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    new:               'bg-slate-500/10 text-slate-400',
    pending:           'bg-amber-500/10 text-amber-400',
    pending_acceptance:'bg-brand-500/10 text-brand-400',
    scheduled:         'bg-violet-500/10 text-violet-400',
    picked_up:         'bg-sky-500/10 text-sky-400',
    in_transit:        'bg-brand-500/10 text-brand-400',
    out_for_delivery:  'bg-indigo-500/10 text-indigo-400',
    delivered:         'bg-emerald-500/10 text-emerald-400',
    completed:         'bg-emerald-500/10 text-emerald-400',
    cancelled:         'bg-dark-600/50 text-dark-400',
    failed:            'bg-red-500/10 text-red-400',
  };
  return map[status] ?? map.new;
}

function humanStatus(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function priorityBadge(p: string) {
  if (p === 'rush' || p === 'critical') return 'bg-red-500/10 text-red-400';
  if (p === 'high') return 'bg-orange-500/10 text-orange-400';
  return 'bg-slate-500/10 text-slate-400';
}

function scanResultBadge(result: string) {
  if (result === 'success') return 'bg-emerald-500/10 text-emerald-400';
  if (result === 'mismatch') return 'bg-amber-500/10 text-amber-400';
  return 'bg-red-500/10 text-red-400';
}

function actorIcon(type: string) {
  if (type === 'driver') return Truck;
  if (type === 'system') return Radio;
  if (type === 'customer') return User;
  return Building2;
}

function categoryBadge(cat: string) {
  const map: Record<string, string> = {
    label:    'bg-brand-500/10 text-brand-400',
    invoice:  'bg-emerald-500/10 text-emerald-400',
    customs:  'bg-amber-500/10 text-amber-400',
    photo:    'bg-sky-500/10 text-sky-400',
    document: 'bg-slate-500/10 text-slate-400',
    other:    'bg-dark-600/50 text-dark-400',
  };
  return map[cat] ?? map.document;
}

// ── Shared components ─────────────────────────────────────────────────────────

function InfoSection({ title, icon: Icon, children, badge }: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  badge?: React.ReactNode;
}) {
  return (
    <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-3.5 h-3.5 text-brand-400" />
        <h3 className="text-xs font-bold text-dark-300 uppercase tracking-wider">{title}</h3>
        {badge && <span className="ml-auto">{badge}</span>}
      </div>
      {children}
    </div>
  );
}

function InfoRow({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 border-b border-[#1e2836] last:border-0">
      <span className="text-xs text-dark-500 shrink-0">{label}</span>
      <span className={cn('text-xs text-right text-dark-200', mono && 'font-mono text-white')}>{value || '—'}</span>
    </div>
  );
}

function EmptyState({ icon: Icon, message }: { icon: React.ElementType; message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-5 text-dark-600">
      <Icon className="w-5 h-5" />
      <p className="text-xs">{message}</p>
    </div>
  );
}

// ── Timeline ──────────────────────────────────────────────────────────────────

interface TimelineEvent {
  label: string;
  timestamp: string | null;
  done: boolean;
  active?: boolean;
}

function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <div className="space-y-0">
      {events.map((ev, i) => (
        <div key={i} className="flex items-start gap-3">
          <div className="flex flex-col items-center">
            <div className={cn(
              'w-6 h-6 rounded-full flex items-center justify-center border-2 z-10 shrink-0',
              ev.done
                ? 'bg-emerald-500/15 border-emerald-500/40'
                : ev.active
                  ? 'bg-brand-500/15 border-brand-500/40 animate-pulse'
                  : 'bg-dark-800 border-dark-700/50',
            )}>
              {ev.done
                ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                : ev.active
                  ? <Clock className="w-3 h-3 text-brand-400" />
                  : <Circle className="w-3 h-3 text-dark-600" />
              }
            </div>
            {i < events.length - 1 && (
              <div className={cn('w-px flex-1 my-0.5', ev.done ? 'bg-emerald-500/20' : 'bg-dark-800')} style={{ minHeight: 20 }} />
            )}
          </div>
          <div className="pb-4 min-w-0">
            <p className={cn('text-sm font-semibold leading-tight', ev.done ? 'text-white' : ev.active ? 'text-brand-300' : 'text-dark-600')}>
              {ev.label}
            </p>
            {ev.timestamp && (
              <p className="text-[11px] text-dark-500 mt-0.5">{fmtDate(ev.timestamp)}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Photo viewer ──────────────────────────────────────────────────────────────

function PhotoViewer({ photos, label }: { photos: string[]; label: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  if (photos.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-dark-400 mb-2">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        {photos.map((src, i) => (
          <button
            key={i}
            onClick={() => setSelected(src)}
            className="aspect-square rounded-lg overflow-hidden border border-[#1e2836] hover:border-brand-500/40 transition-colors"
          >
            <img src={src} alt={`${label} ${i + 1}`} className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      {selected && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setSelected(null)}
        >
          <img src={selected} alt="Enlarged" className="max-w-full max-h-full rounded-xl object-contain" />
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function DeliveryDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [order,      setOrder]      = useState<DeliveryOrder | null>(null);
  const [pod,        setPod]        = useState<ProofOfDelivery | null>(null);
  const [packages,   setPackages]   = useState<ShipmentPackage[]>([]);
  const [activity,   setActivity]   = useState<ActivityEntry[]>([]);
  const [gpsHistory, setGpsHistory] = useState<GpsPoint[]>([]);
  const [barcodes,   setBarcodes]   = useState<BarcodeEvent[]>([]);
  const [attachments,setAttachments]= useState<Attachment[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState('');
  const [printSettings, setPrintSettings] = useState<LabelPrintSettings>({
    companyLogoUrl: null, showBarcode: true, showQrCode: true,
    showWeight: true, showPackageDetails: true, showSpecialInstructions: true,
  });
  const [labelOpen,   setLabelOpen]   = useState(false);
  const [labelPkgIdx, setLabelPkgIdx] = useState(0);
  const [docOpen,     setDocOpen]     = useState<DocType | null>(null);
  const [docMenuOpen, setDocMenuOpen] = useState(false);
  const docMenuRef = useRef<HTMLDivElement>(null);
  // AI dispatch state for unassigned shipments
  const [aiDrivers, setAiDrivers] = useState<DriverInput[]>([]);
  useEffect(() => {
    if (!id) return;
    setLoading(true);

    Promise.all([
      supabase
        .from('delivery_orders')
        .select(`id, order_number, shipment_number, tracking_number, shipment_type,
          status, customer_name, customer_phone, pickup_address, delivery_address,
          vendor_company, pickup_contact_name, pickup_contact_phone,
          recipient_name, recipient_phone, assigned_driver_id, assigned_driver_name,
          vehicle_type, revenue, notes, internal_notes, item_description,
          package_size, weight, package_count, package_mode, priority,
          special_instructions, cancellation_reason, billing_reference,
          invoice_id, route_id, created_at, updated_at, completed_at,
          assigned_at, accepted_at, picked_up_at, scheduled_at, deliver_by,
          tenant_id, master_barcode, master_qr,
          arrived_pickup_at, arrived_delivery_at`)
        .eq('id', id)
        .maybeSingle(),

      supabase
        .from('proof_of_delivery')
        .select('*')
        .eq('delivery_order_id', id)
        .maybeSingle(),

      supabase
        .from('shipment_packages')
        .select('id, sequence, description, quantity, weight, length, width, height, notes, barcode_value, qr_value, status')
        .eq('shipment_id', id)
        .order('sequence'),

      supabase
        .from('shipment_activity_log')
        .select('id, event_type, event_label, old_value, new_value, actor_name, actor_type, created_at')
        .eq('shipment_id', id)
        .order('created_at', { ascending: false })
        .limit(50),

      supabase
        .from('shipment_gps_history')
        .select('id, lat, lng, address, speed_mph, source, captured_at')
        .eq('shipment_id', id)
        .order('captured_at', { ascending: false })
        .limit(100),

      supabase
        .from('shipment_barcode_history')
        .select('id, barcode_value, scan_type, scan_result, scanned_by, scanned_by_type, location_label, notes, scanned_at, package_id')
        .eq('shipment_id', id)
        .order('scanned_at', { ascending: false }),

      supabase
        .from('shipment_attachments')
        .select('id, file_name, file_type, file_size, file_url, category, uploaded_by, notes, created_at')
        .eq('shipment_id', id)
        .order('created_at', { ascending: false }),
    ]).then(([orderRes, podRes, pkgRes, actRes, gpsRes, barRes, attRes]) => {
      if (orderRes.error) setError(orderRes.error.message);
      else setOrder(orderRes.data as DeliveryOrder | null);

      if (!podRes.error) setPod(podRes.data as ProofOfDelivery | null);
      if (!pkgRes.error && pkgRes.data) setPackages(pkgRes.data as ShipmentPackage[]);
      if (!actRes.error && actRes.data) setActivity(actRes.data as ActivityEntry[]);
      if (!gpsRes.error && gpsRes.data) setGpsHistory(gpsRes.data as GpsPoint[]);
      if (!barRes.error && barRes.data) setBarcodes(barRes.data as BarcodeEvent[]);
      if (!attRes.error && attRes.data) setAttachments(attRes.data as Attachment[]);

      setLoading(false);
    });
  }, [id]);

  // Auto-generate barcodes for packages that don't have them yet
  useEffect(() => {
    if (!order || packages.length === 0) return;

    const needsMasterBarcode = !order.master_barcode;
    const pkgsNeedingBarcode = packages.filter(p => !p.barcode_value);

    if (!needsMasterBarcode && pkgsNeedingBarcode.length === 0) return;

    (async () => {
      const masterVal = order.master_barcode || generateMasterBarcode(
        order.tracking_number ?? '', order.shipment_number ?? ''
      );
      const masterQrVal = order.master_qr || masterVal;

      if (needsMasterBarcode) {
        await supabase
          .from('delivery_orders')
          .update({ master_barcode: masterVal, master_qr: masterQrVal })
          .eq('id', order.id);
        setOrder(prev => prev ? { ...prev, master_barcode: masterVal, master_qr: masterQrVal } : prev);
      }

      if (pkgsNeedingBarcode.length > 0) {
        const updates = await Promise.all(
          pkgsNeedingBarcode.map(async (pkg) => {
            const val = generatePackageBarcode(order.tracking_number ?? '', pkg.sequence);
            await supabase
              .from('shipment_packages')
              .update({ barcode_value: val, qr_value: val })
              .eq('id', pkg.id);
            return { id: pkg.id, barcode_value: val, qr_value: val };
          })
        );
        setPackages(prev => prev.map(p => {
          const upd = updates.find(u => u.id === p.id);
          return upd ? { ...p, barcode_value: upd.barcode_value, qr_value: upd.qr_value } : p;
        }));
      }
    })();
  }, [order?.id, packages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load print settings for the tenant
  useEffect(() => {
    supabase
      .from('print_settings')
      .select('*')
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setPrintSettings({
            companyLogoUrl: data.company_logo_url ?? null,
            showBarcode: data.show_barcode,
            showQrCode: data.show_qr_code,
            showWeight: data.show_weight,
            showPackageDetails: data.show_package_details,
            showSpecialInstructions: data.show_special_instructions,
          });
        }
      });
  }, []);

  // Close doc menu when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (docMenuRef.current && !docMenuRef.current.contains(e.target as Node)) {
        setDocMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Load available drivers for AI recommendation (only when order is unassigned)
  useEffect(() => {
    if (!order || order.assigned_driver_name) return;
    supabase
      .from('driver_profiles')
      .select('id, full_name, vehicle_plate, vehicle_types, active')
      .eq('active', true)
      .then(({ data }) => {
        setAiDrivers((data ?? []).map((r: Record<string, unknown>) => {
          const types = (r.vehicle_types as string[] | null) ?? [];
          return {
            id: r.id as string,
            name: (r.full_name as string) || 'Driver',
            vehicleCategory: (types[0] ?? 'sedan') as string,
            vehicleType: types[0] ?? '',
            vehiclePlate: (r.vehicle_plate as string) ?? '',
            rating: 0,
            distanceMiles: 0,
            status: 'online',
            totalDeliveries: 0,
          };
        }));
      });
  }, [order]);

  const aiShipment = useMemo<ShipmentInput>(() => ({
    id: order?.id ?? '',
    shipmentNumber: order?.shipment_number ?? '',
    orderNumber: order?.order_number ?? '',
    pickupAddress: order?.pickup_address ?? '',
    deliveryAddress: order?.delivery_address ?? '',
    priority: order?.priority,
    weight: order?.weight ? parseFloat(order.weight) : undefined,
    vehicleType: order?.vehicle_type,
    revenue: order?.revenue,
  }), [order?.id, order?.shipment_number, order?.order_number, order?.pickup_address, order?.delivery_address, order?.priority, order?.weight, order?.vehicle_type, order?.revenue]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 text-brand-400 animate-spin" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <AlertCircle className="w-8 h-8 text-red-400" />
        <p className="text-dark-400 text-sm">{error || 'Delivery not found'}</p>
        <button onClick={() => navigate('/deliveries')} className="text-xs text-brand-400 hover:text-brand-300 transition-colors">
          Back to Deliveries
        </button>
      </div>
    );
  }

  const activeStatus = order.status;
  const isCompleted  = ['delivered', 'completed'].includes(activeStatus);
  const isCancelled  = ['cancelled', 'failed'].includes(activeStatus);

  const timelineEvents: TimelineEvent[] = [
    {
      label: 'Order Created',
      timestamp: order.created_at,
      done: true,
    },
    {
      label: 'Driver Assigned',
      timestamp: order.assigned_at,
      done: !!order.assigned_driver_name,
      active: !order.assigned_driver_name && !isCancelled,
    },
    {
      label: 'Driver Accepted',
      timestamp: order.accepted_at,
      done: !!order.accepted_at || ['picked_up','in_transit','out_for_delivery','delivered','completed'].includes(activeStatus),
      active: activeStatus === 'pending_acceptance',
    },
    {
      label: 'Package Picked Up',
      timestamp: order.picked_up_at ?? pod?.pickup_at ?? null,
      done: !!order.picked_up_at || !!pod?.pickup_at || ['in_transit','out_for_delivery','delivered','completed'].includes(activeStatus),
      active: activeStatus === 'picked_up',
    },
    {
      label: 'Out for Delivery',
      timestamp: null,
      done: ['out_for_delivery','delivered','completed'].includes(activeStatus),
      active: activeStatus === 'in_transit',
    },
    {
      label: 'Delivered',
      timestamp: pod?.delivered_at ?? order.completed_at ?? null,
      done: isCompleted,
      active: activeStatus === 'out_for_delivery',
    },
    {
      label: 'Completed',
      timestamp: order.completed_at,
      done: activeStatus === 'completed',
    },
  ];

  if (isCancelled) {
    timelineEvents.push({
      label: humanStatus(order.status),
      timestamp: order.updated_at,
      done: true,
    });
  }

  const hasPOD      = !!pod;
  const hasPickup   = hasPOD && pod!.pickup_photos.length > 0;
  const hasDelivery = hasPOD && (pod!.recipient_signature !== '' || pod!.delivery_photos.length > 0);

  const docMenuItems: { id: DocType; label: string }[] = [
    { id: 'invoice',          label: '📄 Invoice' },
    { id: 'packing_slip',     label: '📦 Packing Slip' },
    { id: 'shipment_summary', label: '📋 Shipment Summary' },
    { id: 'package_manifest', label: '🗂 Package Manifest' },
  ];

  return (
    <>
    <div className="space-y-5 pb-8">

      {/* ── Header ── */}
      <div className="flex items-start gap-3">
        <button
          onClick={() => navigate('/deliveries')}
          className="mt-0.5 p-2 rounded-xl bg-dark-800 text-dark-400 hover:text-white hover:bg-dark-700 transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg font-bold text-white font-mono">{order.order_number}</h1>
            <span className={cn('text-xs px-2.5 py-1 rounded-full font-semibold capitalize', statusBadge(order.status))}>
              {humanStatus(order.status)}
            </span>
            {order.priority && order.priority !== 'normal' && (
              <span className={cn('text-xs px-2.5 py-1 rounded-full font-semibold capitalize', priorityBadge(order.priority))}>
                {order.priority}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {order.shipment_number && (
              <span className="text-xs text-brand-400 font-mono">{order.shipment_number}</span>
            )}
            {order.tracking_number && (
              <span className="text-xs text-dark-500 font-mono">{order.tracking_number}</span>
            )}
            <span className="text-xs text-dark-500">Created {fmtDate(order.created_at)}</span>
          </div>
        </div>

        {/* ── Document action buttons ── */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          {/* Print Label */}
          {packages.length > 0 && (
            <button
              onClick={() => { setLabelPkgIdx(0); setLabelOpen(true); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-800 border border-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-700 hover:text-white transition-colors"
            >
              <Tag className="w-3.5 h-3.5" />
              Print Label{packages.length > 1 ? 's' : ''}
            </button>
          )}

          {/* Documents dropdown */}
          <div className="relative" ref={docMenuRef}>
            <button
              onClick={() => setDocMenuOpen(v => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-800 border border-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-700 hover:text-white transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Documents
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {docMenuOpen && (
              <div className="absolute right-0 top-9 z-40 bg-dark-900 border border-dark-700/60 rounded-xl shadow-2xl py-1 min-w-[180px]">
                {docMenuItems.map(item => (
                  <button
                    key={item.id}
                    onClick={() => { setDocOpen(item.id); setDocMenuOpen(false); }}
                    className="w-full text-left px-4 py-2.5 text-xs text-dark-200 hover:bg-dark-800 hover:text-white transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>


      {/* ── Main grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* ── Left column ── */}
        <div className="lg:col-span-2 space-y-4">

          {/* Shipment identifiers */}
          <InfoSection title="Shipment" icon={Hash}>
            <InfoRow label="Order Number"    value={order.order_number}    mono />
            <InfoRow label="Shipment Number" value={order.shipment_number} mono />
            {order.tracking_number && (
              <InfoRow label="Tracking Number" value={order.tracking_number} mono />
            )}
            <InfoRow label="Status"   value={<span className={cn('px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize', statusBadge(order.status))}>{humanStatus(order.status)}</span>} />
            <InfoRow label="Priority" value={order.priority ? <span className="capitalize">{order.priority}</span> : null} />
            {order.shipment_type && (
              <InfoRow label="Shipment Type" value={order.shipment_type} />
            )}
            <InfoRow label="Item"          value={order.item_description} />
            <InfoRow label="Size / Weight" value={[order.package_size, order.weight].filter(Boolean).join(' · ')} />
            {order.package_count > 0 && (
              <InfoRow label="Package Count" value={order.package_count} />
            )}
            {order.special_instructions && (
              <InfoRow label="Special Instructions" value={order.special_instructions} />
            )}
            {order.cancellation_reason && (
              <InfoRow label="Cancellation Reason" value={order.cancellation_reason} />
            )}
            {order.billing_reference && (
              <InfoRow label="Billing Reference" value={order.billing_reference} mono />
            )}
            {order.invoice_id && (
              <InfoRow label="Invoice Ref" value={order.invoice_id} mono />
            )}
            {order.route_id && (
              <InfoRow label="Route ID" value={order.route_id} mono />
            )}
            <InfoRow label="Revenue"      value={order.revenue ? `$${Number(order.revenue).toFixed(2)}` : null} />
            <InfoRow label="Date Created" value={fmtDate(order.created_at)} />
            {order.completed_at && <InfoRow label="Date Completed" value={fmtDate(order.completed_at)} />}
            {order.deliver_by && <InfoRow label="Deliver By" value={fmtDate(order.deliver_by)} />}
          </InfoSection>

          {/* Vendor / Pickup */}
          <InfoSection title="Vendor & Pickup" icon={Building2}>
            <InfoRow label="Business Name"  value={order.vendor_company} />
            <InfoRow label="Contact Name"   value={order.pickup_contact_name} />
            <InfoRow label="Phone"          value={order.pickup_contact_phone} />
            <InfoRow label="Pickup Address" value={order.pickup_address} />
          </InfoSection>

          {/* Recipient / Delivery */}
          <InfoSection title="Recipient & Delivery" icon={User}>
            <InfoRow label="Name"             value={order.recipient_name || order.customer_name} />
            <InfoRow label="Phone"            value={order.recipient_phone || order.customer_phone} />
            <InfoRow label="Delivery Address" value={order.delivery_address} />
          </InfoSection>

          {/* Driver */}
          <InfoSection title="Assigned Driver" icon={Truck}>
            <InfoRow label="Driver Name"  value={order.assigned_driver_name} />
            <InfoRow label="Vehicle Type" value={order.vehicle_type} />
          </InfoSection>

          {/* Notes */}
          {(order.notes || order.internal_notes) && (
            <InfoSection title="Notes" icon={FileText}>
              {order.notes          && <InfoRow label="Delivery Notes"    value={order.notes} />}
              {order.internal_notes && <InfoRow label="Dispatcher Notes"  value={order.internal_notes} />}
            </InfoSection>
          )}

          {/* Package Manifest — always shown */}
          <InfoSection
            title="Package Manifest"
            icon={Box}
            badge={packages.length > 0
              ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 font-bold">{packages.length} pkg{packages.length !== 1 ? 's' : ''}</span>
              : undefined}
          >
            {/* Master Shipment Barcode */}
            {order.master_barcode && (
              <div className="mb-3 p-2.5 rounded-lg bg-[#060a10] border border-brand-500/20 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[9px] text-brand-400 uppercase font-bold tracking-wider mb-0.5">Master Shipment Barcode</p>
                  <p className="text-[11px] font-mono text-white truncate">{order.master_barcode}</p>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 font-medium shrink-0">
                  All {packages.length} pkg{packages.length !== 1 ? 's' : ''}
                </span>
              </div>
            )}

            {packages.length === 0 ? (
              <EmptyState icon={Box} message="No package details recorded yet" />
            ) : (
              <div className="space-y-2 mt-1">
                {packages.map((pkg) => {
                  const statusCfg = PKG_STATUS_LABELS[pkg.status] ?? PKG_STATUS_LABELS.pending;
                  return (
                    <div key={pkg.id} className="p-3 rounded-lg bg-[#080c12] border border-[#1e2836]">
                      {/* Package header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-bold font-mono text-brand-400 bg-brand-500/10 px-2 py-0.5 rounded">
                            {pkg.sequence} of {packages.length}
                          </span>
                          <span className="text-xs font-medium text-white">{pkg.description || 'Package'}</span>
                          {pkg.quantity > 1 && (
                            <span className="text-[10px] text-dark-400 bg-dark-800 px-1.5 py-0.5 rounded">×{pkg.quantity}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-medium', statusCfg.color)}>
                            {statusCfg.label}
                          </span>
                          <button
                            onClick={() => { setLabelPkgIdx(packages.indexOf(pkg)); setLabelOpen(true); }}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-dark-700 text-dark-400 hover:text-white hover:bg-dark-600 transition-colors flex items-center gap-1"
                          >
                            <Tag className="w-2.5 h-2.5" /> Label
                          </button>
                        </div>
                      </div>

                      {/* Dimensions / weight */}
                      <div className="flex flex-wrap gap-3 mt-1.5">
                        {pkg.weight && (
                          <span className="text-[11px] text-dark-500">{pkg.weight} lbs</span>
                        )}
                        {pkg.length && pkg.width && pkg.height && (
                          <span className="text-[11px] text-dark-500">{pkg.length} × {pkg.width} × {pkg.height} in</span>
                        )}
                      </div>

                      {/* Package barcode */}
                      {pkg.barcode_value && (
                        <div className="mt-2 flex items-center justify-between gap-2 p-1.5 rounded bg-[#060a10] border border-[#1e2836]">
                          <p className="text-[10px] font-mono text-dark-400 truncate">{pkg.barcode_value}</p>
                          <span className="text-[9px] text-dark-600 shrink-0">CODE 128</span>
                        </div>
                      )}

                      {pkg.notes && (
                        <p className="text-[11px] text-dark-500 mt-1.5 italic">{pkg.notes}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </InfoSection>

          {/* ── Shipment Timeline ── */}
          <InfoSection title="Shipment Timeline" icon={Clock}>
            {(() => {
              const events: { label: string; time: string | null; elapsed: string }[] = [
                { label: 'Order Received',          time: order.created_at,          elapsed: '' },
                { label: 'Assigned to Driver',      time: order.assigned_at,         elapsed: fmtDuration(diffMs(order.assigned_at, order.created_at)) },
                { label: 'Driver Accepted',        time: order.accepted_at,         elapsed: fmtDuration(diffMs(order.accepted_at, order.assigned_at)) },
                { label: 'Driver Arrived at Pickup',time: order.arrived_pickup_at,  elapsed: fmtDuration(diffMs(order.arrived_pickup_at, order.accepted_at)) },
                { label: 'Pickup Completed',       time: order.picked_up_at,        elapsed: fmtDuration(diffMs(order.picked_up_at, order.arrived_pickup_at)) },
                { label: 'Driver Arrived at Delivery', time: order.arrived_delivery_at, elapsed: fmtDuration(diffMs(order.arrived_delivery_at, order.picked_up_at)) },
                { label: 'Delivery Completed',     time: order.completed_at,        elapsed: fmtDuration(diffMs(order.completed_at, order.arrived_delivery_at)) },
                { label: 'Shipment Closed',        time: order.completed_at,        elapsed: fmtDuration(diffMs(order.completed_at, order.created_at)) },
              ];
              return (
                <div className="relative mt-1">
                  <div className="absolute left-[9px] top-2 bottom-2 w-px bg-[#1e2836]" />
                  <div className="space-y-3">
                    {events.map((ev, idx) => {
                      const done = !!ev.time;
                      const isLast = idx === events.length - 1;
                      return (
                        <div key={idx} className="flex items-start gap-3 relative">
                          <div className={cn(
                            'w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center shrink-0 z-10 bg-[#0d1117]',
                            isLast ? 'border-brand-500' : done ? 'border-emerald-500/60' : 'border-[#1e2836]'
                          )}>
                            <div className={cn('w-2 h-2 rounded-full', isLast ? 'bg-brand-500' : done ? 'bg-emerald-500/60' : 'bg-[#1e2836]')} />
                          </div>
                          <div className="flex-1 min-w-0 pb-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={cn('text-xs font-semibold', done ? 'text-dark-200' : 'text-dark-600')}>{ev.label}</span>
                              {ev.elapsed && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-400 font-mono shrink-0">{ev.elapsed}</span>
                              )}
                            </div>
                            <p className="text-[10px] text-dark-500 mt-0.5">{fmtDate(ev.time)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </InfoSection>

          {/* ── Proof of Delivery ── */}
          {hasPOD && (
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 space-y-5">
              <div className="flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                <h3 className="text-xs font-bold text-dark-300 uppercase tracking-wider">Proof of Delivery</h3>
                <span className={cn(
                  'text-[10px] px-2 py-0.5 rounded-full font-bold ml-auto',
                  pod!.confirmation_status === 'confirmed'
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-red-500/10 text-red-400'
                )}>
                  {pod!.confirmation_status}
                </span>
              </div>

              {hasPickup && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Package className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-xs font-semibold text-dark-300">Pickup Evidence</span>
                    {pod!.pickup_at && <span className="text-[10px] text-dark-500 ml-auto">{fmtDate(pod!.pickup_at)}</span>}
                  </div>
                  <PhotoViewer photos={pod!.pickup_photos} label="Pickup Photos" />
                </div>
              )}

              {pod!.delivery_photos.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <ImageIcon className="w-3.5 h-3.5 text-brand-400" />
                    <span className="text-xs font-semibold text-dark-300">Delivery Photos</span>
                    {pod!.delivered_at && <span className="text-[10px] text-dark-500 ml-auto">{fmtDate(pod!.delivered_at)}</span>}
                  </div>
                  <PhotoViewer photos={pod!.delivery_photos} label="Delivery Photos" />
                </div>
              )}

              {hasDelivery && pod!.recipient_signature && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <PenLine className="w-3.5 h-3.5 text-violet-400" />
                    <span className="text-xs font-semibold text-dark-300">Recipient Signature</span>
                  </div>
                  <div className="bg-[#080c12] rounded-xl border border-[#1e2836] p-2">
                    <img src={pod!.recipient_signature} alt="Signature" className="max-h-24 mx-auto" />
                  </div>
                  {pod!.recipient_printed_name && (
                    <p className="mt-2 text-xs text-dark-400">
                      Signed by: <span className="text-white font-medium">{pod!.recipient_printed_name}</span>
                    </p>
                  )}
                </div>
              )}

              {pod!.gps_lat && pod!.gps_lng && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Navigation className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-xs font-semibold text-dark-300">GPS Location at Delivery</span>
                  </div>
                  <div className="flex items-start gap-2 p-3 bg-sky-500/5 border border-sky-500/15 rounded-xl">
                    <MapPin className="w-3.5 h-3.5 text-sky-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-sky-300">{pod!.gps_address || `${pod!.gps_lat}, ${pod!.gps_lng}`}</p>
                      <p className="text-[10px] text-dark-500 font-mono mt-0.5">{pod!.gps_lat.toFixed(6)}, {pod!.gps_lng.toFixed(6)}</p>
                    </div>
                  </div>
                </div>
              )}

              {pod!.driver_notes && (
                <div>
                  <p className="text-xs font-semibold text-dark-400 mb-1.5">Driver Notes</p>
                  <p className="text-xs text-dark-300 leading-relaxed">{pod!.driver_notes}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[#1e2836]">
                {pod!.pickup_at && (
                  <div>
                    <p className="text-[10px] text-dark-600 uppercase tracking-wider">Picked Up</p>
                    <p className="text-xs text-dark-300 mt-0.5">{fmtDate(pod!.pickup_at)}</p>
                  </div>
                )}
                {pod!.delivered_at && (
                  <div>
                    <p className="text-[10px] text-dark-600 uppercase tracking-wider">Delivered</p>
                    <p className="text-xs text-dark-300 mt-0.5">{fmtDate(pod!.delivered_at)}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {!hasPOD && isCompleted && (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-500/5 border border-amber-500/15">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <p className="text-xs text-amber-300">No Proof of Delivery has been recorded for this order.</p>
            </div>
          )}

          {/* Barcode History — always shown */}
          <InfoSection
            title="Barcode History"
            icon={ScanBarcode}
            badge={barcodes.length > 0
              ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 font-bold">{barcodes.length}</span>
              : undefined}
          >
            {barcodes.length === 0 ? (
              <EmptyState icon={ScanBarcode} message="No barcode scans recorded yet" />
            ) : (
              <div className="space-y-2 mt-1">
                {barcodes.map((scan) => (
                  <div key={scan.id} className="flex items-start gap-3 p-2.5 rounded-lg bg-[#080c12] border border-[#1e2836]">
                    <ScanBarcode className="w-3.5 h-3.5 text-dark-500 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono text-white">{scan.barcode_value}</span>
                        <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-semibold capitalize', scanResultBadge(scan.scan_result))}>
                          {scan.scan_result}
                        </span>
                        <span className="text-[10px] text-dark-500 capitalize">{scan.scan_type.replace('_', ' ')}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="text-[11px] text-dark-500">{scan.scanned_by} · {scan.scanned_by_type}</span>
                        {scan.location_label && (
                          <span className="text-[11px] text-dark-500">@ {scan.location_label}</span>
                        )}
                      </div>
                      {scan.notes && <p className="text-[11px] text-dark-500 mt-0.5 italic">{scan.notes}</p>}
                    </div>
                    <span className="text-[10px] text-dark-600 shrink-0 text-right">{fmtDate(scan.scanned_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </InfoSection>

          {/* Attachments — always shown */}
          <InfoSection
            title="Attachments"
            icon={Paperclip}
            badge={attachments.length > 0
              ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 font-bold">{attachments.length}</span>
              : undefined}
          >
            {attachments.length === 0 ? (
              <EmptyState icon={Paperclip} message="No attachments uploaded yet" />
            ) : (
              <div className="space-y-2 mt-1">
                {attachments.map((att) => (
                  <div key={att.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-[#080c12] border border-[#1e2836]">
                    <FileDown className="w-3.5 h-3.5 text-dark-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-white truncate max-w-[180px]">{att.file_name}</span>
                        <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-semibold capitalize', categoryBadge(att.category))}>
                          {att.category}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[11px] text-dark-500">{fmtBytes(att.file_size)}</span>
                        <span className="text-[11px] text-dark-500">· {att.uploaded_by}</span>
                        <span className="text-[11px] text-dark-500">· {fmtDate(att.created_at)}</span>
                      </div>
                      {att.notes && <p className="text-[11px] text-dark-500 mt-0.5 italic">{att.notes}</p>}
                    </div>
                    {att.file_url && (
                      <a
                        href={att.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-brand-400 hover:text-brand-300 transition-colors shrink-0"
                      >
                        Open
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </InfoSection>
        </div>

        {/* ── Right column ── */}
        <div className="space-y-4">

          {/* Delivery Timeline */}
          <InfoSection title="Delivery Timeline" icon={Clock}>
            <Timeline events={timelineEvents} />
          </InfoSection>

          {/* Chain of Custody — driven by barcode scan history */}
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <h3 className="text-xs font-bold text-dark-300 uppercase tracking-wider">Chain of Custody</h3>
              {barcodes.length > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 font-bold">{barcodes.length} event{barcodes.length !== 1 ? 's' : ''}</span>
              )}
            </div>

            {barcodes.length === 0 ? (
              <div className="space-y-2">
                {/* Static checklist when no scans yet */}
                {([
                  { icon: Package,      label: 'Pickup Scan',          done: hasPickup },
                  { icon: ScanBarcode,  label: 'Barcode Scanned',      done: false },
                  { icon: ImageIcon,    label: 'Delivery Photos',      done: hasPOD && pod!.delivery_photos.length > 0 },
                  { icon: PenLine,      label: 'Signature Collected',  done: hasPOD && !!pod!.recipient_signature },
                  { icon: MapPin,       label: 'GPS Location',         done: hasPOD && !!pod!.gps_lat },
                  { icon: Paperclip,    label: 'Attachments',          done: attachments.length > 0 },
                  { icon: CheckCircle2, label: 'Driver Confirmation',  done: hasPOD && pod!.confirmation_status === 'confirmed' },
                ] as { icon: React.ElementType; label: string; done: boolean }[]).map(({ icon: Icon, label, done }) => (
                  <div key={label} className="flex items-center gap-2.5">
                    <div className={cn('w-5 h-5 rounded-full flex items-center justify-center shrink-0', done ? 'bg-emerald-500/15' : 'bg-dark-800')}>
                      <Icon className={cn('w-2.5 h-2.5', done ? 'text-emerald-400' : 'text-dark-600')} />
                    </div>
                    <span className={cn('text-xs', done ? 'text-dark-300' : 'text-dark-600')}>{label}</span>
                    {done && <CheckCircle2 className="w-3 h-3 text-emerald-500 ml-auto" />}
                  </div>
                ))}
              </div>
            ) : (
              <div className="relative">
                {/* Vertical connector line */}
                <div className="absolute left-[9px] top-2 bottom-2 w-px bg-[#1e2836]" />
                <div className="space-y-3">
                  {[...barcodes].reverse().map((scan, idx) => {
                    const isLast = idx === barcodes.length - 1;
                    const pkg = packages.find((p) => p.id === scan.package_id);
                    const scanLabel = SCAN_TYPE_LABELS[scan.scan_type] ?? scan.scan_type.replace(/_/g, ' ');
                    const isSuccess = scan.scan_result === 'success';
                    return (
                      <div key={scan.id} className="flex items-start gap-3 relative">
                        {/* Node */}
                        <div className={cn(
                          'w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center shrink-0 z-10 bg-[#0d1117]',
                          isLast ? 'border-brand-500' : isSuccess ? 'border-emerald-500/60' : 'border-red-500/60'
                        )}>
                          <div className={cn(
                            'w-2 h-2 rounded-full',
                            isLast ? 'bg-brand-500' : isSuccess ? 'bg-emerald-500/60' : 'bg-red-500/60'
                          )} />
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0 pb-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-dark-200 capitalize">{scanLabel}</span>
                            {pkg && (
                              <span className="text-[10px] font-mono text-brand-400 bg-brand-500/10 px-1.5 py-0.5 rounded">
                                Pkg {pkg.sequence}
                              </span>
                            )}
                            <span className={cn(
                              'text-[10px] px-1.5 py-0.5 rounded font-semibold',
                              isSuccess ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                            )}>
                              {scan.scan_result}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-[10px] text-dark-500">
                              {scan.scanned_by}
                              {scan.scanned_by_type ? ` · ${scan.scanned_by_type}` : ''}
                            </span>
                            {scan.location_label && (
                              <span className="text-[10px] text-dark-600">@ {scan.location_label}</span>
                            )}
                          </div>
                          <p className="text-[10px] font-mono text-dark-600 mt-0.5 truncate">{scan.barcode_value}</p>
                        </div>

                        <span className="text-[10px] text-dark-600 shrink-0 pt-0.5">{fmtDate(scan.scanned_at)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* GPS History — always shown */}
          <InfoSection
            title="GPS History"
            icon={Navigation}
            badge={gpsHistory.length > 0
              ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 font-bold">{gpsHistory.length} pts</span>
              : undefined}
          >
            {gpsHistory.length === 0 ? (
              <EmptyState icon={Navigation} message="No GPS points recorded yet" />
            ) : (
              <div className="space-y-1.5 mt-1 max-h-64 overflow-y-auto pr-1">
                {gpsHistory.map((pt) => (
                  <div key={pt.id} className="flex items-start gap-2 py-1.5 border-b border-[#1e2836] last:border-0">
                    <MapPin className="w-3 h-3 text-sky-500 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] text-dark-300 leading-snug truncate">
                        {pt.address || `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}`}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {pt.speed_mph != null && (
                          <span className="text-[10px] text-dark-600">{pt.speed_mph.toFixed(0)} mph</span>
                        )}
                        <span className="text-[10px] text-dark-600 capitalize">{pt.source.replace('_', ' ')}</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-dark-600 shrink-0">{fmtDate(pt.captured_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </InfoSection>

          {/* Activity Log — always shown */}
          <InfoSection
            title="Activity Log"
            icon={Activity}
            badge={activity.length > 0
              ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-dark-700 text-dark-400 font-bold">{activity.length}</span>
              : undefined}
          >
            {activity.length === 0 ? (
              <EmptyState icon={Activity} message="No activity recorded yet" />
            ) : (
              <div className="space-y-0 mt-1 max-h-80 overflow-y-auto pr-1">
                {activity.map((entry) => {
                  const ActorIcon = actorIcon(entry.actor_type);
                  return (
                    <div key={entry.id} className="flex items-start gap-2.5 py-2.5 border-b border-[#1e2836] last:border-0">
                      <div className="w-5 h-5 rounded-full bg-dark-800 flex items-center justify-center shrink-0 mt-0.5">
                        <ActorIcon className="w-2.5 h-2.5 text-dark-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-dark-200 leading-snug">{entry.event_label}</p>
                        {(entry.old_value || entry.new_value) && (
                          <p className="text-[10px] text-dark-600 mt-0.5">
                            {entry.old_value && <span className="line-through mr-1">{entry.old_value}</span>}
                            {entry.new_value && <span className="text-dark-400">{entry.new_value}</span>}
                          </p>
                        )}
                        <p className="text-[10px] text-dark-600 mt-0.5">{entry.actor_name}</p>
                      </div>
                      <span className="text-[10px] text-dark-600 shrink-0">{fmtDate(entry.created_at)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </InfoSection>

          {/* AI Dispatch Recommendation — shown when shipment is unassigned */}
          {order && !order.assigned_driver_name && ['new', 'pending'].includes(order.status) && (
            <AIDispatchRecommendationPanel
              shipment={aiShipment}
              drivers={aiDrivers}
              onSelectDriver={(candidate) => {
                // Navigate to Live Dispatch to complete the assignment
                const actorName = profile
                  ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.email || 'Dispatcher'
                  : 'Dispatcher';
                // Log the recommendation in the activity log
                supabase.from('shipment_activity_log').insert({
                  shipment_id: order.id,
                  event_type: 'ai_recommendation',
                  event_label: `AI recommended driver: ${candidate.driverName} (score: ${candidate.score}/100)`,
                  new_value: `${candidate.driverName} — ${candidate.vehicleCategory}, ${candidate.distanceMiles.toFixed(1)} mi away`,
                  actor_name: actorName,
                  actor_type: 'ai_model',
                }).then(() => {
                  setActivity(prev => [{
                    id: crypto.randomUUID(),
                    event_type: 'ai_recommendation',
                    event_label: `AI recommended driver: ${candidate.driverName} (score: ${candidate.score}/100)`,
                    old_value: null,
                    new_value: `${candidate.driverName} — ${candidate.vehicleCategory}, ${candidate.distanceMiles.toFixed(1)} mi away`,
                    actor_name: actorName,
                    actor_type: 'ai_model',
                    created_at: new Date().toISOString(),
                  }, ...prev]);
                });
              }}
            />
          )}
        </div>
      </div>
    </div>

    {/* ── Shipping Label Modal ── */}
    {labelOpen && packages.length > 0 && order && (
      <ShippingLabelModal
        shipment={{
          orderNumber: order.order_number,
          shipmentNumber: order.shipment_number ?? '',
          trackingNumber: order.tracking_number ?? '',
          vendorCompany: order.vendor_company ?? '',
          pickupContactName: order.pickup_contact_name ?? '',
          pickupAddress: order.pickup_address ?? '',
          recipientName: order.recipient_name ?? '',
          deliveryAddress: order.delivery_address ?? '',
          specialInstructions: order.special_instructions ?? '',
          masterBarcode: order.master_barcode ?? '',
          masterQr: order.master_qr ?? '',
          createdAt: order.created_at,
        }}
        packages={packages.map((p): LabelPackage => ({
          id: p.id,
          sequence: p.sequence,
          description: p.description ?? '',
          quantity: p.quantity,
          weight: p.weight,
          length: p.length,
          width: p.width,
          height: p.height,
          barcodeValue: p.barcode_value ?? '',
          qrValue: p.qr_value ?? '',
          notes: p.notes,
        }))}
        settings={printSettings}
        initialIndex={labelPkgIdx}
        onClose={() => setLabelOpen(false)}
      />
    )}

    {/* ── Document Print Modal ── */}
    {docOpen && order && (
      <ShipmentDocPrint
        docType={docOpen}
        shipment={{
          orderNumber: order.order_number,
          shipmentNumber: order.shipment_number ?? '',
          trackingNumber: order.tracking_number ?? '',
          status: order.status,
          createdAt: order.created_at,
          vendorCompany: order.vendor_company ?? '',
          pickupContactName: order.pickup_contact_name ?? '',
          pickupAddress: order.pickup_address ?? '',
          recipientName: order.recipient_name ?? '',
          recipientPhone: order.recipient_phone ?? '',
          deliveryAddress: order.delivery_address ?? '',
          assignedDriverName: order.assigned_driver_name,
          itemDescription: order.item_description ?? '',
          packageCount: order.package_count ?? 0,
          weight: order.weight ?? '',
          packageSize: order.package_size ?? '',
          specialInstructions: order.special_instructions ?? '',
          priority: order.priority ?? '',
          revenue: order.revenue ?? 0,
          billingReference: order.billing_reference,
          packages: packages.map((p): DocPackage => ({
            id: p.id,
            sequence: p.sequence,
            description: p.description ?? '',
            quantity: p.quantity,
            weight: p.weight,
            length: p.length,
            width: p.width,
            height: p.height,
            notes: p.notes,
            barcodeValue: p.barcode_value ?? '',
            status: p.status ?? 'pending',
          })),
        }}
        logoUrl={printSettings.companyLogoUrl}
        onClose={() => setDocOpen(null)}
      />
    )}
    </>
  );
}
