import { useEffect, useState, useCallback } from 'react';
import {
  Tag, Package, Printer, RefreshCw, QrCode, Barcode, Plus, X, Search,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface LabelShipment {
  id: string;
  order_number: string;
  shipment_number: string | null;
  tracking_number: string | null;
  master_barcode: string | null;
  master_qr: string | null;
  customer_name: string | null;
  pickup_address: string | null;
  delivery_address: string | null;
  weight: string | null;
  package_count: number | null;
  status: string;
}

interface PackageItem {
  id: string;
  sequence: number;
  description: string | null;
  weight: string | null;
  barcode_value: string | null;
  qr_value: string | null;
  status: string | null;
}

function generateBarcode(): string {
  const prefix = 'CGO';
  const num = Math.floor(Math.random() * 90000000 + 10000000);
  return `${prefix}${num}`;
}

function generateQr(): string {
  return `QR-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

export default function VendorLabels() {
  const { vendor } = useVendorProfile();
  const [shipments, setShipments] = useState<LabelShipment[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<LabelShipment | null>(null);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadShipments = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('delivery_orders')
      .select('id, order_number, shipment_number, tracking_number, master_barcode, master_qr, customer_name, pickup_address, delivery_address, weight, package_count, status')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(100);
    setShipments((data ?? []) as LabelShipment[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { loadShipments(); }, [loadShipments]);

  async function selectShipment(s: LabelShipment) {
    setSelected(s);
    const { data } = await supabase.from('shipment_packages')
      .select('id, sequence, description, weight, barcode_value, qr_value, status')
      .eq('shipment_id', s.id).order('sequence', { ascending: true });
    setPackages((data ?? []) as PackageItem[]);
  }

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2500); }

  async function generateLabels(shipmentId: string, count: number) {
    const rows = Array.from({ length: count }, (_, i) => ({
      shipment_id: shipmentId,
      sequence: i + 1,
      description: `Package ${i + 1}`,
      barcode_value: generateBarcode(),
      qr_value: generateQr(),
      status: 'pending',
    }));
    await supabase.from('shipment_packages').insert(rows);
    const masterBarcode = generateBarcode();
    const masterQr = generateQr();
    await supabase.from('delivery_orders').update({ master_barcode: masterBarcode, master_qr: masterQr }).eq('id', shipmentId);
    showToast(`${count} label${count !== 1 ? 's' : ''} generated`);
    loadShipments();
    const s = shipments.find(x => x.id === shipmentId);
    if (s) selectShipment({ ...s, master_barcode: masterBarcode, master_qr: masterQr });
  }

  async function reprintLabel(pkg: PackageItem) {
    const newBarcode = generateBarcode();
    const newQr = generateQr();
    await supabase.from('shipment_packages').update({ barcode_value: newBarcode, qr_value: newQr }).eq('id', pkg.id);
    showToast('Label reprinted');
    if (selected) selectShipment(selected);
  }

  function printLabel(barcode: string, qr: string, shipmentNum: string, pkgInfo: string) {
    const w = window.open('', '_blank', 'width=400,height=300');
    if (!w) { showToast('Please allow popups to print labels'); return; }
    w.document.write(`
      <html><head><title>Label - ${shipmentNum}</title>
      <style>
        body { font-family: monospace; padding: 20px; text-align: center; }
        .label { border: 2px solid #000; padding: 15px; border-radius: 8px; }
        .shipment { font-size: 18px; font-weight: bold; margin-bottom: 8px; }
        .barcode { font-size: 24px; letter-spacing: 2px; margin: 10px 0; }
        .qr { font-size: 12px; color: #666; }
        .info { font-size: 11px; margin-top: 8px; }
      </style></head><body>
      <div class="label">
        <div class="shipment">${shipmentNum}</div>
        <div class="info">${pkgInfo}</div>
        <div class="barcode">||| ${barcode} |||</div>
        <div class="qr">QR: ${qr}</div>
      </div>
      <script>window.print();</script>
      </body></html>`);
    w.document.close();
  }

  function printAllLabels() {
    if (!selected || packages.length === 0) return;
    packages.forEach((p, i) => {
      setTimeout(() => printLabel(p.barcode_value ?? 'N/A', p.qr_value ?? 'N/A', selected.shipment_number ?? selected.order_number, `Pkg ${p.sequence}: ${p.description ?? ''}`), i * 500);
    });
  }

  const filtered = shipments.filter(s => {
    if (!search) return true;
    const q = search.toUpperCase();
    return s.order_number?.toUpperCase().includes(q) || s.shipment_number?.toUpperCase().includes(q) || s.customer_name?.toUpperCase().includes(q);
  });

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Labels</h1>
          <p className="text-white/40 text-sm mt-1">Create, print, and reprint shipping labels with barcodes and QR codes.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 flex items-center gap-2 transition-colors">
          <Plus className="w-4 h-4" /> Create Labels
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search shipments..."
          className="w-full bg-dark-900 border border-dark-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40" />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Shipment list */}
        <div className="lg:col-span-1 space-y-2">
          {loading ? <div className="text-white/30 text-sm text-center py-8">Loading...</div> :
           filtered.length === 0 ? <div className="text-white/30 text-sm text-center py-8">No shipments found</div> :
           filtered.map(s => (
            <button key={s.id} onClick={() => selectShipment(s)}
              className={cn('w-full text-left p-3 rounded-lg border transition-all',
                selected?.id === s.id ? 'bg-brand-500/10 border-brand-500/30' : 'bg-dark-900 border-dark-700 hover:border-dark-600')}>
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-white/30 shrink-0" />
                <span className="text-sm font-mono font-semibold text-white truncate">{s.shipment_number ?? s.order_number}</span>
              </div>
              <p className="text-xs text-white/40 mt-1 truncate">{s.customer_name ?? s.delivery_address ?? '—'}</p>
              {s.master_barcode && <span className="text-[10px] font-mono text-brand-400 mt-1 block">{s.master_barcode}</span>}
            </button>
          ))}
        </div>

        {/* Label detail */}
        <div className="lg:col-span-2">
          {selected ? (
            <div className="bg-dark-900 border border-dark-700 rounded-xl p-5 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">{selected.shipment_number ?? selected.order_number}</h2>
                  <p className="text-xs text-white/40">{selected.customer_name ?? '—'}</p>
                </div>
                <button onClick={printAllLabels} disabled={packages.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 disabled:opacity-50 flex items-center gap-1.5 transition-colors">
                  <Printer className="w-3.5 h-3.5" /> Print All
                </button>
              </div>

              {/* Master Label */}
              <div className="bg-dark-800/40 border border-dark-700/50 rounded-lg p-4">
                <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider mb-3">Master Label</p>
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    {selected.master_barcode ? (
                      <>
                        <div className="flex items-center gap-2 mb-1"><Barcode className="w-4 h-4 text-brand-400" /><span className="font-mono text-sm text-white">{selected.master_barcode}</span></div>
                        <div className="flex items-center gap-2"><QrCode className="w-4 h-4 text-white/40" /><span className="font-mono text-xs text-white/50">{selected.master_qr ?? '—'}</span></div>
                      </>
                    ) : (
                      <button onClick={() => generateLabels(selected.id, selected.package_count ?? 1)}
                        className="px-3 py-1.5 rounded-lg bg-brand-500/10 text-brand-400 text-xs font-semibold hover:bg-brand-500/20 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5" /> Generate Master Label
                      </button>
                    )}
                  </div>
                  {selected.master_barcode && (
                    <button onClick={() => printLabel(selected.master_barcode!, selected.master_qr ?? '', selected.shipment_number ?? selected.order_number, 'Master Label')}
                      className="px-3 py-1.5 rounded-lg bg-dark-800 border border-dark-700 text-white/70 text-xs font-medium hover:text-white hover:bg-dark-700 flex items-center gap-1.5">
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                  )}
                </div>
              </div>

              {/* Package Manifest / Labels */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-white/60 uppercase tracking-wider">Package Manifest ({packages.length})</h3>
                  {packages.length === 0 && (
                    <button onClick={() => generateLabels(selected.id, selected.package_count ?? 1)}
                      className="text-xs text-brand-400 hover:text-brand-300 flex items-center gap-1">
                      <Plus className="w-3 h-3" /> Generate Labels
                    </button>
                  )}
                </div>
                {packages.length > 0 ? (
                  <div className="space-y-2">
                    {packages.map(p => (
                      <div key={p.id} className="flex items-center gap-3 bg-dark-800/40 border border-dark-700/50 rounded-lg px-3 py-2.5">
                        <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0 text-xs font-bold text-white/40">{p.sequence}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white/80 truncate">{p.description ?? `Package ${p.sequence}`}</p>
                          <div className="flex items-center gap-3 mt-0.5">
                            {p.barcode_value && <span className="text-[10px] font-mono text-brand-400 flex items-center gap-1"><Barcode className="w-2.5 h-2.5" />{p.barcode_value}</span>}
                            {p.qr_value && <span className="text-[10px] font-mono text-white/30 flex items-center gap-1"><QrCode className="w-2.5 h-2.5" />{p.qr_value}</span>}
                          </div>
                        </div>
                        <button onClick={() => printLabel(p.barcode_value ?? 'N/A', p.qr_value ?? 'N/A', selected.shipment_number ?? selected.order_number, `Pkg ${p.sequence}: ${p.description ?? ''}`)}
                          className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-dark-700 transition-colors" title="Print">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => reprintLabel(p)}
                          className="p-2 rounded-lg text-white/40 hover:text-brand-400 hover:bg-dark-700 transition-colors" title="Reprint">
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-white/30 py-4 text-center">No package labels generated yet</p>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-dark-900 border border-dark-700 rounded-xl p-12 text-center">
              <Tag className="w-10 h-10 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/40">Select a shipment to view and print labels</p>
            </div>
          )}
        </div>
      </div>

      {/* Create Labels Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setShowCreate(false)}>
          <div className="bg-dark-900 border border-dark-700 rounded-2xl p-5 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Create Labels</h3>
              <button onClick={() => setShowCreate(false)} className="text-white/30 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm text-white/50 mb-3">Select a shipment to generate labels for:</p>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {shipments.map(s => (
                <button key={s.id} onClick={() => { selectShipment(s); setShowCreate(false); }}
                  className="w-full text-left p-2.5 rounded-lg bg-dark-800 hover:bg-dark-700 border border-dark-700 transition-colors">
                  <span className="text-sm font-mono text-white">{s.shipment_number ?? s.order_number}</span>
                  <span className="text-xs text-white/40 ml-2">{s.customer_name ?? ''}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 bg-dark-800 border border-brand-500/30 rounded-xl px-4 py-3 shadow-2xl z-50 text-sm text-white animate-[dropdownIn_0.15s_ease-out]">
          {toast}
        </div>
      )}
    </div>
  );
}
