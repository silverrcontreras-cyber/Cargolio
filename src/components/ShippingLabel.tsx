import { useEffect, useRef, useState } from 'react';
import PrintPortal from './PrintPortal';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import QRCode from 'qrcode';

export interface LabelPackage {
  id: string;
  sequence: number;
  description: string;
  quantity: number;
  weight: string | null;
  length: string | null;
  width: string | null;
  height: string | null;
  barcodeValue: string;
  qrValue: string;
  notes: string | null;
}

export interface LabelShipment {
  orderNumber: string;
  shipmentNumber: string;
  trackingNumber: string;
  vendorCompany: string;
  pickupContactName: string;
  pickupAddress: string;
  recipientName: string;
  deliveryAddress: string;
  specialInstructions: string;
  masterBarcode: string;
  masterQr: string;
  createdAt: string;
}

export interface LabelPrintSettings {
  companyLogoUrl: string | null;
  showBarcode: boolean;
  showQrCode: boolean;
  showWeight: boolean;
  showPackageDetails: boolean;
  showSpecialInstructions: boolean;
}

// QR Code canvas component — renders QR via qrcode lib
function QRCanvas({ value, size = 80 }: { value: string; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvasRef.current || !value) return;
    QRCode.toCanvas(canvasRef.current, value, {
      width: size,
      margin: 1,
      color: { dark: '#000000', light: '#ffffff' },
    }).catch(() => {/* ignore */});
  }, [value, size]);
  return <canvas ref={canvasRef} width={size} height={size} style={{ display: 'block' }} />;
}

// Single 4×6 label
function ShippingLabel({
  shipment, pkg, settings, totalPackages,
}: {
  shipment: LabelShipment;
  pkg: LabelPackage;
  settings: LabelPrintSettings;
  totalPackages: number;
}) {
  const dateStr = new Date(shipment.createdAt).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
  const dims = pkg.length && pkg.width && pkg.height
    ? `${pkg.length} × ${pkg.width} × ${pkg.height} in`
    : null;

  return (
    <div
      className="print-page"
      style={{
        width: '4in',
        height: '6in',
        background: 'white',
        color: '#111',
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: '9pt',
        padding: '0.2in',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '5px',
        boxShadow: '0 0 0 1px #d1d5db, 0 2px 8px rgba(0,0,0,0.02)',
        borderRadius: '4px',
        overflow: 'hidden',
      }}
    >
      {/* ── Header: Logo + Package Number ── */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        borderBottom: '2.5px solid #111', paddingBottom: '5px', gap: '8px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {settings.companyLogoUrl ? (
            <img src={settings.companyLogoUrl} alt="" style={{ height: '22px', objectFit: 'contain' }} />
          ) : (
            <span style={{ fontWeight: 900, fontSize: '13pt', letterSpacing: '-0.5px', color: '#0f172a' }}>
              Cargolio
            </span>
          )}
        </div>
        <div style={{ textAlign: 'right', lineHeight: 1 }}>
          <div style={{ fontWeight: 900, fontSize: '20pt', color: '#0f172a' }}>
            {pkg.sequence} <span style={{ fontWeight: 400, fontSize: '12pt', color: '#64748b' }}>of</span> {totalPackages}
          </div>
          <div style={{ fontSize: '6.5pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Package
          </div>
        </div>
      </div>

      {/* ── Tracking Numbers ── */}
      <div style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px',
        borderBottom: '1px solid #e2e8f0', paddingBottom: '5px',
      }}>
        <div>
          <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '1px' }}>
            Shipment #
          </div>
          <div style={{ fontWeight: 700, fontSize: '7.5pt', fontFamily: 'monospace', color: '#0f172a' }}>
            {shipment.shipmentNumber || shipment.orderNumber}
          </div>
        </div>
        <div>
          <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '1px' }}>
            Tracking #
          </div>
          <div style={{ fontWeight: 700, fontSize: '7.5pt', fontFamily: 'monospace', color: '#0f172a' }}>
            {shipment.trackingNumber || '—'}
          </div>
        </div>
      </div>

      {/* ── From ── */}
      <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '5px' }}>
        <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px', marginBottom: '2px' }}>
          From
        </div>
        <div style={{ fontWeight: 700, fontSize: '9pt', color: '#0f172a' }}>
          {shipment.vendorCompany || shipment.pickupContactName || 'Sender'}
        </div>
        <div style={{ fontSize: '7.5pt', color: '#475569', lineHeight: 1.35 }}>
          {shipment.pickupAddress}
        </div>
      </div>

      {/* ── To ── */}
      <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '5px' }}>
        <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px', marginBottom: '2px' }}>
          To
        </div>
        <div style={{ fontWeight: 800, fontSize: '10.5pt', color: '#0f172a' }}>
          {shipment.recipientName || '—'}
        </div>
        <div style={{ fontSize: '7.5pt', color: '#475569', lineHeight: 1.35 }}>
          {shipment.deliveryAddress}
        </div>
      </div>

      {/* ── Package Details ── */}
      {settings.showPackageDetails && (
        <div style={{
          display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '5px',
          borderBottom: '1px solid #e2e8f0', paddingBottom: '5px',
        }}>
          <div>
            <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Description
            </div>
            <div style={{ fontSize: '7.5pt', fontWeight: 600, color: '#0f172a' }}>
              {pkg.description || '—'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Qty
            </div>
            <div style={{ fontSize: '7.5pt', fontWeight: 700, color: '#0f172a' }}>{pkg.quantity}</div>
          </div>
          {settings.showWeight && (
            <div>
              <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Weight
              </div>
              <div style={{ fontSize: '7.5pt', fontWeight: 700, color: '#0f172a' }}>
                {pkg.weight ? `${pkg.weight} lbs` : '—'}
              </div>
            </div>
          )}
          {dims && (
            <div style={{ gridColumn: '1 / -1' }}>
              <div style={{ fontSize: '6pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Dimensions
              </div>
              <div style={{ fontSize: '7.5pt', color: '#475569' }}>{dims}</div>
            </div>
          )}
        </div>
      )}

      {/* ── Special Instructions ── */}
      {settings.showSpecialInstructions && shipment.specialInstructions && (
        <div style={{
          background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '3px',
          padding: '3px 5px', borderBottom: '1px solid #e2e8f0', marginBottom: '2px',
        }}>
          <div style={{ fontSize: '6pt', fontWeight: 700, color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Special Instructions
          </div>
          <div style={{ fontSize: '7pt', color: '#78350f', lineHeight: 1.3 }}>
            {shipment.specialInstructions}
          </div>
        </div>
      )}

      {/* ── Barcode + QR Code ── */}
      <div style={{
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '8px', minHeight: 0,
      }}>
        {settings.showBarcode && pkg.barcodeValue && (
          <div style={{ flex: 1, minWidth: 0, textAlign: 'center', overflow: 'hidden' }}>
            {/* Code 128 rendered via Libre Barcode 128 Text web font */}
            <div style={{
              fontFamily: '"Libre Barcode 128 Text", "Libre Barcode 128", cursive',
              fontSize: '38pt',
              lineHeight: 0.85,
              color: '#000',
              letterSpacing: '-1px',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}>
              {pkg.barcodeValue}
            </div>
            <div style={{
              fontSize: '6pt', fontFamily: 'monospace', color: '#64748b',
              marginTop: '2px', letterSpacing: '0.5px',
            }}>
              {pkg.barcodeValue}
            </div>
          </div>
        )}
        {settings.showQrCode && pkg.qrValue && (
          <div style={{ flexShrink: 0 }}>
            <QRCanvas value={pkg.qrValue} size={72} />
          </div>
        )}
      </div>

      {/* ── Footer ── */}
      <div style={{
        borderTop: '1px solid #e2e8f0', paddingTop: '3px',
        display: 'flex', justifyContent: 'space-between',
        fontSize: '6pt', color: '#94a3b8',
      }}>
        <span>Cargolio Platform</span>
        <span>{dateStr}</span>
      </div>
    </div>
  );
}

// ── Modal ──────────────────────────────────────────────────────────────────────

interface ShippingLabelModalProps {
  shipment: LabelShipment;
  packages: LabelPackage[];
  settings: LabelPrintSettings;
  initialIndex?: number;
  onClose: () => void;
}

export default function ShippingLabelModal({
  shipment, packages, settings, initialIndex = 0, onClose,
}: ShippingLabelModalProps) {
  const [mode, setMode] = useState<'all' | 'single'>('all');
  const [idx, setIdx] = useState(initialIndex);

  const printPkgs = mode === 'all' ? packages : [packages[idx]];

  const modeToggle = (
    <div className="flex border border-gray-200 rounded-lg overflow-hidden text-xs">
      {(['all', 'single'] as const).map(m => (
        <button
          key={m}
          onClick={() => setMode(m)}
          className={`px-3 py-1.5 font-medium transition-colors ${
            mode === m ? 'bg-gray-800 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
          }`}
        >
          {m === 'all' ? `All (${packages.length})` : 'Single'}
        </button>
      ))}
    </div>
  );

  const navControls = mode === 'single' && packages.length > 1 ? (
    <div className="flex items-center gap-1 border border-gray-200 rounded-lg px-1">
      <button
        onClick={() => setIdx(i => Math.max(0, i - 1))}
        disabled={idx === 0}
        className="p-1 disabled:opacity-30 hover:bg-gray-100 rounded"
      >
        <ChevronLeft className="w-3.5 h-3.5 text-gray-600" />
      </button>
      <span className="text-xs font-mono text-gray-600 px-1 select-none">
        {idx + 1}/{packages.length}
      </span>
      <button
        onClick={() => setIdx(i => Math.min(packages.length - 1, i + 1))}
        disabled={idx === packages.length - 1}
        className="p-1 disabled:opacity-30 hover:bg-gray-100 rounded"
      >
        <ChevronRight className="w-3.5 h-3.5 text-gray-600" />
      </button>
    </div>
  ) : null;

  return (
    <PrintPortal
      onClose={onClose}
      title="Shipping Labels"
      subtitle={`${shipment.shipmentNumber || shipment.orderNumber} · ${packages.length} pkg${packages.length !== 1 ? 's' : ''}`}
      pageSize="4x6"
      extraActions={<>{modeToggle}{navControls}</>}
    >
      {printPkgs.map(pkg => (
        <ShippingLabel
          key={pkg.id}
          shipment={shipment}
          pkg={pkg}
          settings={settings}
          totalPackages={packages.length}
        />
      ))}
    </PrintPortal>
  );
}
