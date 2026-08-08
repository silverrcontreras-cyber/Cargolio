import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles, Warehouse, UserPlus, Truck, Package, PartyPopper,
  ChevronRight, ChevronLeft, Check, SkipForward,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

interface Step {
  icon: React.ElementType;
  color:  string;
  iconBg: string;
  title: string;
  subtitle: string;
  description: string;
  action?: { label: string; path: string };
}

const STEPS: Step[] = [
  {
    icon: Sparkles,
    color:  'text-blue-400',
    iconBg: 'bg-blue-500/10 border-blue-500/20',
    title:     'Welcome to Cargolio!',
    subtitle:  "Your workspace is live and ready to go.",
    description:
      "We'll walk you through 5 quick steps to get your company fully set up. Each step takes less than a minute. You can skip any step and come back later.",
  },
  {
    icon: Warehouse,
    color:  'text-amber-400',
    iconBg: 'bg-amber-500/10 border-amber-500/20',
    title:     'Add Your First Location',
    subtitle:  'Set up a warehouse or business address.',
    description:
      "Add your primary warehouse, depot, or business location. This is used for dispatch routing, delivery origin tracking, and reports.",
    action: { label: 'Go to Settings', path: '/settings' },
  },
  {
    icon: UserPlus,
    color:  'text-emerald-400',
    iconBg: 'bg-emerald-500/10 border-emerald-500/20',
    title:     'Create Your First Admin or Dispatcher',
    subtitle:  'Invite a team member to help manage operations.',
    description:
      "Admins can manage your entire workspace. Dispatchers handle routes and deliveries. Add your first team member to start collaborating.",
    action: { label: 'Go to User Roles', path: '/user-roles' },
  },
  {
    icon: Truck,
    color:  'text-sky-400',
    iconBg: 'bg-sky-500/10 border-sky-500/20',
    title:     'Invite Your First Driver',
    subtitle:  'Add a driver to your fleet.',
    description:
      "Drivers receive assignments, update delivery status in real-time, and show up on your live GPS map. Add your first driver to get started.",
    action: { label: 'Go to Drivers', path: '/drivers' },
  },
  {
    icon: Package,
    color:  'text-purple-400',
    iconBg: 'bg-purple-500/10 border-purple-500/20',
    title:     'Create Your First Delivery Order',
    subtitle:  'Schedule and dispatch your first delivery.',
    description:
      "Create a delivery order by adding pickup and drop-off addresses, assigning a driver, and setting a time window. It takes less than 30 seconds.",
    action: { label: 'Go to Deliveries', path: '/deliveries' },
  },
  {
    icon: PartyPopper,
    color:  'text-emerald-400',
    iconBg: 'bg-emerald-500/10 border-emerald-500/20',
    title:     "You're All Set!",
    subtitle:  "Your company is ready to begin using Cargolio.",
    description:
      "Congratulations! Your workspace is fully configured. Your team can now receive assignments, track deliveries in real-time, and manage your entire logistics operation from one place.",
  },
];

export default function OnboardingSetup() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [step, setStep] = useState(0);
  const [completing, setCompleting] = useState(false);

  const current = STEPS[step];
  const isLast  = step === STEPS.length - 1;
  const isFirst = step === 0;

  async function markComplete() {
    setCompleting(true);
    if (profile?.tenant_id) {
      await supabase
        .from('tenants')
        .update({ onboarding_completed: true, setup_wizard_step: STEPS.length })
        .eq('id', profile.tenant_id);
    }
    navigate('/', { replace: true });
  }

  async function handleSkipWizard() {
    if (profile?.tenant_id) {
      await supabase
        .from('tenants')
        .update({ onboarding_completed: true, setup_wizard_step: -1 })
        .eq('id', profile.tenant_id);
    }
    navigate('/', { replace: true });
  }

  function progressPct() {
    return Math.round((step / (STEPS.length - 1)) * 100);
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] flex flex-col items-center justify-start p-4 py-10">
      {/* Logo */}
      <img src="/Cargolio_FINISHED_LOGO.png" alt="Cargolio" className="h-12 w-auto object-contain mb-8" />

      <div className="w-full max-w-lg">
        {/* Progress bar */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Step {step + 1} of {STEPS.length}
            </span>
            <button
              onClick={handleSkipWizard}
              className="flex items-center gap-1 text-xs text-gray-600 hover:text-gray-400 transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" /> Skip setup wizard
            </button>
          </div>
          <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all duration-500"
              style={{ width: `${progressPct()}%` }}
            />
          </div>

          {/* Step dots */}
          <div className="flex items-center justify-between mt-3">
            {STEPS.map((_s, i) => (
              <div
                key={i}
                className={cn(
                  'w-7 h-7 rounded-full border-2 flex items-center justify-center transition-all text-xs font-bold',
                  i < step
                    ? 'bg-blue-500 border-blue-500 text-white'
                    : i === step
                      ? 'bg-[#0a0d14] border-blue-500 text-blue-400'
                      : 'bg-[#0a0d14] border-gray-700 text-gray-600'
                )}
              >
                {i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}
              </div>
            ))}
          </div>
        </div>

        {/* Card */}
        <div className="bg-[#0d1117] border border-gray-700/50 rounded-2xl p-8 shadow-xl">
          {/* Icon */}
          <div className={cn('w-16 h-16 rounded-2xl border flex items-center justify-center mx-auto mb-6', current.iconBg)}>
            <current.icon className={cn('w-8 h-8', current.color)} />
          </div>

          {/* Text */}
          <div className="text-center mb-6">
            <h2 className="text-xl font-bold text-white mb-1">{current.title}</h2>
            <p className={cn('text-sm font-medium mb-3', current.color)}>{current.subtitle}</p>
            <p className="text-sm text-gray-400 leading-relaxed">{current.description}</p>
          </div>

          {/* Action button (if any) */}
          {current.action && (
            <div className="mb-6 flex justify-center">
              <button
                onClick={() => navigate(current.action!.path)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-800 border border-gray-700/60 text-sm font-semibold text-gray-300 hover:text-white hover:border-gray-600 transition-all"
              >
                {current.action.label} <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Navigation */}
          <div className="flex gap-3">
            {!isFirst && (
              <button
                onClick={() => setStep(s => s - 1)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-gray-500 hover:text-white bg-gray-800/60 hover:bg-gray-800 border border-gray-700/40 transition-all"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>
            )}
            <button
              onClick={isLast ? markComplete : () => setStep(s => s + 1)}
              disabled={completing}
              className={cn(
                'flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition-all flex items-center justify-center gap-2 shadow-lg',
                isLast ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-blue-600 hover:bg-blue-500',
                completing && 'opacity-70 cursor-not-allowed'
              )}
            >
              {completing ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Finishing…</>
              ) : isLast ? (
                <><Check className="w-4 h-4" /> Go to Dashboard</>
              ) : (
                <>Next <ChevronRight className="w-4 h-4" /></>
              )}
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-gray-700 mt-4">
          You can always revisit the setup guide later from your account settings.
        </p>
      </div>
    </div>
  );
}
