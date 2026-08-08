import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X, ChevronRight, ChevronLeft, Sparkles, Check,
  Truck, Store, Users, Package, Map as MapIcon,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Tour step definitions ─────────────────────────────────────────────────────

const TOUR_STEPS = [
  {
    title: 'Add Your First Driver',
    description: "Drivers are the backbone of your fleet. Start by adding your first driver — you'll be able to assign and track deliveries once they're approved.",
    hint: 'Click "Add Driver" on this page to create your first driver profile.',
    path: '/drivers',
    icon: Truck,
    color: 'text-sky-400',
    bg: 'bg-sky-500/10',
  },
  {
    title: 'Add Your First Vendor',
    description: 'Vendors are the businesses you pick up from. Adding vendors lets you set up pickup locations and build ongoing client relationships.',
    hint: 'Click "Add Vendor" to create your first vendor record.',
    path: '/vendors',
    icon: Store,
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
  },
  {
    title: 'Add Your First Customer',
    description: "Customers are who you deliver to. Add your first customer so you can assign them to delivery orders and track their full order history.",
    hint: 'Click "Add Customer" to create your first customer record.',
    path: '/customers',
    icon: Users,
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
  },
  {
    title: 'Create Your First Order',
    description: 'Delivery orders are the core of your operations. Assign a vendor, customer, driver, and pickup/delivery details to dispatch your first order.',
    hint: 'Click "New Order" or "Create Delivery" to create your first delivery.',
    path: '/deliveries',
    icon: Package,
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
  },
  {
    title: 'Create Your First Route',
    description: 'Routes let you plan and optimize multi-stop deliveries. Set up your first route to streamline how you dispatch multiple orders together.',
    hint: 'Click "New Route" to plan your first multi-stop delivery route.',
    path: '/routes',
    icon: MapIcon,
    color: 'text-violet-400',
    bg: 'bg-violet-500/10',
  },
] as const;

const STORAGE_KEY = 'cargolio_onboarding_done';
const SETTINGS_KEY = 'onboarding_tour_completed';

// ── Component ─────────────────────────────────────────────────────────────────

export default function OnboardingTour() {
  const { profile } = useAuth();
  const navigate    = useNavigate();

  const [visible,       setVisible]       = useState(false);
  const [step,          setStep]          = useState(0); // 0 = welcome, 1–5 = steps
  const [spotlightRect, setSpotlightRect] = useState<DOMRect | null>(null);
  const [checked,       setChecked]       = useState(false);

  // ── Decide whether to show on mount ────────────────────────────────────────

  useEffect(() => {
    if (!profile || checked) return;
    // Only for admin-level users (not drivers or clients)
    if (!['admin', 'super_admin', 'dispatcher'].includes(profile.role)) {
      setChecked(true);
      return;
    }
    // Quick synchronous check — avoids flash on returning users
    if (localStorage.getItem(STORAGE_KEY) === 'true') {
      setChecked(true);
      return;
    }
    // Async Supabase check
    (async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', SETTINGS_KEY)
        .maybeSingle();
      setChecked(true);
      if (data?.value === 'true') {
        localStorage.setItem(STORAGE_KEY, 'true');
      } else {
        setVisible(true);
      }
    })();
  }, [profile, checked]);

  // ── Listen for "restart" event from Settings ────────────────────────────────

  useEffect(() => {
    const handler = () => {
      setStep(0);
      setVisible(true);
    };
    window.addEventListener('cargolio:restart-onboarding', handler);
    return () => window.removeEventListener('cargolio:restart-onboarding', handler);
  }, []);

  // ── Measure spotlight target after each step change ─────────────────────────

  useEffect(() => {
    if (!visible || step === 0) {
      setSpotlightRect(null);
      return;
    }
    const navKey = TOUR_STEPS[step - 1].path;
    const measure = () => {
      const el = document.querySelector(`[data-tour="${navKey}"]`);
      if (el) setSpotlightRect(el.getBoundingClientRect());
      else setSpotlightRect(null);
    };
    measure();
    // Re-measure after navigation/layout settles
    const t1 = setTimeout(measure, 200);
    const t2 = setTimeout(measure, 500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [step, visible]);

  // ── Persist completion ──────────────────────────────────────────────────────

  async function markDone() {
    setVisible(false);
    localStorage.setItem(STORAGE_KEY, 'true');
    await supabase.from('app_settings').upsert(
      { key: SETTINGS_KEY, value: 'true', updated_at: new Date().toISOString() },
      { onConflict: 'tenant_id,key' },
    );
  }

  // ── Navigation ──────────────────────────────────────────────────────────────

  function goNext() {
    if (step === 0) {
      navigate(TOUR_STEPS[0].path);
      setStep(1);
    } else if (step < TOUR_STEPS.length) {
      navigate(TOUR_STEPS[step].path);
      setStep(s => s + 1);
    } else {
      markDone();
    }
  }

  function goBack() {
    if (step <= 1) {
      setStep(0);
    } else {
      navigate(TOUR_STEPS[step - 2].path);
      setStep(s => s - 1);
    }
  }

  if (!visible) return null;

  // ── Welcome modal (step 0) ──────────────────────────────────────────────────

  if (step === 0) {
    return (
      <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
        <div className="relative w-full max-w-md bg-[#0d1117] border border-[#1e2836] rounded-2xl shadow-2xl overflow-hidden animate-[dropdownIn_0.2s_ease-out]">
          <div className="h-1 bg-gradient-to-r from-brand-500 to-blue-500" />
          <div className="p-6">
            {/* Header */}
            <div className="flex items-start gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-brand-500/15 border border-brand-500/25 flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6 text-brand-400" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white leading-tight">Welcome to Cargolio!</h2>
                <p className="text-xs text-dark-400 mt-0.5">Let's get your workspace set up in 5 easy steps.</p>
              </div>
              <button onClick={markDone} className="ml-auto text-dark-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5 shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-dark-300 leading-relaxed mb-5">
              This quick guided tour will walk you through adding your first driver, vendor, customer, order, and route — everything you need to start running deliveries.
            </p>

            {/* Step previews */}
            <div className="space-y-2 mb-6">
              {TOUR_STEPS.map((s, i) => (
                <div key={i} className="flex items-center gap-2.5 py-1">
                  <div className={cn('w-6 h-6 rounded-lg flex items-center justify-center shrink-0', s.bg)}>
                    <s.icon className={cn('w-3 h-3', s.color)} />
                  </div>
                  <div className="flex items-center gap-2 flex-1">
                    <span className="w-4 h-4 rounded-full bg-dark-700 flex items-center justify-center text-[9px] font-bold text-dark-400 shrink-0">{i + 1}</span>
                    <span className="text-xs text-dark-300">{s.title}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button onClick={goNext}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-400 text-white font-semibold text-sm transition-colors">
                Get Started <ChevronRight className="w-4 h-4" />
              </button>
              <button onClick={markDone}
                className="px-4 py-2.5 rounded-xl text-sm text-dark-400 hover:text-white hover:bg-white/5 transition-colors">
                Skip Tour
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step spotlight (steps 1–5) ──────────────────────────────────────────────

  const currentStep = TOUR_STEPS[step - 1];
  const isMobile    = typeof window !== 'undefined' && window.innerWidth < 1024;

  const tooltipStyle: React.CSSProperties = !isMobile && spotlightRect
    ? {
        position: 'fixed',
        left: Math.min(spotlightRect.right + 20, window.innerWidth - 340),
        top:  Math.max(Math.min(spotlightRect.top - 10, window.innerHeight - 400), 72),
        zIndex: 9999,
      }
    : {
        position: 'fixed',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
      };

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-[9990] bg-black/60 pointer-events-none" />

      {/* Spotlight cutout */}
      {spotlightRect && (
        <div
          className="fixed z-[9991] rounded-xl pointer-events-none ring-2 ring-brand-500/60 transition-all duration-300"
          style={{
            top:    spotlightRect.top    - 4,
            left:   spotlightRect.left   - 4,
            width:  spotlightRect.width  + 8,
            height: spotlightRect.height + 8,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.65)',
          }}
        />
      )}

      {/* Tooltip card */}
      <div
        className="w-80 bg-[#0d1117] border border-[#1e2836] rounded-2xl shadow-2xl overflow-hidden animate-[dropdownIn_0.2s_ease-out]"
        style={tooltipStyle}
      >
        <div className="h-1 bg-gradient-to-r from-brand-500 to-blue-500" />
        <div className="p-4">

          {/* Progress dots + close */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1">
              {TOUR_STEPS.map((_, i) => (
                <div key={i} className={cn(
                  'rounded-full transition-all duration-200',
                  i + 1 === step  ? 'w-5 h-2 bg-brand-500'     :
                  i + 1  < step   ? 'w-2 h-2 bg-brand-500/40'  :
                                    'w-2 h-2 bg-dark-600'
                )} />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-dark-500 font-medium">{step} of {TOUR_STEPS.length}</span>
              <button onClick={markDone}
                className="text-dark-500 hover:text-white transition-colors p-0.5 rounded hover:bg-white/5">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Icon + title */}
          <div className="flex items-center gap-3 mb-2.5">
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', currentStep.bg)}>
              <currentStep.icon className={cn('w-4 h-4', currentStep.color)} />
            </div>
            <h3 className="text-sm font-bold text-white leading-tight">{currentStep.title}</h3>
          </div>

          {/* Description */}
          <p className="text-xs text-dark-300 leading-relaxed mb-3">{currentStep.description}</p>

          {/* Hint pill */}
          <div className="flex items-start gap-2 px-3 py-2.5 bg-brand-500/8 border border-brand-500/20 rounded-xl mb-4">
            <span className="text-xs shrink-0 mt-px">💡</span>
            <p className="text-xs text-brand-300/90 leading-snug">{currentStep.hint}</p>
          </div>

          {/* Navigation */}
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button onClick={goBack}
                className="p-2 rounded-lg text-dark-400 hover:text-white hover:bg-white/5 transition-colors shrink-0">
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <button onClick={goNext}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-400 text-white font-semibold text-sm transition-colors">
              {step === TOUR_STEPS.length
                ? <><Check className="w-3.5 h-3.5" /> Finish</>
                : <>Next <ChevronRight className="w-3.5 h-3.5" /></>
              }
            </button>
            <button onClick={markDone}
              className="px-3 py-2 rounded-xl text-xs text-dark-500 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0">
              Skip
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
