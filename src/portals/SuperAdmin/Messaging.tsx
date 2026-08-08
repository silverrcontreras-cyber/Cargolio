import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, RefreshCw, Users, Building2, X, CircleCheck as CheckCircle2, CircleAlert as AlertCircle, Bot } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface Tenant { id: string; name: string; email: string | null; subscription_status: string }
interface Toast { id: number; type: 'success' | 'error'; message: string }

export default function SuperAdminMessaging() {
  const [tenants, setTenants]               = useState<Tenant[]>([]);
  const [loading, setLoading]               = useState(true);
  const [sending, setSending]               = useState(false);
  const [toasts, setToasts]                 = useState<Toast[]>([]);
  const [title, setTitle]                   = useState('');
  const [message, setMessage]               = useState('');
  const [msgType, setMsgType]               = useState<'info' | 'warning' | 'success' | 'error'>('info');
  const [target, setTarget]                 = useState<'all' | 'trial' | 'active'>('all');
  const [liveChatOn, setLiveChatOn]         = useState(false);
  const [liveChatSaving, setLiveChatSaving] = useState(false);
  const counter = useRef(0);

  function addToast(type: Toast['type'], msg: string) {
    const id = ++counter.current;
    setToasts(t => [...t, { id, type, msg } as unknown as Toast]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
  }

  useEffect(() => {
    supabase.from('tenants').select('id, name, email, subscription_status').order('name').then(({ data }) => {
      setTenants((data ?? []) as Tenant[]);
      setLoading(false);
    });
    supabase.from('platform_settings').select('value').eq('key', 'live_chat_available').maybeSingle().then(({ data }) => {
      if (data) setLiveChatOn(data.value === 'true');
    });
  }, []);

  async function toggleLiveChat() {
    setLiveChatSaving(true);
    const next = !liveChatOn;
    const { error } = await supabase
      .from('platform_settings')
      .upsert({ key: 'live_chat_available', value: next ? 'true' : 'false', updated_at: new Date().toISOString() })
      .eq('key', 'live_chat_available');
    if (!error) setLiveChatOn(next);
    else addToast('error', 'Failed to save setting');
    setLiveChatSaving(false);
  }

  const recipients = tenants.filter(t =>
    target === 'all' ? !t.email?.includes('cargolio') :
    target === 'trial' ? t.subscription_status === 'trial' :
    t.subscription_status === 'active'
  );

  async function handleSend() {
    if (!title.trim() || !message.trim()) return;
    setSending(true);
    const rows = recipients.map(t => ({
      tenant_id: t.id,
      type: msgType,
      title: title.trim(),
      message: message.trim(),
      recipient_id: null,
    }));
    if (rows.length === 0) { addToast('error', 'No recipients match this filter'); setSending(false); return; }
    const { error } = await supabase.from('notifications').insert(rows);
    if (error) addToast('error', error.message);
    else {
      addToast('success', `Message sent to ${rows.length} workspace${rows.length !== 1 ? 's' : ''}`);
      setTitle('');
      setMessage('');
    }
    setSending(false);
  }

  const inp = 'w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-[#253040] transition-all';

  return (
    <div className="space-y-6">
      {/* Toast */}
      <div className="fixed bottom-5 right-5 z-50 space-y-2">
        {toasts.map((t: Toast) => (
          <div key={t.id} className={cn('flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl border text-sm font-medium min-w-[260px]',
            t.type === 'success' ? 'bg-emerald-950 border-emerald-700/50 text-emerald-300' : 'bg-red-950 border-red-700/50 text-red-300')}>
            {t.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span className="flex-1">{t.message}</span>
            <button onClick={() => setToasts(ts => ts.filter(x => x.id !== t.id))}><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
      </div>

      <div>
        <h1 className="text-2xl font-bold text-white">Messaging Center</h1>
        <p className="text-white/40 text-sm mt-1">Send announcements and notifications to all company workspaces</p>
      </div>

      {/* Live Chat Availability */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 flex items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center border transition-all',
            liveChatOn ? 'bg-emerald-500/15 border-emerald-500/25' : 'bg-white/5 border-white/10'
          )}>
            <Bot className={cn('w-5 h-5 transition-colors', liveChatOn ? 'text-emerald-400' : 'text-white/30')} />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">AI Assistant Live Chat</p>
            <p className="text-xs text-white/40 mt-0.5">
              {liveChatOn
                ? 'Live team members are shown as available in the AI Assistant.'
                : 'Companies will see team as unavailable — support tickets are created instead.'}
            </p>
          </div>
        </div>
        <button
          onClick={toggleLiveChat}
          disabled={liveChatSaving}
          className={cn(
            'relative w-12 h-6 rounded-full transition-all shrink-0 border',
            liveChatOn ? 'bg-emerald-500 border-emerald-400/50' : 'bg-white/10 border-white/15'
          )}
        >
          <span className={cn(
            'absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all duration-200',
            liveChatOn ? 'left-6' : 'left-0.5'
          )} />
        </button>
      </div>

      {/* Compose */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Compose Announcement</h2>

        <div className="grid grid-cols-2 gap-4">
          {/* Target */}
          <div>
            <label className="text-xs text-white/40 block mb-1.5">Send To</label>
            <select value={target} onChange={e => setTarget(e.target.value as typeof target)}
              className={cn(inp, 'cursor-pointer')}>
              <option value="all">All Workspaces</option>
              <option value="trial">Trial Companies Only</option>
              <option value="active">Active Subscribers Only</option>
            </select>
          </div>
          {/* Type */}
          <div>
            <label className="text-xs text-white/40 block mb-1.5">Message Type</label>
            <select value={msgType} onChange={e => setMsgType(e.target.value as typeof msgType)}
              className={cn(inp, 'cursor-pointer')}>
              <option value="info">Info</option>
              <option value="success">Success</option>
              <option value="warning">Warning</option>
              <option value="error">Alert</option>
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs text-white/40 block mb-1.5">Title *</label>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Announcement title…" className={inp} />
        </div>

        <div>
          <label className="text-xs text-white/40 block mb-1.5">Message *</label>
          <textarea value={message} onChange={e => setMessage(e.target.value)} rows={4}
            placeholder="Write your message here…" className={cn(inp, 'resize-none')} />
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2 text-xs text-white/30">
            {loading ? (
              <><span className="w-3.5 h-3.5 border border-white/20 border-t-white/50 rounded-full animate-spin" /> Loading recipients…</>
            ) : (
              <><Users className="w-3.5 h-3.5" /> {recipients.length} workspace{recipients.length !== 1 ? 's' : ''} will receive this</>
            )}
          </div>
          <button onClick={handleSend} disabled={sending || !title.trim() || !message.trim()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors disabled:opacity-50">
            {sending ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Send className="w-4 h-4" />}
            Send Announcement
          </button>
        </div>
      </div>

      {/* Recipients preview */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2a2a2a]">
          <h2 className="text-sm font-semibold text-white">Recipients Preview</h2>
          <span className="text-xs text-white/30">{recipients.length} workspaces</span>
        </div>
        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-white/20 text-sm">
            <RefreshCw className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : recipients.length === 0 ? (
          <div className="py-8 text-center text-white/20 text-sm">
            <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
            No workspaces match this filter.
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto divide-y divide-[#2a2a2a]">
            {recipients.map(t => (
              <div key={t.id} className="flex items-center gap-3 px-5 py-2.5">
                <div className="w-7 h-7 rounded-lg bg-white/8 flex items-center justify-center shrink-0">
                  <Building2 className="w-3.5 h-3.5 text-white/40" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{t.name}</p>
                  <p className="text-[10px] text-white/25">{t.email ?? 'No email'}</p>
                </div>
                <span className="text-[10px] text-white/30 capitalize">{t.subscription_status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
