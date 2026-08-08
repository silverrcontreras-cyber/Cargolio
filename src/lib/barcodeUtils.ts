// Barcode value generation utilities for shipment labels.
// Values are stored in the DB and rendered visually as Code 128 barcodes + QR codes.

export function generateMasterBarcode(trackingNumber: string, shipmentNumber: string): string {
  const base = (trackingNumber || shipmentNumber || '').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 20);
  return `CGLO-${base}`;
}

export function generatePackageBarcode(trackingNumber: string, sequence: number): string {
  const base = (trackingNumber || '').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 16);
  const seq = String(sequence).padStart(3, '0');
  return `CGLO-${base}-P${seq}`;
}

export function packageLabel(sequence: number, total: number): string {
  return `${sequence} of ${total}`;
}

export const PKG_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending:    { label: 'Pending',    color: 'bg-amber-500/10 text-amber-400' },
  packed:     { label: 'Packed',     color: 'bg-brand-500/10 text-brand-400' },
  in_transit: { label: 'In Transit', color: 'bg-sky-500/10 text-sky-400' },
  delivered:  { label: 'Delivered',  color: 'bg-emerald-500/10 text-emerald-400' },
  damaged:    { label: 'Damaged',    color: 'bg-red-500/10 text-red-400' },
  returned:   { label: 'Returned',   color: 'bg-violet-500/10 text-violet-400' },
  exception:  { label: 'Exception',  color: 'bg-orange-500/10 text-orange-400' },
};

// Scan types available in the UI
export const SCAN_TYPES: { value: string; label: string; group?: string }[] = [
  { value: 'pickup',               label: 'Pickup Scan',               group: 'Origin' },
  { value: 'driver_pickup_confirm',label: 'Driver Pickup Confirmation', group: 'Origin' },
  { value: 'hub_arrival',          label: 'Hub Arrival',                group: 'Hub' },
  { value: 'hub_departure',        label: 'Hub Departure',              group: 'Hub' },
  { value: 'hub_to_hub',           label: 'Hub → Hub Transfer',         group: 'Hub' },
  { value: 'driver_transfer',      label: 'Driver Transfer',            group: 'In Transit' },
  { value: 'driver_to_hub',        label: 'Driver → Hub Transfer',      group: 'In Transit' },
  { value: 'hub_to_driver',        label: 'Hub → Driver Transfer',      group: 'In Transit' },
  { value: 'delivery',             label: 'Delivery Scan',              group: 'Destination' },
  { value: 'return',               label: 'Return Scan',                group: 'Exception' },
  { value: 'exception',            label: 'Exception Scan',             group: 'Exception' },
];

// Maps a scan type to the resulting package status
export const SCAN_TO_PKG_STATUS: Record<string, string> = {
  pickup:               'in_transit',
  driver_pickup_confirm:'in_transit',
  hub_arrival:          'in_transit',
  hub_departure:        'in_transit',
  hub_to_hub:           'in_transit',
  driver_transfer:      'in_transit',
  driver_to_hub:        'in_transit',
  hub_to_driver:        'in_transit',
  delivery:             'delivered',
  return:               'returned',
  exception:            'exception',
};

// Maps a scan type to a delivery_order status update (null = no order-level change)
export const SCAN_TO_ORDER_STATUS: Record<string, string | null> = {
  pickup:               'picked_up',
  driver_pickup_confirm:'picked_up',
  hub_arrival:          'in_transit',
  hub_departure:        'in_transit',
  hub_to_hub:           'in_transit',
  driver_transfer:      'in_transit',
  driver_to_hub:        'in_transit',
  hub_to_driver:        'in_transit',
  delivery:             'delivered',
  return:               null,
  exception:            null,
};

// Human-readable scan type labels for display
export const SCAN_TYPE_LABELS: Record<string, string> = {
  pickup:               'Pickup',
  driver_pickup_confirm:'Driver Pickup',
  hub_arrival:          'Hub Arrival',
  hub_departure:        'Hub Departure',
  hub_to_hub:           'Hub → Hub',
  driver_transfer:      'Driver Transfer',
  driver_to_hub:        'Driver → Hub',
  hub_to_driver:        'Hub → Driver',
  delivery:             'Delivery',
  return:               'Return',
  exception:            'Exception',
};
