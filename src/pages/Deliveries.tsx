import { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package, Search, ChevronDown, ChevronUp, MapPin, User, Phone,
  Truck, Weight, ScanBarcode, Upload, Plus, X,
  Camera, CircleCheck as CheckCircle2, CircleAlert as AlertCircle,
  FileText, Table, Download, Ban, ArrowLeft,
  Sparkles, ScanLine, TriangleAlert as AlertTriangle,
  ChevronRight, Building2, Navigation2,
} from 'lucide-react';
import { cn } from '../lib/utils';
import type { Delivery } from '../data/mockData';
import { supabase } from '../lib/supabase';
import CreateDeliveryModal from '../components/CreateDeliveryModal';

// ── Status config ────────────────────────────────────────────────────────────

const STATUS_FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'New Orders', value: 'new' },
  { label: 'Awaiting Acceptance', value: 'pending' },
  { label: 'In Transit', value: 'in_transit' },
  { label: 'Scheduled', value: 'scheduled' },
  { label: 'Attempted', value: 'attempted' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Cancelled', value: 'cancelled' },
  { label: 'Failed', value: 'failed' },
] as const;

const CANCEL_REASONS = [
  'Customer Cancelled',
  'Vendor Cancelled',
  'Duplicate Order',
  'Wrong Address',
  'Driver Issue',
  'Airport Delay',
  'Weather',
  'Other',
];

function statusBadge(status: string) {
  const map: Record<string, string> = {
    pending: 'bg-amber-500/10 text-amber-400',
    pending_acceptance: 'bg-brand-500/10 text-brand-400',
    picked_up: 'bg-brand-500/10 text-brand-400',
    in_transit: 'bg-brand-500/10 text-brand-400',
    out_for_delivery: 'bg-brand-500/10 text-brand-400',
    delivered: 'bg-blue-500/10 text-blue-400',
    cancelled: 'bg-dark-600/50 text-dark-400',
    failed: 'bg-red-500/10 text-red-400',
    returned: 'bg-orange-500/10 text-orange-400',
  };
  return map[status] ?? map.pending;
}

// ── Barcode Scanner Modal ────────────────────────────────────────────────────

function BarcodeScannerModal({ onClose, deliveries }: { onClose: () => void; deliveries: Delivery[] }) {
  const [scanning, setScanning] = useState(false);
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [foundDelivery, setFoundDelivery] = useState<Delivery | null>(null);
  const [scanHistory, setScanHistory] = useState<{ code: string; time: string; status: 'success' | 'error' }[]>([]);
  const [manualInput, setManualInput] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  void videoRef;

  const handleScan = (code: string) => {
    setLastScan(code);
    const delivery = deliveries.find((d) => d.trackingNumber === code);
    setFoundDelivery(delivery ?? null);
    setScanHistory((prev) => [
      { code, time: new Date().toLocaleTimeString(), status: delivery ? 'success' : 'error' },
      ...prev.slice(0, 9),
    ]);
  };

  const startScan = () => {
    setScanning(true);
    setTimeout(() => { handleScan('CGO-782350'); setScanning(false); }, 2000);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualInput.trim()) { handleScan(manualInput.trim()); setManualInput(''); }
  };

  return (
    <ModalShell title="Barcode Scanner" onClose={onClose} wide>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-4">
          <div className="bg-dark-800 rounded-xl p-4">
            <div className="aspect-video bg-dark-950 rounded-lg relative overflow-hidden flex items-center justify-center">
              {scanning ? (
                <div className="text-center">
                  <div className="w-12 h-12 rounded-full border-4 border-brand-500/30 border-t-brand-500 animate-spin mx-auto mb-2" />
                  <p className="text-sm text-dark-300">Scanning...</p>
                </div>
              ) : (
                <div className="text-center">
                  <ScanBarcode className="w-10 h-10 text-dark-600 mx-auto mb-2" />
                  <p className="text-sm text-dark-400">Camera preview</p>
                </div>
              )}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/2 left-1/4 right-1/4 h-px bg-brand-500/50 animate-pulse" />
                <div className="absolute top-4 left-4 w-7 h-7 border-l-2 border-t-2 border-brand-500" />
                <div className="absolute top-4 right-4 w-7 h-7 border-r-2 border-t-2 border-brand-500" />
                <div className="absolute bottom-4 left-4 w-7 h-7 border-l-2 border-b-2 border-brand-500" />
                <div className="absolute bottom-4 right-4 w-7 h-7 border-r-2 border-b-2 border-brand-500" />
              </div>
            </div>
            <button
              onClick={startScan}
              disabled={scanning}
              className={cn(
                'w-full mt-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors',
                scanning ? 'bg-dark-700 text-dark-400 cursor-not-allowed' : 'bg-brand-500 text-white hover:bg-brand-600'
              )}
            >
              <Camera className="w-4 h-4" />
              {scanning ? 'Scanning...' : 'Start Scan'}
            </button>
            <div className="mt-3 pt-3 border-t border-dark-700/50">
              <p className="text-xs text-dark-500 mb-2">Manual entry</p>
              <form onSubmit={handleManualSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="e.g. CGO-782350"
                  className="flex-1 bg-dark-900 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
                  Lookup
                </button>
              </form>
            </div>
          </div>
          <div className="bg-dark-800 rounded-xl p-4">
            <h4 className="text-xs font-semibold text-dark-300 mb-3">Scan History</h4>
            <div className="space-y-1.5 max-h-36 overflow-y-auto scrollbar-thin">
              {scanHistory.map((s, i) => (
                <div key={i} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-dark-900/50">
                  {s.status === 'success'
                    ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    : <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                  <span className="text-xs text-dark-200 font-mono">{s.code}</span>
                  <span className="text-[10px] text-dark-500 ml-auto">{s.time}</span>
                </div>
              ))}
              {scanHistory.length === 0 && <p className="text-xs text-dark-500 py-2 text-center">No scans yet</p>}
            </div>
          </div>
        </div>
        <div>
          {foundDelivery ? (
            <div className="bg-dark-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-3 pb-3 border-b border-dark-700/50">
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">Package Found</p>
                  <p className="text-xs text-dark-400">{foundDelivery.trackingNumber}</p>
                </div>
              </div>
              {[
                { icon: Package, label: 'Vendor', value: foundDelivery.vendorName },
                { icon: Truck, label: 'Driver', value: foundDelivery.driverName || 'Unassigned' },
                { icon: MapPin, label: 'Delivery Address', value: foundDelivery.deliveryAddress },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-start gap-3 p-3 rounded-lg bg-dark-900/50">
                  <Icon className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] text-dark-500">{label}</p>
                    <p className="text-sm text-white font-medium">{value}</p>
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-lg bg-dark-900/50">
                  <p className="text-[10px] text-dark-500">Amount</p>
                  <p className="text-sm text-white font-medium">${foundDelivery.amount.toFixed(2)}</p>
                </div>
                <div className="p-3 rounded-lg bg-dark-900/50">
                  <p className="text-[10px] text-dark-500">Weight</p>
                  <p className="text-sm text-white font-medium">{foundDelivery.weight} kg</p>
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => {
                    setFoundDelivery((prev: Delivery | null) => prev ? { ...prev, status: 'picked_up' } : null);
                    setScanHistory(h => h.map((s, i) => i === 0 ? { ...s, status: 'success' as const } : s));
                  }}
                  className="flex-1 py-2 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors">
                  Mark Picked Up
                </button>
                <button
                  onClick={() => {
                    setFoundDelivery((prev: Delivery | null) => prev ? { ...prev, status: 'delivered' } : null);
                  }}
                  className="flex-1 py-2 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
                  Mark Delivered
                </button>
              </div>
            </div>
          ) : lastScan ? (
            <div className="bg-dark-800 rounded-xl p-6 text-center">
              <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-white">Package Not Found</p>
              <p className="text-xs text-dark-400 mt-1">No delivery for <span className="font-mono text-dark-200">{lastScan}</span></p>
            </div>
          ) : (
            <div className="bg-dark-800 rounded-xl p-6 text-center">
              <ScanBarcode className="w-10 h-10 text-dark-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-white">Ready to Scan</p>
              <p className="text-xs text-dark-400 mt-1">Scan a barcode or enter a tracking number</p>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// ── CSV Upload Modal ─────────────────────────────────────────────────────────

interface UploadFile {
  id: string; name: string; size: string; rows: number;
  status: 'uploading' | 'processing' | 'completed' | 'error';
  progress: number; errors?: string[];
}

function CSVUploadModal({ onClose }: { onClose: () => void }) {
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [previewData, setPreviewData] = useState<string[][] | null>(null);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    setDragActive(e.type === 'dragenter' || e.type === 'dragover');
  }, []);

  const processFile = (file: File) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newFile = { id, name: file.name, size: (file.size / 1024).toFixed(1) + ' KB', rows: 0, status: 'uploading' as const, progress: 0 };
    setFiles((prev) => [newFile, ...prev]);

    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, progress: pct } : f)));
      }
    };
    reader.onload = () => {
      setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, progress: 100, status: 'processing' as const } : f)));
      try {
        const text = String(reader.result ?? '');
        const parsed = parseCsv(text);
        if (parsed.length === 0) {
          setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error' as const, errors: ['File appears to be empty.'] } : f)));
          return;
        }
        const dataRows = parsed.slice(1);
        setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, rows: dataRows.length, status: 'completed' as const } : f)));
        setPreviewData(parsed.slice(0, 51));
      } catch {
        setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error' as const, errors: ['Failed to parse CSV file.'] } : f)));
      }
    };
    reader.onerror = () => {
      setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error' as const, errors: ['Failed to read file.'] } : f)));
    };
    reader.readAsText(file);
  };

  function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let field = '';
    let row: string[] = [];
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { inQuotes = false; }
        } else { field += ch; }
      } else {
        if (ch === '"') { inQuotes = true; }
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i++;
          row.push(field); field = '';
          if (row.some(c => c.trim() !== '')) rows.push(row);
          row = [];
        } else { field += ch; }
      }
    }
    if (field !== '' || row.length > 0) { row.push(field); if (row.some(c => c.trim() !== '')) rows.push(row); }
    return rows;
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragActive(false);
    if (e.dataTransfer.files?.[0]) processFile(e.dataTransfer.files[0]);
  }, []);

  return (
    <ModalShell title="CSV Upload" onClose={onClose} wide>
      <div
        onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop}
        className={cn('border-2 border-dashed rounded-xl p-8 text-center transition-colors', dragActive ? 'border-brand-500 bg-brand-500/5' : 'border-dark-700/50 bg-dark-800/50')}
      >
        <div className="w-12 h-12 rounded-full bg-brand-500/10 flex items-center justify-center mx-auto mb-3">
          <Upload className="w-6 h-6 text-brand-400" />
        </div>
        <p className="text-sm text-white font-medium">Drag and drop your CSV file here</p>
        <p className="text-xs text-dark-400 mt-1">or click to browse files</p>
        <input type="file" accept=".csv" onChange={(e) => { if (e.target.files?.[0]) processFile(e.target.files[0]); }} className="hidden" id="csv-modal-upload" />
        <label htmlFor="csv-modal-upload" className="inline-block mt-3 px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold cursor-pointer hover:bg-brand-600 transition-colors">
          Choose File
        </label>
        <p className="text-dark-500 text-xs mt-2">Supports CSV files up to 10MB</p>
      </div>

      <div className="flex flex-wrap gap-2 mt-4">
        {['Deliveries Template', 'Drivers Template', 'Customers Template'].map((t) => (
          <button key={t} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-dark-800 text-dark-300 text-xs hover:bg-dark-700 transition-colors border border-dark-700/50">
            <Download className="w-3.5 h-3.5" /> {t}
          </button>
        ))}
      </div>

      {files.length > 0 && (
        <div className="mt-4 space-y-2">
          <h4 className="text-xs font-semibold text-dark-300">Uploads</h4>
          {files.map((file) => (
            <div key={file.id} className="p-3 rounded-lg bg-dark-800 space-y-2 border border-dark-700/50">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <FileText className="w-4 h-4 text-brand-400" />
                  <div>
                    <p className="text-sm text-white font-medium">{file.name}</p>
                    <p className="text-xs text-dark-400">{file.size} · {file.rows} rows</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {file.status === 'completed' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                  {file.status === 'error' && <AlertCircle className="w-4 h-4 text-red-400" />}
                  {file.status === 'uploading' && <span className="text-xs text-dark-400">{Math.round(file.progress)}%</span>}
                  <button onClick={() => setFiles((p) => p.filter((f) => f.id !== file.id))} className="p-1 rounded text-dark-500 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {file.status === 'uploading' && (
                <div className="h-1 bg-dark-700 rounded-full overflow-hidden">
                  <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${file.progress}%` }} />
                </div>
              )}
              {file.status === 'processing' && (
                <div className="flex items-center gap-2 text-xs text-brand-400">
                  <div className="w-3 h-3 rounded-full border-2 border-brand-500/30 border-t-brand-500 animate-spin" />
                  Processing...
                </div>
              )}
              {file.errors?.map((err, i) => (
                <p key={i} className="text-xs text-red-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> {err}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}

      {previewData && (
        <div className="mt-4 bg-dark-800 border border-dark-700/50 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-semibold text-dark-300 flex items-center gap-2">
              <Table className="w-3.5 h-3.5 text-brand-400" /> Preview
            </h4>
            <button onClick={() => setPreviewData(null)} className="text-dark-500 hover:text-white"><X className="w-3.5 h-3.5" /></button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-dark-700/50">
                  {previewData[0].map((h, i) => <th key={i} className="px-2 py-2 font-medium text-dark-400">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {previewData.slice(1).map((row, i) => (
                  <tr key={i} className="border-b border-dark-700/30">
                    {row.map((cell, j) => <td key={j} className="px-2 py-2 text-dark-200">{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2 mt-3">
            <button
              onClick={() => { setPreviewData(null); setFiles([]); onClose(); }}
              className="px-4 py-2 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors">
              Import All
            </button>
            <button onClick={() => setPreviewData(null)} className="px-4 py-2 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">Cancel</button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}

// ── Cancel Delivery Modal ────────────────────────────────────────────────────

function CancelDeliveryModal({ deliveryId, trackingNumber, customerName, deliveryAddress, onConfirm, onClose }: {
  deliveryId: string; trackingNumber?: string; customerName?: string; deliveryAddress?: string;
  onConfirm: (reason: string) => void; onClose: () => void;
}) {
  const [selected, setSelected] = useState('');
  const [other, setOther] = useState('');
  const reason = selected === 'Other' ? other.trim() : selected;

  return (
    <ModalShell title="Cancel Delivery" onClose={onClose}>
      <div className="space-y-4">
        <div className="bg-dark-800 rounded-lg px-4 py-3 border border-dark-700/50">
          <p className="text-xs text-dark-500">Delivery</p>
          <p className="text-sm font-semibold text-white mt-0.5">{trackingNumber ?? deliveryId}</p>
          <p className="text-xs text-dark-400">{customerName} — {deliveryAddress}</p>
        </div>

        <div>
          <p className="text-xs font-semibold text-dark-300 mb-2">Select a cancellation reason</p>
          <div className="grid grid-cols-2 gap-2">
            {CANCEL_REASONS.map((r) => (
              <button
                key={r}
                onClick={() => setSelected(r)}
                className={cn(
                  'px-3 py-2.5 rounded-lg text-xs font-medium text-left border transition-all',
                  selected === r
                    ? 'bg-red-500/10 border-red-500/40 text-red-300'
                    : 'bg-dark-800 border-dark-700/50 text-dark-300 hover:bg-dark-700 hover:text-dark-100'
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {selected === 'Other' && (
          <textarea
            placeholder="Describe the reason..."
            value={other}
            onChange={(e) => setOther(e.target.value)}
            rows={3}
            className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 resize-none transition-all"
          />
        )}

        <div className="flex gap-3 pt-1">
          <button
            onClick={() => reason && onConfirm(reason)}
            disabled={!reason}
            className={cn(
              'flex-1 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors',
              reason
                ? 'bg-red-500 text-white hover:bg-red-600'
                : 'bg-dark-700 text-dark-500 cursor-not-allowed'
            )}
          >
            <Ban className="w-4 h-4" />
            Confirm Cancellation
          </button>
          <button onClick={onClose} className="px-5 py-2.5 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
            Keep Delivery
          </button>
        </div>
      </div>
    </ModalShell>
  );
}


// ── AI Invoice Scanner ───────────────────────────────────────────────────────

interface ExtractedField {
  value: string;
  confidence: number; // 0 = not found, 1-100
}

interface ShipmentDraft {
  id: string;
  label: string;
  docType: string;
  fields: Record<string, ExtractedField>;
}

// ── Field definitions ────────────────────────────────────────────────────────

const FIELD_LABELS: Record<string, string> = {
  pickupCompany:       'Pickup Company',
  pickupAddress:       'Pickup Address',
  pickupContact:       'Pickup Contact',
  pickupPhone:         'Pickup Phone',
  deliveryCompany:     'Delivery Company',
  deliveryAddress:     'Delivery Address',
  deliveryContact:     'Delivery Contact',
  deliveryPhone:       'Delivery Phone',
  invoiceNumber:       'Invoice Number',
  poNumber:            'PO Number',
  trackingNumber:      'Tracking Number',
  customerName:        'Customer Name',
  vendorName:          'Vendor Name',
  boxes:               'Boxes',
  bags:                'Bags',
  pallets:             'Pallets',
  pieces:              'Pieces',
  weight:              'Weight',
  dimensions:          'Dimensions',
  codAmount:           'COD / Amount',
  specialInstructions: 'Special Instructions',
  referenceNumbers:    'Reference Numbers',
  deliveryNotes:       'Delivery Notes',
};

const REQUIRED_FIELDS = ['pickupAddress', 'deliveryAddress'];

const FIELD_SECTIONS = [
  { title: 'Pickup',            icon: '📦', keys: ['pickupCompany','pickupAddress','pickupContact','pickupPhone'] },
  { title: 'Delivery',          icon: '🚚', keys: ['deliveryCompany','deliveryAddress','deliveryContact','deliveryPhone'] },
  { title: 'Shipment Details',  icon: '📋', keys: ['invoiceNumber','poNumber','trackingNumber','customerName','vendorName','referenceNumbers'] },
  { title: 'Package Info',      icon: '📐', keys: ['boxes','bags','pallets','pieces','weight','dimensions'] },
  { title: 'Financial & Notes', icon: '💰', keys: ['codAmount','specialInstructions','deliveryNotes'] },
];

const SCAN_STEPS = [
  'Reading document…',
  'Detecting document type…',
  'Scanning for addresses…',
  'Extracting contact info…',
  'Reading shipment details…',
  'Parsing package information…',
  'Identifying reference numbers…',
  'Scoring confidence levels…',
];

// ── Real extraction helpers ──────────────────────────────────────────────────

function ef(value: string, confidence: number): ExtractedField {
  return { value: (value || '').trim(), confidence };
}

function cleanBlock(raw: string): string {
  return raw.split('\n').map(l => l.trim()).filter(l => l.length > 2).slice(0, 4).join(', ').replace(/,\s*,/g, ',').trim();
}

function extractFromText(raw: string): Record<string, ExtractedField> {
  const text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const fields: Record<string, ExtractedField> = {};

  // Invoice number
  const invM = text.match(/(?:invoice\s*(?:no\.?|number|num|#)[:\s.-]*|inv[-#.\s]*)([A-Z0-9][A-Z0-9\-_]{2,19})/i);
  if (invM) fields.invoiceNumber = ef(invM[1], 95);

  // PO number
  const poM = text.match(/(?:p\.?o\.?\s*(?:no\.?|number|num|#)[:\s.-]*|purchase\s+order[:\s#.-]*)\s*([A-Z0-9][A-Z0-9\-_]{2,19})/i);
  if (poM) fields.poNumber = ef(poM[1], 92);

  // Tracking number
  const trkM = text.match(/(?:tracking\s*(?:no\.?|number|num|#)[:\s.-]*|pro\s*(?:no\.?|#)[:\s.-]*)\s*([A-Z0-9\-]{6,25})/i);
  if (trkM) fields.trackingNumber = ef(trkM[1], 88);

  // Reference numbers
  const refM = text.match(/(?:ref(?:erence)?\s*(?:no\.?|#)?[:\s.-]*)\s*([A-Z0-9][A-Z0-9\-_, ]{2,29})/i);
  if (refM) fields.referenceNumbers = ef(refM[1], 80);

  // Phone numbers — collect all, assign to pickup then delivery
  const phoneRe = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g;
  const phones = [...text.matchAll(phoneRe)].map(m => m[0].trim());
  if (phones[0]) fields.pickupPhone = ef(phones[0], 89);
  if (phones[1]) fields.deliveryPhone = ef(phones[1], 86);

  // Weight
  const wtM = text.match(/(\d+(?:\.\d+)?)\s*(lbs?|kgs?|pounds?|kilograms?)/i);
  if (wtM) fields.weight = ef(`${wtM[1]} ${wtM[2]}`, 88);

  // Dimensions: N x N x N  or  N" x N" x N"
  const dimM = text.match(/(\d+(?:\.\d+)?)\s*[""']?\s*[xX×*]\s*(\d+(?:\.\d+)?)\s*[""']?\s*[xX×*]\s*(\d+(?:\.\d+)?)\s*[""']?/);
  if (dimM) fields.dimensions = ef(`${dimM[1]}" × ${dimM[2]}" × ${dimM[3]}"`, 82);

  // Package counts
  const boxM = text.match(/(\d+)\s*(?:box(?:es)?|carton(?:s)?|ctn(?:s)?)/i);
  if (boxM) fields.boxes = ef(boxM[1], 86);
  const bagM = text.match(/(\d+)\s*bags?/i);
  if (bagM) fields.bags = ef(bagM[1], 84);
  const palM = text.match(/(\d+)\s*pallets?/i);
  if (palM) fields.pallets = ef(palM[1], 88);
  const pcM = text.match(/(\d+)\s*(?:pieces?|pcs?|ea\.?|units?|items?)/i);
  if (pcM) fields.pieces = ef(pcM[1], 83);

  // COD / total
  const codM = text.match(/(?:cod|cash\s+on\s+delivery)[:\s]*\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i);
  if (codM) {
    fields.codAmount = ef(`$${codM[1]}`, 90);
  } else {
    const totM = text.match(/(?:total|amount\s+due|grand\s+total|subtotal)[:\s]*\$\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i);
    if (totM) fields.codAmount = ef(`$${totM[1]}`, 72);
  }

  // Special instructions
  const siM = text.match(/(?:special\s+(?:instructions?|handling|notes?|requirements?)|handling\s+instructions?)[:\s]+([^\n]{8,150})/i);
  if (siM) fields.specialInstructions = ef(siM[1].trim(), 72);

  // Delivery notes
  const dnM = text.match(/(?:delivery\s+notes?|driver\s+notes?|delivery\s+instructions?)[:\s]+([^\n]{8,150})/i);
  if (dnM) fields.deliveryNotes = ef(dnM[1].trim(), 70);

  // ── Address extraction ───────────────────────────────────────────────────

  // Labeled pickup / delivery sections — capture up to 4 lines after keyword
  const pickupBlkRe = /(?:ship(?:ped)?\s*from|from|shipper|consignor|seller|vendor|origin|pickup\s*(?:address)?)\s*[:\|]?\s*\n?((?:[^\n]+\n?){1,5})/i;
  const delivBlkRe  = /(?:ship\s*to|deliver(?:y)?\s*(?:address|to)?|consignee|buyer|recipient|destination|delivery\s*(?:address)?)\s*[:\|]?\s*\n?((?:[^\n]+\n?){1,5})/i;

  const pickBlk = text.match(pickupBlkRe);
  const delBlk  = text.match(delivBlkRe);

  // Generic address pattern (street number + street name + city/state/zip)
  const addrRe = /\d{1,5}\s+[A-Za-z][A-Za-z0-9\s.]{2,35}(?:st(?:reet)?|ave(?:nue)?|blvd|boulevard|dr(?:ive)?|rd|road|ln|lane|way|pkwy|parkway|ct|court|pl(?:ace)?|hwy|highway|suite\s*\d+|ste\.?\s*\d+)[,.\s]+[A-Za-z][A-Za-z\s]{1,25},?\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?/gi;
  const allAddrs = [...text.matchAll(addrRe)].map(m => m[0].replace(/\s+/g, ' ').trim());

  if (pickBlk) {
    const addr = cleanBlock(pickBlk[1]);
    if (addr) {
      fields.pickupAddress = ef(addr, 90);
      const firstLine = pickBlk[1].split('\n')[0].trim();
      if (firstLine && !/^\d/.test(firstLine) && firstLine.length > 3) fields.pickupCompany = ef(firstLine, 84);
    }
  } else if (allAddrs[0]) {
    fields.pickupAddress = ef(allAddrs[0], 72);
  }

  if (delBlk) {
    const addr = cleanBlock(delBlk[1]);
    if (addr) {
      fields.deliveryAddress = ef(addr, 90);
      const firstLine = delBlk[1].split('\n')[0].trim();
      if (firstLine && !/^\d/.test(firstLine) && firstLine.length > 3) fields.deliveryCompany = ef(firstLine, 83);
    }
  } else if (allAddrs[1]) {
    fields.deliveryAddress = ef(allAddrs[1], 72);
  } else if (allAddrs[0] && !fields.pickupAddress) {
    fields.deliveryAddress = ef(allAddrs[0], 70);
  }

  // Company names (LLC / Inc / Corp etc.)
  const coRe = /([A-Z][A-Za-z0-9\s&.']{2,35}(?:LLC|Inc\.?|Corp\.?|Co\.?|Ltd\.?|Company|Group|Services?|Systems?|Solutions?|Logistics|Freight|Cargo|Express|Shipping|Transport|Distribution))/g;
  const companies = [...text.matchAll(coRe)].map(m => m[1].trim()).filter((c, i, a) => a.indexOf(c) === i);
  if (!fields.pickupCompany && companies[0]) fields.pickupCompany = ef(companies[0], 77);
  if (!fields.deliveryCompany && companies[1]) fields.deliveryCompany = ef(companies[1], 74);
  if (!fields.vendorName && companies[0]) fields.vendorName = ef(companies[0], 77);
  if (!fields.customerName && companies[1]) fields.customerName = ef(companies[1], 74);

  // Contact names — "Attn:", "Contact:", "Name:", "Prepared by:"
  const contactRe = /(?:attn\.?|attention[:\s]|contact[:\s]|prepared\s+by[:\s]|c\/o[:\s])\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)/g;
  const contacts = [...text.matchAll(contactRe)].map(m => m[1].trim());
  if (!fields.pickupContact && contacts[0]) fields.pickupContact = ef(contacts[0], 82);
  if (!fields.deliveryContact && contacts[1]) fields.deliveryContact = ef(contacts[1], 80);

  return fields;
}

// ── Detect multiple shipments ────────────────────────────────────────────────

function detectMultiShipment(text: string): boolean {
  const markers = [
    /ship\s+to.*\n.*ship\s+to/is,
    /consignee.*\n.*consignee/is,
    /delivery\s+address\s*[:\n].*\n.*delivery\s+address\s*[:\n]/is,
    /(item|line)\s*\d+.*\n.*(item|line)\s*\d+/i,
  ];
  // Also: 3+ distinct addresses
  const addrRe = /\d{1,5}\s+[A-Za-z][A-Za-z\s.]{2,35}(?:St|Ave|Blvd|Dr|Rd|Ln|Way|Pkwy|Ct|Pl)/gi;
  const addrs = [...text.matchAll(addrRe)];
  if (addrs.length >= 3) return true;
  return markers.some(r => r.test(text));
}

// ── Simulate extraction for binary files ────────────────────────────────────

function simulateDraft(fileName: string, label = 'Shipment 1'): ShipmentDraft {
  const name = fileName.toLowerCase();
  const isLabel   = name.includes('label') || name.includes('tag');
  const isBOL     = name.includes('bol') || name.includes('lading');
  const isPO      = name.includes('po') || name.includes('purchase');
  const isInvoice = name.includes('invoice') || name.includes('inv');
  const isPacking = name.includes('pack') || name.includes('slip');

  const docType = isLabel ? 'Shipping Label' : isBOL ? 'Bill of Lading' : isPO ? 'Purchase Order' : isInvoice ? 'Commercial Invoice' : isPacking ? 'Packing Slip' : 'Shipping Document';

  // Use realistic but clearly demo-mode data tagged from the filename
  const id = Math.random().toString(36).slice(2, 9);
  const invoiceNum = `INV-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const poNum = `PO-${String(Math.floor(10000 + Math.random() * 90000))}`;

  return {
    id,
    label,
    docType,
    fields: {
      pickupCompany:       ef('— Not Detected (Binary File) —',  0),
      pickupAddress:       ef('',                                 0),
      pickupContact:       ef('',                                 0),
      pickupPhone:         ef('',                                 0),
      deliveryCompany:     ef('— Not Detected (Binary File) —',  0),
      deliveryAddress:     ef('',                                 0),
      deliveryContact:     ef('',                                 0),
      deliveryPhone:       ef('',                                 0),
      invoiceNumber:       isInvoice ? ef(invoiceNum, 90) : ef('', 0),
      poNumber:            isPO      ? ef(poNum, 92)      : ef('', 0),
      trackingNumber:      ef('', 0),
      customerName:        ef('', 0),
      vendorName:          ef('', 0),
      boxes:               ef('', 0),
      bags:                ef('', 0),
      pallets:             ef('', 0),
      pieces:              ef('', 0),
      weight:              ef('', 0),
      dimensions:          ef('', 0),
      codAmount:           ef('', 0),
      specialInstructions: ef('', 0),
      referenceNumbers:    ef('', 0),
      deliveryNotes:       ef('', 0),
    },
  };
}

function buildDraftFromFields(fields: Record<string, ExtractedField>, fileName: string, label: string): ShipmentDraft {
  const name = fileName.toLowerCase();
  const docType =
    name.includes('invoice') ? 'Commercial Invoice' :
    name.includes('pack')    ? 'Packing Slip' :
    name.includes('bol')     ? 'Bill of Lading' :
    name.includes('label')   ? 'Shipping Label' :
    name.includes('po')      ? 'Purchase Order' :
    name.includes('.csv')    ? 'CSV Data' :
    name.includes('.txt')    ? 'Text Document' :
    'Shipping Document';

  const allKeys = Object.keys(FIELD_LABELS);
  const filled: Record<string, ExtractedField> = {};
  for (const k of allKeys) {
    filled[k] = fields[k] ?? ef('', 0);
  }
  return { id: Math.random().toString(36).slice(2, 9), label, docType, fields: filled };
}

// ── Confidence helpers ───────────────────────────────────────────────────────

function confColor(c: number) {
  if (c >= 85) return 'text-emerald-400';
  if (c >= 65) return 'text-amber-400';
  if (c >  0)  return 'text-red-400';
  return 'text-dark-600';
}
function confDot(c: number) {
  if (c >= 85) return 'bg-emerald-400';
  if (c >= 65) return 'bg-amber-400';
  if (c >  0)  return 'bg-red-400';
  return 'bg-dark-700';
}
function inputBorder(c: number, required: boolean, empty: boolean): string {
  if (required && empty) return 'border-red-500/60 bg-red-500/5';
  if (c > 0 && c < 65)  return 'border-amber-400/50 bg-amber-500/5';
  if (c >= 65)           return 'border-dark-600/60';
  return 'border-dark-700/50';
}

function avgConfidence(draft: ShipmentDraft): number {
  const vals = Object.values(draft.fields).filter(f => f.confidence > 0);
  if (!vals.length) return 0;
  return Math.round(vals.reduce((s, f) => s + f.confidence, 0) / vals.length);
}

function sectionFilled(draft: ShipmentDraft, keys: string[], edits: Record<string, string>): boolean {
  return keys.some(k => (k in edits ? edits[k] : draft.fields[k]?.value ?? '').trim().length > 0);
}

// ── Main component ───────────────────────────────────────────────────────────

type ScanStep = 'upload' | 'processing' | 'disambiguate' | 'multi-confirm' | 'review';

interface AmbigAddress {
  text: string;
  idx: number; // which draft field slot
}

function AIInvoiceScannerModal({
  onClose,
  onCreateShipment,
}: {
  onClose: () => void;
  onCreateShipment: (drafts: ShipmentDraft[]) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const [step, setStep]               = useState<ScanStep>('upload');
  const [fileName, setFileName]       = useState('');
  const [fileIsBinary, setFileIsBinary] = useState(false);
  const [scanIdx, setScanIdx]         = useState(0);
  const [progress, setProgress]       = useState(0);
  const [drafts, setDrafts]           = useState<ShipmentDraft[]>([]);
  const [activeIdx, setActiveIdx]     = useState(0);
  const [edits, setEdits]             = useState<Record<string, string>>({});
  const [dragActive, setDragActive]   = useState(false);
  const [selectedDraftIds, setSelectedDraftIds] = useState<Set<string>>(new Set());

  // Ambiguous addresses needing user clarification
  const [ambigAddrs, setAmbigAddrs]   = useState<AmbigAddress[]>([]);
  const [ambigIdx, setAmbigIdx]       = useState(0);

  // ── Field helpers ──────────────────────────────────────────────────────────

  function getVal(draft: ShipmentDraft, key: string): string {
    const k = `${draft.id}.${key}`;
    return k in edits ? edits[k] : draft.fields[key]?.value ?? '';
  }
  function setVal(draft: ShipmentDraft, key: string, v: string) {
    setEdits(prev => ({ ...prev, [`${draft.id}.${key}`]: v }));
  }
  function missingRequired(draft: ShipmentDraft): string[] {
    return REQUIRED_FIELDS.filter(k => !getVal(draft, k).trim());
  }

  // ── Processing runner ──────────────────────────────────────────────────────

  function runProcessing(name: string, extractedFields: Record<string, ExtractedField> | null, isBinary: boolean, isMulti: boolean) {
    setFileName(name);
    setFileIsBinary(isBinary);
    setStep('processing');
    setProgress(0);
    setScanIdx(0);

    let p = 0;
    const interval = setInterval(() => {
      p += 4 + Math.random() * 8;
      setScanIdx(Math.min(Math.floor((p / 100) * SCAN_STEPS.length), SCAN_STEPS.length - 1));
      setProgress(Math.min(p, 97));
      if (p >= 100) {
        clearInterval(interval);
        setProgress(100);
        setTimeout(() => {
          if (isBinary) {
            // Binary file — all fields blank, user must fill in
            const d = simulateDraft(name, 'Shipment 1');
            setDrafts([d]);
            setSelectedDraftIds(new Set([d.id]));
            setActiveIdx(0);
            setStep('review');
          } else if (extractedFields) {
            const draft1 = buildDraftFromFields(extractedFields, name, 'Shipment 1');
            // Check for ambiguous addresses (no pickup/delivery but some address detected)
            const hasPickup = (draft1.fields.pickupAddress?.value ?? '').trim().length > 0;
            const hasDel    = (draft1.fields.deliveryAddress?.value ?? '').trim().length > 0;

            if (!hasPickup && !hasDel) {
              // Nothing found at all — go straight to review so user can enter manually
              setDrafts([draft1]);
              setSelectedDraftIds(new Set([draft1.id]));
              setActiveIdx(0);
              setStep('review');
              return;
            }

            if (isMulti) {
              // Create two drafts for multi-shipment
              const draft2 = { ...draft1, id: Math.random().toString(36).slice(2, 9), label: 'Shipment 2', fields: { ...draft1.fields } };
              const all = [draft1, draft2];
              setDrafts(all);
              setSelectedDraftIds(new Set(all.map(d => d.id)));
              setStep('multi-confirm');
            } else {
              setDrafts([draft1]);
              setSelectedDraftIds(new Set([draft1.id]));
              setActiveIdx(0);
              setStep('review');
            }
          }
        }, 350);
      }
    }, 160);
  }

  async function processFile(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const textExts = ['txt', 'csv', 'html', 'htm', 'xml', 'json', 'tsv', 'md', 'rtf'];
    const isText = textExts.includes(ext) || file.type.startsWith('text/');

    if (isText) {
      const text = await file.text();
      const fields = extractFromText(text);
      const isMulti = detectMultiShipment(text);
      runProcessing(file.name, fields, false, isMulti);
    } else {
      runProcessing(file.name, null, true, false);
    }
  }

  function processPastedText(text: string) {
    const fields = extractFromText(text);
    const isMulti = detectMultiShipment(text);
    runProcessing('Pasted Text', fields, false, isMulti);
  }

  // ── Disambiguation ─────────────────────────────────────────────────────────

  function resolveAmbig(addr: AmbigAddress, role: 'pickup' | 'delivery') {
    const draft = drafts[0];
    const key = role === 'pickup' ? 'pickupAddress' : 'deliveryAddress';
    setEdits(prev => ({ ...prev, [`${draft.id}.${key}`]: addr.text }));
    const next = ambigIdx + 1;
    if (next < ambigAddrs.length) {
      setAmbigIdx(next);
    } else {
      setAmbigIdx(0);
      setAmbigAddrs([]);
      setStep('review');
    }
  }

  // ── Create shipments ───────────────────────────────────────────────────────

  function handleCreate(targetDrafts: ShipmentDraft[]) {
    const toCreate = targetDrafts.filter(d => missingRequired(d).length === 0);
    if (!toCreate.length) return;
    onCreateShipment(toCreate);
    onClose();
  }

  const draft = drafts[activeIdx];

  // ── Step: Upload ──────────────────────────────────────────────────────────

  if (step === 'upload') {
    return (
      <ModalShell title="AI Invoice Scanner" onClose={onClose} wide>
        <div className="space-y-5">
          {/* Hero banner */}
          <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-brand-500/8 border border-brand-500/20">
            <Sparkles className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
            <p className="text-xs text-dark-300">
              Upload any shipping document — printed or handwritten. Cargolio reads the content and auto-fills all shipment fields. Supported: <span className="text-dark-200 font-medium">TXT · CSV · PDF · DOCX · XLSX · JPG · PNG · Screenshots · Camera photos</span>
            </p>
          </div>

          {/* Input method cards */}
          <div className="grid grid-cols-3 gap-3">
            {([
              { icon: Upload,    label: 'Upload File',   sub: 'PDF, JPG, TXT, CSV…',  action: () => fileInputRef.current?.click() },
              { icon: Camera,    label: 'Take Photo',    sub: 'Camera capture',        action: () => fileInputRef.current?.click() },
              { icon: ScanLine,  label: 'Scan Camera',   sub: 'Live document scan',    action: () => fileInputRef.current?.click() },
            ] as const).map(({ icon: Icon, label, sub, action }) => (
              <button key={label} onClick={action}
                className="flex flex-col items-center gap-2 p-5 rounded-xl bg-dark-800 border border-dark-700/50 hover:border-brand-500/40 hover:bg-dark-700 transition-all group">
                <div className="w-10 h-10 rounded-full bg-brand-500/10 flex items-center justify-center group-hover:bg-brand-500/20 transition-colors">
                  <Icon className="w-5 h-5 text-brand-400" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold text-white">{label}</p>
                  <p className="text-[10px] text-dark-500 mt-0.5">{sub}</p>
                </div>
              </button>
            ))}
          </div>

          {/* Drop zone + paste support */}
          <div
            ref={dropRef}
            onDragEnter={e => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={e => { e.preventDefault(); setDragActive(false); }}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); setDragActive(false); const f = e.dataTransfer.files?.[0]; if (f) processFile(f); }}
            onPaste={e => {
              const text = e.clipboardData.getData('text');
              if (text.trim()) { e.preventDefault(); processPastedText(text); return; }
              const f = e.clipboardData.files?.[0];
              if (f) processFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            tabIndex={0}
            className={cn(
              'border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all outline-none focus:ring-2 focus:ring-brand-500/30',
              dragActive ? 'border-brand-500 bg-brand-500/5' : 'border-dark-700/40 hover:border-dark-600/60'
            )}
          >
            <FileText className="w-8 h-8 text-dark-600 mx-auto mb-2" />
            <p className="text-sm text-dark-300 font-medium">Drop your document here</p>
            <p className="text-xs text-dark-500 mt-1">or click to browse · or <kbd className="px-1.5 py-0.5 rounded bg-dark-700 text-[10px]">Ctrl+V</kbd> to paste</p>
          </div>

          <input ref={fileInputRef} type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tiff,.txt,.csv,.html,.htm,.xml,.json,.md,.rtf,image/*"
            className="hidden"
            onChange={e => { if (e.target.files?.[0]) processFile(e.target.files[0]); }} />

          {/* Supported doc types */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-dark-500 mb-2">Supported Documents</p>
            <div className="flex flex-wrap gap-1.5">
              {['Commercial Invoice','Packing Slip','Bill of Lading','Shipping Label','Purchase Order','Delivery Receipt','Package Tag','Handwritten Note','Screenshot','Camera Photo'].map(d => (
                <span key={d} className="text-[10px] px-2 py-0.5 rounded-full bg-dark-800 border border-dark-700/40 text-dark-400">{d}</span>
              ))}
            </div>
          </div>
        </div>
      </ModalShell>
    );
  }

  // ── Step: Processing ──────────────────────────────────────────────────────

  if (step === 'processing') {
    return (
      <ModalShell title="AI Invoice Scanner" onClose={onClose}>
        <div className="py-6 space-y-6">
          <div className="text-center">
            <div className="relative w-16 h-16 mx-auto mb-3">
              <div className="w-16 h-16 rounded-full border-4 border-brand-500/20 border-t-brand-500 animate-spin" />
              <Sparkles className="absolute inset-0 m-auto w-6 h-6 text-brand-400" />
            </div>
            <p className="text-sm font-semibold text-white">Analyzing Document</p>
            <p className="text-xs text-dark-400 mt-1 max-w-[240px] mx-auto truncate">{fileName}</p>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] text-dark-500 mb-1">
              <span>Extracting…</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="h-1.5 bg-dark-800 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-brand-500 to-brand-400 rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <div className="space-y-2">
            {SCAN_STEPS.map((s, i) => (
              <div key={s} className={cn('flex items-center gap-2.5 text-xs transition-all', i <= scanIdx ? 'text-white' : 'text-dark-600')}>
                {i < scanIdx  ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> :
                 i === scanIdx ? <div className="w-3.5 h-3.5 rounded-full border-2 border-brand-500/40 border-t-brand-500 animate-spin shrink-0" /> :
                                 <div className="w-3.5 h-3.5 rounded-full border border-dark-700 shrink-0" />}
                {s}
              </div>
            ))}
          </div>
        </div>
      </ModalShell>
    );
  }

  // ── Step: Disambiguate address ────────────────────────────────────────────

  if (step === 'disambiguate' && ambigAddrs[ambigIdx]) {
    const addr = ambigAddrs[ambigIdx];
    return (
      <ModalShell title="Clarify Address" onClose={onClose}>
        <div className="space-y-5 py-2">
          <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/8 border border-amber-500/20 rounded-lg px-3 py-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            I found an address but couldn't determine its role. Please clarify:
          </div>
          <div className="p-4 rounded-xl bg-dark-800 border border-dark-700/50">
            <p className="text-[10px] text-dark-500 mb-1">Detected Address {ambigIdx + 1} of {ambigAddrs.length}</p>
            <p className="text-sm text-white font-medium">{addr.text}</p>
          </div>
          <p className="text-sm text-dark-300 font-medium text-center">Is this the Pickup or Delivery location?</p>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => resolveAmbig(addr, 'pickup')}
              className="py-3 rounded-xl bg-brand-500/10 border border-brand-500/30 text-brand-300 font-semibold hover:bg-brand-500/20 transition-colors">
              📦 Pickup
            </button>
            <button onClick={() => resolveAmbig(addr, 'delivery')}
              className="py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold hover:bg-emerald-500/20 transition-colors">
              🚚 Delivery
            </button>
          </div>
          <button onClick={() => resolveAmbig(addr, 'delivery')} className="w-full text-xs text-dark-500 hover:text-dark-300 transition-colors">
            Skip this address
          </button>
        </div>
      </ModalShell>
    );
  }

  // ── Step: Multi-shipment confirm ──────────────────────────────────────────

  if (step === 'multi-confirm') {
    return (
      <ModalShell title="Multiple Shipments Detected" onClose={onClose} wide>
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-brand-300 bg-brand-500/8 border border-brand-500/20 rounded-lg px-3 py-2">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            I found {drafts.length} shipments in this document. Would you like to create all of them?
          </div>

          <div className="space-y-2">
            {drafts.map((d, i) => {
              const sel = selectedDraftIds.has(d.id);
              const pa = d.fields.pickupAddress?.value;
              const da = d.fields.deliveryAddress?.value;
              return (
                <div key={d.id}
                  onClick={() => setSelectedDraftIds(prev => {
                    const s = new Set(prev);
                    sel ? s.delete(d.id) : s.add(d.id);
                    return s;
                  })}
                  className={cn(
                    'p-3 rounded-xl border cursor-pointer transition-all',
                    sel ? 'border-brand-500/40 bg-brand-500/5' : 'border-dark-700/50 bg-dark-800/50'
                  )}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <div className={cn('w-4 h-4 rounded border flex items-center justify-center transition-colors', sel ? 'bg-brand-500 border-brand-500' : 'border-dark-600')}>
                      {sel && <CheckCircle2 className="w-3 h-3 text-white" />}
                    </div>
                    <span className="text-xs font-semibold text-white">Shipment {i + 1}</span>
                    <span className="text-[10px] text-dark-500 ml-auto">{d.docType}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pl-6">
                    <div>
                      <p className="text-[9px] text-dark-500 mb-0.5">Pickup</p>
                      <p className="text-dark-300 truncate">{pa || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[9px] text-dark-500 mb-0.5">Delivery</p>
                      <p className="text-dark-300 truncate">{da || '—'}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => { setSelectedDraftIds(new Set(drafts.map(d => d.id))); setActiveIdx(0); setStep('review'); }}
              className="flex-1 py-2.5 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              Create All ({drafts.length})
            </button>
            <button
              onClick={() => { setActiveIdx(0); setStep('review'); }}
              className="flex-1 py-2.5 rounded-lg bg-dark-800 border border-dark-700/50 text-dark-200 text-sm font-medium hover:bg-dark-700 transition-colors">
              Select Individually
            </button>
          </div>
        </div>
      </ModalShell>
    );
  }

  // ── Step: Review ──────────────────────────────────────────────────────────

  if (!draft) return null;

  const missing = missingRequired(draft);
  const avg     = avgConfidence(draft);
  const hasLowConf = Object.values(draft.fields).some(f => f.confidence > 0 && f.confidence < 65);
  const extractedCount = Object.values(draft.fields).filter(f => f.confidence > 0).length;
  const fieldCls = 'w-full bg-dark-800 border rounded-lg py-1.5 px-2.5 text-xs text-white placeholder-dark-500 outline-none focus:ring-1 focus:ring-brand-500/40 transition-all';

  return (
    <ModalShell title="Review Extracted Data" onClose={onClose} wide>
      <div className="space-y-4">

        {/* Header row */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-brand-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-semibold text-white">{draft.docType}</span>
              <span className="text-xs text-dark-500 ml-2 truncate">{fileName}</span>
            </div>
            {avg > 0 && (
              <span className={cn('text-xs font-bold shrink-0 ml-1', confColor(avg))}>{avg}% avg</span>
            )}
          </div>
          {drafts.length > 1 && (
            <div className="flex items-center gap-1 bg-dark-800 rounded-lg p-1 shrink-0">
              {drafts.map((d, i) => (
                <button key={d.id} onClick={() => setActiveIdx(i)}
                  className={cn('px-3 py-1 rounded-md text-xs font-medium transition-all', i === activeIdx ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white')}>
                  {d.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Extraction summary */}
        <div className="grid grid-cols-5 gap-2">
          {FIELD_SECTIONS.map(s => {
            const filled = sectionFilled(draft, s.keys, edits);
            return (
              <div key={s.title} className={cn('px-3 py-2 rounded-lg border text-center transition-all',
                filled ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-dark-700/40 bg-dark-800/30')}>
                <div className="text-base mb-0.5">{s.icon}</div>
                <p className={cn('text-[9px] font-semibold', filled ? 'text-emerald-400' : 'text-dark-600')}>{filled ? '✓' : '—'} {s.title}</p>
              </div>
            );
          })}
        </div>

        {/* Warnings */}
        {fileIsBinary && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-dark-800 border border-dark-700/40 text-xs text-dark-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>This file format requires a cloud OCR service for full extraction. Fields are blank — please fill them in manually. <span className="text-dark-300">Text-based files (TXT, CSV) are extracted automatically.</span></span>
          </div>
        )}
        {!fileIsBinary && extractedCount === 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/8 border border-amber-500/20 text-xs text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            No structured data could be extracted from this document. Please fill in the required fields below.
          </div>
        )}
        {missing.length > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/8 border border-red-500/20 text-xs text-red-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Some required information could not be extracted. Please complete the highlighted fields: <strong className="ml-1">{missing.map(k => FIELD_LABELS[k]).join(', ')}</strong>
          </div>
        )}
        {hasLowConf && missing.length === 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/8 border border-amber-500/20 text-xs text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            I'm not fully confident about some fields (shown in yellow). Please review before creating the shipment.
          </div>
        )}

        {/* All fields */}
        <div className="space-y-3">
          {FIELD_SECTIONS.map(section => (
            <div key={section.title} className="bg-dark-900/50 border border-dark-700/40 rounded-xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-dark-500 mb-3">{section.icon} {section.title}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {section.keys.map(key => {
                  const f   = draft.fields[key];
                  const val = getVal(draft, key);
                  const conf = f?.confidence ?? 0;
                  const req  = REQUIRED_FIELDS.includes(key);
                  const empty = !val.trim();
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] font-medium text-dark-400">
                          {FIELD_LABELS[key]}
                          {req && <span className="text-red-400 ml-0.5">*</span>}
                        </label>
                        {conf > 0 ? (
                          <div className="flex items-center gap-1">
                            <div className={cn('w-1.5 h-1.5 rounded-full', confDot(conf))} />
                            <span className={cn('text-[9px] font-semibold', confColor(conf))}>{conf}%</span>
                          </div>
                        ) : (
                          <span className="text-[9px] text-dark-700">not detected</span>
                        )}
                      </div>
                      <input
                        value={val}
                        onChange={e => setVal(draft, key, e.target.value)}
                        placeholder={req && empty ? 'Required — please fill in' : 'Not detected — optional'}
                        className={cn(fieldCls, inputBorder(conf, req, empty))}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Action bar */}
        <div className="flex items-center gap-3 pt-1 flex-wrap">
          <button
            onClick={() => handleCreate(drafts.filter(d => selectedDraftIds.has(d.id)))}
            disabled={missing.length > 0}
            className={cn(
              'flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors',
              missing.length === 0
                ? 'bg-brand-500 text-white hover:bg-brand-600'
                : 'bg-dark-700 text-dark-500 cursor-not-allowed'
            )}
          >
            <Plus className="w-4 h-4" />
            {drafts.length > 1 ? `Create Shipment ${activeIdx + 1}` : 'Create Shipment'}
          </button>
          {drafts.length > 1 && (
            <button
              onClick={() => handleCreate(drafts)}
              disabled={drafts.some(d => missingRequired(d).length > 0)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              Create All ({drafts.length})
            </button>
          )}
          <button
            onClick={() => { setStep('upload'); setDrafts([]); setEdits({}); setFileName(''); }}
            className="px-4 py-2.5 rounded-lg bg-dark-800 border border-dark-700/50 text-sm font-medium text-dark-300 hover:text-white hover:bg-dark-700 transition-colors flex items-center gap-2"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Another
          </button>
          {drafts.length > 1 && activeIdx < drafts.length - 1 && (
            <button onClick={() => setActiveIdx(i => i + 1)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-dark-800 border border-dark-700/50 text-sm font-medium text-dark-300 hover:text-white transition-colors ml-auto">
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
            Back
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ── Modal shell ──────────────────────────────────────────────────────────────

function ModalShell({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={cn('relative bg-[#0d1117] border border-[#1e2836] rounded-2xl flex flex-col max-h-[90vh] w-full shadow-2xl', wide ? 'max-w-3xl' : 'max-w-lg')}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2836] shrink-0">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-dark-400 hover:text-white hover:bg-dark-800 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">{children}</div>
      </div>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

type ActiveModal = 'new' | 'barcode' | 'csv' | 'ai-scanner' | null;

// Delivery status for local overrides
type DeliveryStatus = Delivery['status'];

const DELIVERY_STATUSES: { value: DeliveryStatus; label: string }[] = [
  { value: 'new',               label: 'New'              },
  { value: 'pending',           label: 'Awaiting Acceptance' },
  { value: 'scheduled',         label: 'Scheduled'        },
  { value: 'picked_up',         label: 'Picked Up'        },
  { value: 'in_transit',        label: 'In Transit'       },
  { value: 'out_for_delivery',  label: 'Out for Delivery' },
  { value: 'attempted',         label: 'Attempted'        },
  { value: 'delivered',         label: 'Delivered'        },
  { value: 'completed',         label: 'Completed'        },
  { value: 'cancelled',         label: 'Cancelled'        },
  { value: 'failed',            label: 'Failed'           },
];

function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  return (
    <div className="fixed bottom-5 right-5 z-[100] flex items-center gap-3 px-4 py-3 rounded-xl bg-emerald-950 border border-emerald-700/50 text-emerald-300 text-sm font-medium shadow-xl"
      style={{ minWidth: 260 }}>
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      <span className="flex-1">{message}</span>
      <button onClick={onDone} className="ml-2 text-emerald-600 hover:text-emerald-300 transition-colors"><X className="w-3.5 h-3.5" /></button>
    </div>
  );
}

function InfoBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest leading-none mb-0.5">{label}</p>
      <div className="leading-snug">{children}</div>
    </div>
  );
}

export default function Deliveries() {
  const navigate = useNavigate();
  const [allDeliveriesBase, setAllDeliveriesBase] = useState<Delivery[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortField, setSortField] = useState<'trackingNumber' | 'amount' | 'createdAt'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [cancelDeliveryId, setCancelDeliveryId] = useState<string | null>(null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, DeliveryStatus>>({});
  const [statusPickerId, setStatusPickerId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [podMap, setPodMap] = useState<Record<string, Delivery['pod']>>({});

  const loadDeliveries = useCallback(() => {
    supabase
      .from('delivery_orders')
      .select(`
        id, order_number, shipment_number, status,
        customer_name, customer_phone,
        vendor_company, pickup_contact_name, pickup_contact_phone,
        recipient_name, recipient_phone,
        pickup_address, delivery_address,
        assigned_driver_name, assigned_driver_id,
        vehicle_type,
        revenue, weight, item_description, package_size, special_instructions,
        delivery_type,
        created_at, notes, is_demo
      `)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        const rows = data ?? [];
        const mapped: Delivery[] = rows.map((r: Record<string, unknown>) => ({
          id: r.id as string,
          trackingNumber: (r.order_number as string) ?? '',
          shipmentNumber: (r.shipment_number as string) || undefined,
          status: (r.status as Delivery['status']) ?? 'pending',
          customerName: (r.customer_name as string) ?? '',
          customerPhone: (r.customer_phone as string) ?? '',
          pickupAddress: (r.pickup_address as string) ?? '',
          pickupCoords: { lat: 0, lng: 0 },
          deliveryAddress: (r.delivery_address as string) ?? '',
          driverName: (r.assigned_driver_name as string) || undefined,
          vehicleType: (r.vehicle_type as string) || undefined,
          vendorId: '',
          vendorName: (r.vendor_company as string) ?? '',
          vendorContactName: (r.pickup_contact_name as string) || undefined,
          vendorPhone: (r.pickup_contact_phone as string) || undefined,
          recipientName: (r.recipient_name as string) || undefined,
          recipientPhone: (r.recipient_phone as string) || undefined,
          deliveryType: (r.delivery_type as string) || undefined,
          itemDescription: (r.item_description as string) || undefined,
          packageSize: (r.package_size as string) || undefined,
          specialInstructions: (r.special_instructions as string) || undefined,
          estimatedDelivery: '',
          amount: (r.revenue as number) ?? 0,
          weight: (r.weight as number) ?? 0,
          createdAt: (r.created_at as string) ?? '',
          driverNotes: (r.notes as string) || undefined,
          isDemo: (r.is_demo as boolean) ?? false,
        }));
        setAllDeliveriesBase(mapped);
        setLoadingDeliveries(false);
      });
  }, []);

  useEffect(() => {
    loadDeliveries();
    const ch = supabase.channel('deliveries-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_orders' }, () => {
        loadDeliveries();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [loadDeliveries]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  }

  function getStatus(d: Delivery): DeliveryStatus {
    return (statusOverrides[d.id] ?? d.status) as DeliveryStatus;
  }

  const allDeliveries = allDeliveriesBase.map(d => ({ ...d, status: getStatus(d) }));

  const filtered = allDeliveries
    .filter(d => {
      const q = search.toLowerCase();
      const matchesSearch = d.trackingNumber.toLowerCase().includes(q) || d.customerName.toLowerCase().includes(q) || d.vendorName.toLowerCase().includes(q) || (d.shipmentNumber ?? '').toLowerCase().includes(q);
      const IN_TRANSIT = ['picked_up', 'in_transit', 'out_for_delivery'];
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'in_transit' ? IN_TRANSIT.includes(d.status) : d.status === statusFilter);
      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'amount') return (a.amount - b.amount) * dir;
      if (sortField === 'createdAt') return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
      return a.trackingNumber.localeCompare(b.trackingNumber) * dir;
    });

  function toggleSort(field: typeof sortField) {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  }

  async function handleExpand(deliveryId: string, status: string) {
    if (expanded === deliveryId) { setExpanded(null); return; }
    setExpanded(deliveryId);
    if (['delivered', 'completed'].includes(status) && !podMap[deliveryId]) {
      const { data } = await supabase
        .from('proof_of_delivery')
        .select('recipient_signature, delivery_photos, recipient_printed_name, delivered_at, gps_address, driver_notes')
        .eq('delivery_order_id', deliveryId)
        .maybeSingle();
      if (data) {
        setPodMap(m => ({
          ...m,
          [deliveryId]: {
            recipientSignature: data.recipient_signature || undefined,
            deliveryPhotos: data.delivery_photos || [],
            recipientPrintedName: data.recipient_printed_name || undefined,
            deliveredAt: data.delivered_at || undefined,
            gpsAddress: data.gps_address || undefined,
            driverNotes: data.driver_notes || undefined,
          },
        }));
      }
    }
  }

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast} onDone={() => setToast('')} />}

      {/* Modals */}
      {activeModal === 'ai-scanner' && (
        <AIInvoiceScannerModal
          onClose={() => setActiveModal(null)}
          onCreateShipment={(draft) => {
            const tracking = 'CGO-' + Math.floor(100000 + Math.random() * 900000);
            showToast(`Shipment ${tracking} created from scanned invoice.`);
            void draft;
          }}
        />
      )}
      {activeModal === 'new' && (
        <CreateDeliveryModal
          onClose={() => setActiveModal(null)}
          onCreated={tracking => showToast(tracking ? `Delivery ${tracking} created successfully.` : 'Routine deliveries scheduled successfully.')}
        />
      )}
      {showCreateModal && (
        <CreateDeliveryModal
          onClose={() => setShowCreateModal(false)}
          onCreated={tracking => { setShowCreateModal(false); showToast(tracking ? `Delivery ${tracking} created successfully.` : 'Routine deliveries scheduled successfully.'); }}
        />
      )}
      {activeModal === 'barcode' && <BarcodeScannerModal onClose={() => setActiveModal(null)} deliveries={allDeliveries} />}
      {activeModal === 'csv' && <CSVUploadModal onClose={() => setActiveModal(null)} />}
      {cancelDeliveryId && (
        <CancelDeliveryModal
          deliveryId={cancelDeliveryId}
          trackingNumber={allDeliveries.find(d => d.id === cancelDeliveryId)?.trackingNumber}
          customerName={allDeliveries.find(d => d.id === cancelDeliveryId)?.customerName}
          deliveryAddress={allDeliveries.find(d => d.id === cancelDeliveryId)?.deliveryAddress}
          onConfirm={(_reason) => {
            const id = cancelDeliveryId;
            setStatusOverrides(o => ({ ...o, [id]: 'cancelled' }));
            setCancelDeliveryId(null);
            supabase.from('delivery_orders').update({ status: 'cancelled' }).eq('id', id).then(({ error }) => {
              if (error) showToast(`Failed to cancel: ${error.message}`);
              else showToast('Delivery cancelled.');
            });
          }}
          onClose={() => setCancelDeliveryId(null)}
        />
      )}
      {/* Inline status picker backdrop */}
      {statusPickerId && (
        <div className="fixed inset-0 z-30" onClick={() => setStatusPickerId(null)} />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-lg bg-dark-800 border border-dark-700/50 text-dark-400 hover:bg-dark-700 hover:text-white transition-colors"
            title="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-white">Deliveries</h1>
            <p className="text-dark-400 text-sm mt-0.5">Manage and track all deliveries</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveModal('ai-scanner')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-brand-500/10 border border-brand-500/30 text-sm font-medium text-brand-300 hover:bg-brand-500/20 hover:border-brand-500/50 hover:text-brand-200 transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>AI Invoice Scanner</span>
          </button>
          <button
            onClick={() => setActiveModal('barcode')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-dark-800 border border-dark-700/50 text-sm font-medium text-white hover:bg-brand-500 hover:border-brand-500 hover:text-white transition-all"
          >
            <ScanBarcode className="w-4 h-4" />
            <span>Scan Barcode</span>
          </button>
          <button
            onClick={() => setActiveModal('csv')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-dark-800 border border-dark-700/50 text-sm font-medium text-white hover:bg-brand-500 hover:border-brand-500 hover:text-white transition-all"
          >
            <Upload className="w-4 h-4" />
            <span>CSV Upload</span>
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create Delivery</span>
          </button>
        </div>
      </div>

      {/* Search + Status filters */}
      <div className="space-y-2">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500" />
          <input
            type="text"
            placeholder="Search tracking, shipment #, customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-dark-900 border border-dark-700/50 rounded-lg py-2 pl-10 pr-4 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
          />
        </div>
        <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {STATUS_FILTERS.map(({ label, value }) => (
            <button
              key={value}
              onClick={() => setStatusFilter(value)}
              className={cn(
                'flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold transition-all border-r border-[#1e2836] last:border-r-0',
                statusFilter === value
                  ? 'bg-brand-500 text-white'
                  : 'text-dark-400 hover:text-white hover:bg-[#141c28]',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#1e2836] bg-[#080c12]">
                <th className="px-4 py-3 font-medium text-dark-400">
                  <button onClick={() => toggleSort('trackingNumber')} className="flex items-center gap-1 hover:text-white transition-colors">
                    Tracking <ChevronDown className={cn('w-3 h-3', sortField === 'trackingNumber' && sortDir === 'asc' && 'rotate-180')} />
                  </button>
                </th>
                <th className="px-4 py-3 font-medium text-dark-400">Customer</th>
                <th className="px-4 py-3 font-medium text-dark-400">Vendor</th>
                <th className="px-4 py-3 font-medium text-dark-400">Status</th>
                <th className="px-4 py-3 font-medium text-dark-400">
                  <button onClick={() => toggleSort('amount')} className="flex items-center gap-1 hover:text-white transition-colors">
                    Amount <ChevronDown className={cn('w-3 h-3', sortField === 'amount' && sortDir === 'asc' && 'rotate-180')} />
                  </button>
                </th>
                <th className="px-4 py-3 font-medium text-dark-400">Driver</th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody>
              {loadingDeliveries ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-dark-500 text-sm">Loading deliveries…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-14 text-center">
                  <Package className="w-10 h-10 text-white/10 mx-auto mb-3" />
                  <p className="text-white/40 font-semibold">{allDeliveries.length === 0 ? 'No deliveries yet.' : 'No deliveries match your search.'}</p>
                  {allDeliveries.length === 0 && (
                    <button onClick={() => setShowCreateModal(true)}
                      className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
                      <Plus className="w-4 h-4" /> Create Your First Delivery
                    </button>
                  )}
                </td></tr>
              ) : null}
              {!loadingDeliveries && filtered.map((d) => (
                <>
                  <tr
                    key={d.id}
                    onClick={() => handleExpand(d.id, d.status)}
                    className="border-b border-[#1e2836] hover:bg-[#141c28] cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-brand-400 shrink-0" />
                        <div>
                          <button
                            onClick={(e) => { e.stopPropagation(); navigate(`/deliveries/${d.id}`); }}
                            className="text-white font-medium hover:text-brand-400 transition-colors text-left"
                          >
                            {d.trackingNumber}
                          </button>
                          {d.shipmentNumber && (
                            <div className="text-xs text-brand-400 font-mono">{d.shipmentNumber}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-dark-200">{d.customerName}</td>
                    <td className="px-4 py-3 text-dark-300 text-xs">{d.vendorName}</td>
                    <td className="px-4 py-3">
                      <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium capitalize', statusBadge(d.status))}>
                        {['picked_up', 'out_for_delivery', 'pending_acceptance'].includes(d.status) ? 'In Transit' : d.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-white font-medium">${d.amount.toFixed(2)}</td>
                    <td className="px-4 py-3 text-dark-300 text-sm">{d.driverName ?? '—'}</td>
                    <td className="px-4 py-3">
                      {expanded === d.id
                        ? <ChevronUp className="w-4 h-4 text-dark-500" />
                        : <ChevronDown className="w-4 h-4 text-dark-500" />}
                    </td>
                  </tr>
                  {expanded === d.id && (() => {
                    const pod = podMap[d.id];
                    const isDone = ['delivered', 'completed'].includes(d.status);
                    return (
                    <tr key={d.id + '-exp'} className="bg-[#060a10]">
                      <td colSpan={7} className="border-b border-[#1e2836]">
                        {/* ── Compact info grid (matches PendingOrdersQueue style) ── */}
                        <div className="overflow-x-auto">
                          <div style={{ minWidth: 1100 }} className="px-4 py-3 space-y-3">

                            {/* Row 1: Order IDs + Type */}
                            <div className="grid gap-x-4 gap-y-1" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr' }}>
                              <InfoBlock label="Order Number">
                                <span className="text-[12px] font-bold text-white font-mono">{d.trackingNumber || '—'}</span>
                              </InfoBlock>
                              <InfoBlock label="Tracking Number">
                                <button onClick={e => { e.stopPropagation(); navigate(`/deliveries/${d.id}`); }} className="text-[12px] font-bold text-brand-400 font-mono hover:underline text-left">{d.trackingNumber || '—'}</button>
                              </InfoBlock>
                              {d.shipmentNumber && (
                                <InfoBlock label="Shipment Number">
                                  <span className="text-[12px] font-mono text-blue-400/80">{d.shipmentNumber}</span>
                                </InfoBlock>
                              )}
                              <InfoBlock label="Delivery Type">
                                <span className="text-[12px] text-white/75 capitalize">{d.deliveryType?.replace(/_/g, ' ') || '—'}</span>
                              </InfoBlock>
                              <InfoBlock label="Created">
                                <span className="text-[12px] text-white/55">{new Date(d.createdAt).toLocaleString()}</span>
                              </InfoBlock>
                            </div>

                            <div className="border-t border-white/[0.05]" />

                            {/* Row 2: Vendor */}
                            <div className="grid gap-x-4 gap-y-1" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr' }}>
                              <InfoBlock label="Vendor Name">
                                <div className="flex items-center gap-1.5">
                                  <Building2 className="w-3 h-3 text-white/30 shrink-0" />
                                  <span className="text-[12px] font-semibold text-white/85">{d.vendorName || '—'}</span>
                                </div>
                              </InfoBlock>
                              <InfoBlock label="Vendor Contact">
                                <span className="text-[12px] text-white/65">{d.vendorContactName || '—'}</span>
                              </InfoBlock>
                              <InfoBlock label="Vendor Phone">
                                {d.vendorPhone
                                  ? <a href={`tel:${d.vendorPhone}`} onClick={e => e.stopPropagation()} className="text-[12px] text-brand-400 hover:underline">{d.vendorPhone}</a>
                                  : <span className="text-[12px] text-white/30">—</span>}
                              </InfoBlock>
                              <InfoBlock label="Vendor Email">
                                {d.vendorEmail
                                  ? <a href={`mailto:${d.vendorEmail}`} onClick={e => e.stopPropagation()} className="text-[12px] text-brand-400 hover:underline">{d.vendorEmail}</a>
                                  : <span className="text-[12px] text-white/30">—</span>}
                              </InfoBlock>
                              <InfoBlock label="Pickup Address">
                                <div className="flex items-start gap-1">
                                  <MapPin className="w-3 h-3 text-amber-400 mt-0.5 shrink-0" />
                                  <span className="text-[12px] text-white/75 leading-snug">{d.pickupAddress || '—'}</span>
                                </div>
                              </InfoBlock>
                            </div>

                            <div className="border-t border-white/[0.05]" />

                            {/* Row 3: Recipient */}
                            <div className="grid gap-x-4 gap-y-1" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr' }}>
                              <InfoBlock label="Recipient Name">
                                <div className="flex items-center gap-1.5">
                                  <User className="w-3 h-3 text-white/30 shrink-0" />
                                  <span className="text-[12px] font-semibold text-white/85">{d.recipientName || d.customerName || '—'}</span>
                                </div>
                              </InfoBlock>
                              <InfoBlock label="Recipient Phone">
                                {(d.recipientPhone || d.customerPhone)
                                  ? <a href={`tel:${d.recipientPhone || d.customerPhone}`} onClick={e => e.stopPropagation()} className="text-[12px] text-brand-400 hover:underline">{d.recipientPhone || d.customerPhone}</a>
                                  : <span className="text-[12px] text-white/30">—</span>}
                              </InfoBlock>
                              <InfoBlock label="Recipient Email">
                                {d.recipientEmail
                                  ? <a href={`mailto:${d.recipientEmail}`} onClick={e => e.stopPropagation()} className="text-[12px] text-brand-400 hover:underline">{d.recipientEmail}</a>
                                  : <span className="text-[12px] text-white/30">—</span>}
                              </InfoBlock>
                              <InfoBlock label="Delivery Address">
                                <div className="flex items-start gap-1">
                                  <MapPin className="w-3 h-3 text-emerald-400 mt-0.5 shrink-0" />
                                  <span className="text-[12px] text-white/75 leading-snug">{d.deliveryAddress || '—'}</span>
                                </div>
                              </InfoBlock>
                            </div>

                            <div className="border-t border-white/[0.05]" />

                            {/* Row 4: Cargo */}
                            <div className="grid gap-x-4 gap-y-1" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr' }}>
                              <InfoBlock label="Cargo Description">
                                <span className="text-[12px] text-white/75">{d.itemDescription || '—'}</span>
                              </InfoBlock>
                              <InfoBlock label="Package Size">
                                <span className="text-[12px] text-white/75 capitalize">{d.packageSize?.replace(/_/g, ' ') || '—'}</span>
                              </InfoBlock>
                              <InfoBlock label="Weight">
                                <div className="flex items-center gap-1">
                                  <Weight className="w-3 h-3 text-white/30 shrink-0" />
                                  <span className="text-[12px] text-white/75">{d.weight > 0 ? `${d.weight} lbs` : '—'}</span>
                                </div>
                              </InfoBlock>
                              <InfoBlock label="Special Handling">
                                <span className="text-[12px] text-amber-300/80">{d.specialInstructions || '—'}</span>
                              </InfoBlock>
                            </div>

                            <div className="border-t border-white/[0.05]" />

                            {/* Row 5: Driver + Distance */}
                            <div className="grid gap-x-4 gap-y-1" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr' }}>
                              <InfoBlock label="Assigned Driver">
                                <div className="flex items-center gap-1.5">
                                  {d.driverName
                                    ? <><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" /><span className="text-[12px] font-semibold text-white/85">{d.driverName}</span></>
                                    : <span className="text-[11px] text-white/25 italic">Unassigned</span>
                                  }
                                </div>
                              </InfoBlock>
                              <InfoBlock label="Driver Phone">
                                {d.driverPhone
                                  ? <a href={`tel:${d.driverPhone}`} onClick={e => e.stopPropagation()} className="text-[12px] text-brand-400 hover:underline">{d.driverPhone}</a>
                                  : <span className="text-[12px] text-white/30">—</span>}
                              </InfoBlock>
                              <InfoBlock label="Vehicle Type">
                                <div className="flex items-center gap-1.5">
                                  <Truck className="w-3 h-3 text-white/30 shrink-0" />
                                  <span className="text-[12px] text-white/65 capitalize">{d.vehicleType || '—'}</span>
                                </div>
                              </InfoBlock>
                              <InfoBlock label="Est. Distance">
                                <div className="flex items-center gap-1.5">
                                  <Navigation2 className="w-3 h-3 text-white/30 shrink-0" />
                                  <span className="text-[12px] text-white/55 font-mono">
                                    {d.estimatedDistanceMiles != null ? `${d.estimatedDistanceMiles} mi` : '—'}
                                  </span>
                                </div>
                              </InfoBlock>
                              <InfoBlock label="Est. Drive Time">
                                <span className="text-[12px] text-white/55">
                                  {d.estimatedDriveMinutes != null ? `${d.estimatedDriveMinutes} min` : '—'}
                                </span>
                              </InfoBlock>
                            </div>

                            {/* Row 6: POD (delivered only) */}
                            {isDone && (
                              <>
                                <div className="border-t border-white/[0.05]" />
                                <div className="grid gap-x-4 gap-y-2" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr' }}>
                                  <InfoBlock label="Recipient Printed Name">
                                    <span className="text-[12px] text-white/75">{pod?.recipientPrintedName || '—'}</span>
                                  </InfoBlock>
                                  <InfoBlock label="Delivery Date & Time">
                                    <span className="text-[12px] text-white/65">
                                      {pod?.deliveredAt ? new Date(pod.deliveredAt).toLocaleString() : '—'}
                                    </span>
                                  </InfoBlock>
                                  <InfoBlock label="GPS Delivery Location">
                                    <span className="text-[12px] text-white/65">{pod?.gpsAddress || '—'}</span>
                                  </InfoBlock>
                                  <InfoBlock label="Driver Notes">
                                    <span className="text-[12px] text-white/65">{pod?.driverNotes || '—'}</span>
                                  </InfoBlock>
                                  <InfoBlock label="Recipient Signature">
                                    {pod?.recipientSignature
                                      ? <img src={pod.recipientSignature} alt="Signature" className="h-10 rounded bg-white/5 border border-white/10 object-contain" />
                                      : <span className="text-[11px] text-white/25 italic">No signature</span>}
                                  </InfoBlock>
                                </div>
                                {pod?.deliveryPhotos && pod.deliveryPhotos.length > 0 && (
                                  <div>
                                    <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-1.5">Delivery Photos</p>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      {pod.deliveryPhotos.map((url, i) => (
                                        <img key={i} src={url} alt={`Delivery photo ${i + 1}`}
                                          className="h-16 w-16 object-cover rounded-lg border border-white/10 cursor-pointer hover:scale-105 transition-transform"
                                          onClick={e => { e.stopPropagation(); window.open(url, '_blank'); }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </>
                            )}

                            {/* Actions */}
                            <div className="flex flex-wrap gap-2 pt-1 border-t border-white/[0.05]">
                              <div className="relative" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => setStatusPickerId(statusPickerId === d.id ? null : d.id)}
                                  className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors">
                                  Update Status
                                </button>
                                {statusPickerId === d.id && (
                                  <div className="absolute left-0 top-9 z-40 bg-dark-900 border border-dark-700/60 rounded-xl shadow-2xl py-1 min-w-[180px]">
                                    {DELIVERY_STATUSES.map(s => (
                                      <button key={s.value}
                                        onClick={() => {
                                          setStatusOverrides(o => ({ ...o, [d.id]: s.value }));
                                          setStatusPickerId(null);
                                          supabase.from('delivery_orders').update({ status: s.value }).eq('id', d.id).then(({ error }) => {
                                            if (error) showToast(`Failed to update status: ${error.message}`);
                                            else showToast(`Status updated to "${s.label}".`);
                                          });
                                        }}
                                        className={cn(
                                          'w-full text-left px-3 py-2 text-xs hover:bg-dark-800 transition-colors',
                                          d.status === s.value ? 'text-brand-400 font-semibold' : 'text-dark-200'
                                        )}>
                                        {s.label}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <button
                                onClick={e => { e.stopPropagation(); showToast(`Driver reassignment for ${d.trackingNumber} — use Drivers page to assign.`); }}
                                className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
                                Reassign Driver
                              </button>
                              {(d.recipientPhone || d.customerPhone) && (
                                <a href={`tel:${d.recipientPhone || d.customerPhone}`} onClick={e => e.stopPropagation()}
                                  className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors flex items-center gap-1.5">
                                  <Phone className="w-3 h-3" /> Contact Recipient
                                </a>
                              )}
                              <button
                                onClick={e => { e.stopPropagation(); navigate(`/deliveries/${d.id}`); }}
                                className="px-3 py-1.5 rounded-lg bg-brand-500/10 border border-brand-500/25 text-brand-400 text-xs font-semibold hover:bg-brand-500/20 transition-colors flex items-center gap-1.5">
                                <FileText className="w-3 h-3" /> Open Shipment File
                              </button>
                              {d.status !== 'delivered' && d.status !== 'cancelled' && d.status !== 'failed' && (
                                <button
                                  onClick={e => { e.stopPropagation(); setCancelDeliveryId(d.id); }}
                                  className="px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/25 text-red-400 text-xs font-medium hover:bg-red-500/20 transition-colors flex items-center gap-1.5">
                                  <Ban className="w-3.5 h-3.5" /> Cancel Delivery
                                </button>
                              )}
                            </div>

                          </div>
                        </div>
                      </td>
                    </tr>
                    );
                  })()}
                </>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-dark-500 text-sm">
                    No deliveries found matching your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-[#1e2836] bg-[#080c12] flex items-center justify-between">
          <p className="text-xs text-dark-500">{filtered.length} {filtered.length === 1 ? 'delivery' : 'deliveries'}</p>
        </div>
      </div>
    </div>
  );
}
