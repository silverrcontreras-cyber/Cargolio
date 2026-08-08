import { cn } from '../lib/utils';
import type { NetworkStatus } from '../lib/offlineSync';

interface Props {
  status: NetworkStatus;
  pendingCount?: number;
}

const CONFIGS: Record<NetworkStatus, { dot: string; label: (n: number) => string; pill: string }> = {
  online: {
    dot: 'bg-emerald-500',
    label: () => 'Online',
    pill: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  },
  offline: {
    dot: 'bg-amber-400 animate-pulse',
    label: (n) => n > 0 ? `Offline – ${n} change${n !== 1 ? 's' : ''} queued` : 'Offline – Saving locally',
    pill: 'bg-amber-400/10 border-amber-400/20 text-amber-300',
  },
  syncing: {
    dot: 'bg-blue-400 animate-ping',
    label: (n) => n > 0 ? `Syncing ${n} change${n !== 1 ? 's' : ''}…` : 'Syncing…',
    pill: 'bg-blue-400/10 border-blue-400/20 text-blue-300',
  },
  synced: {
    dot: 'bg-emerald-400',
    label: () => 'Synced',
    pill: 'bg-emerald-400/10 border-emerald-400/20 text-emerald-300',
  },
};

export default function OfflineStatusBar({ status, pendingCount = 0 }: Props) {
  // Only show the pill when not online, OR when synced (briefly)
  if (status === 'online') return null;

  const cfg = CONFIGS[status];

  return (
    <div className={cn(
      'flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-all duration-300',
      cfg.pill,
    )}>
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', cfg.dot)} />
      {cfg.label(pendingCount)}
    </div>
  );
}
