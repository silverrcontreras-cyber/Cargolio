import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, Trash2, CircleAlert as AlertCircle, Info, CircleCheck as CheckCircle2, TriangleAlert as AlertTriangle, ExternalLink, Search, ListFilter as Filter } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ──────────────────────────────────────────────────────────────────

interface SystemNotification {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  priority: 'low' | 'normal' | 'high' | 'critical';
  shipment_id: string | null;
  shipment_number: string;
  order_number: string;
  trigger_event: string;
  rule_name: string;
  recipient_type: string;
  is_read: boolean;
  read_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────

const PRIORITY_STYLES: Record<string, string> = {
  low:      'bg-dark-700/60 text-dark-400 border-dark-600/40',
  normal:   'bg-sky-500/10 text-sky-400 border-sky-500/20',
  high:     'bg-amber-500/10 text-amber-400 border-amber-500/20',
  critical: 'bg-red-500/10 text-red-400 border-red-500/20',
};

const TYPE_ICON: Record<string, React.ReactNode> = {
  shipment:  <CheckCircle2 className="w-4 h-4 text-emerald-400" />,
  driver:    <CheckCircle2 className="w-4 h-4 text-sky-400" />,
  hub:       <Info className="w-4 h-4 text-brand-400" />,
  transfer:  <Info className="w-4 h-4 text-brand-400" />,
  dispatch:  <AlertCircle className="w-4 h-4 text-amber-400" />,
  exception: <AlertTriangle className="w-4 h-4 text-red-400" />,
  system:    <Bell className="w-4 h-4 text-dark-400" />,
};

const TYPE_BG: Record<string, string> = {
  shipment:  'bg-emerald-500/8',
  driver:    'bg-sky-500/8',
  hub:       'bg-brand-500/8',
  transfer:  'bg-brand-500/8',
  dispatch:  'bg-amber-500/8',
  exception: 'bg-red-500/8',
  system:    'bg-dark-800/40',
};

function formatDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function mapRow(r: Record<string, unknown>): SystemNotification {
  return {
    id:                r.id as string,
    title:             (r.title as string) || '',
    message:           (r.message as string) || '',
    notification_type: (r.notification_type as string) || 'system',
    priority:          (r.priority as SystemNotification['priority']) || 'normal',
    shipment_id:       (r.shipment_id as string) || null,
    shipment_number:   (r.shipment_number as string) || '',
    order_number:      (r.order_number as string) || '',
    trigger_event:     (r.trigger_event as string) || '',
    rule_name:         (r.rule_name as string) || '',
    recipient_type:    (r.recipient_type as string) || 'dispatcher',
    is_read:           r.is_read === true,
    read_at:           (r.read_at as string) || null,
    metadata:          (r.metadata as Record<string, unknown>) ?? {},
    created_at:        (r.created_at as string) || '',
  };
}

// ── Main Component ─────────────────────────────────────────────────────────

export default function Notifications() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const tenantId = profile?.tenant_id;

  useEffect(() => {
    if (!tenantId) return;
    supabase
      .from('system_notifications')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        setNotifications((data ?? []).map((r) => mapRow(r as Record<string, unknown>)));
        setLoading(false);
      });
  }, [tenantId]);

  const markAsRead = useCallback(async (id: string) => {
    await supabase
      .from('system_notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', id);
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true } : n));
  }, []);

  const markAllAsRead = useCallback(async () => {
    if (!tenantId) return;
    await supabase
      .from('system_notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('is_read', false);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }, [tenantId]);

  const deleteNotification = useCallback(async (id: string) => {
    await supabase.from('system_notifications').delete().eq('id', id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const filtered = notifications.filter((n) => {
    const q = search.toLowerCase();
    if (filter === 'unread' && n.is_read) return false;
    if (filter === 'read' && !n.is_read) return false;
    if (typeFilter !== 'all' && n.notification_type !== typeFilter) return false;
    if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
    if (q && !n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q) && !n.shipment_number.toLowerCase().includes(q)) return false;
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const criticalCount = notifications.filter((n) => n.priority === 'critical' && !n.is_read).length;

  const notifTypes = ['all', ...Array.from(new Set(notifications.map((n) => n.notification_type)))];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Notifications</h1>
          <p className="text-dark-400 text-sm mt-0.5">
            {unreadCount > 0 && <span className="text-amber-400 font-semibold">{unreadCount} unread</span>}
            {unreadCount > 0 && criticalCount > 0 && <span className="text-dark-600"> · </span>}
            {criticalCount > 0 && <span className="text-red-400 font-semibold">{criticalCount} critical</span>}
            {unreadCount === 0 && 'All caught up'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={cn('flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors',
              showFilters ? 'bg-brand-500/10 border-brand-500/30 text-brand-400' : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:text-white')}
          >
            <Filter className="w-3.5 h-3.5" /> Filters
          </button>
          {unreadCount > 0 && (
            <button
              onClick={markAllAsRead}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors"
            >
              <Check className="w-3.5 h-3.5" /> Mark All Read
            </button>
          )}
        </div>
      </div>

      {/* Filters bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input type="text" placeholder="Search notifications..."
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/50 transition-all" />
        </div>
        <div className="flex items-center gap-1 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {(['all', 'unread', 'read'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={cn('px-4 py-2.5 text-xs font-semibold border-r border-[#1e2836] last:border-r-0 whitespace-nowrap transition-colors',
                filter === f ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]'
              )}>
              {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
              {f === 'unread' && unreadCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px]">{unreadCount}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Extended filter row */}
      {showFilters && (
        <div className="flex items-center gap-3 flex-wrap p-3 bg-[#080c12] border border-[#1e2836] rounded-xl">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-dark-500">Type:</span>
            <div className="flex gap-1">
              {notifTypes.map((t) => (
                <button key={t} onClick={() => setTypeFilter(t)}
                  className={cn('px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border capitalize',
                    typeFilter === t ? 'bg-brand-500 text-white border-brand-500' : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:text-white'
                  )}>{t}</button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-dark-500">Priority:</span>
            <div className="flex gap-1">
              {['all', 'low', 'normal', 'high', 'critical'].map((p) => (
                <button key={p} onClick={() => setPriorityFilter(p)}
                  className={cn('px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border capitalize',
                    priorityFilter === p ? 'bg-brand-500 text-white border-brand-500' : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:text-white'
                  )}>{p}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Notifications list */}
      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-20 bg-[#0d1117] border border-[#1e2836] rounded-xl animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Bell className="w-12 h-12 text-white/10 mb-4" />
          <p className="text-white/40 font-semibold">
            {notifications.length === 0
              ? 'No notifications yet. Notifications appear here when automation rules fire.'
              : 'No notifications match your filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((n) => (
            <div
              key={n.id}
              className={cn(
                'relative border rounded-xl overflow-hidden transition-all',
                !n.is_read ? 'border-[#253040] bg-[#0d1117]' : 'border-[#1e2836] bg-[#0a0e14]',
              )}
            >
              {/* Unread indicator */}
              {!n.is_read && (
                <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-brand-500 rounded-l-xl" />
              )}

              <div className={cn('flex items-start gap-3 px-4 py-3', TYPE_BG[n.notification_type] ?? TYPE_BG.system)}>
                {/* Icon */}
                <div className="mt-0.5 shrink-0">
                  {TYPE_ICON[n.notification_type] ?? TYPE_ICON.system}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={cn('text-sm font-semibold', n.is_read ? 'text-dark-300' : 'text-white')}>
                        {n.title}
                      </p>
                      <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-semibold border capitalize', PRIORITY_STYLES[n.priority])}>
                        {n.priority}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1e2836] text-dark-400 capitalize">{n.notification_type}</span>
                    </div>
                    <span className="text-[11px] text-dark-500 shrink-0">{formatDate(n.created_at)}</span>
                  </div>

                  <p className="text-xs text-dark-400 mt-0.5 line-clamp-2">{n.message}</p>

                  {/* Meta row */}
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                    {(n.shipment_number || n.order_number) && (
                      <button
                        onClick={() => n.shipment_id && navigate(`/deliveries/${n.shipment_id}`)}
                        className={cn('text-[11px] flex items-center gap-1 transition-colors',
                          n.shipment_id ? 'text-brand-400 hover:text-brand-300 cursor-pointer' : 'text-dark-500 cursor-default'
                        )}
                      >
                        <ExternalLink className="w-3 h-3" />
                        {n.shipment_number || n.order_number}
                      </button>
                    )}
                    {n.rule_name && (
                      <span className="text-[11px] text-dark-600">Rule: {n.rule_name}</span>
                    )}
                    {(n.metadata.hub_name as string) && (
                      <span className="text-[11px] text-dark-600">Hub: {n.metadata.hub_name as string}</span>
                    )}
                    {(n.metadata.driver_name as string) && (
                      <span className="text-[11px] text-dark-600">Driver: {n.metadata.driver_name as string}</span>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1 shrink-0 mt-0.5">
                  {!n.is_read && (
                    <button onClick={() => markAsRead(n.id)}
                      className="p-1.5 rounded-lg hover:bg-emerald-500/10 text-dark-500 hover:text-emerald-400 transition-colors"
                      title="Mark as read">
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button onClick={() => deleteNotification(n.id)}
                    className="p-1.5 rounded-lg hover:bg-red-500/10 text-dark-500 hover:text-red-400 transition-colors"
                    title="Delete">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
