import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ArrowRight, Building2, Truck, X, Check, Loader as Loader2, Search, Clock, CircleCheck as CheckCircle2, Circle as XCircle, ChevronDown, TriangleAlert as AlertTriangle, ScanLine, MapPin } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { fireAutomationEvent } from '../lib/automationEngine';

// ── Types ──────────────────────────────────────────────────────────────────

interface Hub {
  id: string;
  name: string;
  code: string;
  city: string;
  active: boolean;
}

interface Driver {
  id: string;
  full_name: string;
  vehicle_types: string[];
}

interface Shipment {
  id: string;
  order_number: string;
  shipment_number: string | null;
  tracking_number: string | null;
  recipient_name: string;
  delivery_address: string;
  status: string;
  current_hub_name: string | null;
  assigned_driver_name: string | null;
}

interface Transfer {
  id: string;
  shipment_id: string;
  transfer_type: 'driver_to_hub' | 'hub_to_driver' | 'hub_to_hub' | 'driver_to_driver';
  from_driver_name: string;
  from_hub_name: string;
  to_driver_name: string;
  to_hub_name: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  initiated_by: string;
  confirmed_by: string;
  barcode_value: string | null;
  notes: string | null;
  scheduled_at: string | null;
  initiated_at: string;
  completed_at: string | null;
  // joined from delivery_orders
  order_number?: string;
  shipment_number?: string | null;
  tracking_number?: string | null;
  recipient_name?: string;
}

type TransferType = Transfer['transfer_type'];

const TRANSFER_TYPE_LABELS: Record<TransferType, string> = {
  driver_to_hub: 'Driver → Hub',
  hub_to_driver: 'Hub → Driver',
  hub_to_hub: 'Hub → Hub',
  driver_to_driver: 'Driver → Driver',
};

const STATUS_STYLES: Record<Transfer['status'], string> = {
  pending:     'bg-amber-500/10 text-amber-400 border-amber-500/20',
  in_progress: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  completed:   'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  cancelled:   'bg-red-500/10 text-red-400 border-red-500/20',
};

// ── Create Transfer Modal ──────────────────────────────────────────────────

interface CreateTransferModalProps {
  hubs: Hub[];
  drivers: Driver[];
  onClose: () => void;
  onCreated: (transfer: Transfer) => void;
}

function CreateTransferModal({ hubs, drivers, onClose, onCreated }: CreateTransferModalProps) {
  const { profile } = useAuth();
  const actorName = profile
    ? ((profile as unknown as Record<string, unknown>).full_name as string | undefined)
      ?? profile.email
      ?? 'Dispatcher'
    : 'Dispatcher';

  const [transferType, setTransferType] = useState<TransferType>('hub_to_driver');

  // Source / destination selection
  const [fromHubId, setFromHubId] = useState('');
  const [fromDriverId, setFromDriverId] = useState('');
  const [toHubId, setToHubId] = useState('');
  const [toDriverId, setToDriverId] = useState('');

  // Shipment search
  const [shipmentQuery, setShipmentQuery] = useState('');
  const [shipmentResults, setShipmentResults] = useState<Shipment[]>([]);
  const [shipmentSearching, setShipmentSearching] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);

  const [notes, setNotes] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function searchShipments(q: string) {
    if (!q.trim()) { setShipmentResults([]); return; }
    setShipmentSearching(true);
    const { data } = await supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, tracking_number, recipient_name, delivery_address, status, current_hub_name, assigned_driver_name')
      .or(`order_number.ilike.%${q}%,shipment_number.ilike.%${q}%,tracking_number.ilike.%${q}%,recipient_name.ilike.%${q}%`)
      .not('status', 'in', '("delivered","completed","cancelled")')
      .limit(8);
    setShipmentSearching(false);
    setShipmentResults((data ?? []).map((r) => r as Shipment));
  }

  useEffect(() => {
    const t = setTimeout(() => searchShipments(shipmentQuery), 350);
    return () => clearTimeout(t);
  }, [shipmentQuery]);

  function fromName(): string {
    if (transferType === 'hub_to_driver' || transferType === 'hub_to_hub') {
      return hubs.find((h) => h.id === fromHubId)?.name || '';
    }
    return drivers.find((d) => d.id === fromDriverId)?.full_name || '';
  }

  function toName(): string {
    if (transferType === 'driver_to_hub' || transferType === 'hub_to_hub') {
      return hubs.find((h) => h.id === toHubId)?.name || '';
    }
    return drivers.find((d) => d.id === toDriverId)?.full_name || '';
  }

  function isValid(): boolean {
    if (!selectedShipment) return false;
    if ((transferType === 'hub_to_driver' || transferType === 'hub_to_hub') && !fromHubId) return false;
    if ((transferType === 'driver_to_hub' || transferType === 'driver_to_driver') && !fromDriverId) return false;
    if ((transferType === 'driver_to_hub' || transferType === 'hub_to_hub') && !toHubId) return false;
    if ((transferType === 'hub_to_driver' || transferType === 'driver_to_driver') && !toDriverId) return false;
    return true;
  }

  async function handleCreate() {
    if (!isValid() || !selectedShipment) return;
    setSaving(true);
    setError('');

    const payload = {
      tenant_id: profile?.tenant_id,
      shipment_id: selectedShipment.id,
      transfer_type: transferType,
      from_hub_id: (transferType === 'hub_to_driver' || transferType === 'hub_to_hub') ? fromHubId : null,
      from_hub_name: (transferType === 'hub_to_driver' || transferType === 'hub_to_hub') ? (hubs.find((h) => h.id === fromHubId)?.name || '') : '',
      from_driver_id: (transferType === 'driver_to_hub' || transferType === 'driver_to_driver') ? fromDriverId : null,
      from_driver_name: (transferType === 'driver_to_hub' || transferType === 'driver_to_driver') ? (drivers.find((d) => d.id === fromDriverId)?.full_name || '') : '',
      to_hub_id: (transferType === 'driver_to_hub' || transferType === 'hub_to_hub') ? toHubId : null,
      to_hub_name: (transferType === 'driver_to_hub' || transferType === 'hub_to_hub') ? (hubs.find((h) => h.id === toHubId)?.name || '') : '',
      to_driver_id: (transferType === 'hub_to_driver' || transferType === 'driver_to_driver') ? toDriverId : null,
      to_driver_name: (transferType === 'hub_to_driver' || transferType === 'driver_to_driver') ? (drivers.find((d) => d.id === toDriverId)?.full_name || '') : '',
      status: 'pending' as const,
      initiated_by: actorName,
      initiated_by_type: profile?.role || 'dispatcher',
      notes: notes.trim() || null,
      scheduled_at: scheduledAt || null,
    };

    const { data, error: insertErr } = await supabase
      .from('transfers')
      .insert(payload)
      .select()
      .maybeSingle();

    if (insertErr) { setError(insertErr.message); setSaving(false); return; }

    // Record in activity log
    if (data) {
      const dest = toName();
      const src = fromName();
      await supabase.from('shipment_activity_log').insert({
        shipment_id: selectedShipment.id,
        tenant_id: profile?.tenant_id,
        event_type: 'transfer_created',
        event_label: `Transfer initiated: ${TRANSFER_TYPE_LABELS[transferType]} — ${src} → ${dest}`,
        actor_name: actorName,
        actor_type: profile?.role || 'dispatcher',
        metadata: { transfer_id: data.id, transfer_type: transferType, from: src, to: dest },
      });

      // Update current_hub_name on delivery_order when destination is a hub
      if (transferType === 'driver_to_hub' || transferType === 'hub_to_hub') {
        const hubName = hubs.find((h) => h.id === toHubId)?.name || '';
        await supabase
          .from('delivery_orders')
          .update({ current_hub_id: toHubId, current_hub_name: hubName })
          .eq('id', selectedShipment.id);
      }
    }

    setSaving(false);
    if (data) {
      // Fire automation rule for transfer_created
      if (profile?.tenant_id) {
        fireAutomationEvent('transfer_created', {
          tenantId:       profile.tenant_id,
          actorName,
          actorType:      profile.role || 'dispatcher',
          shipmentId:     selectedShipment.id,
          shipmentNumber: selectedShipment.shipment_number ?? selectedShipment.order_number,
          orderNumber:    selectedShipment.order_number,
          hubName:        toName(),
          transferType,
          extra: { from: fromName(), to: toName() },
        }).catch(() => {/* non-fatal */});
      }
      onCreated({
        ...data as Transfer,
        order_number: selectedShipment.order_number,
        shipment_number: selectedShipment.shipment_number,
        tracking_number: selectedShipment.tracking_number,
        recipient_name: selectedShipment.recipient_name,
      });
    }
  }

  const activeHubs = hubs.filter((h) => h.active);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-lg shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center">
              <ArrowRight className="w-4 h-4 text-brand-400" />
            </div>
            <h2 className="text-sm font-semibold text-white">Create Transfer</h2>
          </div>
          <button onClick={onClose} className="text-dark-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{error}</div>
          )}

          {/* Transfer type */}
          <div>
            <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-2">Transfer Type</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.entries(TRANSFER_TYPE_LABELS) as [TransferType, string][]).map(([val, label]) => (
                <button key={val} onClick={() => { setTransferType(val); setFromHubId(''); setFromDriverId(''); setToHubId(''); setToDriverId(''); }}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all text-left',
                    transferType === val
                      ? 'bg-brand-500/10 border-brand-500/30 text-brand-300'
                      : 'bg-[#080c12] border-[#1e2836] text-dark-400 hover:border-[#253040] hover:text-dark-200',
                  )}
                >
                  {val.includes('hub') ? <Building2 className="w-3.5 h-3.5 shrink-0" /> : <Truck className="w-3.5 h-3.5 shrink-0" />}
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Shipment search */}
          <div>
            <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-2">Shipment</p>
            {selectedShipment ? (
              <div className="flex items-start justify-between p-3 bg-brand-500/5 border border-brand-500/20 rounded-xl">
                <div>
                  <p className="text-xs font-semibold text-white">{selectedShipment.order_number}</p>
                  <p className="text-[11px] text-dark-400 mt-0.5">{selectedShipment.recipient_name}</p>
                  <p className="text-[11px] text-dark-500 mt-0.5 flex items-center gap-1">
                    <MapPin className="w-3 h-3" />{selectedShipment.delivery_address?.slice(0, 50)}
                  </p>
                </div>
                <button onClick={() => setSelectedShipment(null)} className="text-dark-500 hover:text-white transition-colors ml-2 shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-400" />
                <input
                  type="text"
                  placeholder="Search by order #, shipment #, tracking, or recipient..."
                  value={shipmentQuery}
                  onChange={(e) => setShipmentQuery(e.target.value)}
                  className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all"
                />
                {shipmentSearching && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-400 animate-spin" />
                )}
                {shipmentResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-[#0d1117] border border-[#1e2836] rounded-xl shadow-xl z-10 overflow-hidden">
                    {shipmentResults.map((s) => (
                      <button key={s.id} onClick={() => { setSelectedShipment(s); setShipmentQuery(''); setShipmentResults([]); }}
                        className="w-full px-3 py-2.5 text-left hover:bg-[#1e2836] transition-colors border-b border-[#1a2030] last:border-0">
                        <p className="text-xs font-semibold text-white">{s.order_number}</p>
                        <p className="text-[11px] text-dark-400">{s.recipient_name} · {s.status}</p>
                        {s.current_hub_name && (
                          <p className="text-[11px] text-brand-400 flex items-center gap-1 mt-0.5">
                            <Building2 className="w-3 h-3" /> Currently at: {s.current_hub_name}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* From / To selectors */}
          <div className="grid grid-cols-2 gap-4">
            {/* FROM */}
            <div>
              <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-2">From</p>
              {(transferType === 'hub_to_driver' || transferType === 'hub_to_hub') ? (
                <div className="relative">
                  <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                  <select value={fromHubId} onChange={(e) => setFromHubId(e.target.value)}
                    className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-8 text-sm text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                    <option value="">Select hub</option>
                    {activeHubs.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                </div>
              ) : (
                <div className="relative">
                  <Truck className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                  <select value={fromDriverId} onChange={(e) => setFromDriverId(e.target.value)}
                    className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-8 text-sm text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                    <option value="">Select driver</option>
                    {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                </div>
              )}
            </div>

            {/* TO */}
            <div>
              <p className="text-[11px] font-semibold text-dark-500 uppercase tracking-wider mb-2">To</p>
              {(transferType === 'driver_to_hub' || transferType === 'hub_to_hub') ? (
                <div className="relative">
                  <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                  <select value={toHubId} onChange={(e) => setToHubId(e.target.value)}
                    className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-8 text-sm text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                    <option value="">Select hub</option>
                    {activeHubs.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                </div>
              ) : (
                <div className="relative">
                  <Truck className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                  <select value={toDriverId} onChange={(e) => setToDriverId(e.target.value)}
                    className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-8 text-sm text-white outline-none focus:border-brand-500/50 transition-all appearance-none">
                    <option value="">Select driver</option>
                    {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
                </div>
              )}
            </div>
          </div>

          {/* Schedule + notes */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-dark-400 mb-1.5">Scheduled Date/Time (optional)</label>
              <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-brand-500/50 transition-all" />
            </div>
            <div>
              <label className="block text-[11px] text-dark-400 mb-1.5">Notes (optional)</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="Any special instructions..."
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
            </div>
          </div>
        </div>

        <div className="flex gap-3 px-6 py-4 border-t border-[#1e2836]">
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-[#080c12] border border-[#1e2836] text-dark-300 hover:text-white text-sm font-semibold transition-colors">
            Cancel
          </button>
          <button onClick={handleCreate} disabled={saving || !isValid()}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Create Transfer
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Complete Transfer Modal ────────────────────────────────────────────────

interface CompleteTransferModalProps {
  transfer: Transfer;
  onClose: () => void;
  onCompleted: (id: string) => void;
}

function CompleteTransferModal({ transfer, onClose, onCompleted }: CompleteTransferModalProps) {
  const { profile } = useAuth();
  const actorName = profile
    ? ((profile as unknown as Record<string, unknown>).full_name as string | undefined)
      ?? profile.email
      ?? 'Dispatcher'
    : 'Dispatcher';
  const [barcodeValue, setBarcodeValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleComplete() {
    setSaving(true);
    setError('');

    const now = new Date().toISOString();
    const { error: updateErr } = await supabase
      .from('transfers')
      .update({
        status: 'completed',
        confirmed_by: actorName,
        confirmed_by_type: profile?.role || 'dispatcher',
        barcode_value: barcodeValue.trim() || null,
        completed_at: now,
      })
      .eq('id', transfer.id);

    if (updateErr) { setError(updateErr.message); setSaving(false); return; }

    // Record in activity log
    await supabase.from('shipment_activity_log').insert({
      shipment_id: transfer.shipment_id,
      tenant_id: profile?.tenant_id,
      event_type: 'transfer_completed',
      event_label: `Transfer completed: ${TRANSFER_TYPE_LABELS[transfer.transfer_type]} — confirmed by ${actorName}${barcodeValue ? ` (scan: ${barcodeValue.trim()})` : ''}`,
      actor_name: actorName,
      actor_type: profile?.role || 'dispatcher',
      metadata: {
        transfer_id: transfer.id,
        barcode_value: barcodeValue.trim() || null,
        from: transfer.from_hub_name || transfer.from_driver_name,
        to: transfer.to_hub_name || transfer.to_driver_name,
      },
    });

    // If confirmed scan value matches, also record a barcode history entry
    if (barcodeValue.trim()) {
      await supabase.from('shipment_barcode_history').insert({
        shipment_id: transfer.shipment_id,
        tenant_id: profile?.tenant_id,
        barcode_value: barcodeValue.trim().toUpperCase(),
        scan_type: transfer.transfer_type === 'driver_to_hub' || transfer.transfer_type === 'hub_to_hub'
          ? 'hub_arrival'
          : 'driver_transfer',
        scan_result: 'success',
        scanned_by: actorName,
        scanned_by_type: profile?.role || 'dispatcher',
        location_label: transfer.to_hub_name || transfer.to_driver_name || null,
      });
    }

    setSaving(false);
    // Fire automation rule for transfer_completed
    if (profile?.tenant_id) {
      fireAutomationEvent('transfer_completed', {
        tenantId:       profile.tenant_id,
        actorName,
        actorType:      profile.role || 'dispatcher',
        shipmentId:     transfer.shipment_id,
        shipmentNumber: transfer.shipment_number ?? transfer.order_number ?? '',
        orderNumber:    transfer.order_number ?? '',
        hubName:        transfer.to_hub_name || transfer.from_hub_name || undefined,
        transferType:   transfer.transfer_type,
        extra: {
          from: transfer.from_hub_name || transfer.from_driver_name,
          to:   transfer.to_hub_name || transfer.to_driver_name,
        },
      }).catch(() => {/* non-fatal */});
    }
    onCompleted(transfer.id);
  }

  const dest = transfer.to_hub_name || transfer.to_driver_name;
  const src = transfer.from_hub_name || transfer.from_driver_name;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-sm shadow-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Complete Transfer</p>
            <p className="text-[11px] text-dark-500">{src} → {dest}</p>
          </div>
        </div>

        <div className="space-y-3 mb-5">
          <div className="px-3 py-2.5 bg-[#080c12] border border-[#1e2836] rounded-xl space-y-1">
            <p className="text-[10px] text-dark-500 uppercase tracking-wider">Transfer</p>
            <p className="text-xs text-white font-semibold">{TRANSFER_TYPE_LABELS[transfer.transfer_type]}</p>
            <p className="text-[11px] text-dark-400">{transfer.order_number || `Transfer ${transfer.id.slice(0, 8)}`}</p>
          </div>

          <div>
            <label className="block text-[11px] text-dark-400 mb-1.5">Confirm with Barcode Scan (optional)</label>
            <div className="relative">
              <ScanLine className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500 pointer-events-none" />
              <input
                value={barcodeValue}
                onChange={(e) => setBarcodeValue(e.target.value.toUpperCase())}
                placeholder="Scan or enter barcode..."
                className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all font-mono"
                autoFocus
              />
            </div>
            <p className="text-[10px] text-dark-500 mt-1">Scanning the barcode records the confirmation in the shipment's Chain of Custody and Barcode History.</p>
          </div>

          {error && <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">{error}</div>}
        </div>

        <div className="flex gap-3">
          <button onClick={onClose}
            className="flex-1 py-2 rounded-xl bg-[#080c12] border border-[#1e2836] text-dark-300 hover:text-white text-xs font-semibold transition-colors">
            Cancel
          </button>
          <button onClick={handleComplete} disabled={saving}
            className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            Mark Complete
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Transfers Page ────────────────────────────────────────────────────

function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

export default function Transfers() {
  const navigate = useNavigate();
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [hubs, setHubs] = useState<Hub[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Transfer['status']>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransferType>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [completeTransfer, setCompleteTransfer] = useState<Transfer | null>(null);

  useEffect(() => {
    async function load() {
      const [{ data: tData }, { data: hData }, { data: dData }] = await Promise.all([
        supabase
          .from('transfers')
          .select(`
            *,
            delivery_orders!shipment_id(order_number, shipment_number, tracking_number, recipient_name)
          `)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase.from('hubs').select('id, name, code, city, active').eq('active', true).order('name'),
        supabase.from('driver_profiles').select('id, full_name, vehicle_types').eq('active', true).order('full_name'),
      ]);

      setTransfers(
        (tData ?? []).map((r) => {
          const order = (r as Record<string, unknown>).delivery_orders as Record<string, unknown> | null;
          return {
            ...(r as Transfer),
            order_number: (order?.order_number as string) || '',
            shipment_number: (order?.shipment_number as string) || null,
            tracking_number: (order?.tracking_number as string) || null,
            recipient_name: (order?.recipient_name as string) || '',
          };
        })
      );
      setHubs((hData ?? []).map((h) => h as Hub));
      setDrivers((dData ?? []).map((d) => d as Driver));
      setLoading(false);
    }
    load();
  }, []);

  const handleCancelTransfer = useCallback(async (id: string) => {
    await supabase.from('transfers').update({ status: 'cancelled' }).eq('id', id);
    setTransfers((prev) => prev.map((t) => t.id === id ? { ...t, status: 'cancelled' } : t));
  }, []);

  const filtered = transfers.filter((t) => {
    const q = search.toLowerCase();
    const matchesSearch = !q
      || t.order_number?.toLowerCase().includes(q)
      || t.recipient_name?.toLowerCase().includes(q)
      || t.from_hub_name.toLowerCase().includes(q)
      || t.to_hub_name.toLowerCase().includes(q)
      || t.from_driver_name.toLowerCase().includes(q)
      || t.to_driver_name.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
    const matchesType = typeFilter === 'all' || t.transfer_type === typeFilter;
    return matchesSearch && matchesStatus && matchesType;
  });

  const counts: Record<string, number> = {
    all: transfers.length,
    pending: transfers.filter((t) => t.status === 'pending').length,
    in_progress: transfers.filter((t) => t.status === 'in_progress').length,
    completed: transfers.filter((t) => t.status === 'completed').length,
    cancelled: transfers.filter((t) => t.status === 'cancelled').length,
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Transfers</h1>
          <p className="text-dark-400 text-sm mt-0.5">
            {counts.pending > 0 && <span className="text-amber-400 font-semibold">{counts.pending} pending</span>}
            {counts.pending > 0 && counts.in_progress > 0 && <span className="text-dark-600"> · </span>}
            {counts.in_progress > 0 && <span className="text-sky-400 font-semibold">{counts.in_progress} in progress</span>}
            {(counts.pending > 0 || counts.in_progress > 0) && <span className="text-dark-600"> · </span>}
            {transfers.length} total
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition-all shadow-[0_0_20px_rgba(99,102,241,0.06)] hover:shadow-[0_0_28px_rgba(99,102,241,0.01)]"
        >
          <Plus className="w-4 h-4" />
          New Transfer
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input type="text" placeholder="Search transfers..."
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'pending', 'in_progress', 'completed', 'cancelled'] as const).map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border flex items-center gap-1.5',
                statusFilter === s
                  ? 'bg-brand-500 text-white border-brand-500'
                  : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:bg-[#1e2836] hover:text-white',
              )}>
              {s === 'all' ? 'All' : s === 'in_progress' ? 'In Progress' : s.charAt(0).toUpperCase() + s.slice(1)}
              <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold',
                statusFilter === s ? 'bg-white/20 text-white' : 'bg-[#1e2836] text-dark-500'
              )}>{counts[s] ?? 0}</span>
            </button>
          ))}
          <div className="w-px h-5 bg-[#1e2836] shrink-0" />
          <div className="relative">
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              className="bg-[#0d1117] border border-[#1e2836] rounded-xl py-1.5 pl-3 pr-8 text-xs text-dark-300 outline-none focus:border-brand-500/50 transition-all appearance-none cursor-pointer">
              <option value="all">All Types</option>
              {(Object.entries(TRANSFER_TYPE_LABELS) as [TransferType, string][]).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-dark-500 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Transfers list */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-24 bg-[#0d1117] border border-[#1e2836] rounded-xl animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <ArrowRight className="w-12 h-12 text-white/10 mb-4" />
          <p className="text-white/40 font-semibold">
            {transfers.length === 0 ? 'No transfers yet.' : 'No transfers match your filters.'}
          </p>
          {transfers.length === 0 && (
            <button onClick={() => setShowCreate(true)}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              <Plus className="w-4 h-4" /> Create First Transfer
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const src = t.from_hub_name || t.from_driver_name || '—';
            const dest = t.to_hub_name || t.to_driver_name || '—';
            const isFromHub = !!t.from_hub_name;
            const isToHub = !!t.to_hub_name;

            return (
              <div key={t.id}
                className="bg-[#0d1117] border border-[#1e2836] hover:border-[#253040] rounded-xl transition-all">
                <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  {/* Route visualization */}
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className={cn('w-8 h-8 rounded-lg border flex items-center justify-center shrink-0',
                      isFromHub ? 'bg-brand-500/10 border-brand-500/20' : 'bg-amber-500/10 border-amber-500/20')}>
                      {isFromHub ? <Building2 className="w-3.5 h-3.5 text-brand-400" /> : <Truck className="w-3.5 h-3.5 text-amber-400" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{src}</p>
                      <p className="text-[10px] text-dark-500">{isFromHub ? 'Hub' : 'Driver'}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-dark-600 shrink-0 mx-1" />
                    <div className={cn('w-8 h-8 rounded-lg border flex items-center justify-center shrink-0',
                      isToHub ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-sky-500/10 border-sky-500/20')}>
                      {isToHub ? <Building2 className="w-3.5 h-3.5 text-emerald-400" /> : <Truck className="w-3.5 h-3.5 text-sky-400" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{dest}</p>
                      <p className="text-[10px] text-dark-500">{isToHub ? 'Hub' : 'Driver'}</p>
                    </div>
                  </div>

                  {/* Shipment info */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right hidden sm:block">
                      <button
                        onClick={() => navigate(`/deliveries/${t.shipment_id}`)}
                        className="text-xs font-semibold text-brand-400 hover:text-brand-300 transition-colors"
                      >
                        {t.order_number || t.shipment_number || `#${t.shipment_id.slice(0, 8)}`}
                      </button>
                      <p className="text-[11px] text-dark-500 truncate max-w-[120px]">{t.recipient_name}</p>
                    </div>

                    {/* Status badge */}
                    <span className={cn('text-[10px] px-2.5 py-1 rounded-full font-semibold border whitespace-nowrap', STATUS_STYLES[t.status])}>
                      {t.status === 'in_progress' ? 'In Progress' : t.status.charAt(0).toUpperCase() + t.status.slice(1)}
                    </span>

                    {/* Actions */}
                    {(t.status === 'pending' || t.status === 'in_progress') && (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setCompleteTransfer(t)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-[11px] font-semibold transition-colors border border-emerald-500/20"
                          title="Mark as complete"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Complete
                        </button>
                        <button
                          onClick={() => handleCancelTransfer(t.id)}
                          className="p-1.5 rounded-lg hover:bg-red-500/10 text-dark-500 hover:text-red-400 transition-colors"
                          title="Cancel transfer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer row */}
                <div className="px-4 pb-3 flex items-center justify-between text-[11px] text-dark-500">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDate(t.initiated_at)}
                    </span>
                    <span>By {t.initiated_by}</span>
                    {t.completed_at && (
                      <span className="text-emerald-400">Completed {formatDate(t.completed_at)}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-dark-600 hidden sm:inline">{TRANSFER_TYPE_LABELS[t.transfer_type]}</span>
                    {t.barcode_value && (
                      <span className="flex items-center gap-1 text-brand-400">
                        <ScanLine className="w-3 h-3" />
                        {t.barcode_value}
                      </span>
                    )}
                    {t.notes && (
                      <span className="flex items-center gap-1 text-dark-400" title={t.notes}>
                        <AlertTriangle className="w-3 h-3" />
                        Note
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      {showCreate && (
        <CreateTransferModal
          hubs={hubs}
          drivers={drivers}
          onClose={() => setShowCreate(false)}
          onCreated={(t) => {
            setTransfers((prev) => [t, ...prev]);
            setShowCreate(false);
          }}
        />
      )}
      {completeTransfer && (
        <CompleteTransferModal
          transfer={completeTransfer}
          onClose={() => setCompleteTransfer(null)}
          onCompleted={(id) => {
            setTransfers((prev) => prev.map((t) => t.id === id ? { ...t, status: 'completed', completed_at: new Date().toISOString() } : t));
            setCompleteTransfer(null);
          }}
        />
      )}
    </div>
  );
}
