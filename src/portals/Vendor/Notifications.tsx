import { useEffect, useState, useCallback } from 'react';
import {
  Bell, Truck, Package,
  Circle as HelpCircle, CircleAlert as AlertCircle, Check, Trash2,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface Notification {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  priority: string;
  shipment_number: string | null;
  order_number: string | null;
  trigger_event: string | null;
  is_read: boolean;
  created_at: string;
}

const TYPE_ICONS: Record<string, React.ElementType> = {
  shipment: Package, driver: Truck, hub: Package, transfer: Truck,
  dispatch: Truck, exception: AlertCircle, system: HelpCircle,
};

const PRIORITY_COLORS: Record<string, string> = {
  low: 'text-white/40', normal: 'text-white/60', high: 'text-amber-400', critical: 'text-red-400',
};

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function VendorNotifications() {
  const { vendor } = useVendorProfile();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('system_notifications')
      .select('id, title, message, notification_type, priority, shipment_number, order_number, trigger_event, is_read, created_at')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(100);
    setNotifications((data ?? []) as Notification[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-notif-rt').on('postgres_changes',
      { event: '*', schema: 'public', table: 'system_notifications', filter: `vendor_id=eq.${vendor.id}` },
      () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, load]);

  async function markRead(id: string) {
    await supabase.from('system_notifications').update({ is_read: true, read_at: new Date().toISOString() }).eq('id', id);
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
  }

  async function markAllRead() {
    if (!vendor?.id) return;
    await supabase.from('system_notifications').update({ is_read: true, read_at: new Date().toISOString() })
      .eq('vendor_id', vendor.id).eq('is_read', false);
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  }

  async function deleteNotification(id: string) {
    await supabase.from('system_notifications').delete().eq('id', id);
    setNotifications(prev => prev.filter(n => n.id !== id));
  }

  const filtered = filter === 'unread' ? notifications.filter(n => !n.is_read) : notifications;
  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Notifications</h1>
          <p className="text-white/40 text-sm mt-1">{unreadCount > 0 ? `${unreadCount} unread notification${unreadCount !== 1 ? 's' : ''}` : 'All caught up'}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 bg-dark-900 border border-dark-700 rounded-lg p-1">
            <button onClick={() => setFilter('all')} className={cn('px-3 py-1.5 rounded-md text-xs font-semibold', filter === 'all' ? 'bg-brand-500/15 text-brand-400' : 'text-white/50 hover:text-white')}>All</button>
            <button onClick={() => setFilter('unread')} className={cn('px-3 py-1.5 rounded-md text-xs font-semibold', filter === 'unread' ? 'bg-brand-500/15 text-brand-400' : 'text-white/50 hover:text-white')}>Unread</button>
          </div>
          {unreadCount > 0 && (
            <button onClick={markAllRead} className="px-3 py-2 rounded-lg bg-dark-900 border border-dark-700 text-white/70 text-sm font-medium hover:text-white flex items-center gap-1.5 transition-colors">
              <Check className="w-3.5 h-3.5" /> Mark All Read
            </button>
          )}
        </div>
      </div>

      {loading ? <div className="text-white/30 text-sm text-center py-12">Loading...</div> :
       filtered.length === 0 ? (
        <div className="bg-dark-900 border border-dark-700 rounded-xl p-12 text-center">
          <Bell className="w-10 h-10 text-white/10 mx-auto mb-3" />
          <p className="text-sm text-white/40">No notifications</p>
        </div>
       ) : (
        <div className="space-y-2">
          {filtered.map(n => {
            const Icon = TYPE_ICONS[n.notification_type] ?? Bell;
            return (
              <div key={n.id} className={cn('bg-dark-900 border rounded-xl p-4 flex items-start gap-3 transition-all group',
                n.is_read ? 'border-dark-700' : 'border-brand-500/30 bg-brand-500/5')}>
                <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                  n.notification_type === 'exception' ? 'bg-red-500/10' : n.notification_type === 'system' ? 'bg-white/5' : 'bg-brand-500/10')}>
                  <Icon className={cn('w-4.5 h-4.5', n.notification_type === 'exception' ? 'text-red-400' : n.notification_type === 'system' ? 'text-white/40' : 'text-brand-400')} />
                </div>
                <div className="flex-1 min-w-0" onClick={() => !n.is_read && markRead(n.id)}>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white">{n.title}</p>
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-brand-500 shrink-0" />}
                    <span className={cn('text-[10px] font-semibold uppercase', PRIORITY_COLORS[n.priority] ?? 'text-white/40')}>{n.priority}</span>
                  </div>
                  <p className="text-sm text-white/60 mt-0.5">{n.message}</p>
                  {(n.shipment_number || n.order_number) && (
                    <div className="flex items-center gap-3 mt-2">
                      {n.shipment_number && <span className="text-[10px] font-mono text-brand-400">{n.shipment_number}</span>}
                      {n.order_number && <span className="text-[10px] font-mono text-white/30">{n.order_number}</span>}
                    </div>
                  )}
                  <p className="text-[11px] text-white/30 mt-1.5">{formatTime(n.created_at)}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  {!n.is_read && <button onClick={() => markRead(n.id)} className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-dark-800" title="Mark read"><Check className="w-3.5 h-3.5" /></button>}
                  <button onClick={() => deleteNotification(n.id)} className="p-1.5 rounded-lg text-white/30 hover:text-red-400 hover:bg-dark-800" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
