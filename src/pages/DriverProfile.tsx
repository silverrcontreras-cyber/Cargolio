import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { ArrowLeft, Camera, CreditCard as Edit2, Save, X, Star, Package, DollarSign, Mail, Phone, MapPin, Calendar, FileText, Printer, Send, Eye, Plus, Trash2, MessageSquare, CircleCheck as CheckCircle, TrendingUp, Award, Loader as Loader2, Car, Landmark, ShieldCheck, EyeOff, ExternalLink, RefreshCw, Zap, ChevronRight, User, Activity, Settings, Navigation, Download, Maximize2, Upload, Clock } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { CompensationTab, DEFAULT_COMP, type DriverComp } from '../components/DriverCompensation';

type Tab = 'overview' | 'vehicle' | 'documents' | 'compensation' | 'delivery_history' | 'activity' | 'notes' | 'earnings' | 'banking' | 'settings' | 'performance';

type PhotoField =
  | 'photo_url' | 'vehicle_photo_url'
  | 'license_front_url' | 'license_back_url'
  | 'vehicle_registration_url' | 'insurance_card_url'
  | 'vehicle_photo_front_url' | 'vehicle_photo_rear_url'
  | 'vehicle_photo_left_url' | 'vehicle_photo_right_url';

interface DocSlot {
  field: PhotoField;
  label: string;
  category: 'License' | 'Vehicle Docs' | 'Vehicle Photos' | 'Profile';
}

const DOC_SLOTS: DocSlot[] = [
  { field: 'photo_url', label: 'Profile Photo', category: 'Profile' },
  { field: 'license_front_url', label: 'Driver\'s License — Front', category: 'License' },
  { field: 'license_back_url', label: 'Driver\'s License — Back', category: 'License' },
  { field: 'vehicle_registration_url', label: 'Vehicle Registration', category: 'Vehicle Docs' },
  { field: 'insurance_card_url', label: 'Insurance Card', category: 'Vehicle Docs' },
  { field: 'vehicle_photo_front_url', label: 'Vehicle — Front', category: 'Vehicle Photos' },
  { field: 'vehicle_photo_rear_url', label: 'Vehicle — Rear', category: 'Vehicle Photos' },
  { field: 'vehicle_photo_left_url', label: 'Vehicle — Left', category: 'Vehicle Photos' },
  { field: 'vehicle_photo_right_url', label: 'Vehicle — Right', category: 'Vehicle Photos' },
];
type VehicleType = 'sedan' | 'suv' | 'truck' | 'hatchback' | 'van' | 'tall' | 'transit';

interface ProfileData {
  driver_id: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  photo_url: string | null;
  active: boolean;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: string;
  vehicle_plate: string;
  vehicle_color: string;
  vehicle_photo_url: string | null;
  vehicle_types: VehicleType[];
  boxes_capacity: number;
  luggage_capacity: number;
  seats_fold_down: boolean;
  work_permit_name: string | null;
  work_permit_url: string | null;
  license_front_url: string | null;
  license_back_url: string | null;
  vehicle_registration_url: string | null;
  insurance_card_url: string | null;
  vehicle_photo_front_url: string | null;
  vehicle_photo_rear_url: string | null;
  vehicle_photo_left_url: string | null;
  vehicle_photo_right_url: string | null;
}

interface DriverNote {
  id: string;
  driver_id: string;
  note: string;
  created_by: string;
  created_at: string;
}

interface DriverDocument {
  id: string;
  driver_id: string;
  name: string;
  type: string;
  file_data: string | null;
  created_at: string;
}

interface BankingInfo {
  id: string | null;
  bank_name: string;
  account_holder: string;
  routing_number: string;
  account_number: string;
  zelle_enabled: boolean;
  zelle_contact: string;
}

const EMPTY_BANKING: BankingInfo = {
  id: null,
  bank_name: '',
  account_holder: '',
  routing_number: '',
  account_number: '',
  zelle_enabled: false,
  zelle_contact: '',
};

type StripeConnectStatus = 'not_connected' | 'pending' | 'verification_required' | 'active' | 'restricted';

interface StripeAccountInfo {
  stripe_account_id?: string;
  account_status: StripeConnectStatus;
  payout_enabled: boolean;
  onboarding_url?: string;
}

const EMPTY_STRIPE: StripeAccountInfo = { account_status: 'not_connected', payout_enabled: false };

function mask(val: string) {
  if (!val || val.length < 4) return val ? '••••' : '—';
  return '••••' + val.slice(-4);
}

const VEHICLE_TYPES: { value: VehicleType; label: string }[] = [
  { value: 'sedan', label: 'Sedan' },
  { value: 'suv', label: 'SUV' },
  { value: 'truck', label: 'Truck' },
  { value: 'hatchback', label: 'Hatchback' },
  { value: 'van', label: 'Van' },
  { value: 'tall', label: 'Tall' },
  { value: 'transit', label: 'Transit' },
];

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors',
        on ? 'bg-brand-500' : 'bg-dark-700',
      )}
    >
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0')} />
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function TInput({
  value, onChange, placeholder, type = 'text',
}: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
    />
  );
}

function generateEarnings(driverId: string) {
  const s = driverId.charCodeAt(driverId.length - 1);
  return ['Week 1', 'Week 2', 'Week 3', 'Week 4'].map((week, i) => ({
    week,
    earnings: 200 + (s * (i + 1) * 7) % 400,
    tips: 15 + (s * (i + 2) * 3) % 80,
    deliveries: 20 + (s + i * 5) % 30,
  }));
}

function statusColor(status: string) {
  const map: Record<string, string> = {
    online: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    offline: 'bg-dark-700/40 text-dark-300 border-dark-600/40',
    busy: 'bg-brand-500/10 text-brand-400 border-brand-500/20',
    on_break: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  };
  return map[status] || map.offline;
}

// ── Driver performance metrics type ──
interface DriverPerfMetrics {
  currentShiftMs: number;
  hoursToday: number;
  hoursWeek: number;
  hoursMonth: number;
  deliveriesToday: number;
  deliveriesWeek: number;
  deliveriesMonth: number;
  avgDeliveryTime: number;
  avgAcceptTime: number;
  activeDriveTime: number;
  waitingTime: number;
  idleTime: number;
  totalMiles: number;
  lastDeliveryCompleted: string | null;
  onTimePickupPct: number;
  onTimeDeliveryPct: number;
  activeDeliveries: number;
  classification: 'Underutilized' | 'Normal' | 'Busy' | 'Overworked';
}

function fmtMs(ms: number) {
  if (ms <= 0 || !isFinite(ms)) return '0m';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function DriverProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile: authProfile } = useAuth();

  const [driverRow, setDriverRow] = useState<{ full_name: string; email: string; phone: string; vehicle_plate: string; status: string; vehicle_types: string[] } | null>(null);
  const driver = driverRow
    ? { name: driverRow.full_name, email: driverRow.email, phone: driverRow.phone, vehiclePlate: driverRow.vehicle_plate, status: (driverRow.status === 'offline' ? 'offline' : 'online') as 'offline' | 'online', vehicleCategory: (driverRow.vehicle_types?.[0] as 'sedan' | 'suv' | 'truck' | 'van') ?? 'sedan', rating: 0, totalDeliveries: 0, earningsToday: 0, joinedAt: '' }
    : null;

  const [tab, setTab] = useState<Tab>('overview');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const defaultProfile = (): ProfileData => ({
    driver_id: id ?? '',
    full_name: driver?.name ?? '',
    first_name: '',
    last_name: '',
    email: driver?.email ?? '',
    phone: driver?.phone ?? '',
    address: '',
    photo_url: null,
    active: driver?.status !== 'offline',
    vehicle_make: '',
    vehicle_model: '',
    vehicle_year: '',
    vehicle_plate: driver?.vehiclePlate ?? '',
    vehicle_color: '',
    vehicle_photo_url: null,
    vehicle_types: driver?.vehicleCategory ? [driver.vehicleCategory as VehicleType] : [],
    boxes_capacity: 0,
    luggage_capacity: 0,
    seats_fold_down: false,
    work_permit_name: null,
    work_permit_url: null,
    license_front_url: null,
    license_back_url: null,
    vehicle_registration_url: null,
    insurance_card_url: null,
    vehicle_photo_front_url: null,
    vehicle_photo_rear_url: null,
    vehicle_photo_left_url: null,
    vehicle_photo_right_url: null,
  });

  const [profile, setProfile] = useState<ProfileData>(defaultProfile);
  const [draft, setDraft] = useState<ProfileData>(defaultProfile);
  const [notes, setNotes] = useState<DriverNote[]>([]);
  const [documents, setDocuments] = useState<DriverDocument[]>([]);
  const [newNote, setNewNote] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const [banking, setBanking] = useState<BankingInfo>(EMPTY_BANKING);
  const [bankingDraft, setBankingDraft] = useState<BankingInfo>(EMPTY_BANKING);
  const [bankingEdit, setBankingEdit] = useState(false);
  const [bankingSaving, setBankingSaving] = useState(false);
  const [bankingError, setBankingError] = useState<string | null>(null);
  const [showRouting, setShowRouting] = useState(false);
  const [showAccount, setShowAccount] = useState(false);

  const [stripeAccount, setStripeAccount] = useState<StripeAccountInfo>(EMPTY_STRIPE);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeError, setStripeError] = useState<string | null>(null);

  const [comp, setComp] = useState<DriverComp>({ ...DEFAULT_COMP });
  const [deliveryHistory, setDeliveryHistory] = useState<{ id: string; tracking_number: string; status: string; customer_name: string; pickup_address: string | null; delivery_address: string | null; amount: number; created_at: string }[]>([]);
  const [activityLog, setActivityLog] = useState<{ id: string; action: string; details: string; created_at: string }[]>([]);

  // ── Performance metrics state ──
  const [perf, setPerf] = useState<DriverPerfMetrics | null>(null);

  const photoRef = useRef<HTMLInputElement>(null);
  const vehiclePhotoRef = useRef<HTMLInputElement>(null);
  const wpRef = useRef<HTMLInputElement>(null);
  const contractRef = useRef<HTMLInputElement>(null);
  const docPhotoRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [viewerImage, setViewerImage] = useState<string | null>(null);

  const earningsData = generateEarnings(id ?? 'drv1');
  const totalTips = earningsData.reduce((s, w) => s + w.tips, 0);
  const totalEarnings = earningsData.reduce((s, w) => s + w.earnings, 0);

  useEffect(() => {
    if (!id) return;
    supabase.from('driver_profiles').select('full_name, first_name, last_name, email, phone, vehicle_plate, status, vehicle_types, address, active, photo_url, seats_fold_down').eq('id', id).maybeSingle()
      .then(({ data }) => { if (data) setDriverRow(data as { full_name: string; email: string; phone: string; vehicle_plate: string; status: string; vehicle_types: string[] }); });
  }, [id]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from('driver_profiles')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (data) {
        const loaded: ProfileData = {
          driver_id: data.driver_id,
          full_name: data.full_name || driver?.name || '',
          first_name: data.first_name || '',
          last_name: data.last_name || '',
          email: data.email || driver?.email || '',
          phone: data.phone || driver?.phone || '',
          address: data.address || '',
          photo_url: data.photo_url ?? null,
          active: data.active ?? true,
          vehicle_make: data.vehicle_make || '',
          vehicle_model: data.vehicle_model || '',
          vehicle_year: data.vehicle_year || '',
          vehicle_plate: data.vehicle_plate || driver?.vehiclePlate || '',
          vehicle_color: data.vehicle_color || '',
          vehicle_photo_url: data.vehicle_photo_url ?? null,
          vehicle_types: (data.vehicle_types as VehicleType[]) ?? [],
          boxes_capacity: data.boxes_capacity ?? 0,
          luggage_capacity: data.luggage_capacity ?? 0,
          seats_fold_down: data.seats_fold_down ?? false,
          work_permit_name: data.work_permit_name ?? null,
          work_permit_url: data.work_permit_url ?? null,
          license_front_url: data.license_front_url ?? null,
          license_back_url: data.license_back_url ?? null,
          vehicle_registration_url: data.vehicle_registration_url ?? null,
          insurance_card_url: data.insurance_card_url ?? null,
          vehicle_photo_front_url: data.vehicle_photo_front_url ?? null,
          vehicle_photo_rear_url: data.vehicle_photo_rear_url ?? null,
          vehicle_photo_left_url: data.vehicle_photo_left_url ?? null,
          vehicle_photo_right_url: data.vehicle_photo_right_url ?? null,
        };
        setProfile(loaded);
        setDraft(loaded);
      }
      setLoading(false);
    })();

    (async () => {
      const { data } = await supabase
        .from('driver_notes')
        .select('*')
        .eq('driver_id', id)
        .order('created_at', { ascending: false });
      setNotes(data ?? []);
    })();

    (async () => {
      const { data } = await supabase
        .from('driver_documents')
        .select('*')
        .eq('driver_id', id)
        .order('created_at', { ascending: false });
      setDocuments(data ?? []);
    })();

    (async () => {
      if (!authProfile?.tenant_id) return;
      const { data } = await supabase
        .from('driver_banking_info')
        .select('*')
        .eq('tenant_id', authProfile.tenant_id)
        .eq('driver_id', id)
        .maybeSingle();
      if (data) {
        const b: BankingInfo = {
          id: data.id,
          bank_name: data.bank_name ?? '',
          account_holder: data.account_holder ?? '',
          routing_number: data.routing_number ?? '',
          account_number: data.account_number ?? '',
          zelle_enabled: data.zelle_enabled ?? false,
          zelle_contact: data.zelle_contact ?? '',
        };
        setBanking(b);
        setBankingDraft(b);
      }
    })();

    (async () => {
      if (!authProfile?.tenant_id) return;
      const { data } = await supabase
        .from('driver_stripe_accounts')
        .select('stripe_account_id, account_status, payout_enabled, onboarding_url')
        .eq('tenant_id', authProfile.tenant_id)
        .eq('driver_id', id)
        .maybeSingle();
      if (data) {
        setStripeAccount({
          stripe_account_id: data.stripe_account_id ?? undefined,
          account_status: (data.account_status ?? 'not_connected') as StripeConnectStatus,
          payout_enabled: data.payout_enabled ?? false,
          onboarding_url: data.onboarding_url ?? undefined,
        });
      }
    })();

    (async () => {
      if (!authProfile?.tenant_id) return;
      const { data } = await supabase
        .from('delivery_orders')
        .select('id, tracking_number, status, customer_name, pickup_address, delivery_address, amount, created_at')
        .eq('driver_id', id)
        .order('created_at', { ascending: false })
        .limit(20);
      setDeliveryHistory((data ?? []) as { id: string; tracking_number: string; status: string; customer_name: string; pickup_address: string | null; delivery_address: string | null; amount: number; created_at: string }[]);
    })();

    (async () => {
      if (!authProfile?.tenant_id) return;
      const { data } = await supabase
        .from('driver_notes')
        .select('id, note, created_by, created_at')
        .eq('driver_id', id)
        .order('created_at', { ascending: false })
        .limit(10);
      setActivityLog((data ?? []).map((n: { id: string; note: string; created_by: string; created_at: string }) => ({ id: n.id, action: 'Note Added', details: n.note, created_at: n.created_at })));
    })();

    // ── Fetch performance metrics ──
    (async () => {
      if (!id) return;
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()).toISOString();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

      const { data: allDeliveries } = await supabase
        .from('delivery_orders')
        .select('id, status, created_at, assigned_at, accepted_at, picked_up_at, completed_at, deliver_by, scheduled_at')
        .eq('driver_id', id)
        .order('created_at', { ascending: false });

      if (!allDeliveries) return;
      const rows = allDeliveries as { id: string; status: string; created_at: string; assigned_at: string | null; accepted_at: string | null; picked_up_at: string | null; completed_at: string | null; deliver_by: string | null; scheduled_at: string | null }[];

      const today = rows.filter(r => r.created_at >= startOfDay);
      const week  = rows.filter(r => r.created_at >= startOfWeek);
      const month = rows.filter(r => r.created_at >= startOfMonth);
      const completed = rows.filter(r => r.status === 'delivered' || r.status === 'completed');

      // Average delivery time (created → completed)
      const deliveryTimes = completed
        .map(r => r.completed_at && r.created_at ? new Date(r.completed_at).getTime() - new Date(r.created_at).getTime() : null)
        .filter((v): v is number => v != null && v > 0);
      const avgDeliveryTime = deliveryTimes.length > 0 ? deliveryTimes.reduce((a, b) => a + b, 0) / deliveryTimes.length : 0;

      // Average acceptance time (assigned → accepted)
      const acceptTimes = rows
        .map(r => r.accepted_at && r.assigned_at ? new Date(r.accepted_at).getTime() - new Date(r.assigned_at).getTime() : null)
        .filter((v): v is number => v != null && v > 0);
      const avgAcceptTime = acceptTimes.length > 0 ? acceptTimes.reduce((a, b) => a + b, 0) / acceptTimes.length : 0;

      // Active driving time (pickup → completed)
      const driveTimes = completed
        .map(r => r.completed_at && r.picked_up_at ? new Date(r.completed_at).getTime() - new Date(r.picked_up_at).getTime() : null)
        .filter((v): v is number => v != null && v > 0);
      const activeDriveTime = driveTimes.reduce((a, b) => a + b, 0);

      // Waiting time (created → assigned)
      const waitTimes = rows
        .map(r => r.assigned_at && r.created_at ? new Date(r.assigned_at).getTime() - new Date(r.created_at).getTime() : null)
        .filter((v): v is number => v != null && v > 0);
      const waitingTime = waitTimes.reduce((a, b) => a + b, 0);

      // Idle time = total elapsed since first delivery minus active driving minus waiting
      const firstCreated = rows.length > 0 ? new Date(rows[rows.length - 1].created_at).getTime() : 0;
      const totalElapsed = firstCreated > 0 ? Date.now() - firstCreated : 0;
      const idleTime = Math.max(0, totalElapsed - activeDriveTime - waitingTime);

      // On-time pickup % (picked_up_at <= scheduled_at or deliver_by)
      const pickupsWithScheduled = completed.filter(r => r.picked_up_at && (r.scheduled_at || r.deliver_by));
      const onTimePickups = pickupsWithScheduled.filter(r => {
        const picked = new Date(r.picked_up_at!).getTime();
        const deadline = new Date(r.scheduled_at || r.deliver_by!).getTime();
        return picked <= deadline;
      });
      const onTimePickupPct = pickupsWithScheduled.length > 0 ? (onTimePickups.length / pickupsWithScheduled.length) * 100 : 0;

      // On-time delivery % (completed_at <= deliver_by)
      const deliveriesWithDeadline = completed.filter(r => r.completed_at && r.deliver_by);
      const onTimeDeliveries = deliveriesWithDeadline.filter(r => new Date(r.completed_at!).getTime() <= new Date(r.deliver_by!).getTime());
      const onTimeDeliveryPct = deliveriesWithDeadline.length > 0 ? (onTimeDeliveries.length / deliveriesWithDeadline.length) * 100 : 0;

      // Current shift time (from first delivery today to now)
      const shiftStart = today.length > 0 ? new Date(today[today.length - 1].created_at).getTime() : 0;
      const currentShiftMs = shiftStart > 0 ? Date.now() - shiftStart : 0;

      // Total hours
      const msToHours = (ms: number) => ms / 3600000;
      const hoursToday = msToHours(currentShiftMs);
      const activeDriveMsThisWeek = driveTimes
        .filter((_, i) => { const r = completed[i]; return r && r.created_at >= startOfWeek; })
        .reduce((a, b) => a + b, 0);
      const hoursWeek = msToHours(activeDriveMsThisWeek + waitTimes.filter((_, i) => { const r = rows[i]; return r && r.created_at >= startOfWeek; }).reduce((a, b) => a + b, 0));
      const hoursMonth = msToHours(activeDriveTime + waitingTime);

      // Last delivery completed
      const lastCompleted = completed.length > 0 ? completed[0].completed_at : null;

      // Current workload = active deliveries (not completed/cancelled)
      const activeDeliveries = rows.filter(r => !['delivered', 'completed', 'cancelled', 'failed'].includes(r.status)).length;

      // Workload classification
      let classification: 'Underutilized' | 'Normal' | 'Busy' | 'Overworked';
      if (hoursToday < 2 && activeDeliveries === 0) classification = 'Underutilized';
      else if (hoursToday > 8 || activeDeliveries > 5) classification = 'Overworked';
      else if (hoursToday > 5 || activeDeliveries > 3) classification = 'Busy';
      else classification = 'Normal';

      setPerf({
        currentShiftMs, hoursToday, hoursWeek, hoursMonth,
        deliveriesToday: today.length, deliveriesWeek: week.length, deliveriesMonth: month.length,
        avgDeliveryTime, avgAcceptTime, activeDriveTime, waitingTime, idleTime,
        totalMiles: 0, lastDeliveryCompleted: lastCompleted,
        onTimePickupPct, onTimeDeliveryPct, activeDeliveries, classification,
      });
    })();
  }, [id, authProfile?.tenant_id]);

  // Handle Stripe return URL params
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const stripeParam = params.get('stripe');
    if ((stripeParam === 'success' || stripeParam === 'refresh') && id && authProfile?.tenant_id) {
      setTab('banking');
      checkStripeStatus();
      navigate(`/drivers/${id}?tab=banking`, { replace: true });
    }
  }, [location.search]);

  async function checkStripeStatus() {
    if (!id || !authProfile?.tenant_id) return;
    setStripeLoading(true);
    setStripeError(null);
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/driver-payout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ action: 'check_status', driver_id: id, tenant_id: authProfile.tenant_id }),
      });
      const data = await res.json();
      if (!res.ok) { setStripeError(data.error || 'Status check failed'); return; }
      setStripeAccount(prev => ({
        ...prev,
        account_status: data.status as StripeConnectStatus,
        payout_enabled: data.payout_enabled ?? false,
      }));
    } catch {
      setStripeError('Failed to check Stripe status');
    } finally {
      setStripeLoading(false);
    }
  }

  async function connectStripe() {
    if (!id || !authProfile?.tenant_id) return;
    setStripeLoading(true);
    setStripeError(null);
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/driver-payout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          action: 'create_account',
          driver_id: id,
          tenant_id: authProfile.tenant_id,
          driver_name: profile.full_name,
          driver_email: profile.email,
          return_url: window.location.origin,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setStripeError(data.error || 'Failed to create Stripe account'); return; }
      setStripeAccount(prev => ({
        ...prev,
        stripe_account_id: data.account_id,
        account_status: 'pending',
        onboarding_url: data.onboarding_url,
      }));
      window.open(data.onboarding_url, '_blank');
    } catch {
      setStripeError('Failed to connect Stripe account');
    } finally {
      setStripeLoading(false);
    }
  }

  async function saveProfile() {
    if (!id) return;
    setSaving(true);
    setSaveError(null);
    const { driver_id: _did, ...updateFields } = draft;
    const { error } = await supabase
      .from('driver_profiles')
      .update({ ...updateFields, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      setSaveError('Save failed — please try again.');
      setSaving(false);
      return;
    }
    setProfile(draft);
    setEditing(false);
    setSaving(false);
  }

  async function upsertProfile(updated: ProfileData) {
    if (!id) return;
    setProfile(updated);
    setDraft(updated);
    const { driver_id: _did, ...updateFields } = updated;
    await supabase
      .from('driver_profiles')
      .update({ ...updateFields, updated_at: new Date().toISOString() })
      .eq('id', id);
  }

  async function addNote() {
    if (!newNote.trim()) return;
    setSavingNote(true);
    const { data, error } = await supabase
      .from('driver_notes')
      .insert({ driver_id: id, note: newNote.trim(), created_by: 'Admin' })
      .select()
      .single();
    if (!error && data) {
      setNotes((prev) => [data, ...prev]);
      setNewNote('');
      setAddingNote(false);
    }
    setSavingNote(false);
  }

  async function deleteNote(noteId: string) {
    await supabase.from('driver_notes').delete().eq('id', noteId);
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  }

  async function deleteDocument(docId: string) {
    await supabase.from('driver_documents').delete().eq('id', docId);
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
  }

  async function saveBanking() {
    if (!authProfile?.tenant_id || !id) return;
    setBankingSaving(true);
    setBankingError(null);
    const payload = {
      tenant_id: authProfile.tenant_id,
      driver_id: id,
      bank_name: bankingDraft.bank_name || null,
      account_holder: bankingDraft.account_holder || null,
      routing_number: bankingDraft.routing_number || null,
      account_number: bankingDraft.account_number || null,
      zelle_enabled: bankingDraft.zelle_enabled,
      zelle_contact: bankingDraft.zelle_contact || null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('driver_banking_info')
      .upsert(payload, { onConflict: 'tenant_id,driver_id' })
      .select()
      .maybeSingle();
    if (error) {
      setBankingError('Save failed — please try again.');
    } else {
      const saved: BankingInfo = {
        id: data?.id ?? banking.id,
        bank_name: bankingDraft.bank_name,
        account_holder: bankingDraft.account_holder,
        routing_number: bankingDraft.routing_number,
        account_number: bankingDraft.account_number,
        zelle_enabled: bankingDraft.zelle_enabled,
        zelle_contact: bankingDraft.zelle_contact,
      };
      setBanking(saved);
      setBankingDraft(saved);
      setBankingEdit(false);
    }
    setBankingSaving(false);
  }

  function readImage(file: File, cb: (url: string) => void) {
    const reader = new FileReader();
    reader.onload = (e) => { if (e.target?.result) cb(e.target.result as string); };
    reader.readAsDataURL(file);
  }

  function handlePhoto(e: React.ChangeEvent<HTMLInputElement>, field: 'photo_url' | 'vehicle_photo_url') {
    const file = e.target.files?.[0];
    if (!file) return;
    readImage(file, (url) => setDraft((p) => ({ ...p, [field]: url })));
  }

  async function handleDocPhotoUpload(e: React.ChangeEvent<HTMLInputElement>, field: PhotoField) {
    const file = e.target.files?.[0];
    if (!file) return;
    readImage(file, async (url) => {
      const updated = { ...profile, [field]: url } as ProfileData;
      await upsertProfile(updated);
    });
    e.target.value = '';
  }

  async function removeDocPhoto(field: PhotoField) {
    const updated = { ...profile, [field]: null } as ProfileData;
    await upsertProfile(updated);
  }

  function downloadDocPhoto(field: PhotoField) {
    const url = profile[field];
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${field}.${url.split(';')[0].split('/')[1] || 'png'}`;
    a.click();
  }

  async function handleDocumentUpload(e: React.ChangeEvent<HTMLInputElement>, type: 'contract' | 'work_permit') {
    const file = e.target.files?.[0];
    if (!file) return;
    if (type === 'work_permit') {
      const updated = { ...profile, work_permit_name: file.name };
      await upsertProfile(updated);
      return;
    }
    const { data, error } = await supabase
      .from('driver_documents')
      .insert({ driver_id: id, name: file.name, type })
      .select()
      .single();
    if (!error && data) setDocuments((prev) => [data, ...prev]);
  }

  function printContract(doc: DriverDocument) {
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`<html><head><title>${doc.name}</title><style>body{font-family:sans-serif;padding:40px;color:#111}</style></head><body><h2>${doc.name}</h2><p><b>Driver:</b> ${profile.full_name}</p><p><b>Email:</b> ${profile.email}</p><p><b>Type:</b> ${doc.type}</p><p><b>Date:</b> ${new Date(doc.created_at).toLocaleDateString()}</p><hr/><p style="margin-top:24px">Contract details for ${profile.full_name}.</p></body></html>`);
    win.document.close();
    win.print();
  }

  function emailContract(doc: DriverDocument) {
    const sub = encodeURIComponent(`Contract: ${doc.name}`);
    const body = encodeURIComponent(`Hello ${profile.full_name},\n\nPlease find your contract "${doc.name}" attached.\n\nBest regards,\nCargolio Team`);
    window.location.href = `mailto:${profile.email}?subject=${sub}&body=${body}`;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-dark-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading…
      </div>
    );
  }

  const driverStatus = driver?.status ?? 'offline';
  const driverRating = driver?.rating ?? 0;
  const driverDeliveries = driver?.totalDeliveries ?? 0;
  const driverEarnings = driver?.earningsToday ?? 0;
  const driverJoinedAt = driver?.joinedAt ?? '—';

  const display = editing ? draft : profile;
  const initials = (profile.full_name || driver?.name || '??').split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="space-y-5 pb-10">
      {/* Breadcrumbs + Back */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <nav className="flex items-center gap-1.5 text-sm">
          <Link to="/drivers" className="text-dark-400 hover:text-dark-100 transition-colors flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" />
            Drivers
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-dark-600" />
          <span className="text-dark-200 font-medium">{profile.full_name || driver?.name || 'Driver'}</span>
        </nav>
        <button
          onClick={() => navigate('/drivers')}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-dark-800 hover:bg-dark-700 text-dark-200 text-xs font-medium transition-colors border border-dark-700/50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Drivers
        </button>
      </div>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row gap-5">

          {/* Avatar */}
          <div className="relative shrink-0 self-start">
            <div className="w-20 h-20 rounded-full bg-brand-500/10 border-2 border-dark-700/50 overflow-hidden flex items-center justify-center">
              {display.photo_url
                ? <img src={display.photo_url} alt={profile.full_name} className="w-full h-full object-cover" />
                : <span className="text-2xl font-bold text-brand-400">{initials}</span>}
            </div>
            {editing && (
              <>
                <button
                  onClick={() => photoRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-brand-500 flex items-center justify-center hover:bg-brand-600 transition-colors shadow"
                >
                  <Camera className="w-3.5 h-3.5 text-white" />
                </button>
                <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePhoto(e, 'photo_url')} />
              </>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                {editing
                  ? (
                    <input
                      value={draft.full_name}
                      onChange={(e) => setDraft((p) => ({ ...p, full_name: e.target.value }))}
                      className="text-xl font-bold text-white bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-1 outline-none focus:border-brand-500/50"
                    />
                  )
                  : <h1 className="text-xl font-bold text-white">{profile.full_name}</h1>}
                <div className="flex items-center flex-wrap gap-2 mt-1.5">
                  <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium border', statusColor(driverStatus))}>
                    {driverStatus.replace('_', ' ')}
                  </span>
                  <span className="text-xs text-dark-600">ID: {id}</span>
                  <span className="text-xs text-dark-600">·</span>
                  <div className="flex items-center gap-1 text-xs text-dark-500">
                    <Calendar className="w-3 h-3" />
                    {driverJoinedAt}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Active toggle */}
                <div className="flex items-center gap-2 px-3 py-1.5 bg-dark-800/60 rounded-lg border border-dark-700/40">
                  <span className={cn('text-xs font-medium', profile.active ? 'text-emerald-400' : 'text-dark-400')}>
                    {profile.active ? 'Active' : 'Inactive'}
                  </span>
                  <Toggle on={profile.active} onToggle={() => upsertProfile({ ...profile, active: !profile.active })} />
                </div>

                {editing
                  ? (
                    <>
                      <button
                        onClick={() => { setEditing(false); setDraft(profile); }}
                        className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors flex items-center gap-1.5"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                      <button
                        onClick={saveProfile}
                        disabled={saving}
                        className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600 transition-colors flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        {saving ? 'Saving…' : 'Save'}
                      </button>
                    </>
                  )
                  : (
                    <button
                      onClick={() => setEditing(true)}
                      className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors flex items-center gap-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}
              </div>
            </div>

              {/* Save error */}
              {saveError && (
                <div className="flex items-center gap-2 mt-2 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg">
                  <span className="text-xs text-red-400">{saveError}</span>
                </div>
              )}

            {/* Stats */}
            <div className="grid grid-cols-3 gap-3 mt-4">
              {[
                { label: 'Rating', value: driverRating.toString(), sub: '/ 5.0', icon: Star, iconCls: 'text-amber-400 fill-amber-400' },
                { label: 'Deliveries', value: driverDeliveries.toLocaleString(), sub: 'total' },
                { label: 'Today', value: `$${driverEarnings.toFixed(0)}`, sub: 'earned' },
              ].map(({ label, value, sub, icon: Icon, iconCls }) => (
                <div key={label} className="bg-dark-800/50 rounded-lg p-3 text-center">
                  <div className="flex items-center justify-center gap-1">
                    {Icon && <Icon className={cn('w-4 h-4', iconCls)} />}
                    <span className="text-lg font-bold text-white">{value}</span>
                  </div>
                  <p className="text-[10px] text-dark-500 mt-0.5">{sub ?? label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <div className="flex gap-1 overflow-x-auto scrollbar-thin bg-dark-900/50 border border-dark-700/40 rounded-xl p-1">
        {([
          { id: 'overview', label: 'Overview', icon: User },
          { id: 'vehicle', label: 'Vehicle', icon: Car },
          { id: 'documents', label: 'Documents', icon: FileText },
          { id: 'compensation', label: 'Compensation', icon: DollarSign },
          { id: 'delivery_history', label: 'Deliveries', icon: Package },
          { id: 'activity', label: 'Activity', icon: Activity },
          { id: 'notes', label: 'Notes', icon: MessageSquare },
          { id: 'earnings', label: 'Earnings', icon: TrendingUp },
          { id: 'performance', label: 'Performance', icon: Activity },
          { id: 'banking', label: 'Banking', icon: Landmark },
          { id: 'settings', label: 'Settings', icon: Settings },
        ] as { id: Tab; label: string; icon: React.ElementType }[]).map(({ id: tId, label, icon: Icon }) => (
          <button
            key={tId}
            onClick={() => setTab(tId)}
            className={cn(
              'flex items-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-all',
              tab === tId ? 'bg-dark-800 text-white shadow-sm' : 'text-dark-400 hover:text-dark-200',
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* ── Overview ─────────────────────────────────────────────────────── */}
      {tab === 'overview' && (
        <div className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Contact Information */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Contact Information</h3>
            </div>
            <Field label="Email Address">
              {editing
                ? <TInput value={draft.email} onChange={(v) => setDraft((p) => ({ ...p, email: v }))} type="email" placeholder="email@example.com" />
                : (
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-dark-500 shrink-0" />
                    <span className="text-sm text-dark-100">{profile.email || '—'}</span>
                  </div>
                )}
            </Field>
            <Field label="Phone Number">
              {editing
                ? <TInput value={draft.phone} onChange={(v) => setDraft((p) => ({ ...p, phone: v }))} type="tel" placeholder="+1 555-0000" />
                : (
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-dark-500 shrink-0" />
                    <span className="text-sm text-dark-100">{profile.phone || '—'}</span>
                  </div>
                )}
            </Field>
          </div>

          {/* Complete Address */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Complete Address</h3>
            </div>
            <Field label="Saved Address">
              {editing
                ? (
                  <textarea
                    value={draft.address}
                    onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Full address"
                    rows={3}
                    className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all resize-none"
                  />
                )
                : (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-dark-500 shrink-0 mt-0.5" />
                    <span className="text-sm text-dark-100">{profile.address || 'Location unavailable'}</span>
                  </div>
                )}
            </Field>
          </div>

          {/* Driver Status */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Driver Status</h3>
            </div>
            <div className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
              <div>
                <p className="text-sm font-medium text-dark-100">Account Active</p>
                <p className="text-xs text-dark-500 mt-0.5">Driver can receive and complete deliveries</p>
              </div>
              <Toggle on={profile.active} onToggle={() => upsertProfile({ ...profile, active: !profile.active })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-1.5">Current Status</p>
                <span className={cn('text-xs px-2 py-1 rounded-full font-medium border inline-block', statusColor(driverStatus))}>
                  {driverStatus.replace('_', ' ')}
                </span>
              </div>
              <div className="p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-1.5">Joined</p>
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-dark-500" />
                  <span className="text-sm text-dark-100">{driverJoinedAt}</span>
                </div>
              </div>
            </div>
            <div className="p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
              <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">Today's Earnings</p>
              <div className="flex items-center gap-1.5">
                <DollarSign className="w-5 h-5 text-emerald-400" />
                <span className="text-2xl font-bold text-white">{driverEarnings.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Vehicle Summary */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Car className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Vehicle Summary</h3>
            </div>
            <Field label="Vehicle Type">
              <span className="text-sm text-dark-100">{profile.vehicle_types.length > 0 ? profile.vehicle_types.join(', ') : '—'}</span>
            </Field>
            <Field label="Plate">
              <span className="text-sm text-dark-100">{profile.vehicle_plate || '—'}</span>
            </Field>
          </div>
        </div>
        </div>
      )}

      {/* ── Vehicle ───────────────────────────────────────────────────────── */}
      {tab === 'vehicle' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Vehicle photo */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Vehicle Photo</h3>
            <div
              className={cn(
                'w-full h-48 rounded-lg border-2 border-dashed border-dark-700 overflow-hidden flex items-center justify-center relative group transition-colors',
                editing && 'cursor-pointer hover:border-brand-500/50',
              )}
              onClick={() => editing && vehiclePhotoRef.current?.click()}
            >
              {display.vehicle_photo_url
                ? (
                  <>
                    <img src={display.vehicle_photo_url} alt="Vehicle" className="w-full h-full object-cover" />
                    {editing && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Camera className="w-8 h-8 text-white" />
                      </div>
                    )}
                  </>
                )
                : (
                  <div className="flex flex-col items-center gap-2 text-dark-500">
                    <Car className="w-10 h-10" />
                    <span className="text-sm">{editing ? 'Click to upload vehicle photo' : 'No photo uploaded'}</span>
                  </div>
                )}
            </div>
            {editing && (
              <input ref={vehiclePhotoRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePhoto(e, 'vehicle_photo_url')} />
            )}
          </div>

          {/* Details */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Vehicle Details</h3>
            <div className="grid grid-cols-2 gap-3">
              {([
                { key: 'vehicle_make', label: 'Make', placeholder: 'Toyota' },
                { key: 'vehicle_model', label: 'Model', placeholder: 'Prius' },
                { key: 'vehicle_year', label: 'Year', placeholder: '2022' },
                { key: 'vehicle_color', label: 'Color', placeholder: 'White' },
                { key: 'vehicle_plate', label: 'Plate', placeholder: 'CGO-101' },
              ] as { key: keyof ProfileData; label: string; placeholder: string }[]).map(({ key, label, placeholder }) => (
                <Field key={key} label={label}>
                  {editing
                    ? (
                      <TInput
                        value={String(draft[key] ?? '')}
                        onChange={(v) => setDraft((p) => ({ ...p, [key]: v }))}
                        placeholder={placeholder}
                      />
                    )
                    : <span className="text-sm text-dark-100">{String(profile[key]) || '—'}</span>}
                </Field>
              ))}
            </div>
          </div>

          {/* Vehicle type */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Vehicle Type</h3>
            <p className="text-xs text-dark-500">Select all that apply</p>
            <div className="grid grid-cols-4 gap-2">
              {VEHICLE_TYPES.map(({ value, label }) => {
                const selected = display.vehicle_types.includes(value);
                return (
                  <button
                    key={value}
                    onClick={() => {
                      if (!editing) return;
                      setDraft((p) => ({
                        ...p,
                        vehicle_types: selected
                          ? p.vehicle_types.filter((t) => t !== value)
                          : [...p.vehicle_types, value],
                      }));
                    }}
                    className={cn(
                      'py-2 px-1 rounded-lg border text-xs font-medium text-center transition-all',
                      selected ? 'bg-brand-500/10 border-brand-500/40 text-brand-400' : 'bg-dark-800/50 border-dark-700/40 text-dark-400',
                      editing ? 'hover:border-dark-600 cursor-pointer' : 'cursor-default',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Capacity */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Capacity & Features</h3>
            <Field label="Box Capacity">
              {editing
                ? (
                  <input
                    type="number"
                    min={0}
                    value={draft.boxes_capacity}
                    onChange={(e) => setDraft((p) => ({ ...p, boxes_capacity: parseInt(e.target.value) || 0 }))}
                    className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 outline-none focus:border-brand-500/50 transition-all"
                  />
                )
                : (
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-dark-500" />
                    <span className="text-sm text-dark-100">{profile.boxes_capacity} boxes</span>
                  </div>
                )}
            </Field>
            <Field label="Luggage Capacity">
              {editing
                ? (
                  <input
                    type="number"
                    min={0}
                    value={draft.luggage_capacity}
                    onChange={(e) => setDraft((p) => ({ ...p, luggage_capacity: parseInt(e.target.value) || 0 }))}
                    className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 outline-none focus:border-brand-500/50 transition-all"
                  />
                )
                : (
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-dark-500" />
                    <span className="text-sm text-dark-100">{profile.luggage_capacity} pieces</span>
                  </div>
                )}
            </Field>
            <div className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
              <div>
                <p className="text-sm font-medium text-dark-100">Seats Can Fold Down</p>
                <p className="text-xs text-dark-500 mt-0.5">Expands cargo space</p>
              </div>
              <Toggle
                on={display.seats_fold_down}
                onToggle={() => editing && setDraft((p) => ({ ...p, seats_fold_down: !p.seats_fold_down }))}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── Documents ────────────────────────────────────────────────────── */}
      {tab === 'documents' && (
        <div className="space-y-4">
          {/* Document photo grid */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-4">
              <FileText className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Driver Documents & Photos</h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {DOC_SLOTS.map((slot) => {
                const url = profile[slot.field];
                return (
                  <div key={slot.field} className="bg-dark-800/50 rounded-lg border border-dark-700/40 overflow-hidden group">
                    <div
                      className="relative aspect-[4/3] flex items-center justify-center cursor-pointer"
                      onClick={() => url ? setViewerImage(url) : docPhotoRefs.current[slot.field]?.click()}
                    >
                      {url ? (
                        <>
                          <img src={url} alt={slot.label} className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                            <button onClick={(e) => { e.stopPropagation(); setViewerImage(url); }} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors" title="View full size"><Maximize2 className="w-4 h-4" /></button>
                            <button onClick={(e) => { e.stopPropagation(); docPhotoRefs.current[slot.field]?.click(); }} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors" title="Replace"><Upload className="w-4 h-4" /></button>
                            <button onClick={(e) => { e.stopPropagation(); downloadDocPhoto(slot.field); }} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors" title="Download"><Download className="w-4 h-4" /></button>
                            <button onClick={(e) => { e.stopPropagation(); removeDocPhoto(slot.field); }} className="p-2 rounded-lg bg-white/10 hover:bg-red-500/30 text-white transition-colors" title="Remove"><Trash2 className="w-4 h-4" /></button>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-dark-600">
                          {slot.category === 'Profile' ? <User className="w-8 h-8" /> : slot.category === 'Vehicle Photos' ? <Car className="w-8 h-8" /> : <FileText className="w-8 h-8" />}
                          <span className="text-[10px] text-center px-2">Click to upload</span>
                        </div>
                      )}
                    </div>
                    <div className="px-2.5 py-2 border-t border-dark-700/40">
                      <p className="text-[11px] font-medium text-dark-200 truncate">{slot.label}</p>
                      <p className={cn('text-[9px] mt-0.5', url ? 'text-emerald-400' : 'text-dark-600')}>{url ? 'Uploaded' : 'No file'}</p>
                    </div>
                    <input ref={(el) => { docPhotoRefs.current[slot.field] = el; }} type="file" accept="image/*" className="hidden" onChange={(e) => handleDocPhotoUpload(e, slot.field)} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Work permit & contract uploads (existing) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Work Permit</h3>
              {profile.work_permit_name
                ? (
                  <div className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-emerald-500/20">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{profile.work_permit_name}</p>
                        <p className="text-[10px] text-dark-500">Work Permit attached</p>
                      </div>
                    </div>
                    <button onClick={() => wpRef.current?.click()} className="p-1.5 rounded-lg text-dark-400 hover:bg-dark-700 hover:text-white transition-colors shrink-0" title="Replace">
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
                : (
                  <button onClick={() => wpRef.current?.click()} className="w-full flex flex-col items-center gap-2 p-6 border-2 border-dashed border-dark-700 rounded-lg hover:border-brand-500/50 text-dark-400 hover:text-dark-200 transition-all">
                    <FileText className="w-6 h-6" />
                    <span className="text-xs font-medium">Attach Work Permit</span>
                    <span className="text-[10px] text-dark-600">PDF, JPG, PNG</span>
                  </button>
                )}
              <input ref={wpRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => handleDocumentUpload(e, 'work_permit')} />
            </div>

            <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Upload Contract</h3>
              <button onClick={() => contractRef.current?.click()} className="w-full flex flex-col items-center gap-2 p-6 border-2 border-dashed border-dark-700 rounded-lg hover:border-brand-500/50 text-dark-400 hover:text-dark-200 transition-all">
                <FileText className="w-6 h-6" />
                <span className="text-xs font-medium">Attach Contract</span>
                <span className="text-[10px] text-dark-600">PDF, DOC, DOCX</span>
              </button>
              <input ref={contractRef} type="file" accept=".pdf,.doc,.docx" className="hidden" onChange={(e) => handleDocumentUpload(e, 'contract')} />
            </div>
          </div>

          {/* Documents list */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">All Documents</h3>
            {documents.length === 0
              ? (
                <div className="text-center py-10 text-dark-500">
                  <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No documents uploaded yet</p>
                </div>
              )
              : (
                <div className="space-y-2">
                  {documents.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-dark-700/40 group">
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="w-4 h-4 text-brand-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-dark-100 truncate">{doc.name}</p>
                          <p className="text-[10px] text-dark-500 capitalize">{doc.type} · {new Date(doc.created_at).toLocaleDateString()}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button onClick={() => window.alert(`Document: ${doc.name}`)} className="p-1.5 rounded-lg text-dark-400 hover:bg-dark-700 hover:text-white transition-colors" title="View"><Eye className="w-3.5 h-3.5" /></button>
                        <button onClick={() => printContract(doc)} className="p-1.5 rounded-lg text-dark-400 hover:bg-dark-700 hover:text-white transition-colors" title="Print"><Printer className="w-3.5 h-3.5" /></button>
                        <button onClick={() => emailContract(doc)} className="p-1.5 rounded-lg text-dark-400 hover:bg-dark-700 hover:text-white transition-colors" title="Email"><Send className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteDocument(doc.id)} className="p-1.5 rounded-lg text-dark-400 hover:bg-dark-700 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
          </div>
        </div>
      )}

      {/* ── Compensation ─────────────────────────────────────────────────── */}
      {tab === 'compensation' && (
        <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-brand-400" />
            <h3 className="text-sm font-semibold text-white">Compensation</h3>
          </div>
          <CompensationTab comp={comp} onChange={setComp} />
        </div>
      )}

      {/* ── Delivery History ────────────────────────────────────────────── */}
      {tab === 'delivery_history' && (
        <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Delivery History</h3>
            </div>
            <span className="text-xs text-dark-500">{deliveryHistory.length} deliveries</span>
          </div>
          {deliveryHistory.length === 0 ? (
            <div className="text-center py-10 text-dark-500">
              <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No deliveries assigned yet</p>
            </div>
          ) : (
            <div className="space-y-2">
              {deliveryHistory.map((d) => (
                <div key={d.id} className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-dark-700/40 group">
                  <div className="flex items-center gap-3 min-w-0">
                    <Package className="w-4 h-4 text-brand-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-dark-100 truncate">{d.tracking_number}</p>
                      <p className="text-[10px] text-dark-500 truncate">{d.customer_name} · {d.delivery_address || '—'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-medium border',
                      d.status === 'delivered' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                      d.status === 'in_transit' ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
                      d.status === 'pending' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                      'bg-dark-700 text-dark-400 border-dark-600/40')}>{d.status.replace('_', ' ')}</span>
                    <span className="text-xs font-semibold text-white">${d.amount.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Activity Timeline ───────────────────────────────────────────── */}
      {tab === 'activity' && (
        <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-brand-400" />
            <h3 className="text-sm font-semibold text-white">Activity Timeline</h3>
          </div>
          {activityLog.length === 0 ? (
            <div className="text-center py-10 text-dark-500">
              <Activity className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No activity recorded yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {activityLog.map((a) => (
                <div key={a.id} className="flex items-start gap-3 p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                  <div className="w-7 h-7 rounded-full bg-brand-500/10 flex items-center justify-center shrink-0">
                    <Activity className="w-3.5 h-3.5 text-brand-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-dark-100">{a.action}</p>
                    <p className="text-xs text-dark-400 mt-0.5">{a.details}</p>
                    <p className="text-[10px] text-dark-600 mt-1">{new Date(a.created_at).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Notes ────────────────────────────────────────────────────────── */}
      {tab === 'notes' && (
        <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Driver Notes</h3>
            <button
              onClick={() => setAddingNote(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-500/10 border border-brand-500/30 text-brand-400 text-xs font-medium hover:bg-brand-500/20 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add Note
            </button>
          </div>

          {addingNote && (
            <div className="bg-dark-800/60 rounded-xl border border-dark-700/50 p-4 space-y-3">
              <textarea
                autoFocus
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Write a note about this driver…"
                rows={3}
                className="w-full bg-dark-900 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setAddingNote(false); setNewNote(''); }}
                  className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={addNote}
                  disabled={!newNote.trim() || savingNote}
                  className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Note
                </button>
              </div>
            </div>
          )}

          {notes.length === 0 && !addingNote
            ? (
              <div className="text-center py-10 text-dark-500">
                <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No notes yet — click Add Note to get started</p>
              </div>
            )
            : (
              <div className="space-y-3">
                {notes.map((note) => (
                  <div key={note.id} className="p-4 bg-dark-800/50 rounded-lg border border-dark-700/40 group">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm text-dark-100 leading-relaxed flex-1">{note.note}</p>
                      <button
                        onClick={() => deleteNote(note.id)}
                        className="p-1 rounded text-dark-600 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 mt-2">
                      <span className="text-[10px] text-dark-500 font-medium">{note.created_by}</span>
                      <span className="text-[10px] text-dark-700">·</span>
                      <span className="text-[10px] text-dark-500">{new Date(note.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>
      )}

      {/* ── Earnings ─────────────────────────────────────────────────────── */}
      {tab === 'earnings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Rating', value: driverRating.toFixed(1), sub: '/ 5.0', icon: Star, cls: 'text-amber-400 fill-amber-400' },
              { label: 'Total Tips', value: `$${totalTips.toFixed(2)}`, icon: DollarSign, cls: 'text-emerald-400' },
              { label: 'From Us', value: `$${totalEarnings.toFixed(0)}`, icon: TrendingUp, cls: 'text-brand-400' },
              { label: 'Today', value: `$${driverEarnings.toFixed(2)}`, icon: Award, cls: 'text-amber-400' },
            ].map(({ label, value, sub, icon: Icon, cls }) => (
              <div key={label} className="bg-dark-900 border border-blue-500/40 rounded-xl p-4">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">{label}</p>
                <div className="flex items-center gap-2">
                  <Icon className={cn('w-5 h-5', cls)} />
                  <span className="text-xl font-bold text-white">{value}</span>
                  {sub && <span className="text-xs text-dark-500">{sub}</span>}
                </div>
              </div>
            ))}
          </div>

          {/* Weekly breakdown */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">Weekly Breakdown (This Month)</h3>
            <div className="space-y-2">
              {earningsData.map((w) => (
                <div key={w.week} className="grid grid-cols-4 gap-3 p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                  <p className="text-xs font-medium text-dark-300 self-center">{w.week}</p>
                  <div>
                    <p className="text-[10px] text-dark-500 mb-0.5">Deliveries</p>
                    <p className="text-sm font-semibold text-white">{w.deliveries}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-dark-500 mb-0.5">Tips</p>
                    <p className="text-sm font-semibold text-emerald-400">${w.tips.toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-dark-500 mb-0.5">Earnings</p>
                    <p className="text-sm font-semibold text-white">${w.earnings.toFixed(2)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 pt-3 border-t border-dark-700/40 flex items-center justify-between">
              <span className="text-sm text-dark-400">Month total</span>
              <span className="text-sm font-bold text-white">${(totalEarnings + totalTips).toFixed(2)}</span>
            </div>
          </div>

          {/* Rating histogram */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">Rating Distribution</h3>
            <div className="space-y-2">
              {[5, 4, 3, 2, 1].map((star) => {
                const pcts = [72, 20, 6, 1, 1];
                const pct = pcts[5 - star];
                return (
                  <div key={star} className="flex items-center gap-3">
                    <div className="flex items-center gap-1 w-8 justify-end shrink-0">
                      <span className="text-xs text-dark-400">{star}</span>
                      <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                    </div>
                    <div className="flex-1 h-2 bg-dark-800 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs text-dark-500 w-8 shrink-0">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Performance Metrics ───────────────────────────────────────── */}
      {tab === 'performance' && (
        <div className="space-y-5">
          {/* Classification banner */}
          <div className={cn('flex items-center gap-3 p-4 rounded-xl border',
            perf?.classification === 'Overworked' ? 'bg-red-500/8 border-red-500/20' :
            perf?.classification === 'Busy' ? 'bg-amber-500/8 border-amber-500/20' :
            perf?.classification === 'Underutilized' ? 'bg-slate-500/8 border-slate-500/20' :
            'bg-emerald-500/8 border-emerald-500/20'
          )}>
            <Activity className={cn('w-5 h-5 shrink-0',
              perf?.classification === 'Overworked' ? 'text-red-400' :
              perf?.classification === 'Busy' ? 'text-amber-400' :
              perf?.classification === 'Underutilized' ? 'text-slate-400' :
              'text-emerald-400'
            )} />
            <div>
              <p className="text-sm font-bold text-white">{perf?.classification ?? '—'}</p>
              <p className="text-xs text-dark-500">Driver workload classification</p>
            </div>
          </div>

          {/* Time metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Current Shift', value: perf ? fmtMs(perf.currentShiftMs) : '—', icon: Clock, cls: 'text-brand-400' },
              { label: 'Hours Today', value: perf ? perf.hoursToday.toFixed(1) + 'h' : '—', icon: Clock, cls: 'text-blue-400' },
              { label: 'Hours This Week', value: perf ? perf.hoursWeek.toFixed(1) + 'h' : '—', icon: Clock, cls: 'text-sky-400' },
              { label: 'Hours This Month', value: perf ? perf.hoursMonth.toFixed(1) + 'h' : '—', icon: Clock, cls: 'text-indigo-400' },
            ].map(({ label, value, icon: Icon, cls }) => (
              <div key={label} className="bg-dark-900 border border-blue-500/40 rounded-xl p-4">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">{label}</p>
                <div className="flex items-center gap-2">
                  <Icon className={cn('w-5 h-5', cls)} />
                  <span className="text-xl font-bold text-white">{value}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Delivery counts */}
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Deliveries Today', value: perf?.deliveriesToday ?? 0 },
              { label: 'Deliveries This Week', value: perf?.deliveriesWeek ?? 0 },
              { label: 'Deliveries This Month', value: perf?.deliveriesMonth ?? 0 },
            ].map(({ label, value }) => (
              <div key={label} className="bg-dark-900 border border-blue-500/40 rounded-xl p-4 text-center">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">{label}</p>
                <span className="text-2xl font-bold text-white">{value}</span>
              </div>
            ))}
          </div>

          {/* Averages and times */}
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Performance Averages</h3>
            {[
              { label: 'Average Delivery Time', value: perf ? fmtMs(perf.avgDeliveryTime) : '—' },
              { label: 'Average Acceptance Time', value: perf ? fmtMs(perf.avgAcceptTime) : '—' },
              { label: 'Active Driving Time', value: perf ? fmtMs(perf.activeDriveTime) : '—' },
              { label: 'Waiting Time', value: perf ? fmtMs(perf.waitingTime) : '—' },
              { label: 'Idle Time', value: perf ? fmtMs(perf.idleTime) : '—' },
              { label: 'Total Miles Driven', value: perf ? perf.totalMiles.toFixed(1) + ' mi' : '—' },
            ].map(({ label, value }) => (
              <div key={label} className="flex items-center justify-between py-1.5 border-b border-dark-700/40 last:border-0">
                <span className="text-xs text-dark-500">{label}</span>
                <span className="text-xs font-semibold text-white font-mono">{value}</span>
              </div>
            ))}
          </div>

          {/* On-time percentages */}
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'On-Time Pickup %', value: perf?.onTimePickupPct ?? 0, icon: TrendingUp, cls: 'text-emerald-400' },
              { label: 'On-Time Delivery %', value: perf?.onTimeDeliveryPct ?? 0, icon: TrendingUp, cls: 'text-emerald-400' },
            ].map(({ label, value, icon: Icon, cls }) => (
              <div key={label} className="bg-dark-900 border border-blue-500/40 rounded-xl p-4">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">{label}</p>
                <div className="flex items-center gap-2">
                  <Icon className={cn('w-5 h-5', cls)} />
                  <span className="text-xl font-bold text-white">{value.toFixed(0)}%</span>
                </div>
                <div className="mt-2 h-1.5 bg-dark-800 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, value)}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* Last delivery & workload */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-4">
              <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">Last Delivery Completed</p>
              <span className="text-sm text-dark-100">{perf?.lastDeliveryCompleted ? new Date(perf.lastDeliveryCompleted).toLocaleString() : '—'}</span>
            </div>
            <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-4">
              <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-2">Current Workload</p>
              <span className="text-sm font-bold text-brand-400">{perf?.activeDeliveries ?? 0} active</span>
            </div>
          </div>
        </div>
      )}

      {/* ── Banking ──────────────────────────────────────────────────────── */}
      {tab === 'banking' && (
        <>
        <div className="space-y-5">
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                  <Landmark className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Banking Information</h3>
                  <p className="text-[10px] text-dark-500">Used for payroll and direct deposits</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/8 border border-emerald-500/15">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  <span className="text-[10px] text-emerald-400 font-medium">Encrypted</span>
                </div>
                {bankingEdit ? (
                  <>
                    <button
                      onClick={() => { setBankingEdit(false); setBankingDraft(banking); setBankingError(null); }}
                      className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors flex items-center gap-1.5"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel
                    </button>
                    <button
                      onClick={saveBanking}
                      disabled={bankingSaving}
                      className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600 transition-colors flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {bankingSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      {bankingSaving ? 'Saving…' : 'Save'}
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setBankingEdit(true)}
                    className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors flex items-center gap-1.5"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                )}
              </div>
            </div>

            {bankingError && (
              <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg">
                <span className="text-xs text-red-400">{bankingError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Bank Name">
                {bankingEdit
                  ? <TInput value={bankingDraft.bank_name} onChange={(v) => setBankingDraft(p => ({ ...p, bank_name: v }))} placeholder="e.g. Chase, Bank of America" />
                  : <span className="text-sm text-dark-100">{banking.bank_name || '—'}</span>}
              </Field>
              <Field label="Account Holder">
                {bankingEdit
                  ? <TInput value={bankingDraft.account_holder} onChange={(v) => setBankingDraft(p => ({ ...p, account_holder: v }))} placeholder="Full legal name" />
                  : <span className="text-sm text-dark-100">{banking.account_holder || '—'}</span>}
              </Field>
              <Field label="Routing Number">
                {bankingEdit
                  ? <TInput value={bankingDraft.routing_number} onChange={(v) => setBankingDraft(p => ({ ...p, routing_number: v }))} placeholder="9-digit routing number" />
                  : (
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-dark-100 font-mono">
                        {showRouting ? (banking.routing_number || '—') : mask(banking.routing_number)}
                      </span>
                      {banking.routing_number && (
                        <button onClick={() => setShowRouting(v => !v)} className="text-dark-500 hover:text-dark-300 transition-colors">
                          {showRouting ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  )}
              </Field>
              <Field label="Account Number">
                {bankingEdit
                  ? <TInput value={bankingDraft.account_number} onChange={(v) => setBankingDraft(p => ({ ...p, account_number: v }))} placeholder="Account number" />
                  : (
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-dark-100 font-mono">
                        {showAccount ? (banking.account_number || '—') : mask(banking.account_number)}
                      </span>
                      {banking.account_number && (
                        <button onClick={() => setShowAccount(v => !v)} className="text-dark-500 hover:text-dark-300 transition-colors">
                          {showAccount ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  )}
              </Field>
            </div>

            {/* Zelle */}
            <div className="border-t border-dark-700/40 pt-4 space-y-3">
              <div className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                <div>
                  <p className="text-sm font-medium text-dark-100">Zelle Enabled</p>
                  <p className="text-xs text-dark-500 mt-0.5">Driver accepts Zelle payments</p>
                </div>
                <Toggle
                  on={bankingEdit ? bankingDraft.zelle_enabled : banking.zelle_enabled}
                  onToggle={() => bankingEdit && setBankingDraft(p => ({ ...p, zelle_enabled: !p.zelle_enabled }))}
                />
              </div>
              {(bankingEdit ? bankingDraft.zelle_enabled : banking.zelle_enabled) && (
                <Field label="Zelle Email or Phone">
                  {bankingEdit
                    ? <TInput value={bankingDraft.zelle_contact} onChange={(v) => setBankingDraft(p => ({ ...p, zelle_contact: v }))} placeholder="email@example.com or +1 555-0000" />
                    : <span className="text-sm text-dark-100">{banking.zelle_contact || '—'}</span>}
                </Field>
              )}
            </div>

            {!bankingEdit && !banking.bank_name && !banking.account_number && (
              <div className="text-center py-6 text-dark-500">
                <Landmark className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">No banking information on file</p>
                <p className="text-xs mt-1">Click Edit to add banking details for direct deposit</p>
              </div>
            )}
          </div>
        </div>
        <div className="bg-dark-800/60 border border-dark-700/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-dark-100">Stripe Payout Account</h3>
            </div>
            {stripeAccount.stripe_account_id && (
              <button
                onClick={checkStripeStatus}
                disabled={stripeLoading}
                className="flex items-center gap-1.5 text-xs text-dark-400 hover:text-dark-200 transition-colors"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', stripeLoading && 'animate-spin')} />
                Refresh Status
              </button>
            )}
          </div>

          {/* Status badge */}
          <div className="flex items-center gap-3">
            {stripeAccount.account_status === 'not_connected' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-dark-700/40 text-dark-400 border-dark-600/40">
                <span className="w-1.5 h-1.5 rounded-full bg-dark-500" />
                Not Connected
              </span>
            )}
            {stripeAccount.account_status === 'pending' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-amber-500/10 text-amber-400 border-amber-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Verification Pending
              </span>
            )}
            {stripeAccount.account_status === 'verification_required' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-red-500/10 text-red-400 border-red-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                Verification Required
              </span>
            )}
            {stripeAccount.account_status === 'active' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {stripeAccount.payout_enabled ? 'Ready for Payout' : 'Bank Connected'}
              </span>
            )}
            {stripeAccount.account_status === 'restricted' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-red-500/10 text-red-400 border-red-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                Restricted
              </span>
            )}
            {stripeAccount.stripe_account_id && (
              <span className="text-xs text-dark-500 font-mono">
                {stripeAccount.stripe_account_id.slice(0, 8)}••••
              </span>
            )}
          </div>

          <p className="text-xs text-dark-500 leading-relaxed">
            Connect a bank account via Stripe for secure direct payouts. Bank details are handled entirely by Stripe — Cargolio never stores account numbers.
          </p>

          {stripeError && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{stripeError}</p>
          )}

          <div className="flex gap-2">
            {stripeAccount.account_status === 'not_connected' ? (
              <button
                onClick={connectStripe}
                disabled={stripeLoading || !authProfile?.tenant_id}
                className="flex items-center gap-2 px-4 py-2 bg-brand-500 hover:bg-brand-400 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors"
              >
                {stripeLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                Connect Bank Account
              </button>
            ) : stripeAccount.account_status !== 'active' ? (
              <button
                onClick={() => stripeAccount.onboarding_url && window.open(stripeAccount.onboarding_url, '_blank')}
                disabled={stripeLoading || !stripeAccount.onboarding_url}
                className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Continue Setup
              </button>
            ) : null}
          </div>
        </div>
        </>
      )}

      {/* ── Account Settings ────────────────────────────────────────────── */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <div className="bg-dark-900 border border-blue-500/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-brand-400" />
              <h3 className="text-sm font-semibold text-white">Account Settings</h3>
            </div>
            <div className="flex items-center justify-between p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
              <div>
                <p className="text-sm font-medium text-dark-100">Active Driver</p>
                <p className="text-xs text-dark-500 mt-0.5">When active, this driver can receive new delivery assignments</p>
              </div>
              <Toggle on={profile.active} onToggle={() => upsertProfile({ ...profile, active: !profile.active })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-1.5">Driver ID</p>
                <span className="text-sm text-dark-100 font-mono">{id}</span>
              </div>
              <div className="p-3 bg-dark-800/50 rounded-lg border border-dark-700/40">
                <p className="text-[10px] text-dark-500 uppercase tracking-wide mb-1.5">Joined</p>
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-dark-500" />
                  <span className="text-sm text-dark-100">{driverJoinedAt}</span>
                </div>
              </div>
            </div>
            <div className="pt-3 border-t border-dark-700/40">
              <button
                onClick={() => navigate(`/dispatch?driver=${id}`)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors"
              >
                <Navigation className="w-4 h-4" />
                Open Live Dispatch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Full-size image viewer ────────────────────────────────────────── */}
      {viewerImage && (
        <div
          className="fixed inset-0 z-[9995] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setViewerImage(null)}
        >
          <button
            onClick={() => setViewerImage(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={viewerImage}
            alt="Document"
            className="max-w-full max-h-full object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2">
            <button
              onClick={(e) => { e.stopPropagation(); const a = document.createElement('a'); a.href = viewerImage; a.download = 'document.png'; a.click(); }}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
            >
              <Download className="w-4 h-4" />
              Download
            </button>
          </div>
        </div>
      )}

      {loading && (
        <div className="fixed inset-0 pointer-events-none flex items-end justify-center pb-8">
          <div className="bg-dark-800 border border-dark-700/50 rounded-full px-4 py-2 flex items-center gap-2 shadow-xl">
            <Loader2 className="w-4 h-4 animate-spin text-brand-400" />
            <span className="text-xs text-dark-300">Loading profile…</span>
          </div>
        </div>
      )}
    </div>
  );
}
