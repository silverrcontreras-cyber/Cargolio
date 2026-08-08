import { Clock, TriangleAlert as AlertTriangle } from 'lucide-react';
import { cn } from '../lib/utils';
import { useSubscription } from '../lib/subscription';
import { useNavigate } from 'react-router-dom';

export default function TrialBanner() {
  const { isTrialing, trialDaysRemaining, trialUrgency } = useSubscription();
  const navigate = useNavigate();

  if (!isTrialing || trialDaysRemaining === null) return null;

  const configs = {
    safe:     { bg: 'bg-blue-950/60',   border: 'border-blue-500/30',   text: 'text-blue-300',   icon: 'text-blue-400',   btn: 'bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border-blue-500/30' },
    warning:  { bg: 'bg-amber-950/60',  border: 'border-amber-500/30',  text: 'text-amber-200',  icon: 'text-amber-400',  btn: 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/30' },
    critical: { bg: 'bg-red-950/60',    border: 'border-red-500/30',    text: 'text-red-200',    icon: 'text-red-400',    btn: 'bg-red-500/20 hover:bg-red-500/30 text-red-300 border-red-500/30' },
  };
  const c = configs[trialUrgency ?? 'safe'];

  const label =
    trialDaysRemaining === 0 ? 'Your trial expires today!' :
    trialDaysRemaining === 1 ? '1 day left in your free trial' :
    `${trialDaysRemaining} days left in your free trial`;

  return (
    <div className={cn('flex items-center gap-3 px-4 py-2.5 border-b text-sm', c.bg, c.border)}>
      {trialUrgency === 'critical'
        ? <AlertTriangle className={cn('w-4 h-4 shrink-0', c.icon)} />
        : <Clock className={cn('w-4 h-4 shrink-0', c.icon)} />}
      <span className={cn('flex-1 font-medium', c.text)}>{label}</span>
      <button
        onClick={() => navigate('/plans')}
        className={cn('px-3 py-1 rounded-lg text-xs font-bold border transition-colors', c.btn)}
      >
        Choose a Plan
      </button>
    </div>
  );
}
