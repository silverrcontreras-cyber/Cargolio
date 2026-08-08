/**
 * ShipmentDocPrint — printable document generator for shipment records.
 *
 * Renders Invoice, Packing Slip, Shipment Summary, and Package Manifest
 * as print-ready HTML pages inside PrintPortal.
 * Each document can also be exported as a PDF via the existing pdfDownload utility.
 */

import { useRef } from 'react';
import PrintPortal from './PrintPortal';
import { downloadElementAsPDF } from '../lib/pdfDownload';
import { Download } from 'lucide-react';

export type DocType = 'invoice' | 'packing_slip' | 'shipment_summary' | 'package_manifest';

export interface DocShipment {
  orderNumber: string;
  shipmentNumber: string;
  trackingNumber: string;
  status: string;
  createdAt: string;
  // parties
  vendorCompany: string;
  pickupContactName: string;
  pickupAddress: string;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  assignedDriverName: string | null;
  // details
  itemDescription: string;
  packageCount: number;
  weight: string;
  packageSize: string;
  specialInstructions: string;
  priority: string;
  revenue: number;
  billingReference: string | null;
  // packages
  packages: DocPackage[];
}

export interface DocPackage {
  id: string;
  sequence: number;
  description: string;
  quantity: number;
  weight: string | null;
  length: string | null;
  width: string | null;
  height: string | null;
  notes: string | null;
  barcodeValue: string;
  status: string;
}

// ── Shared print stylesheet ────────────────────────────────────────────────────

const docStyles: React.CSSProperties = {
  fontFamily: 'Arial, Helvetica, sans-serif',
  fontSize: '10pt',
  color: '#1e293b',
  background: 'white',
  width: '8.5in',
  minHeight: '11in',
  padding: '0.6in',
  boxSizing: 'border-box',
  boxShadow: '0 0 0 1px #e2e8f0, 0 4px 24px rgba(0,0,0,0.02)',
};

function DocHeader({ title, shipment, logoUrl }: { title: string; shipment: DocShipment; logoUrl?: string | null }) {
  const date = new Date(shipment.createdAt).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '2px solid #0f172a', paddingBottom: '16px' }}>
      <div>
        {logoUrl ? (
          <img src={logoUrl} alt="Logo" style={{ height: '32px', marginBottom: '6px', objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 900, fontSize: '16pt', letterSpacing: '-0.5px', color: '#0f172a', marginBottom: '4px' }}>
            Cargolio
          </div>
        )}
        <div style={{ fontSize: '11pt', fontWeight: 700, color: '#334155' }}>{title}</div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontSize: '9pt', color: '#64748b' }}>Date</div>
        <div style={{ fontWeight: 600, fontSize: '10pt', color: '#0f172a' }}>{date}</div>
        <div style={{ marginTop: '4px', fontSize: '9pt', color: '#64748b' }}>Order #</div>
        <div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '9pt', color: '#0f172a' }}>{shipment.orderNumber}</div>
        {shipment.shipmentNumber && (
          <>
            <div style={{ fontSize: '9pt', color: '#64748b' }}>Shipment #</div>
            <div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '9pt', color: '#0f172a' }}>{shipment.shipmentNumber}</div>
          </>
        )}
      </div>
    </div>
  );
}

function TwoCol({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
      {children}
    </div>
  );
}

function AddressBlock({ title, name, address, phone }: { title: string; name: string; address: string; phone?: string }) {
  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: '4px', padding: '12px' }}>
      <div style={{ fontSize: '7pt', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.8px', fontWeight: 700, marginBottom: '5px' }}>
        {title}
      </div>
      <div style={{ fontWeight: 700, fontSize: '10pt', color: '#0f172a', marginBottom: '2px' }}>{name}</div>
      <div style={{ fontSize: '9pt', color: '#475569', lineHeight: 1.4 }}>{address}</div>
      {phone && <div style={{ fontSize: '9pt', color: '#475569', marginTop: '2px' }}>{phone}</div>}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: '7pt', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.8px',
      fontWeight: 700, borderBottom: '1px solid #e2e8f0', paddingBottom: '4px', marginBottom: '8px',
    }}>
      {children}
    </div>
  );
}

function DataRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #f1f5f9', fontSize: '9.5pt' }}>
      <span style={{ color: '#64748b' }}>{label}</span>
      <span style={{ fontWeight: 600, color: '#0f172a', textAlign: 'right' }}>{value || '—'}</span>
    </div>
  );
}

function humanStatus(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// ── Invoice ────────────────────────────────────────────────────────────────────

function InvoiceDoc({ shipment, logoUrl }: { shipment: DocShipment; logoUrl?: string | null }) {
  return (
    <div className="print-page" style={docStyles}>
      <DocHeader title="Invoice" shipment={shipment} logoUrl={logoUrl} />
      <TwoCol>
        <AddressBlock title="Billed From" name={shipment.vendorCompany || 'Sender'} address={shipment.pickupAddress} />
        <AddressBlock title="Billed To" name={shipment.recipientName} address={shipment.deliveryAddress} phone={shipment.recipientPhone} />
      </TwoCol>

      <SectionTitle>Shipment Details</SectionTitle>
      <DataRow label="Tracking Number" value={<span style={{ fontFamily: 'monospace' }}>{shipment.trackingNumber}</span>} />
      <DataRow label="Status" value={humanStatus(shipment.status)} />
      <DataRow label="Description" value={shipment.itemDescription} />
      <DataRow label="Package Count" value={shipment.packageCount || shipment.packages.length} />
      <DataRow label="Weight" value={shipment.weight ? `${shipment.weight} lbs` : null} />
      <DataRow label="Priority" value={shipment.priority ? humanStatus(shipment.priority) : null} />
      {shipment.billingReference && <DataRow label="Billing Reference" value={shipment.billingReference} />}

      {shipment.packages.length > 0 && (
        <>
          <div style={{ marginTop: '16px' }}>
            <SectionTitle>Package Line Items</SectionTitle>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9pt' }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  {['#', 'Description', 'Qty', 'Weight', 'Dimensions'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '6px 8px', fontSize: '7pt', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', borderBottom: '1px solid #e2e8f0' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shipment.packages.map(pkg => (
                  <tr key={pkg.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 700 }}>{pkg.sequence}</td>
                    <td style={{ padding: '6px 8px' }}>{pkg.description || '—'}</td>
                    <td style={{ padding: '6px 8px', fontWeight: 600 }}>{pkg.quantity}</td>
                    <td style={{ padding: '6px 8px' }}>{pkg.weight ? `${pkg.weight} lbs` : '—'}</td>
                    <td style={{ padding: '6px 8px', fontSize: '8pt', color: '#64748b' }}>
                      {pkg.length && pkg.width && pkg.height ? `${pkg.length} × ${pkg.width} × ${pkg.height} in` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {shipment.revenue > 0 && (
        <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
          <div style={{ border: '2px solid #0f172a', borderRadius: '4px', padding: '10px 20px', minWidth: '180px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '11pt' }}>Total</span>
              <span style={{ fontWeight: 900, fontSize: '13pt', color: '#0f172a' }}>
                ${shipment.revenue.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}

      <DocFooter trackingNumber={shipment.trackingNumber} />
    </div>
  );
}

// ── Packing Slip ───────────────────────────────────────────────────────────────

function PackingSlipDoc({ shipment, logoUrl }: { shipment: DocShipment; logoUrl?: string | null }) {
  return (
    <div className="print-page" style={docStyles}>
      <DocHeader title="Packing Slip" shipment={shipment} logoUrl={logoUrl} />
      <TwoCol>
        <AddressBlock title="Ship From" name={shipment.vendorCompany || shipment.pickupContactName || 'Sender'} address={shipment.pickupAddress} />
        <AddressBlock title="Ship To" name={shipment.recipientName} address={shipment.deliveryAddress} phone={shipment.recipientPhone} />
      </TwoCol>

      <SectionTitle>Package Contents</SectionTitle>
      {shipment.packages.length > 0 ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9pt' }}>
          <thead>
            <tr style={{ background: '#f8fafc' }}>
              {['Pkg #', 'Description', 'Qty', 'Weight', 'Dimensions', 'Notes'].map(h => (
                <th key={h} style={{ textAlign: 'left', padding: '6px 8px', fontSize: '7pt', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', borderBottom: '2px solid #e2e8f0' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shipment.packages.map((pkg, i) => (
              <tr key={pkg.id} style={{ background: i % 2 === 0 ? 'white' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '7px 8px', fontFamily: 'monospace', fontWeight: 700, fontSize: '10pt' }}>
                  {pkg.sequence} <span style={{ fontWeight: 400, color: '#64748b', fontSize: '8pt' }}>of {shipment.packages.length}</span>
                </td>
                <td style={{ padding: '7px 8px' }}>{pkg.description || '—'}</td>
                <td style={{ padding: '7px 8px', fontWeight: 700 }}>{pkg.quantity}</td>
                <td style={{ padding: '7px 8px' }}>{pkg.weight ? `${pkg.weight} lbs` : '—'}</td>
                <td style={{ padding: '7px 8px', color: '#64748b', fontSize: '8pt' }}>
                  {pkg.length && pkg.width && pkg.height ? `${pkg.length} × ${pkg.width} × ${pkg.height} in` : '—'}
                </td>
                <td style={{ padding: '7px 8px', color: '#64748b', fontStyle: 'italic', fontSize: '8.5pt' }}>
                  {pkg.notes || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', border: '1px dashed #e2e8f0', borderRadius: '4px' }}>
          No package details recorded
        </div>
      )}

      {shipment.specialInstructions && (
        <div style={{ marginTop: '16px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '4px', padding: '10px 14px' }}>
          <div style={{ fontSize: '7pt', fontWeight: 700, color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            Special Instructions
          </div>
          <div style={{ fontSize: '9pt', color: '#78350f' }}>{shipment.specialInstructions}</div>
        </div>
      )}

      <DocFooter trackingNumber={shipment.trackingNumber} />
    </div>
  );
}

// ── Shipment Summary ───────────────────────────────────────────────────────────

function ShipmentSummaryDoc({ shipment, logoUrl }: { shipment: DocShipment; logoUrl?: string | null }) {
  return (
    <div className="print-page" style={docStyles}>
      <DocHeader title="Shipment Summary" shipment={shipment} logoUrl={logoUrl} />
      <TwoCol>
        <AddressBlock title="Pickup" name={shipment.vendorCompany || shipment.pickupContactName || 'Sender'} address={shipment.pickupAddress} />
        <AddressBlock title="Delivery" name={shipment.recipientName} address={shipment.deliveryAddress} phone={shipment.recipientPhone} />
      </TwoCol>

      <SectionTitle>Shipment Information</SectionTitle>
      <DataRow label="Order Number" value={<span style={{ fontFamily: 'monospace' }}>{shipment.orderNumber}</span>} />
      {shipment.shipmentNumber && <DataRow label="Shipment Number" value={<span style={{ fontFamily: 'monospace' }}>{shipment.shipmentNumber}</span>} />}
      {shipment.trackingNumber && <DataRow label="Tracking Number" value={<span style={{ fontFamily: 'monospace' }}>{shipment.trackingNumber}</span>} />}
      <DataRow label="Status" value={humanStatus(shipment.status)} />
      <DataRow label="Priority" value={shipment.priority ? humanStatus(shipment.priority) : null} />
      <DataRow label="Description" value={shipment.itemDescription} />
      <DataRow label="Package Count" value={shipment.packages.length || shipment.packageCount} />
      <DataRow label="Total Weight" value={shipment.weight ? `${shipment.weight} lbs` : null} />
      <DataRow label="Package Size" value={shipment.packageSize} />
      {shipment.assignedDriverName && <DataRow label="Assigned Driver" value={shipment.assignedDriverName} />}
      {shipment.billingReference && <DataRow label="Billing Reference" value={shipment.billingReference} />}
      {shipment.revenue > 0 && <DataRow label="Revenue" value={`$${shipment.revenue.toFixed(2)}`} />}

      {shipment.specialInstructions && (
        <div style={{ marginTop: '16px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '4px', padding: '10px 14px' }}>
          <div style={{ fontSize: '7pt', fontWeight: 700, color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>Special Instructions</div>
          <div style={{ fontSize: '9pt', color: '#78350f' }}>{shipment.specialInstructions}</div>
        </div>
      )}

      <DocFooter trackingNumber={shipment.trackingNumber} />
    </div>
  );
}

// ── Package Manifest ───────────────────────────────────────────────────────────

function PackageManifestDoc({ shipment, logoUrl }: { shipment: DocShipment; logoUrl?: string | null }) {
  return (
    <div className="print-page" style={docStyles}>
      <DocHeader title="Package Manifest" shipment={shipment} logoUrl={logoUrl} />

      <div style={{ marginBottom: '16px' }}>
        <DataRow label="Tracking Number" value={<span style={{ fontFamily: 'monospace' }}>{shipment.trackingNumber}</span>} />
        <DataRow label="Total Packages" value={shipment.packages.length} />
        <DataRow label="Recipient" value={shipment.recipientName} />
        <DataRow label="Delivery Address" value={shipment.deliveryAddress} />
      </div>

      <SectionTitle>Package List — {shipment.packages.length} Package{shipment.packages.length !== 1 ? 's' : ''}</SectionTitle>

      {shipment.packages.length > 0 ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9pt' }}>
          <thead>
            <tr style={{ background: '#0f172a' }}>
              {['Pkg', 'Description', 'Qty', 'Weight', 'Dimensions', 'Status', 'Barcode'].map(h => (
                <th key={h} style={{ textAlign: 'left', padding: '7px 8px', fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shipment.packages.map((pkg, i) => (
              <tr key={pkg.id} style={{ background: i % 2 === 0 ? 'white' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '7px 8px', fontWeight: 900, fontSize: '11pt', fontFamily: 'monospace' }}>
                  {pkg.sequence}<span style={{ fontWeight: 400, color: '#64748b', fontSize: '8pt' }}>/{shipment.packages.length}</span>
                </td>
                <td style={{ padding: '7px 8px', fontWeight: 600 }}>{pkg.description || '—'}</td>
                <td style={{ padding: '7px 8px', fontWeight: 700 }}>{pkg.quantity}</td>
                <td style={{ padding: '7px 8px' }}>{pkg.weight ? `${pkg.weight} lbs` : '—'}</td>
                <td style={{ padding: '7px 8px', fontSize: '8pt', color: '#64748b' }}>
                  {pkg.length && pkg.width && pkg.height ? `${pkg.length}×${pkg.width}×${pkg.height}` : '—'}
                </td>
                <td style={{ padding: '7px 8px' }}>
                  <span style={{
                    display: 'inline-block', padding: '2px 6px', borderRadius: '3px', fontSize: '7.5pt', fontWeight: 700,
                    background: pkg.status === 'delivered' ? '#d1fae5' : pkg.status === 'packed' ? '#dbeafe' : pkg.status === 'damaged' ? '#fee2e2' : '#fef3c7',
                    color: pkg.status === 'delivered' ? '#065f46' : pkg.status === 'packed' ? '#1e40af' : pkg.status === 'damaged' ? '#991b1b' : '#92400e',
                  }}>
                    {humanStatus(pkg.status)}
                  </span>
                </td>
                <td style={{ padding: '7px 8px', fontFamily: 'monospace', fontSize: '7.5pt', color: '#475569' }}>
                  {pkg.barcodeValue}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', border: '1px dashed #e2e8f0', borderRadius: '4px' }}>
          No packages recorded
        </div>
      )}

      <DocFooter trackingNumber={shipment.trackingNumber} />
    </div>
  );
}

// ── Footer ─────────────────────────────────────────────────────────────────────

function DocFooter({ trackingNumber }: { trackingNumber: string }) {
  return (
    <div style={{
      marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid #e2e8f0',
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      fontSize: '7pt', color: '#94a3b8',
    }}>
      <span>Generated by Cargolio Platform</span>
      {trackingNumber && <span style={{ fontFamily: 'monospace' }}>{trackingNumber}</span>}
      <span>Page 1</span>
    </div>
  );
}

// ── Main Modal ─────────────────────────────────────────────────────────────────

const DOC_LABELS: Record<DocType, string> = {
  invoice:          'Invoice',
  packing_slip:     'Packing Slip',
  shipment_summary: 'Shipment Summary',
  package_manifest: 'Package Manifest',
};

interface ShipmentDocPrintProps {
  docType: DocType;
  shipment: DocShipment;
  logoUrl?: string | null;
  paperSize?: 'letter' | 'a4';
  onClose: () => void;
}

export default function ShipmentDocPrint({
  docType, shipment, logoUrl, paperSize = 'letter', onClose,
}: ShipmentDocPrintProps) {
  const contentRef = useRef<HTMLDivElement>(null);

  const handleExportPDF = async () => {
    const el = contentRef.current?.querySelector('.print-page') as HTMLElement | null;
    if (!el) return;
    const fn = `${DOC_LABELS[docType].toLowerCase().replace(/\s+/g, '-')}-${shipment.orderNumber}.pdf`;
    await downloadElementAsPDF(el, fn);
  };

  const pdfButton = (
    <button
      onClick={handleExportPDF}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
    >
      <Download className="w-3.5 h-3.5" /> Export PDF
    </button>
  );

  const content = (() => {
    switch (docType) {
      case 'invoice':          return <InvoiceDoc shipment={shipment} logoUrl={logoUrl} />;
      case 'packing_slip':     return <PackingSlipDoc shipment={shipment} logoUrl={logoUrl} />;
      case 'shipment_summary': return <ShipmentSummaryDoc shipment={shipment} logoUrl={logoUrl} />;
      case 'package_manifest': return <PackageManifestDoc shipment={shipment} logoUrl={logoUrl} />;
    }
  })();

  return (
    <PrintPortal
      onClose={onClose}
      title={DOC_LABELS[docType]}
      subtitle={shipment.orderNumber}
      pageSize={paperSize}
      extraActions={pdfButton}
    >
      <div ref={contentRef}>{content}</div>
    </PrintPortal>
  );
}
