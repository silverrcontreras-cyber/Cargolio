import { useState } from 'react';
import { CircleCheck as CheckCircle, Car, Mail, Phone, MapPin, FileText, ChevronDown } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

const VEHICLE_OPTIONS = [
  'Sedan', 'SUV', 'Transit Connect', 'Mini Van', 'Truck', 'Van',
];

interface AppForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  vehicleType: string;
  vehiclePlate: string;
  hasInsurance: boolean;
  hasLicense: boolean;
  notes: string;
}

const EMPTY: AppForm = {
  firstName: '', lastName: '', email: '', phone: '',
  address: '', vehicleType: '', vehiclePlate: '',
  hasInsurance: false, hasLicense: false, notes: '',
};

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <label className="block text-sm font-medium text-gray-300 mb-1.5">{children}</label>;
}

function TextInput({ value, onChange, placeholder, type = 'text' }: {
  value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      className="w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 px-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all" />
  );
}

export default function DriverApplication() {
  const [form, setForm] = useState<AppForm>({ ...EMPTY });
  const [errors, setErrors] = useState<Partial<Record<keyof AppForm, string>>>({});
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitErr, setSubmitErr] = useState('');

  function set<K extends keyof AppForm>(k: K, v: AppForm[K]) {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: undefined }));
  }

  function validate() {
    const e: typeof errors = {};
    if (!form.firstName.trim()) e.firstName = 'Required';
    if (!form.lastName.trim()) e.lastName = 'Required';
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) e.email = 'Valid email required';
    if (!form.phone.trim()) e.phone = 'Required';
    if (!form.vehicleType) e.vehicleType = 'Select a vehicle type';
    if (!form.hasInsurance) e.hasInsurance = 'Insurance confirmation required';
    if (!form.hasLicense) e.hasLicense = 'License confirmation required';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitErr('');
    if (!validate()) return;

    setSubmitting(true);
    const { error } = await supabase.from('driver_applications').insert({
      first_name: form.firstName.trim(),
      last_name: form.lastName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      address: form.address.trim() || null,
      vehicle_type: form.vehicleType,
      vehicle_plate: form.vehiclePlate.trim() || null,
      has_insurance: form.hasInsurance,
      has_license: form.hasLicense,
      notes: form.notes.trim() || null,
    });
    setSubmitting(false);

    if (error) {
      setSubmitErr('Something went wrong. Please try again.');
    } else {
      setSubmitted(true);
    }
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center p-4">
        <div className="w-full max-w-md text-center">
          <div className="w-20 h-20 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-10 h-10 text-emerald-400" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Application Submitted!</h1>
          <p className="text-gray-400 mb-2">
            Thank you, <span className="text-white font-medium">{form.firstName}</span>! Your application has been received.
          </p>
          <p className="text-gray-500 text-sm">
            Our team will review your application and send your login credentials and app download link to <span className="text-gray-300">{form.email}</span> once approved.
          </p>
          <div className="mt-8 p-4 bg-[#111827] border border-gray-700/50 rounded-2xl text-left space-y-2">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">What happens next</p>
            {[
              'Admin reviews your application',
              'You receive your login ID & password via email',
              'Download the Cargolio Driver app on iOS or Android',
              'Start accepting deliveries!',
            ].map((step, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 text-[10px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="text-sm text-gray-300">{step}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] py-10 px-4">
      <div className="max-w-xl mx-auto">

        {/* Header */}
        <div className="text-center mb-8">
          <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-16 w-auto object-contain mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white">Driver Application</h1>
          <p className="text-gray-400 mt-1 text-sm">Join the Cargolio driver network and start earning</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-6 space-y-5 shadow-xl">

          {submitErr && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{submitErr}</div>
          )}

          {/* Name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>First Name *</FieldLabel>
              <TextInput value={form.firstName} onChange={v => set('firstName', v)} placeholder="John" />
              {errors.firstName && <p className="text-xs text-red-400 mt-1">{errors.firstName}</p>}
            </div>
            <div>
              <FieldLabel>Last Name *</FieldLabel>
              <TextInput value={form.lastName} onChange={v => set('lastName', v)} placeholder="Smith" />
              {errors.lastName && <p className="text-xs text-red-400 mt-1">{errors.lastName}</p>}
            </div>
          </div>

          {/* Contact */}
          <div>
            <FieldLabel>Email Address *</FieldLabel>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="john@example.com"
                className="w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 transition-all" />
            </div>
            {errors.email && <p className="text-xs text-red-400 mt-1">{errors.email}</p>}
          </div>

          <div>
            <FieldLabel>Phone Number *</FieldLabel>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+1 555-000-0000"
                className="w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 transition-all" />
            </div>
            {errors.phone && <p className="text-xs text-red-400 mt-1">{errors.phone}</p>}
          </div>

          {/* Address */}
          <div>
            <FieldLabel>Home Address</FieldLabel>
            <div className="relative">
              <MapPin className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
              <input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, Los Angeles, CA"
                className="w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 transition-all" />
            </div>
          </div>

          {/* Vehicle */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Vehicle Type *</FieldLabel>
              <div className="relative">
                <button type="button" onClick={() => setVehicleOpen(o => !o)}
                  className={cn('w-full flex items-center justify-between bg-[#111827] border rounded-xl py-3 px-4 text-sm transition-all',
                    vehicleOpen ? 'border-blue-500/60' : 'border-gray-700/60',
                    form.vehicleType ? 'text-white' : 'text-gray-600')}>
                  <span>{form.vehicleType || 'Select type…'}</span>
                  <ChevronDown className={cn('w-4 h-4 text-gray-500 transition-transform', vehicleOpen && 'rotate-180')} />
                </button>
                {vehicleOpen && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-[#111827] border border-gray-700/60 rounded-xl overflow-hidden z-50 shadow-2xl">
                    {VEHICLE_OPTIONS.map(opt => (
                      <button key={opt} type="button" onClick={() => { set('vehicleType', opt); setVehicleOpen(false); }}
                        className={cn('w-full text-left px-4 py-2.5 text-sm transition-colors',
                          form.vehicleType === opt ? 'bg-blue-500/10 text-blue-400' : 'text-gray-300 hover:bg-gray-800 hover:text-white')}>
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {errors.vehicleType && <p className="text-xs text-red-400 mt-1">{errors.vehicleType}</p>}
            </div>
            <div>
              <FieldLabel>License Plate</FieldLabel>
              <div className="relative">
                <Car className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input value={form.vehiclePlate} onChange={e => set('vehiclePlate', e.target.value.toUpperCase())} placeholder="ABC 1234"
                  className="w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 transition-all" />
              </div>
            </div>
          </div>

          {/* Checkboxes */}
          <div className="space-y-3 pt-1">
            {[
              { key: 'hasInsurance' as const, label: 'I have valid vehicle insurance', err: errors.hasInsurance },
              { key: 'hasLicense' as const, label: "I have a valid driver's license", err: errors.hasLicense },
            ].map(({ key, label, err }) => (
              <div key={key}>
                <label className="flex items-start gap-3 cursor-pointer group">
                  <div onClick={() => set(key, !form[key])}
                    className={cn('w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all',
                      form[key] ? 'bg-blue-500 border-blue-500' : 'bg-transparent border-gray-600 group-hover:border-gray-400')}>
                    {form[key] && <CheckCircle className="w-3 h-3 text-white" />}
                  </div>
                  <span className="text-sm text-gray-300">{label} *</span>
                </label>
                {err && <p className="text-xs text-red-400 mt-1 ml-8">{err}</p>}
              </div>
            ))}
          </div>

          {/* Notes */}
          <div>
            <FieldLabel>Additional Notes</FieldLabel>
            <div className="relative">
              <FileText className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
              <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
                placeholder="Anything else you'd like us to know…"
                className="w-full bg-[#111827] border border-gray-700/60 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder-gray-600 outline-none focus:border-blue-500/60 transition-all resize-none" />
            </div>
          </div>

          {/* Submit */}
          <button type="submit" disabled={submitting}
            className={cn('w-full py-3.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all shadow-lg',
              submitting && 'opacity-70 cursor-not-allowed')}>
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Submitting…
              </span>
            ) : 'Submit Application'}
          </button>

          <p className="text-xs text-gray-500 text-center">
            By submitting, you agree to Cargolio's driver terms and conditions.
          </p>
        </form>
      </div>
    </div>
  );
}
