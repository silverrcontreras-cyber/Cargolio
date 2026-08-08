import { useState, useRef, useEffect } from 'react';
import {
  ScanBarcode, Camera, CircleCheck as CheckCircle2, CircleAlert as AlertCircle,
  Package, Truck, MapPin, Hash, Box, ChevronDown, Navigation, User, Building2,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { SCAN_TYPES, SCAN_TO_PKG_STATUS, SCAN_TO_ORDER_STATUS, PKG_STATUS_LABELS, SCAN_TYPE_LABELS } from '../lib/barcodeUtils';
import { fireAutomationEvent } from '../lib/automationEngine';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Hub {
  id: string;
  name: string;
  code: string;
  city: string;
}

interface FoundPackage {
  packageId: string;
  sequence: number;
  description: string;
  barcodeValue: string;
  currentStatus: string;
  shipmentId: string;
}

interface FoundShipment {
  orderId: string;
  orderNumber: string;
  shipmentNumber: string;
  trackingNumber: string;
  status: string;
  recipientName: string;
  deliveryAddress: string;
  assignedDriverName: string | null;
  vendorCompany: string | null;
  masterBarcode: string | null;
  totalPackages: number;
}

interface ScanResult {
  shipment: FoundShipment;
  package: FoundPackage | null;
  scanType: string;
  newPackageStatus: string | null;
  locationLabel: string | null;
}

interface LocalScanEntry {
  code: string;
  time: string;
  status: 'success' | 'error' | 'not_found';
  scanType: string;
  packageSeq: number | null;
  shipmentNumber: string | null;
  locationLabel: string | null;
}

// Hub-related scan types that should show a hub selector
const HUB_SCAN_TYPES = new Set(['hub_arrival', 'hub_departure', 'hub_to_hub', 'hub_to_driver', 'driver_to_hub']);

// ── Helpers ───────────────────────────────────────────────────────────────────

function statusBadge(status: string): string {
  const map: Record<string, string> = {
    new:               'bg-slate-500/10 text-slate-400',
    pending:           'bg-amber-500/10 text-amber-400',
    pending_acceptance:'bg-brand-500/10 text-brand-400',
    picked_up:         'bg-sky-500/10 text-sky-400',
    in_transit:        'bg-brand-500/10 text-brand-400',
    out_for_delivery:  'bg-indigo-500/10 text-indigo-400',
    delivered:         'bg-emerald-500/10 text-emerald-400',
    completed:         'bg-emerald-500/10 text-emerald-400',
    cancelled:         'bg-dark-600/50 text-dark-400',
    failed:            'bg-red-500/10 text-red-400',
    scheduled:         'bg-violet-500/10 text-violet-400',
  };
  return map[status] ?? map.new;
}

function humanStatus(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Main component ────────────────────────────────────────────────────────────

export default function BarcodeScanner() {
  const { profile } = useAuth();
  const [scanning, setScanning] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [scanType, setScanType] = useState('pickup');
  const [scanTypeOpen, setScanTypeOpen] = useState(false);
  const [selectedHubId, setSelectedHubId] = useState('');
  const [hubs, setHubs] = useState<Hub[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState<ScanResult | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [scanHistory, setScanHistory] = useState<LocalScanEntry[]>([]);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'acquiring' | 'acquired' | 'denied'>('idle');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  void videoRef;

  const actorName = profile
    ? `${profile.first_name} ${profile.last_name}`.trim() || profile.email || 'Unknown'
    : 'Unknown';
  const actorType = profile?.role ?? 'dispatcher';

  // Load active hubs on mount
  useEffect(() => {
    supabase
      .from('hubs')
      .select('id, name, code, city')
      .eq('active', true)
      .order('name')
      .then(({ data }) => setHubs((data ?? []).map((h) => h as Hub)));
  }, []);

  // Clear hub selection when switching to a non-hub scan type
  useEffect(() => {
    if (!HUB_SCAN_TYPES.has(scanType)) setSelectedHubId('');
  }, [scanType]);

  const selectedHub = hubs.find((h) => h.id === selectedHubId) ?? null;

  // Acquire GPS position
  const acquireGps = (): Promise<{ lat: number; lng: number } | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) { resolve(null); return; }
      setGpsStatus('acquiring');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setGpsCoords(coords);
          setGpsStatus('acquired');
          resolve(coords);
        },
        () => {
          setGpsStatus('denied');
          resolve(null);
        },
        { timeout: 5000, enableHighAccuracy: false },
      );
    });
  };

  // Look up barcode in DB — checks package barcodes first, then master/tracking on orders
  const lookupBarcode = async (code: string): Promise<{ shipment: FoundShipment; pkg: FoundPackage | null } | null> => {
    const trimmed = code.trim().toUpperCase();

    // 1. Try matching a package barcode
    const { data: pkgRow } = await supabase
      .from('shipment_packages')
      .select('id, sequence, description, barcode_value, status, shipment_id')
      .ilike('barcode_value', trimmed)
      .maybeSingle();

    const shipmentId = pkgRow?.shipment_id ?? null;

    // 2. Try matching master barcode or tracking number on delivery_orders
    const orderQuery = shipmentId
      ? supabase.from('delivery_orders').select(
          'id, order_number, shipment_number, tracking_number, status, recipient_name, delivery_address, assigned_driver_name, vendor_company, master_barcode, package_count'
        ).eq('id', shipmentId).maybeSingle()
      : supabase.from('delivery_orders').select(
          'id, order_number, shipment_number, tracking_number, status, recipient_name, delivery_address, assigned_driver_name, vendor_company, master_barcode, package_count'
        ).or(`master_barcode.ilike.${trimmed},tracking_number.ilike.${trimmed}`).maybeSingle();

    const { data: orderRow } = await orderQuery;
    if (!orderRow) return null;

    const shipment: FoundShipment = {
      orderId:            orderRow.id,
      orderNumber:        orderRow.order_number,
      shipmentNumber:     orderRow.shipment_number ?? '',
      trackingNumber:     orderRow.tracking_number ?? '',
      status:             orderRow.status,
      recipientName:      orderRow.recipient_name ?? '',
      deliveryAddress:    orderRow.delivery_address ?? '',
      assignedDriverName: orderRow.assigned_driver_name,
      vendorCompany:      orderRow.vendor_company,
      masterBarcode:      orderRow.master_barcode,
      totalPackages:      orderRow.package_count ?? 0,
    };

    const pkg: FoundPackage | null = pkgRow ? {
      packageId:    pkgRow.id,
      sequence:     pkgRow.sequence,
      description:  pkgRow.description ?? '',
      barcodeValue: pkgRow.barcode_value ?? '',
      currentStatus:pkgRow.status ?? 'pending',
      shipmentId:   pkgRow.shipment_id,
    } : null;

    return { shipment, pkg };
  };

  // Record the scan event and update statuses
  const recordScan = async (
    code: string,
    shipment: FoundShipment,
    pkg: FoundPackage | null,
    coords: { lat: number; lng: number } | null,
  ): Promise<{ newPkgStatus: string | null; locationLabel: string | null }> => {
    const newPkgStatus = SCAN_TO_PKG_STATUS[scanType] ?? null;
    const newOrderStatus = SCAN_TO_ORDER_STATUS[scanType] ?? null;
    const scanLabel = SCAN_TYPE_LABELS[scanType] ?? scanType;

    // Derive location label from selected hub (if a hub scan type)
    const locationLabel = selectedHub
      ? `${selectedHub.name}${selectedHub.city ? ` (${selectedHub.city})` : ''}`
      : null;

    // Insert barcode history record
    await supabase.from('shipment_barcode_history').insert({
      shipment_id:     shipment.orderId,
      package_id:      pkg?.packageId ?? null,
      barcode_value:   code.trim(),
      scan_type:       scanType,
      scan_result:     'success',
      scanned_by:      actorName,
      scanned_by_type: actorType,
      location_label:  locationLabel,
      lat:             coords?.lat ?? null,
      lng:             coords?.lng ?? null,
      notes:           null,
    });

    // Insert activity log record
    const pkgLabel = pkg ? ` (Pkg ${pkg.sequence})` : '';
    const hubLabel = locationLabel ? ` @ ${locationLabel}` : '';
    await supabase.from('shipment_activity_log').insert({
      shipment_id: shipment.orderId,
      event_type:  'barcode_scan',
      event_label: `${scanLabel}${pkgLabel}${hubLabel} — ${code.trim()}`,
      old_value:   pkg ? pkg.currentStatus : shipment.status,
      new_value:   pkg ? (newPkgStatus ?? pkg.currentStatus) : (newOrderStatus ?? shipment.status),
      actor_name:  actorName,
      actor_type:  actorType,
      metadata:    {
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
        ...(selectedHub ? { hub_id: selectedHub.id, hub_name: selectedHub.name } : {}),
      },
    });

    // Record GPS history if coordinates available
    if (coords) {
      await supabase.from('shipment_gps_history').insert({
        shipment_id: shipment.orderId,
        lat:         coords.lat,
        lng:         coords.lng,
        address:     locationLabel,
        speed_mph:   null,
        heading:     null,
        source:      'barcode_scan',
      });
    }

    // Update package status
    if (pkg && newPkgStatus) {
      await supabase
        .from('shipment_packages')
        .update({ status: newPkgStatus })
        .eq('id', pkg.packageId);
    }

    // Update order status
    const orderUpdates: Record<string, unknown> = {};
    if (newOrderStatus) orderUpdates.status = newOrderStatus;

    // Update current hub on the order when arriving at / departing from a hub
    if (selectedHub) {
      if (scanType === 'hub_arrival' || scanType === 'hub_to_hub' || scanType === 'driver_to_hub') {
        orderUpdates.current_hub_id = selectedHub.id;
        orderUpdates.current_hub_name = selectedHub.name;
      } else if (scanType === 'hub_departure' || scanType === 'hub_to_driver') {
        // Shipment is leaving the hub — clear hub assignment
        orderUpdates.current_hub_id = null;
        orderUpdates.current_hub_name = '';
      }
    }

    if (Object.keys(orderUpdates).length > 0) {
      await supabase
        .from('delivery_orders')
        .update(orderUpdates)
        .eq('id', shipment.orderId);
    }

    return { newPkgStatus, locationLabel };
  };

  const handleScan = async (code: string) => {
    if (!code.trim()) return;
    setLoading(true);
    setNotFound(null);
    setLastResult(null);

    const coords = gpsCoords ?? await acquireGps();
    const found = await lookupBarcode(code);

    if (!found) {
      setNotFound(code.trim());
      setScanHistory((prev) => [
        { code: code.trim(), time: new Date().toLocaleTimeString(), status: 'not_found', scanType, packageSeq: null, shipmentNumber: null, locationLabel: null },
        ...prev.slice(0, 29),
      ]);
      setLoading(false);
      return;
    }

    const { newPkgStatus, locationLabel } = await recordScan(code, found.shipment, found.pkg, coords);

    // Fire automation rules for this scan event
    if (profile?.tenant_id) {
      // Map specific scan types to their automation trigger events
      const triggerMap: Record<string, string> = {
        pickup:               'pickup_completed',
        driver_pickup_confirm:'driver_pickup_confirm',
        delivery:             'delivery_completed',
        return:               'return_scanned',
        exception:            'exception_occurred',
        hub_arrival:          'hub_arrival',
        hub_departure:        'hub_departure',
        hub_to_hub:           'hub_arrival',
        driver_to_hub:        'hub_arrival',
        hub_to_driver:        'hub_departure',
        driver_transfer:      'barcode_scanned',
      };
      const automationTrigger = triggerMap[scanType] ?? 'barcode_scanned';
      fireAutomationEvent(automationTrigger, {
        tenantId:       profile.tenant_id,
        actorName,
        actorType,
        shipmentId:     found.shipment.orderId,
        shipmentNumber: found.shipment.shipmentNumber || found.shipment.orderNumber,
        orderNumber:    found.shipment.orderNumber,
        driverName:     found.shipment.assignedDriverName ?? undefined,
        hubName:        selectedHub?.name,
        scanType,
      }).catch(() => {/* non-fatal */});
    }

    const result: ScanResult = {
      shipment:          found.shipment,
      package:           found.pkg,
      scanType,
      newPackageStatus:  newPkgStatus,
      locationLabel,
    };

    setLastResult(result);
    setScanHistory((prev) => [
      {
        code:           code.trim(),
        time:           new Date().toLocaleTimeString(),
        status:         'success',
        scanType,
        packageSeq:     found.pkg?.sequence ?? null,
        shipmentNumber: found.shipment.shipmentNumber || found.shipment.orderNumber,
        locationLabel,
      },
      ...prev.slice(0, 29),
    ]);
    setLoading(false);
  };

  const startScan = () => {
    setScanning(true);
    setTimeout(() => setScanning(false), 2000);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualInput.trim()) {
      handleScan(manualInput.trim());
      setManualInput('');
    }
  };

  const selectedScanTypeLabel = SCAN_TYPES.find((t) => t.value === scanType)?.label ?? 'Select Type';
  const isHubScanType = HUB_SCAN_TYPES.has(scanType);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Barcode Scanner</h1>
        <p className="text-dark-400 text-sm mt-0.5">Scan package barcodes to update delivery status and record chain of custody</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── Left: Scanner ── */}
        <div className="space-y-4">

          {/* Camera area */}
          <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-6">
            <div className="aspect-video bg-dark-800 rounded-lg relative overflow-hidden flex items-center justify-center">
              {scanning ? (
                <div className="text-center">
                  <div className="w-16 h-16 rounded-full border-4 border-brand-500/30 border-t-brand-500 animate-spin mx-auto mb-3" />
                  <p className="text-sm text-dark-300">Scanning...</p>
                </div>
              ) : (
                <div className="text-center">
                  <ScanBarcode className="w-12 h-12 text-dark-600 mx-auto mb-3" />
                  <p className="text-sm text-dark-400">Camera preview will appear here</p>
                </div>
              )}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/2 left-1/4 right-1/4 h-px bg-brand-500/50 animate-pulse" />
                <div className="absolute top-1/4 bottom-1/4 left-1/2 w-px bg-brand-500/50 animate-pulse" />
                <div className="absolute top-4 left-4 w-8 h-8 border-l-2 border-t-2 border-brand-500" />
                <div className="absolute top-4 right-4 w-8 h-8 border-r-2 border-t-2 border-brand-500" />
                <div className="absolute bottom-4 left-4 w-8 h-8 border-l-2 border-b-2 border-brand-500" />
                <div className="absolute bottom-4 right-4 w-8 h-8 border-r-2 border-b-2 border-brand-500" />
              </div>
            </div>

            <div className="flex gap-3 mt-4">
              <button
                onClick={startScan}
                disabled={scanning || loading}
                className={cn(
                  'flex-1 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors',
                  scanning || loading
                    ? 'bg-dark-700 text-dark-400 cursor-not-allowed'
                    : 'bg-brand-500 text-dark-950 hover:bg-brand-400'
                )}
              >
                <Camera className="w-4 h-4" />
                {scanning ? 'Scanning...' : 'Start Camera Scan'}
              </button>
            </div>

            {/* Scan type picker */}
            <div className="mt-4 pt-4 border-t border-dark-700/50">
              <p className="text-xs text-dark-500 mb-2">Scan Type</p>
              <div className="relative">
                <button
                  onClick={() => setScanTypeOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white hover:border-brand-500/40 transition-all"
                >
                  <span>{selectedScanTypeLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-dark-500" />
                </button>
                {scanTypeOpen && (
                  <div className="absolute top-10 left-0 right-0 z-20 bg-dark-900 border border-dark-700/60 rounded-xl shadow-2xl py-1 max-h-52 overflow-y-auto">
                    {SCAN_TYPES.map((t) => (
                      <button
                        key={t.value}
                        onClick={() => { setScanType(t.value); setScanTypeOpen(false); }}
                        className={cn(
                          'w-full text-left px-4 py-2 text-xs transition-colors',
                          scanType === t.value
                            ? 'bg-brand-500/15 text-brand-300 font-semibold'
                            : 'text-dark-200 hover:bg-dark-800 hover:text-white'
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Hub selector — only shown for hub-related scan types */}
              {isHubScanType && (
                <div className="mt-3">
                  <p className="text-xs text-dark-500 mb-1.5 flex items-center gap-1.5">
                    <Building2 className="w-3 h-3" />
                    Select Hub Location
                  </p>
                  {hubs.length === 0 ? (
                    <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
                      No active hubs found. Add hubs in Hub Management first.
                    </p>
                  ) : (
                    <div className="relative">
                      <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                      <select
                        value={selectedHubId}
                        onChange={(e) => setSelectedHubId(e.target.value)}
                        className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 pl-9 pr-8 text-sm text-white outline-none focus:border-brand-500/50 transition-all appearance-none"
                      >
                        <option value="">— Select hub (optional) —</option>
                        {hubs.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}{h.city ? ` · ${h.city}` : ''}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                    </div>
                  )}
                  {selectedHub && (
                    <p className="text-[11px] text-brand-400 mt-1.5 flex items-center gap-1">
                      <Building2 className="w-3 h-3" />
                      Location will be recorded as: {selectedHub.name}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Manual input */}
            <div className="mt-3">
              <p className="text-xs text-dark-500 mb-2">Enter barcode or tracking number manually</p>
              <form onSubmit={handleManualSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="e.g. CGLO-TRK9XA2B3C-P001"
                  disabled={loading}
                  className="flex-1 bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={loading || !manualInput.trim()}
                  className={cn(
                    'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
                    loading || !manualInput.trim()
                      ? 'bg-dark-700 text-dark-500 cursor-not-allowed'
                      : 'bg-dark-700 text-dark-200 hover:bg-dark-600 hover:text-white'
                  )}
                >
                  {loading ? '...' : 'Scan'}
                </button>
              </form>
            </div>

            {/* GPS indicator */}
            <div className="mt-3 flex items-center gap-2">
              <Navigation className={cn('w-3 h-3', gpsStatus === 'acquired' ? 'text-emerald-400' : gpsStatus === 'acquiring' ? 'text-amber-400' : 'text-dark-600')} />
              <span className="text-[11px] text-dark-500">
                {gpsStatus === 'acquired' && gpsCoords
                  ? `GPS: ${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)}`
                  : gpsStatus === 'acquiring' ? 'Acquiring GPS...'
                  : gpsStatus === 'denied' ? 'GPS unavailable'
                  : 'GPS will be captured on scan'}
              </span>
            </div>
          </div>

          {/* Scan history */}
          <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-white mb-3">Session Scan Log</h3>
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {scanHistory.length === 0 ? (
                <p className="text-sm text-dark-500 text-center py-4">No scans this session</p>
              ) : (
                scanHistory.map((scan, idx) => (
                  <div key={idx} className="flex items-start gap-2 p-2 rounded-lg bg-dark-800/50">
                    {scan.status === 'success'
                      ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      : <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                    }
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-dark-200 font-mono truncate">{scan.code}</p>
                      <p className="text-[10px] text-dark-500">
                        {SCAN_TYPE_LABELS[scan.scanType] ?? scan.scanType}
                        {scan.packageSeq !== null ? ` · Pkg #${scan.packageSeq}` : ''}
                        {scan.shipmentNumber ? ` · ${scan.shipmentNumber}` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] text-dark-600 shrink-0">{scan.time}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Right: Scan result ── */}
        <div>
          {loading ? (
            <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-10 flex flex-col items-center justify-center gap-3">
              <div className="w-10 h-10 rounded-full border-4 border-brand-500/30 border-t-brand-500 animate-spin" />
              <p className="text-sm text-dark-400">Looking up barcode...</p>
            </div>
          ) : lastResult ? (
            <ScanResultCard result={lastResult} />
          ) : notFound ? (
            <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-8 text-center">
              <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-7 h-7 text-red-400" />
              </div>
              <p className="text-base font-semibold text-white">Barcode Not Found</p>
              <p className="text-sm text-dark-400 mt-1.5">
                No package or shipment found for{' '}
                <span className="font-mono text-dark-200">{notFound}</span>
              </p>
              <p className="text-xs text-dark-600 mt-3">
                Verify the barcode matches a Cargolio package or master shipment barcode.
              </p>
            </div>
          ) : (
            <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-8 text-center">
              <div className="w-14 h-14 rounded-full bg-dark-800 flex items-center justify-center mx-auto mb-4">
                <ScanBarcode className="w-7 h-7 text-dark-600" />
              </div>
              <p className="text-base font-semibold text-white">Ready to Scan</p>
              <p className="text-sm text-dark-400 mt-1.5">
                Select a scan type, then scan a barcode or enter one manually.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Scan Result Card ──────────────────────────────────────────────────────────

function ScanResultCard({ result }: { result: ScanResult }) {
  const { shipment, package: pkg, scanType, newPackageStatus, locationLabel } = result;
  const scanLabel = SCAN_TYPE_LABELS[scanType] ?? scanType;

  return (
    <div className="bg-dark-900 border border-dark-700/50 rounded-xl overflow-hidden">
      {/* Success banner */}
      <div className="flex items-center gap-3 px-5 py-4 bg-emerald-500/8 border-b border-emerald-500/20">
        <div className="w-9 h-9 rounded-full bg-emerald-500/15 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white">Scan Recorded</p>
          <p className="text-xs text-dark-400">
            {scanLabel}{locationLabel ? ` @ ${locationLabel}` : ''} · {new Date().toLocaleTimeString()}
          </p>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
          SUCCESS
        </span>
      </div>

      <div className="p-5 space-y-4">
        {/* Package info (if package-level scan) */}
        {pkg && (
          <div className="flex items-start gap-3 p-3 rounded-lg bg-dark-800/60 border border-dark-700/40">
            <Box className="w-4 h-4 text-brand-400 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold font-mono text-brand-400 bg-brand-500/10 px-1.5 py-0.5 rounded">
                  Pkg {pkg.sequence}
                </span>
                <span className="text-xs text-white font-medium">{pkg.description || 'Package'}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] font-mono text-dark-500">{pkg.barcodeValue}</span>
                {newPackageStatus && (
                  <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-semibold', PKG_STATUS_LABELS[newPackageStatus]?.color ?? '')}>
                    {PKG_STATUS_LABELS[newPackageStatus]?.label ?? newPackageStatus}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Shipment info */}
        <div className="space-y-2.5">
          <DetailRow icon={Hash} label="Order" value={shipment.orderNumber} mono />
          {shipment.shipmentNumber && (
            <DetailRow icon={Hash} label="Shipment" value={shipment.shipmentNumber} mono />
          )}
          {shipment.trackingNumber && (
            <DetailRow icon={ScanBarcode} label="Tracking" value={shipment.trackingNumber} mono />
          )}
          {shipment.recipientName && (
            <DetailRow icon={User} label="Recipient" value={shipment.recipientName} />
          )}
          {shipment.deliveryAddress && (
            <DetailRow icon={MapPin} label="Deliver to" value={shipment.deliveryAddress} />
          )}
          {locationLabel && (
            <DetailRow icon={Building2} label="Scan location" value={locationLabel} />
          )}
          {shipment.assignedDriverName && (
            <DetailRow icon={Truck} label="Driver" value={shipment.assignedDriverName} />
          )}
          {shipment.vendorCompany && (
            <DetailRow icon={Package} label="Sender" value={shipment.vendorCompany} />
          )}
        </div>

        {/* Current shipment status */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-dark-800/40 border border-dark-700/30">
          <span className="text-xs text-dark-500">Shipment Status</span>
          <span className={cn('text-xs px-2.5 py-0.5 rounded-full font-semibold capitalize', statusBadge(shipment.status))}>
            {humanStatus(shipment.status)}
          </span>
        </div>

        {shipment.totalPackages > 0 && (
          <p className="text-[11px] text-dark-600 text-center">
            {shipment.totalPackages} package{shipment.totalPackages !== 1 ? 's' : ''} in this shipment
          </p>
        )}
      </div>
    </div>
  );
}

function DetailRow({ icon: Icon, label, value, mono }: { icon: React.ElementType; label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="w-3.5 h-3.5 text-dark-500 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <span className="text-[10px] text-dark-500">{label}</span>
        <p className={cn('text-xs text-dark-200 leading-snug', mono && 'font-mono')}>{value}</p>
      </div>
    </div>
  );
}
