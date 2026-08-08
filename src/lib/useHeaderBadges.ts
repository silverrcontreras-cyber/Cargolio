import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

/**
 * Real-time unread counts for the header badges.
 *
 * - notifications: unread system_notifications rows for the current tenant
 * - chats: sum of unread_count across non-archived chat_sessions for the tenant
 *
 * Both counts are driven entirely by the authenticated tenant's real database
 * records (protected by RLS). A brand-new tenant with no rows returns 0 for
 * each, which means no badge is rendered.
 */
export function useHeaderBadges() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);

  useEffect(() => {
    if (!tenantId) {
      setUnreadNotifications(0);
      setUnreadChats(0);
      return;
    }

    let notifChannel: ReturnType<typeof supabase.channel> | null = null;
    let chatChannel: ReturnType<typeof supabase.channel> | null = null;

    async function refreshNotifications() {
      const { count } = await supabase
        .from('system_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('is_read', false);
      setUnreadNotifications(count ?? 0);
    }

    async function refreshChats() {
      const { data } = await supabase
        .from('chat_sessions')
        .select('unread_count')
        .eq('tenant_id', tenantId)
        .eq('is_archived', false);
      const total = (data ?? []).reduce((n, r) => n + (r.unread_count ?? 0), 0);
      setUnreadChats(total);
    }

    refreshNotifications();
    refreshChats();

    notifChannel = supabase
      .channel('header_notifications')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_notifications', filter: `tenant_id=eq.${tenantId}` },
        () => { refreshNotifications(); },
      )
      .subscribe();

    chatChannel = supabase
      .channel('header_chat_sessions')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_sessions', filter: `tenant_id=eq.${tenantId}` },
        () => { refreshChats(); },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        () => { refreshChats(); },
      )
      .subscribe();

    return () => {
      if (notifChannel) supabase.removeChannel(notifChannel);
      if (chatChannel) supabase.removeChannel(chatChannel);
    };
  }, [tenantId]);

  return { unreadNotifications, unreadChats };
}
