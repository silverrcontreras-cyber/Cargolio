import { useAuth } from './auth';

export type SubscriptionStatus = 'trial' | 'active' | 'expired' | 'suspended' | 'past_due' | 'cancelled' | 'lifetime';

export interface SubscriptionState {
  status: SubscriptionStatus;
  isTrialing: boolean;
  isActive: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isLifetime: boolean;
  trialEndsAt: Date | null;
  trialDaysRemaining: number | null;
  trialUrgency: 'safe' | 'warning' | 'critical' | null;
  planId: string | null;
  maxDrivers: number | null;
  maxAdmins: number | null;
  canAddDriver: (currentCount: number) => boolean;
  canAddAdmin: (currentCount: number) => boolean;
}

export function useSubscription(): SubscriptionState {
  const { profile } = useAuth();
  const tenant = profile?.tenant ?? null;

  const rawStatus = (tenant?.subscription_status ?? 'trial') as string;
  const lifetimeAccess = tenant?.trial_lifetime_access === true;

  // Lifetime access overrides everything — treated as always active
  if (lifetimeAccess) {
    const maxDrivers = tenant?.max_drivers ?? null;
    const maxAdmins  = tenant?.max_admins  ?? null;
    return {
      status: 'lifetime',
      isTrialing: false,
      isActive: true,
      isExpired: false,
      isSuspended: false,
      isLifetime: true,
      trialEndsAt: null,
      trialDaysRemaining: null,
      trialUrgency: null,
      planId: tenant?.plan_id ?? null,
      maxDrivers,
      maxAdmins,
      canAddDriver: (n) => maxDrivers === null || n < maxDrivers,
      canAddAdmin:  (n) => maxAdmins  === null || n < maxAdmins,
    };
  }

  const isTrialing  = rawStatus === 'trial';
  const isActive    = rawStatus === 'trial' || rawStatus === 'active';
  const isExpired   = rawStatus === 'expired' || rawStatus === 'cancelled';
  const isSuspended = rawStatus === 'suspended' || rawStatus === 'past_due';

  const trialEndsAt = tenant?.trial_ends_at ? new Date(tenant.trial_ends_at) : null;
  let trialDaysRemaining: number | null = null;
  let trialUrgency: SubscriptionState['trialUrgency'] = null;

  if (isTrialing && trialEndsAt) {
    const msRemaining = trialEndsAt.getTime() - Date.now();
    trialDaysRemaining = Math.max(0, Math.ceil(msRemaining / 86_400_000));
    if (trialDaysRemaining > 7)      trialUrgency = 'safe';
    else if (trialDaysRemaining > 3) trialUrgency = 'warning';
    else                             trialUrgency = 'critical';
  }

  // If status is still 'trial' but the end date has passed, treat as expired
  const effectivelyExpired = isTrialing && trialEndsAt !== null && trialEndsAt < new Date();

  const maxDrivers = tenant?.max_drivers ?? null;
  const maxAdmins  = tenant?.max_admins  ?? null;

  return {
    status:             effectivelyExpired ? 'expired' : rawStatus as SubscriptionStatus,
    isTrialing:         isTrialing && !effectivelyExpired,
    isActive:           isActive   && !effectivelyExpired,
    isExpired:          isExpired  || effectivelyExpired,
    isSuspended,
    isLifetime: false,
    trialEndsAt,
    trialDaysRemaining: effectivelyExpired ? 0 : trialDaysRemaining,
    trialUrgency:       effectivelyExpired ? 'critical' : trialUrgency,
    planId:             tenant?.plan_id ?? null,
    maxDrivers,
    maxAdmins,
    canAddDriver: (n) => maxDrivers === null || n < maxDrivers,
    canAddAdmin:  (n) => maxAdmins  === null || n < maxAdmins,
  };
}
