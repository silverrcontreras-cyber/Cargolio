import { useRef, useState, useEffect, useCallback } from 'react';
import { X, Camera, PenLine, MapPin, CircleCheck as CheckCircle, Loader as Loader2, ImagePlus, Trash2, RotateCcw, Navigation } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PODResult {
  pickupPhotos: string[];
  pickupAt: string | null;
  recipientSignature: string;
  recipientPrintedName: string;
  deliveryPhotos: string[];
  deliveredAt: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAddress: string;
  driverNotes: string;
}

interface Props {
  orderId: string;
  orderNumber: string;
  /** 'pickup' = capture pickup photo only; 'delivery' = full POD */
  captureType: 'pickup' | 'delivery';
  /** If a POD record already exists (e.g., pickup already done), pass its id so we update */
  existingPodId?: string | null;
  onComplete: () => void;
  onClose: () => void;
}

// ── Image compression ─────────────────────────────────────────────────────────

async function compressImage(file: File): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const MAX_W = 1200;
      const scale = Math.min(1, MAX_W / img.width);
      const canvas = document.createElement('canvas');
      canvas.width  = Math.round(img.width  * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.src = url;
  });
}

// ── Signature Pad ─────────────────────────────────────────────────────────────

function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef   = useRef<HTMLCanvasElement>(null);
  const drawing     = useRef(false);
  const lastPos     = useRef<{ x: number; y: number } | null>(null);
  const [isEmpty, setIsEmpty] = useState(true);

  function getPos(e: React.MouseEvent | React.TouchEvent) {
    const rect = canvasRef.current!.getBoundingClientRect();
    const src  = 'touches' in e ? e.touches[0] : e;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  }

  function startDraw(e: React.MouseEvent | React.TouchEvent) {
    e.preventDefault();
    drawing.current = true;
    lastPos.current = getPos(e);
    setIsEmpty(false);
  }

  function draw(e: React.MouseEvent | React.TouchEvent) {
    e.preventDefault();
    if (!drawing.current || !canvasRef.current || !lastPos.current) return;
    const ctx  = canvasRef.current.getContext('2d')!;
    const pos  = getPos(e);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth   = 2.5;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.stroke();
    lastPos.current = pos;
    onChange(canvasRef.current.toDataURL('image/png'));
  }

  function endDraw(e: React.MouseEvent | React.TouchEvent) {
    e.preventDefault();
    drawing.current = false;
    lastPos.current = null;
  }

  function clear() {
    const c = canvasRef.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setIsEmpty(true);
    onChange('');
  }

  // Size canvas to container on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => {
      const { width } = canvas.getBoundingClientRect();
      canvas.width  = width;
      canvas.height = 140;
    });
    ro.observe(canvas.parentElement!);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="relative">
      <canvas
        ref={canvasRef}
        className="w-full bg-[#080c12] rounded-xl border border-[#1e2836] touch-none"
        style={{ height: 140 }}
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
      />
      {isEmpty && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <p className="text-dark-500 text-sm flex items-center gap-2">
            <PenLine className="w-4 h-4" /> Sign here
          </p>
        </div>
      )}
      {!isEmpty && (
        <button
          onClick={clear}
          className="absolute top-2 right-2 p-1.5 rounded-lg bg-dark-800 text-dark-400 hover:text-white transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

// ── Photo Grid ────────────────────────────────────────────────────────────────

function PhotoGrid({
  photos,
  maxPhotos = 5,
  label,
  onAdd,
  onRemove,
}: {
  photos: string[];
  maxPhotos?: number;
  label: string;
  onAdd: (dataUrl: string) => void;
  onRemove: (idx: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    for (const file of files.slice(0, maxPhotos - photos.length)) {
      const compressed = await compressImage(file);
      onAdd(compressed);
    }
    e.target.value = '';
  }

  return (
    <div>
      <p className="text-xs font-semibold text-dark-300 mb-2">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        {photos.map((src, i) => (
          <div key={i} className="relative aspect-square rounded-lg overflow-hidden bg-[#080c12] border border-[#1e2836]">
            <img src={src} alt={`photo-${i}`} className="w-full h-full object-cover" />
            <button
              onClick={() => onRemove(i)}
              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-red-400 flex items-center justify-center hover:bg-red-500 hover:text-white transition-colors"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
        {photos.length < maxPhotos && (
          <button
            onClick={() => inputRef.current?.click()}
            className="aspect-square rounded-lg border-2 border-dashed border-[#1e2836] flex flex-col items-center justify-center gap-1 text-dark-500 hover:border-brand-500/50 hover:text-brand-400 transition-colors"
          >
            <ImagePlus className="w-5 h-5" />
            <span className="text-[10px] font-medium">Add Photo</span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={handleFiles}
      />
    </div>
  );
}

// ── GPS Capture ───────────────────────────────────────────────────────────────

function GPSCapture({
  lat, lng, address,
  onCapture,
}: {
  lat: number | null;
  lng: number | null;
  address: string;
  onCapture: (lat: number, lng: number, address: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');

  async function capture() {
    setLoading(true);
    setError('');
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { timeout: 10000 })
      );
      const { latitude, longitude } = pos.coords;
      let addr = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      try {
        const r = await fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
          { headers: { 'Accept-Language': 'en' } }
        );
        const j = await r.json();
        if (j.display_name) addr = j.display_name;
      } catch { /* keep coordinate fallback */ }
      onCapture(latitude, longitude, addr);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'GPS unavailable';
      setError(msg.includes('denied') ? 'Location access denied' : 'Could not get location');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <p className="text-xs font-semibold text-dark-300 mb-2">GPS Location</p>
      {lat && lng ? (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
          <MapPin className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-emerald-300 font-medium">Location captured</p>
            <p className="text-[10px] text-dark-400 mt-0.5 break-all">{address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}</p>
          </div>
          <button onClick={capture} disabled={loading} className="ml-auto shrink-0 text-dark-500 hover:text-dark-300 transition-colors">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <button
          onClick={capture}
          disabled={loading}
          className={cn(
            'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-dashed text-sm font-medium transition-all',
            loading
              ? 'border-brand-500/30 text-brand-400 bg-brand-500/5'
              : 'border-[#1e2836] text-dark-400 hover:border-brand-500/50 hover:text-brand-400'
          )}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
          {loading ? 'Capturing location…' : 'Capture GPS Location'}
        </button>
      )}
      {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function PODCapture({ orderId, orderNumber, captureType, existingPodId, onComplete, onClose }: Props) {
  // Photos
  const [pickupPhotos,   setPickupPhotos]   = useState<string[]>([]);
  const [deliveryPhotos, setDeliveryPhotos] = useState<string[]>([]);

  // Delivery POD fields
  const [signature,     setSignature]     = useState('');
  const [printedName,   setPrintedName]   = useState('');
  const [gpsLat,        setGpsLat]        = useState<number | null>(null);
  const [gpsLng,        setGpsLng]        = useState<number | null>(null);
  const [gpsAddress,    setGpsAddress]    = useState('');
  const [driverNotes,   setDriverNotes]   = useState('');

  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  const handleGPS = useCallback((lat: number, lng: number, addr: string) => {
    setGpsLat(lat); setGpsLng(lng); setGpsAddress(addr);
  }, []);

  // Validation
  const pickupValid   = pickupPhotos.length >= 1;
  const deliveryValid = signature !== '' && printedName.trim() !== '' && deliveryPhotos.length >= 1;
  const canSubmit     = captureType === 'pickup' ? pickupValid : deliveryValid;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSaving(true);
    setError('');
    try {
      const now = new Date().toISOString();

      if (captureType === 'pickup') {
        // Upsert POD record with pickup data
        const payload = {
          delivery_order_id: orderId,
          pickup_photos:     pickupPhotos,
          pickup_at:         now,
          updated_at:        now,
        };
        if (existingPodId) {
          const { error: e } = await supabase
            .from('proof_of_delivery')
            .update(payload)
            .eq('id', existingPodId);
          if (e) throw e;
        } else {
          const { error: e } = await supabase
            .from('proof_of_delivery')
            .insert(payload);
          if (e) throw e;
        }
        // Update delivery order status to picked_up
        const { error: e2 } = await supabase
          .from('delivery_orders')
          .update({ status: 'picked_up', picked_up_at: now, updated_at: now })
          .eq('id', orderId);
        if (e2) throw e2;

      } else {
        // Upsert POD record with delivery data
        const delivPayload = {
          delivery_order_id:      orderId,
          recipient_signature:    signature,
          recipient_printed_name: printedName.trim(),
          delivery_photos:        deliveryPhotos,
          delivered_at:           now,
          gps_lat:                gpsLat,
          gps_lng:                gpsLng,
          gps_address:            gpsAddress,
          driver_notes:           driverNotes.trim(),
          confirmation_status:    'confirmed',
          updated_at:             now,
        };
        if (existingPodId) {
          const { error: e } = await supabase
            .from('proof_of_delivery')
            .update(delivPayload)
            .eq('id', existingPodId);
          if (e) throw e;
        } else {
          const { error: e } = await supabase
            .from('proof_of_delivery')
            .insert(delivPayload);
          if (e) throw e;
        }
        // Update delivery order status to delivered
        const { error: e2 } = await supabase
          .from('delivery_orders')
          .update({ status: 'delivered', completed_at: now, updated_at: now })
          .eq('id', orderId);
        if (e2) throw e2;
      }

      onComplete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const title = captureType === 'pickup' ? 'Pickup Confirmation' : 'Proof of Delivery';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-lg bg-[#0d1117] border border-[#1e2836] rounded-t-2xl sm:rounded-2xl flex flex-col max-h-[92vh] shadow-2xl">

        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[#1e2836] shrink-0">
          <div className="w-8 h-8 rounded-xl bg-brand-500/15 flex items-center justify-center shrink-0">
            {captureType === 'pickup'
              ? <Camera className="w-4 h-4 text-brand-400" />
              : <PenLine className="w-4 h-4 text-brand-400" />
            }
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-white">{title}</h3>
            <p className="text-xs text-dark-500">{orderNumber}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-dark-400 hover:text-white hover:bg-dark-800 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 scrollbar-thin">

          {captureType === 'pickup' ? (
            <>
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/8 border border-amber-500/20">
                <Camera className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <p className="text-xs text-amber-300">
                  Photograph the package before pickup to prove you received the correct item.
                  At least <strong>1 photo</strong> is required.
                </p>
              </div>
              <PhotoGrid
                photos={pickupPhotos}
                maxPhotos={3}
                label="Pickup Photos (required)"
                onAdd={p => setPickupPhotos(prev => [...prev, p])}
                onRemove={i => setPickupPhotos(prev => prev.filter((_, idx) => idx !== i))}
              />
            </>
          ) : (
            <>
              {/* Delivery photos */}
              <PhotoGrid
                photos={deliveryPhotos}
                maxPhotos={5}
                label="Delivery Photos — required (up to 5)"
                onAdd={p => setDeliveryPhotos(prev => [...prev, p])}
                onRemove={i => setDeliveryPhotos(prev => prev.filter((_, idx) => idx !== i))}
              />

              {/* Signature */}
              <div>
                <p className="text-xs font-semibold text-dark-300 mb-2">Recipient Signature <span className="text-red-400">*</span></p>
                <SignaturePad onChange={setSignature} />
              </div>

              {/* Printed name */}
              <div>
                <p className="text-xs font-semibold text-dark-300 mb-2">Recipient Printed Name <span className="text-red-400">*</span></p>
                <input
                  type="text"
                  value={printedName}
                  onChange={e => setPrintedName(e.target.value)}
                  placeholder="Type full name"
                  className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
                />
              </div>

              {/* GPS */}
              <GPSCapture lat={gpsLat} lng={gpsLng} address={gpsAddress} onCapture={handleGPS} />

              {/* Driver notes */}
              <div>
                <p className="text-xs font-semibold text-dark-300 mb-2">Driver Notes (optional)</p>
                <textarea
                  value={driverNotes}
                  onChange={e => setDriverNotes(e.target.value)}
                  placeholder="Left at door, handed to security, etc."
                  rows={2}
                  className="w-full bg-[#080c12] border border-[#1e2836] rounded-xl px-3 py-2.5 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 resize-none transition-all"
                />
              </div>
            </>
          )}

          {error && (
            <p className="text-xs text-red-400 bg-red-500/8 border border-red-500/20 rounded-xl px-4 py-3">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-[#1e2836] shrink-0">
          {captureType === 'delivery' && !deliveryValid && (
            <p className="text-[11px] text-dark-500 mb-3">
              Required: {deliveryPhotos.length === 0 && 'at least 1 photo'}{deliveryPhotos.length === 0 && (signature === '' || !printedName) && ', '}
              {signature === '' && 'signature'}{signature === '' && !printedName && ', '}{!printedName.trim() && 'printed name'}
            </p>
          )}
          {captureType === 'pickup' && !pickupValid && (
            <p className="text-[11px] text-dark-500 mb-3">At least 1 pickup photo is required</p>
          )}
          <button
            onClick={handleSubmit}
            disabled={!canSubmit || saving}
            className={cn(
              'w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold transition-all',
              canSubmit && !saving
                ? 'bg-brand-500 text-white hover:bg-brand-600 shadow-[0_2px_12px_rgba(59,130,246,0.01)]'
                : 'bg-dark-800 text-dark-500 cursor-not-allowed'
            )}
          >
            {saving
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
              : <><CheckCircle className="w-4 h-4" /> {captureType === 'pickup' ? 'Confirm Pickup' : 'Complete Delivery'}</>
            }
          </button>
        </div>
      </div>
    </div>
  );
}
