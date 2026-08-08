import { useState, useRef, useCallback, useEffect } from 'react';
import type { Driver } from '../data/mockData';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, X, Upload, Car, ChevronDown, Send, CircleAlert as AlertCircle, CircleCheck as CheckCircle, MessageSquare, ClipboardList, Circle as XCircle, Copy, Eye, EyeOff, Truck, Navigation } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { PasswordConfirmModal } from '../components/PasswordConfirmModal';

// ── Types ────────────────────────────────────────────────────────────────────

type VehicleType =
  | 'sedan' | 'suv' | 'truck' | 'van';

const VEHICLE_OPTIONS: { value: VehicleType; label: string }[] = [
  { value: 'sedan',           label: 'Sedan' },
  { value: 'suv',             label: 'SUV' },
  { value: 'truck',           label: 'Truck' },
  { value: 'van',             label: 'Van' },
];

const US_STATES = [
  'Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut',
  'Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa',
  'Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan',
  'Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada',
  'New Hampshire','New Jersey','New Mexico','New York','North Carolina',
  'North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island',
  'South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont',
  'Virginia','Washington','West Virginia','Wisconsin','Wyoming',
  'District of Columbia',
];

interface NewDriverForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  streetAddress: string;
  aptSuite: string;
  city: string;
  state: string;
  zipCode: string;
  vehicleType: VehicleType | '';
  rearSeatsFold: boolean;
}

const EMPTY_FORM: NewDriverForm = {
  firstName: '', lastName: '', email: '', phone: '',
  streetAddress: '', aptSuite: '', city: '', state: '', zipCode: '',
  vehicleType: '', rearSeatsFold: false,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors',
        on ? 'bg-blue-500' : 'bg-white/10',
      )}
    >
      <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'translate-x-5' : 'translate-x-0')} />
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[10px] text-white/40 uppercase tracking-wider mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function Input({ value, onChange, placeholder, type = 'text' }: {
  value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3.5 text-sm text-white placeholder-white/20 outline-none focus:border-blue-500/50 transition-colors"
    />
  );
}

// ── File upload zone ─────────────────────────────────────────────────────────

interface UploadedFile { name: string; size: number; file: File }

function UploadZone({
  label, description, file, onFile, onClear,
}: {
  label: string; description: string;
  file: UploadedFile | null; onFile: (f: UploadedFile) => void; onClear: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) onFile({ name: f.name, size: f.size, file: f });
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) onFile({ name: f.name, size: f.size, file: f });
  }

  const fmtSize = (b: number) => b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <div>
      <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider mb-2">{label}</p>
      {file ? (
        <div className="flex items-center gap-3 p-3 bg-emerald-500/8 border border-emerald-500/30 rounded-xl">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center shrink-0">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white truncate">{file.name}</p>
            <p className="text-[10px] text-white/30">{fmtSize(file.size)}</p>
          </div>
          <button onClick={onClear} className="p-1 rounded-lg text-white/30 hover:text-red-400 hover:bg-red-500/10 transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => ref.current?.click()}
          className="flex flex-col items-center justify-center gap-2 p-5 border-2 border-dashed border-white/10 rounded-xl cursor-pointer hover:border-blue-500/50 hover:bg-blue-500/4 transition-all group"
        >
          <div className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center group-hover:bg-blue-500/10 transition-colors">
            <Upload className="w-4.5 h-4.5 text-white/30 group-hover:text-blue-400 transition-colors" />
          </div>
          <div className="text-center">
            <p className="text-xs font-medium text-white/50 group-hover:text-white transition-colors">{description}</p>
            <p className="text-[10px] text-white/25 mt-0.5">PDF, DOC, DOCX — drag & drop or click</p>
          </div>
          <input ref={ref} type="file" accept=".pdf,.doc,.docx" onChange={handleChange} className="hidden" />
        </div>
      )}
    </div>
  );
}

// ── Add Driver Modal ─────────────────────────────────────────────────────────

type ModalStep = 'info' | 'send_docs' | 'sent';

function AddDriverModal({ onClose, onAdd }: { onClose: () => void; onAdd: (form: NewDriverForm) => void }) {
  const [step, setStep] = useState<ModalStep>('info');
  const [form, setForm] = useState<NewDriverForm>({ ...EMPTY_FORM });
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [contractFile, setContractFile] = useState<UploadedFile | null>(null);
  const [w9File, setW9File] = useState<UploadedFile | null>(null);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof NewDriverForm, string>>>({});

  function set<K extends keyof NewDriverForm>(k: K, v: NewDriverForm[K]) {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  }

  function validate() {
    const e: typeof errors = {};
    if (!form.firstName.trim()) e.firstName = 'Required';
    if (!form.lastName.trim()) e.lastName = 'Required';
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) e.email = 'Valid email required';
    if (!form.phone.trim()) e.phone = 'Required';
    if (!form.vehicleType) e.vehicleType = 'Select a vehicle type';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleContinue() {
    if (validate()) setStep('send_docs');
  }

  function handleSend() {
    setSending(true);
    setTimeout(() => { setSending(false); onAdd(form); setStep('sent'); }, 1800);
  }

  function handleSkip() {
    onAdd(form);
    onClose();
  }

  const canSend = contractFile !== null && w9File !== null;
  const selectedVehicle = VEHICLE_OPTIONS.find((v) => v.value === form.vehicleType);

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
      <div className="bg-[#0d1117] border border-white/10 rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/20 flex items-center justify-center">
              {step === 'sent'
                ? <CheckCircle className="w-4 h-4 text-emerald-400" />
                : <Car className="w-4 h-4 text-blue-400" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {step === 'info' ? 'Add New Driver' : step === 'send_docs' ? 'Send Documents' : 'Driver Added'}
              </h2>
              <p className="text-xs text-white/40 mt-0.5">
                {step === 'info' ? 'Driver details' : step === 'send_docs' ? `Sending to ${form.firstName} ${form.lastName}` : 'Invitation sent successfully'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Step dots */}
            <div className="flex gap-1.5">
              {(['info', 'send_docs', 'sent'] as ModalStep[]).map((s, i) => (
                <span key={s} className={cn('w-1.5 h-1.5 rounded-full transition-colors',
                  step === s ? 'bg-blue-400' : i < (['info','send_docs','sent'] as ModalStep[]).indexOf(step) ? 'bg-blue-500/40' : 'bg-white/10'
                )} />
              ))}
            </div>
            <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/30 hover:text-white transition-all">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-5 space-y-4">

          {step === 'info' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First Name">
                  <Input value={form.firstName} onChange={(v) => set('firstName', v)} placeholder="John" />
                  {errors.firstName && <p className="text-[10px] text-red-400 mt-1">{errors.firstName}</p>}
                </Field>
                <Field label="Last Name">
                  <Input value={form.lastName} onChange={(v) => set('lastName', v)} placeholder="Smith" />
                  {errors.lastName && <p className="text-[10px] text-red-400 mt-1">{errors.lastName}</p>}
                </Field>
              </div>

              <Field label="Email Address">
                <Input value={form.email} onChange={(v) => set('email', v)} placeholder="john@example.com" type="email" />
                {errors.email && <p className="text-[10px] text-red-400 mt-1">{errors.email}</p>}
              </Field>

              <Field label="Phone Number">
                <Input value={form.phone} onChange={(v) => set('phone', v)} placeholder="+1 555-000-0000" type="tel" />
                {errors.phone && <p className="text-[10px] text-red-400 mt-1">{errors.phone}</p>}
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Street Address">
                  <Input value={form.streetAddress} onChange={(v) => set('streetAddress', v)} placeholder="123 Main St" />
                </Field>
                <Field label="Apt, Suite, Unit">
                  <Input value={form.aptSuite} onChange={(v) => set('aptSuite', v)} placeholder="Apt 4B" />
                </Field>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <Field label="City">
                  <Input value={form.city} onChange={(v) => set('city', v)} placeholder="Los Angeles" />
                </Field>
                <Field label="State">
                  <select
                    value={form.state}
                    onChange={(e) => set('state', e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-blue-500/50 transition-colors"
                  >
                    <option value="">Select state...</option>
                    {US_STATES.map(s => <option key={s} value={s} className="bg-[#0d1117]">{s}</option>)}
                  </select>
                </Field>
                <Field label="ZIP Code">
                  <Input value={form.zipCode} onChange={(v) => set('zipCode', v)} placeholder="90001" />
                </Field>
              </div>

              <Field label="Vehicle Type">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setVehicleOpen((o) => !o)}
                    className={cn(
                      'w-full flex items-center justify-between bg-white/5 border rounded-xl py-2.5 px-3.5 text-sm transition-colors',
                      vehicleOpen ? 'border-blue-500/50' : 'border-blue-500/30 hover:border-blue-500/50',
                      form.vehicleType ? 'text-white' : 'text-white/30',
                    )}
                  >
                    <span>{selectedVehicle?.label ?? 'Select vehicle type...'}</span>
                    <ChevronDown className={cn('w-4 h-4 text-white/40 transition-transform', vehicleOpen && 'rotate-180')} />
                  </button>
                  {vehicleOpen && (
                    <div className="absolute top-full left-0 right-0 mt-1.5 bg-[#0d1117] border border-blue-500/30 rounded-xl overflow-hidden z-50 shadow-2xl">
                      {VEHICLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => { set('vehicleType', opt.value); setVehicleOpen(false); }}
                          className={cn(
                            'w-full text-left px-4 py-2.5 text-sm transition-colors',
                            form.vehicleType === opt.value
                              ? 'bg-blue-500/10 text-blue-400'
                              : 'text-white/70 hover:bg-white/5 hover:text-white',
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {errors.vehicleType && <p className="text-[10px] text-red-400 mt-1">{errors.vehicleType}</p>}
              </Field>

              {/* Rear seats toggle */}
              <div className="flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-xl">
                <div>
                  <p className="text-sm font-medium text-white">Rear Seats Fold Down</p>
                  <p className="text-xs text-white/40 mt-0.5">
                    {form.rearSeatsFold ? 'Rear seats fold flat for extra cargo space' : 'Rear seats do not fold down'}
                  </p>
                </div>
                <Toggle on={form.rearSeatsFold} onToggle={() => set('rearSeatsFold', !form.rearSeatsFold)} />
              </div>
            </>
          )}

          {step === 'send_docs' && (
            <>
              {/* Recipient summary */}
              <div className="flex items-center gap-3 p-3.5 bg-white/5 border border-white/10 rounded-xl">
                <div className="w-9 h-9 rounded-full bg-blue-500/15 border border-blue-500/20 flex items-center justify-center text-blue-400 text-xs font-bold shrink-0">
                  {form.firstName[0]}{form.lastName[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white">{form.firstName} {form.lastName}</p>
                  <p className="text-xs text-white/40 truncate">{form.email} · {form.phone}</p>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-1 rounded-full">
                  <MessageSquare className="w-3 h-3" />
                  SMS + Email
                </div>
              </div>

              {/* SMS preview */}
              <div className="p-3.5 bg-white/5 border border-white/10 rounded-xl">
                <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider mb-2">SMS Preview</p>
                <div className="bg-white/5 rounded-xl p-3">
                  <p className="text-xs text-white/70 leading-relaxed">
                    Hi <span className="text-white font-medium">{form.firstName || 'Driver'}</span>, you have received your contract and W-9 to sign — find them in your email. Please review and sign at your earliest convenience. — Cargolio
                  </p>
                </div>
              </div>

              {/* Upload zones */}
              <UploadZone
                label="Contract"
                description="Upload the contract to send"
                file={contractFile}
                onFile={setContractFile}
                onClear={() => setContractFile(null)}
              />
              <UploadZone
                label="W-9 Form"
                description="Upload the W-9 to send"
                file={w9File}
                onFile={setW9File}
                onClear={() => setW9File(null)}
              />

              {!canSend && (
                <div className="flex items-start gap-2 p-3 bg-amber-500/8 border border-amber-500/20 rounded-xl">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-300">Both the contract and W-9 must be uploaded before sending.</p>
                </div>
              )}

              <p className="text-[10px] text-white/30 text-center">PDF, DOC, DOCX — drag & drop or click to upload</p>
            </>
          )}

          {step === 'sent' && (
            <div className="flex flex-col items-center justify-center py-8 gap-4 text-center">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center">
                <CheckCircle className="w-8 h-8 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">{form.firstName} {form.lastName} added!</h3>
                <p className="text-sm text-white/40 mt-1 max-w-xs">
                  An SMS notification and email with the attached documents have been sent to the driver.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 w-full mt-2">
                <div className="p-3 bg-white/5 border border-white/10 rounded-xl text-center">
                  <p className="text-[10px] text-white/30 uppercase tracking-wider">SMS Sent</p>
                  <p className="text-xs font-semibold text-emerald-400 mt-1">{form.phone}</p>
                </div>
                <div className="p-3 bg-white/5 border border-white/10 rounded-xl text-center">
                  <p className="text-[10px] text-white/30 uppercase tracking-wider">Email Sent</p>
                  <p className="text-xs font-semibold text-emerald-400 mt-1 truncate">{form.email}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-white/8 shrink-0">
          {step === 'info' && (
            <div className="flex gap-3">
              <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-sm font-semibold transition-all">
                Cancel
              </button>
              <button onClick={handleContinue} className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all">
                Continue
              </button>
            </div>
          )}

          {step === 'send_docs' && (
            <div className="flex gap-3">
              <button onClick={handleSkip} className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-white/8 text-sm font-medium transition-all">
                Skip
              </button>
              <button
                onClick={handleSend}
                disabled={!canSend || sending}
                className={cn(
                  'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all',
                  canSend && !sending
                    ? 'bg-blue-500 hover:bg-blue-400 text-white'
                    : 'bg-white/5 text-white/30 cursor-not-allowed',
                )}
              >
                {sending ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send Contract & W-9
                  </>
                )}
              </button>
            </div>
          )}

          {step === 'sent' && (
            <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-sm font-bold transition-all">
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

// ── Application types ─────────────────────────────────────────────────────────

interface DriverApp {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string | null;
  vehicle_type: string;
  vehicle_plate: string | null;
  has_insurance: boolean;
  has_license: boolean;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string;
}

function generatePassword(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

// ── Approve Modal ─────────────────────────────────────────────────────────────

function ApproveModal({ app, onClose, onApproved }: {
  app: DriverApp;
  onClose: () => void;
  onApproved: (id: string) => void;
}) {
  const [tempPassword] = useState(() => generatePassword());
  const [showPw, setShowPw] = useState(false);
  const [approving, setApproving] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [iosUrl, setIosUrl] = useState('');
  const [androidUrl, setAndroidUrl] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('app_download_links').select('ios_url, android_url').maybeSingle().then(({ data }) => {
      if (data) { setIosUrl(data.ios_url ?? ''); setAndroidUrl(data.android_url ?? ''); }
    });
  }, []);

  function copyText(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  async function handleApprove() {
    setErr('');
    setApproving(true);

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    // Create auth user
    const res = await fetch(`${supabaseUrl}/functions/v1/create-portal-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({
        email: app.email,
        password: tempPassword,
        role: 'driver',
        metadata: { first_name: app.first_name, last_name: app.last_name, phone: app.phone },
      }),
    });

    const result = await res.json();
    if (!res.ok || result.error) {
      setErr(result.error ?? 'Failed to create account.');
      setApproving(false);
      return;
    }

    // Mark application as approved
    await supabase.from('driver_applications').update({
      status: 'approved',
      reviewed_at: new Date().toISOString(),
      auth_user_id: result.user_id,
    }).eq('id', app.id);

    setApproving(false);
    setDone(true);
    onApproved(app.id);
  }

  const loginId = app.email;

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/75 backdrop-blur-sm px-4">
      <div className="bg-[#07080a] border border-dark-700/50 rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-dark-700/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center border', done ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-brand-500/10 border-brand-500/20')}>
              {done ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <ClipboardList className="w-4 h-4 text-brand-400" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">{done ? 'Driver Approved!' : 'Approve Driver Application'}</h2>
              <p className="text-[10px] text-dark-500">{app.first_name} {app.last_name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-800 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {!done ? (
            <>
              {/* Applicant summary */}
              <div className="flex items-center gap-3 p-3.5 bg-[#0d1117] border border-[#1e2836] rounded-xl">
                <div className="w-9 h-9 rounded-full bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400 text-xs font-bold shrink-0">
                  {app.first_name[0]}{app.last_name[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white">{app.first_name} {app.last_name}</p>
                  <p className="text-[11px] text-dark-500 truncate">{app.email} · {app.phone}</p>
                </div>
                <span className="text-[10px] text-dark-400">{app.vehicle_type}</span>
              </div>

              {err && (
                <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-red-400">{err}</p>
                </div>
              )}

              {/* Credentials to be sent */}
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 space-y-3">
                <p className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Credentials that will be created</p>
                <div>
                  <p className="text-[10px] text-dark-600 mb-1">Login ID (Email)</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-[#07080a] border border-[#1e2836] rounded-lg px-3 py-2 text-xs text-brand-400 font-mono">{loginId}</code>
                    <button onClick={() => copyText(loginId, 'email')} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white transition-colors">
                      {copied === 'email' ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-[10px] text-dark-600 mb-1">Temporary Password</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-[#07080a] border border-[#1e2836] rounded-lg px-3 py-2 text-xs text-amber-400 font-mono">{showPw ? tempPassword : '•'.repeat(tempPassword.length)}</code>
                    <button onClick={() => setShowPw(v => !v)} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white transition-colors">
                      {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button onClick={() => copyText(tempPassword, 'pw')} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white transition-colors">
                      {copied === 'pw' ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* App links preview */}
              {(iosUrl || androidUrl) && (
                <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 space-y-2">
                  <p className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Driver App Links</p>
                  {iosUrl && <p className="text-xs text-dark-300 truncate">iOS: <span className="text-brand-400">{iosUrl}</span></p>}
                  {androidUrl && <p className="text-xs text-dark-300 truncate">Android: <span className="text-brand-400">{androidUrl}</span></p>}
                </div>
              )}

              <p className="text-xs text-dark-600">The driver's account will be created immediately. Share the credentials with them directly — they can change their password after first login.</p>
            </>
          ) : (
            /* Success state */
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">{app.first_name} {app.last_name} approved!</h3>
                <p className="text-sm text-dark-400 mt-1">Their account has been created. Share these credentials with the driver:</p>
              </div>
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 space-y-3 text-left">
                {[
                  { label: 'Login ID', value: loginId, key: 'email2' },
                  { label: 'Password', value: tempPassword, key: 'pw2' },
                ].map(({ label, value, key }) => (
                  <div key={key}>
                    <p className="text-[10px] text-dark-600 mb-1">{label}</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-[#07080a] border border-[#1e2836] rounded-lg px-3 py-1.5 text-xs text-amber-400 font-mono break-all">{value}</code>
                      <button onClick={() => copyText(value, key)} className="p-2 rounded-lg bg-[#1e2836] text-dark-400 hover:text-white shrink-0 transition-colors">
                        {copied === key ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ))}
                {iosUrl && <p className="text-xs text-dark-400">iOS: <a href={iosUrl} target="_blank" rel="noreferrer" className="text-brand-400 underline">{iosUrl}</a></p>}
                {androidUrl && <p className="text-xs text-dark-400">Android: <a href={androidUrl} target="_blank" rel="noreferrer" className="text-brand-400 underline">{androidUrl}</a></p>}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-dark-700/40 shrink-0">
          {!done ? (
            <div className="flex gap-3">
              <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-dark-700/40 bg-dark-800/60 text-dark-300 text-sm font-semibold hover:bg-dark-800 transition-colors">
                Cancel
              </button>
              <button onClick={handleApprove} disabled={approving}
                className={cn('flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all',
                  approving ? 'bg-dark-800 text-dark-500 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-500 text-white')}>
                {approving ? (
                  <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Approving…</>
                ) : (
                  <><CheckCircle className="w-4 h-4" /> Approve &amp; Create Account</>
                )}
              </button>
            </div>
          ) : (
            <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold transition-colors">Done</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Applications Tab ──────────────────────────────────────────────────────────

function ApplicationsTab({ onCountChange }: { onCountChange: (n: number) => void }) {
  const [apps, setApps] = useState<DriverApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [approveTarget, setApproveTarget] = useState<DriverApp | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('driver_applications').select('*').order('submitted_at', { ascending: false });
      const list = (data ?? []) as DriverApp[];
      setApps(list);
      onCountChange(list.filter(a => a.status === 'pending').length);
      setLoading(false);
    })();
  }, [onCountChange]);

  async function handleReject(id: string) {
    setRejectingId(id);
    await supabase.from('driver_applications').update({ status: 'rejected', reviewed_at: new Date().toISOString() }).eq('id', id);
    setApps(prev => {
      const next = prev.map(a => a.id === id ? { ...a, status: 'rejected' as const } : a);
      onCountChange(next.filter(a => a.status === 'pending').length);
      return next;
    });
    setRejectingId(null);
  }

  const filtered = apps.filter(a => statusFilter === 'all' || a.status === statusFilter);

  return (
    <div className="space-y-4">
      {/* Filter tabs */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin">
        {(['pending', 'approved', 'rejected', 'all'] as const).map(s => {
          const count = s === 'all' ? apps.length : apps.filter(a => a.status === s).length;
          return (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border',
                statusFilter === s ? 'bg-brand-500 text-white border-brand-500' : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:bg-[#1e2836] hover:text-white')}>
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
              <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold', statusFilter === s ? 'bg-white/20' : s === 'pending' && count > 0 ? 'bg-amber-500/20 text-amber-400' : 'bg-[#1e2836] text-dark-500')}>{count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 justify-center text-dark-600 text-xs">
          <span className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /> Loading applications…
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
          <div className="w-12 h-12 rounded-xl bg-dark-800 border border-[#1e2836] flex items-center justify-center">
            <ClipboardList className="w-6 h-6 text-dark-600" />
          </div>
          <p className="text-sm text-dark-600">No {statusFilter === 'all' ? '' : statusFilter} applications</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(app => (
            <div key={app.id} className={cn('bg-[#0d1117] border rounded-xl p-4 transition-all',
              app.status === 'pending' ? 'border-amber-500/20' : app.status === 'approved' ? 'border-emerald-500/20' : 'border-[#1e2836]')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#0c1825] border border-[#1a2a3a] flex items-center justify-center text-white text-sm font-bold shrink-0">
                    {app.first_name[0]}{app.last_name[0]}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{app.first_name} {app.last_name}</p>
                    <p className="text-[11px] text-dark-500">{app.email} · {app.phone}</p>
                  </div>
                </div>
                <span className={cn('text-[10px] px-2 py-1 rounded-full font-semibold shrink-0',
                  app.status === 'pending' ? 'bg-amber-500/10 text-amber-400' :
                  app.status === 'approved' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400')}>
                  {app.status}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs text-dark-400">
                <span><span className="text-dark-600">Vehicle:</span> {app.vehicle_type}</span>
                {app.vehicle_plate && <span><span className="text-dark-600">Plate:</span> {app.vehicle_plate}</span>}
                <span className={app.has_insurance ? 'text-emerald-400' : 'text-red-400'}>{app.has_insurance ? '✓ Insured' : '✗ No insurance'}</span>
                <span className={app.has_license ? 'text-emerald-400' : 'text-red-400'}>{app.has_license ? '✓ Licensed' : '✗ No license'}</span>
              </div>

              {app.notes && (
                <p className="mt-2 text-xs text-dark-400 bg-[#080c12] rounded-lg px-3 py-2 border border-[#1e2836]">"{app.notes}"</p>
              )}

              <div className="flex items-center justify-between mt-3 pt-3 border-t border-[#1e2836]">
                <p className="text-[10px] text-dark-600">
                  Submitted {new Date(app.submitted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
                {app.status === 'pending' && (
                  <div className="flex gap-2">
                    <button onClick={() => handleReject(app.id)} disabled={rejectingId === app.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-500/20 bg-red-500/5 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button onClick={() => setApproveTarget(app)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors">
                      <CheckCircle className="w-3.5 h-3.5" /> Approve
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {approveTarget && (
        <ApproveModal
          app={approveTarget}
          onClose={() => setApproveTarget(null)}
          onApproved={(id) => {
            setApps(prev => {
              const next = prev.map(a => a.id === id ? { ...a, status: 'approved' as const } : a);
              onCountChange(next.filter(a => a.status === 'pending').length);
              return next;
            });
            setApproveTarget(null);
          }}
        />
      )}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function Drivers() {
  const navigate = useNavigate();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [showAddModal, setShowAddModal] = useState(false);
  const [pageTab, setPageTab] = useState<'drivers' | 'applications'>('drivers');
  const [pendingApps, setPendingApps] = useState(0);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [pwConfirmDriver, setPwConfirmDriver] = useState<string | null>(null);

  function mapDbRow(r: Record<string, unknown>): Driver {
    const types = (r.vehicle_types as string[] | null) ?? [];
    const rawStatus = (r.status as string | null) ?? 'offline';
    const status: Driver['status'] =
      rawStatus === 'online' || rawStatus === 'available' ? 'online' :
      rawStatus === 'delivering' ? 'busy' :
      rawStatus === 'on_break' ? 'on_break' :
      'offline';
    return {
      id: r.id as string,
      name: (r.full_name as string) || 'Driver',
      email: (r.email as string) ?? '',
      phone: (r.phone as string) ?? '',
      active: r.active !== false,
      status,
      vehicleType: types[0] ?? '',
      vehicleCategory: 'sedan',
      vehiclePlate: (r.vehicle_plate as string) ?? '',
      rating: 0,
      totalDeliveries: 0,
      earningsToday: 0,
      joinedAt: (r.created_at as string) ?? '',
      address: (r.address as string) ?? null,
    };
  }

  useEffect(() => {
    supabase
      .from('driver_profiles')
      .select('id, full_name, email, phone, vehicle_plate, vehicle_types, active, status, created_at, address')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setDrivers((data ?? []).map((r) => mapDbRow(r as Record<string, unknown>)));
        setLoading(false);
      });
  }, []);

  const handleAddDriver = useCallback(async (form: NewDriverForm) => {
    const vehicleLabel = VEHICLE_OPTIONS.find((v) => v.value === form.vehicleType)?.label ?? form.vehicleType;
    const { data, error } = await supabase
      .from('driver_profiles')
      .insert({
        driver_id: `DRV-${Date.now()}`,
        full_name: `${form.firstName} ${form.lastName}`,
        first_name: form.firstName,
        last_name: form.lastName,
        email: form.email,
        phone: form.phone,
        address: [
          form.streetAddress.trim(),
          form.aptSuite.trim(),
          form.city.trim(),
          [form.state.trim(), form.zipCode.trim()].filter(Boolean).join(' '),
        ].filter(Boolean).join(', '),
        vehicle_types: vehicleLabel ? [vehicleLabel] : [],
        seats_fold_down: form.rearSeatsFold,
        active: true,
      })
      .select('id, full_name, email, phone, vehicle_plate, vehicle_types, active, status, created_at, address')
      .maybeSingle();

    if (error) {
      console.error('[Drivers] insert error:', error.message);
      return;
    }
    if (data) {
      setDrivers((prev) => [mapDbRow(data as Record<string, unknown>), ...prev]);
    }
  }, []);



  const handleDeleteDriver = useCallback(async (driverId: string) => {
    await supabase.from('driver_profiles').delete().eq('id', driverId);
    setDrivers((prev) => prev.filter((d) => d.id !== driverId));
    setDeleteConfirmId(null);
  }, []);

  const filtered = drivers.filter((d) => {
    const matchesSearch = d.name.toLowerCase().includes(search.toLowerCase()) || d.vehiclePlate.toLowerCase().includes(search.toLowerCase());
    const matchesActive = activeFilter === 'all' || (activeFilter === 'active' ? (d.active ?? true) === true : d.active === false);
    return matchesSearch && matchesActive;
  });

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Drivers</h1>
          <p className="text-dark-400 text-sm mt-0.5">{drivers.length} drivers in your fleet</p>
        </div>
        {pageTab === 'drivers' && (
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition-all shadow-[0_0_20px_rgba(99,102,241,0.06)] hover:shadow-[0_0_28px_rgba(99,102,241,0.01)]"
          >
            <Plus className="w-4 h-4" />
            Add Driver
          </button>
        )}
      </div>

      {/* Page-level tabs */}
      <div className="flex items-center gap-1 bg-[#080c12] border border-[#1e2836] rounded-xl p-1 w-fit">
        <button onClick={() => setPageTab('drivers')}
          className={cn('flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all',
            pageTab === 'drivers' ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white')}>
          <Car className="w-4 h-4" /> Drivers
        </button>
        <button onClick={() => setPageTab('applications')}
          className={cn('flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all',
            pageTab === 'applications' ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white')}>
          <ClipboardList className="w-4 h-4" /> Applications
          {pendingApps > 0 && (
            <span className="w-5 h-5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
              {pendingApps > 9 ? '9+' : pendingApps}
            </span>
          )}
        </button>
      </div>

      {/* Applications tab */}
      {pageTab === 'applications' && (
        <ApplicationsTab onCountChange={setPendingApps} />
      )}

      {/* Drivers tab */}
      {pageTab === 'drivers' && (
        <>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input
            type="text"
            placeholder="Search drivers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin">
          {/* Active / Inactive filter */}
          {(['active', 'inactive', 'all'] as const).map((f) => {
            const count = f === 'all' ? drivers.length : drivers.filter(d => f === 'active' ? d.active : !d.active).length;
            return (
              <button
                key={f}
                onClick={() => setActiveFilter(f)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border flex items-center gap-1.5',
                  activeFilter === f
                    ? f === 'inactive'
                      ? 'bg-dark-600 text-dark-200 border-dark-500'
                      : 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:bg-[#1e2836] hover:text-white',
                )}
              >
                {f === 'all' ? 'All Drivers' : f === 'active' ? 'Active' : 'Inactive'}
                <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-bold',
                  activeFilter === f ? 'bg-white/20 text-white' : 'bg-[#1e2836] text-dark-500'
                )}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Driver grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1,2,3].map(i => <div key={i} className="h-24 bg-[#0d1117] border border-[#1e2836] rounded-xl animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Truck className="w-12 h-12 text-white/10 mb-4" />
          <p className="text-white/40 font-semibold">{drivers.length === 0 ? 'No drivers yet.' : 'No drivers match your search.'}</p>
          {drivers.length === 0 && (
            <button onClick={() => setShowAddModal(true)}
              className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              <Plus className="w-4 h-4" /> Add Your First Driver
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((driver) => {
          return (
            <div
              key={driver.id}
              className={cn(
                'border rounded-xl overflow-hidden transition-all duration-200',
                !driver.active && 'opacity-60',
                'bg-[#0d1117] border-[#1e2836] hover:border-[#253040]',
              )}
            >
              {/* Card header */}
              <div
                className="flex items-start justify-between p-4 cursor-pointer"
                onClick={() => navigate(`/drivers/${driver.id}`)}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#0c1825] border border-[#1a2a3a] flex items-center justify-center text-white text-sm font-bold">
                    {driver.name.split(' ').map((n) => n[0]).join('')}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white leading-tight">{driver.name}</p>
                    <p className="text-[11px] text-dark-500 mt-0.5">{driver.vehicleType} · {driver.vehiclePlate}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {!driver.active && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-dark-700/80 text-dark-400 border border-dark-600/50 font-semibold">
                      Inactive
                    </span>
                  )}
                </div>
              </div>
              {/* Card footer with quick actions */}
              <div className="flex items-center gap-2 px-4 pb-3 -mt-1">
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/drivers/${driver.id}`); }}
                  className="flex-1 py-1.5 rounded-lg bg-brand-500/10 hover:bg-brand-500/20 text-brand-400 text-[11px] font-semibold transition-colors border border-brand-500/20"
                >
                  View Profile
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/dispatch?driver=${driver.id}`); }}
                  className="flex items-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 text-[11px] font-semibold transition-colors border border-blue-600/20"
                >
                  <Navigation className="w-3 h-3" />
                  Dispatch
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(driver.id); }}
                  className="py-1.5 px-2.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-semibold transition-colors border border-red-500/20"
                >
                  Delete
                </button>
              </div>
              {deleteConfirmId === driver.id && (
                <div className="mx-4 mb-4 p-3 rounded-xl bg-red-500/5 border border-red-500/20">
                  <p className="text-xs font-semibold text-white mb-1">Delete this driver?</p>
                  <p className="text-[11px] text-dark-400 mb-3">This action cannot be undone.</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setDeleteConfirmId(null)}
                      className="flex-1 py-1.5 rounded-lg bg-[#0d1117] hover:bg-[#1e2836] text-dark-300 hover:text-white text-xs font-semibold transition-colors border border-[#1e2836]"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => { setDeleteConfirmId(null); setPwConfirmDriver(driver.id); }}
                      className="flex-1 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                    >
                      Delete Driver
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}

      {/* Add Driver Modal */}
      {showAddModal && <AddDriverModal onClose={() => setShowAddModal(false)} onAdd={handleAddDriver} />}

      <PasswordConfirmModal
        open={pwConfirmDriver !== null}
        title="Delete Driver"
        description="Deleting a driver is a sensitive action that cannot be undone. Please confirm your password to continue."
        confirmLabel="Delete Driver"
        onConfirm={async () => {
          if (!pwConfirmDriver) return;
          await handleDeleteDriver(pwConfirmDriver);
          setPwConfirmDriver(null);
        }}
        onCancel={() => setPwConfirmDriver(null)}
      />
      </>)}
    </div>
  );
}
