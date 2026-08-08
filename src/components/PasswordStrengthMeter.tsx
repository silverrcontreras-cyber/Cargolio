import {
  validatePassword,
  strengthColor,
  strengthTextColor,
  strengthBars,
  type PasswordStrength,
} from '../lib/passwordPolicy';
import { cn } from '../lib/utils';

interface PasswordStrengthMeterProps {
  password: string;
  context?: { email?: string; firstName?: string; lastName?: string };
  showDetails?: boolean;
}

export default function PasswordStrengthMeter({
  password,
  context,
  showDetails = true,
}: PasswordStrengthMeterProps) {
  if (!password) return null;

  const result = validatePassword(password, context);
  const bars = strengthBars(result.strength);
  const allBars = [1, 2, 3, 4, 5];

  return (
    <div className="mt-2 space-y-2">
      {/* Strength bar */}
      <div className="flex items-center gap-1.5">
        <div className="flex gap-1 flex-1">
          {allBars.map((n) => (
            <div
              key={n}
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors duration-300',
                n <= bars ? strengthColor(result.strength) : 'bg-gray-700'
              )}
            />
          ))}
        </div>
        <span className={cn('text-xs font-medium whitespace-nowrap', strengthTextColor(result.strength))}>
          {result.strength}
        </span>
      </div>

      {/* Validation details */}
      {showDetails && (
        <ul className="space-y-1">
          {result.errors.map((err, i) => (
            <li key={i} className="flex items-start gap-1.5 text-xs text-red-400">
              <span className="text-red-500 mt-0.5">✕</span>
              <span>{err}</span>
            </li>
          ))}
          {result.valid && (
            <li className="flex items-center gap-1.5 text-xs text-emerald-400">
              <span className="mt-0.5">✓</span>
              <span>Password meets all requirements</span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export type { PasswordStrength };
