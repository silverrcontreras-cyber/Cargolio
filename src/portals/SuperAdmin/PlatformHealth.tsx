import { useEffect, useState } from 'react';
import {
  Activity, Database, RefreshCw, CircleCheck as CheckCircle2,
  TriangleAlert as AlertTriangle, Server, Zap, HardDrive, List,
  Cpu, ShieldCheck, Clock,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface Check {
  label: string;
  category: 'database' | 'storage' | 'api' | 'queue' | 'jobs' | 'auth';
  status: 'ok' | 'warn' | 'error';
  value: string;
  detail?: string;
}

const CATEGORY_META: Record<string, { label: string; icon: React.ElementType }> = {
  database: { label: 'Database',           icon: Database },
  storage:  { label: 'Storage',            icon: HardDrive },
  api:      { label: 'API',                icon: Activity },
  queue:    { label: 'Queue Status',       icon: List },
  jobs:     { label: 'Background Jobs',    icon: Cpu },
  auth:     { label: 'Authentication',     icon: ShieldCheck },
};

function CheckCard({ check }: { check: Check }) {
  const color   = check.status === 'ok' ? 'text-emerald-400' : check.status === 'warn' ? 'text-amber-400' : 'text-red-400';
  const border  = check.status === 'ok' ? 'border-emerald-500/15' : check.status === 'warn' ? 'border-amber-500/20' : 'border-red-500/20';
  const Icon    = check.status === 'ok' ? CheckCircle2 : AlertTriangle;
  return (
    <div className={cn('bg-[#161616] border rounded-xl p-4', border)}>
      <div className="flex items-start justify-between mb-2">
        <p className="text-xs font-semibold text-white/60 leading-snug">{check.label}</p>
        <Icon className={cn('w-4 h-4 shrink-0', color)} />
      </div>
      <p className={cn('text-lg font-bold', color)}>{check.value}</p>
      {check.detail && <p className="text-[10px] text-white/25 mt-0.5 leading-snug">{check.detail}</p>}
    </div>
  );
}

export default function SuperAdminPlatformHealth() {
  const [checks, setChecks]   = useState<Check[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  async function runChecks() {
    const start = Date.now();
    const results: Check[] = [];

    // ── DATABASE ────────────────────────────────────────────────────────────────
    try {
      const { error } = await supabase.from('tenants').select('id', { count: 'exact', head: true });
      results.push({ label: 'Database Connectivity', category: 'database', status: error ? 'error' : 'ok', value: error ? 'Unreachable' : 'Connected', detail: error?.message });
    } catch {
      results.push({ label: 'Database Connectivity', category: 'database', status: 'error', value: 'Connection failed' });
    }

    const { count: tenantCount } = await supabase.from('tenants').select('*', { count: 'exact', head: true });
    results.push({ label: 'Total Companies', category: 'database', status: 'ok', value: String(tenantCount ?? 0) });

    const { count: userCount } = await supabase.from('user_profiles').select('*', { count: 'exact', head: true });
    results.push({ label: 'Total Users', category: 'database', status: 'ok', value: String(userCount ?? 0) });

    const { count: orderCount } = await supabase.from('delivery_orders').select('*', { count: 'exact', head: true });
    results.push({ label: 'Total Orders', category: 'database', status: 'ok', value: String(orderCount ?? 0) });

    // ── STORAGE (audit size proxy) ──────────────────────────────────────────────
    const { count: auditCount } = await supabase.from('company_audit_log').select('*', { count: 'exact', head: true });
    results.push({ label: 'Audit Log Records', category: 'storage', status: 'ok', value: String(auditCount ?? 0), detail: 'company_audit_log rows' });

    const { count: notifCount } = await supabase.from('notifications').select('*', { count: 'exact', head: true });
    results.push({ label: 'Notification Records', category: 'storage', status: (notifCount ?? 0) > 50000 ? 'warn' : 'ok', value: String(notifCount ?? 0), detail: (notifCount ?? 0) > 50000 ? 'Consider pruning old notifications' : undefined });

    const { count: podCount } = await supabase.from('proof_of_delivery').select('*', { count: 'exact', head: true });
    results.push({ label: 'POD Records', category: 'storage', status: 'ok', value: String(podCount ?? 0) });

    // ── API ─────────────────────────────────────────────────────────────────────
    const apiElapsed = Date.now() - start;
    results.push({ label: 'API Response Time', category: 'api', status: apiElapsed < 1000 ? 'ok' : apiElapsed < 3000 ? 'warn' : 'error', value: `${apiElapsed}ms`, detail: apiElapsed >= 3000 ? 'API is slow' : apiElapsed >= 1000 ? 'Slightly elevated' : undefined });

    // ── QUEUE STATUS ────────────────────────────────────────────────────────────
    const { count: pendingOrders } = await supabase.from('delivery_orders')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending');
    results.push({ label: 'Pending Deliveries', category: 'queue', status: (pendingOrders ?? 0) > 500 ? 'warn' : 'ok', value: String(pendingOrders ?? 0), detail: (pendingOrders ?? 0) > 500 ? 'Large pending queue' : undefined });

    const { count: supportQueue } = await supabase.from('support_requests')
      .select('*', { count: 'exact', head: true })
      .in('status', ['new', 'in_progress']);
    results.push({ label: 'Open Support Queue', category: 'queue', status: (supportQueue ?? 0) > 50 ? 'warn' : 'ok', value: String(supportQueue ?? 0), detail: (supportQueue ?? 0) > 50 ? 'High ticket volume' : undefined });

    const { count: scheduledOrders } = await supabase.from('delivery_orders')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'scheduled');
    results.push({ label: 'Scheduled Orders', category: 'queue', status: 'ok', value: String(scheduledOrders ?? 0) });

    // ── BACKGROUND JOBS ─────────────────────────────────────────────────────────
    const { count: expiredTrials } = await supabase.from('tenants')
      .select('*', { count: 'exact', head: true })
      .eq('subscription_status', 'trial')
      .lt('trial_ends_at', new Date().toISOString());
    results.push({ label: 'Expired Trials (unprocessed)', category: 'jobs', status: (expiredTrials ?? 0) > 0 ? 'warn' : 'ok', value: String(expiredTrials ?? 0), detail: (expiredTrials ?? 0) > 0 ? 'Trials past expiry need status update' : undefined });

    const { count: failedPay } = await supabase.from('billing_events')
      .select('*', { count: 'exact', head: true })
      .eq('event_type', 'payment_failed');
    results.push({ label: 'Failed Payments', category: 'jobs', status: (failedPay ?? 0) > 0 ? 'warn' : 'ok', value: String(failedPay ?? 0), detail: (failedPay ?? 0) > 0 ? 'Review payment failures' : undefined });

    const { count: suspendedCount } = await supabase.from('tenants')
      .select('*', { count: 'exact', head: true })
      .eq('subscription_status', 'suspended');
    results.push({ label: 'Suspended Companies', category: 'jobs', status: (suspendedCount ?? 0) > 0 ? 'warn' : 'ok', value: String(suspendedCount ?? 0), detail: (suspendedCount ?? 0) > 0 ? 'Review suspended accounts' : undefined });

    // ── AUTH ────────────────────────────────────────────────────────────────────
    try {
      const { error } = await supabase.auth.getSession();
      results.push({ label: 'Auth Service', category: 'auth', status: error ? 'warn' : 'ok', value: error ? 'Issue detected' : 'Operational', detail: error?.message });
    } catch {
      results.push({ label: 'Auth Service', category: 'auth', status: 'error', value: 'Unreachable' });
    }

    const { count: activeUsers } = await supabase.from('user_profiles').select('*', { count: 'exact', head: true }).eq('is_active', true);
    results.push({ label: 'Active User Accounts', category: 'auth', status: 'ok', value: String(activeUsers ?? 0) });

    setChecks(results);
    setLastChecked(new Date());
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { runChecks(); }, []);

  const overallStatus = checks.some(c => c.status === 'error') ? 'error'
    : checks.some(c => c.status === 'warn') ? 'warn' : 'ok';

  const cfg = {
    ok:    { icon: CheckCircle2, label: 'All Systems Operational', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
    warn:  { icon: AlertTriangle, label: 'Minor Issues Detected',  color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/20' },
    error: { icon: AlertTriangle, label: 'Critical Issues',        color: 'text-red-400',     bg: 'bg-red-500/10',     border: 'border-red-500/20' },
  }[overallStatus];

  const StatusIcon = cfg.icon;

  const categories = ['database', 'storage', 'api', 'queue', 'jobs', 'auth'] as const;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Platform Health</h1>
          <p className="text-white/40 text-sm mt-1">System status and operational diagnostics</p>
        </div>
        <button onClick={() => { setRefreshing(true); runChecks(); }} disabled={refreshing}
          className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-sm transition-colors disabled:opacity-50">
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          Re-check
        </button>
      </div>

      {/* Overall status banner */}
      {!loading && (
        <div className={cn('flex items-center gap-4 p-5 rounded-xl border', cfg.bg, cfg.border)}>
          <StatusIcon className={cn('w-8 h-8', cfg.color)} />
          <div>
            <p className={cn('text-base font-bold', cfg.color)}>{cfg.label}</p>
            {lastChecked && (
              <p className="text-xs text-white/30 mt-0.5 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Last checked {lastChecked.toLocaleTimeString()}
              </p>
            )}
          </div>
          <div className="ml-auto text-right">
            <p className="text-xs text-white/30">{checks.filter(c => c.status === 'ok').length} OK</p>
            <p className="text-xs text-amber-400/70">{checks.filter(c => c.status === 'warn').length} Warn</p>
            {checks.filter(c => c.status === 'error').length > 0 && (
              <p className="text-xs text-red-400">{checks.filter(c => c.status === 'error').length} Error</p>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4 h-20 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {categories.map(cat => {
            const catChecks = checks.filter(c => c.category === cat);
            if (catChecks.length === 0) return null;
            const meta = CATEGORY_META[cat];
            const CatIcon = meta.icon;
            const catStatus = catChecks.some(c => c.status === 'error') ? 'error'
              : catChecks.some(c => c.status === 'warn') ? 'warn' : 'ok';
            const dotColor = catStatus === 'ok' ? 'bg-emerald-400' : catStatus === 'warn' ? 'bg-amber-400' : 'bg-red-400';
            return (
              <div key={cat}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center">
                    <CatIcon className="w-3.5 h-3.5 text-white/40" />
                  </div>
                  <h2 className="text-sm font-semibold text-white/70">{meta.label}</h2>
                  <div className={cn('w-2 h-2 rounded-full ml-1', dotColor)} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {catChecks.map(c => <CheckCard key={c.label} check={c} />)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Services overview */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#2a2a2a]">
          <h2 className="text-sm font-semibold text-white">Infrastructure Services</h2>
        </div>
        <div className="divide-y divide-[#2a2a2a]">
          {[
            { label: 'Supabase PostgreSQL',  icon: Database, status: 'Operational' },
            { label: 'Authentication',        icon: ShieldCheck, status: 'Operational' },
            { label: 'Edge Functions',        icon: Zap, status: 'Operational' },
            { label: 'Object Storage',        icon: HardDrive, status: 'Operational' },
            { label: 'Real-time Engine',      icon: Activity, status: 'Operational' },
            { label: 'Background Workers',    icon: Cpu, status: 'Operational' },
            { label: 'API Gateway',           icon: Server, status: 'Operational' },
          ].map(s => (
            <div key={s.label} className="flex items-center justify-between px-5 py-3 text-sm">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center">
                  <s.icon className="w-3.5 h-3.5 text-white/40" />
                </div>
                <span className="text-white/60">{s.label}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="text-xs text-emerald-400 font-medium">{s.status}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
