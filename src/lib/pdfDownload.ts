import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

/**
 * Captures a DOM element as a PDF file and triggers a browser download.
 * Does NOT open the browser's Print dialog.
 */
export async function downloadElementAsPDF(
  element: HTMLElement,
  filename: string,
): Promise<void> {
  const w = element.offsetWidth || 816;
  const h = element.offsetHeight || 1056;

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    logging: false,
    width: w,
    height: h,
  });

  // Convert canvas to PDF using letter proportions
  const ratio = canvas.height / canvas.width;
  const pdfW = 612;   // letter width in pt
  const pdfH = pdfW * ratio;

  const pdf = new jsPDF({
    orientation: pdfH > pdfW ? 'portrait' : 'landscape',
    unit: 'pt',
    format: [pdfW, pdfH],
  });

  pdf.addImage(
    canvas.toDataURL('image/jpeg', 0.95),
    'JPEG',
    0, 0,
    pdfW, pdfH,
  );

  const safe = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  pdf.save(safe);
}

/**
 * Builds a safe, descriptive PDF filename.
 * sanitizes each part, joins with underscores.
 *
 * pdfFilename('Payroll', 'Marcus Williams', 'Jul 01 2026')
 *   → 'Payroll_Marcus_Williams_Jul_01_2026.pdf'
 */
export function pdfFilename(...parts: string[]): string {
  const joined = parts
    .map(p => p.trim().replace(/[^a-zA-Z0-9.-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/, ''))
    .filter(Boolean)
    .join('_');
  return joined.endsWith('.pdf') ? joined : `${joined}.pdf`;
}

/**
 * Returns a date string suitable for PDF filenames: "Jul_01_2026"
 */
export function pdfDate(date = new Date()): string {
  return date
    .toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
    .replace(/,/g, '')
    .replace(/\s+/g, '_');
}

export interface ManifestStop {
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

export function downloadManifestPdf(m: {
  routeNumber: string;
  driverName: string;
  pickupLocation: string;
  stops: ManifestStop[];
  createdAt: string;
}): void {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = pdf.internal.pageSize.getWidth();
  let y = 56;

  pdf.setFontSize(18); pdf.setFont('helvetica', 'bold');
  pdf.text('Delivery Manifest', 40, y); y += 22;
  pdf.setFontSize(11); pdf.setFont('helvetica', 'normal');
  pdf.text(`Route: ${m.routeNumber}`, 40, y); y += 16;
  pdf.text(`Driver: ${m.driverName}`, 40, y); y += 16;
  pdf.text(`Pickup: ${m.pickupLocation}`, 40, y); y += 16;
  pdf.text(`Created: ${new Date(m.createdAt).toLocaleString()}`, 40, y); y += 16;
  pdf.text(`Total Stops: ${m.stops.length}`, 40, y); y += 28;

  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10);
  pdf.text('#', 40, y); pdf.text('Address', 70, y); pdf.text('Customer', 300, y); pdf.text('Boxes', 420, y); pdf.text('Wt', 470, y);
  y += 14;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);

  m.stops.forEach((s, i) => {
    if (y > 740) { pdf.addPage(); y = 56; }
    const row = i % 2 === 0 ? 245 : 250;
    pdf.setFillColor(row, row, row); pdf.rect(36, y - 11, W - 72, 22, 'F');
    pdf.text(String(s.stop_number), 40, y);
    const addr = (s.delivery_address ?? '').slice(0, 38);
    pdf.text(addr, 70, y);
    pdf.text((s.customer_name ?? '').slice(0, 20), 300, y);
    pdf.text(s.boxes != null ? String(s.boxes) : '', 420, y);
    pdf.text(s.weight_lbs != null ? `${s.weight_lbs}lb` : '', 470, y);
    y += 22;
  });

  pdf.save(pdfFilename('Manifest', m.routeNumber, pdfDate(new Date(m.createdAt))));
}
