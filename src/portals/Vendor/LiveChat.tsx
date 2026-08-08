import { useEffect, useState, useCallback, useRef } from 'react';
import {
  MessageSquare, Send, Paperclip, Headphones, Building2, Check, CheckCheck,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { useVendorProfile } from './Layout';

interface ChatSession {
  id: string;
  contact_type: string;
  contact_name: string | null;
  contact_email: string | null;
  subject: string | null;
  status: string;
  unread_count: number;
  last_message_at: string | null;
  last_message_preview: string | null;
  tenant_id: string;
}

interface ChatMessage {
  id: string;
  session_id: string;
  sender_type: string;
  sender_name: string | null;
  content: string;
  created_at: string;
  is_read: boolean;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function VendorLiveChat() {
  const { vendor } = useVendorProfile();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadSessions = useCallback(async () => {
    if (!vendor?.id) return;
    const { data } = await supabase.from('chat_sessions')
      .select('id, contact_type, contact_name, contact_email, subject, status, unread_count, last_message_at, last_message_preview, tenant_id')
      .eq('vendor_id', vendor.id).eq('is_archived', false).order('last_message_at', { ascending: false, nullsFirst: false });
    setSessions((data ?? []) as ChatSession[]);
    setLoading(false);
  }, [vendor?.id]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  const loadMessages = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('chat_messages')
      .select('id, session_id, sender_type, sender_name, content, created_at, is_read')
      .eq('session_id', sessionId).order('created_at', { ascending: true }).limit(200);
    setMessages((data ?? []) as ChatMessage[]);
    supabase.from('chat_messages').update({ is_read: true }).eq('session_id', sessionId).eq('sender_type', 'agent').then(() => loadSessions());
  }, [loadSessions]);

  useEffect(() => {
    if (activeSession) loadMessages(activeSession.id);
  }, [activeSession?.id, loadMessages]);

  // Realtime
  useEffect(() => {
    if (!vendor?.id) return;
    const ch = supabase.channel('vendor-chat-rt').on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages' },
      (payload) => {
        const msg = payload.new as ChatMessage;
        if (activeSession && msg.session_id === activeSession.id) {
          setMessages(prev => [...prev, msg]);
          if (msg.sender_type === 'agent') {
            supabase.from('chat_messages').update({ is_read: true }).eq('id', msg.id);
          }
        }
        loadSessions();
      }).on('postgres_changes',
      { event: '*', schema: 'public', table: 'chat_sessions', filter: `vendor_id=eq.${vendor.id}` },
      () => loadSessions()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [vendor?.id, activeSession?.id, loadSessions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function sendMessage() {
    if (!input.trim() || !activeSession || !vendor) return;
    setSending(true);
    const content = input.trim();
    setInput('');
    const { data } = await supabase.from('chat_messages').insert({
      session_id: activeSession.id,
      sender_type: 'user',
      sender_name: vendor.name,
      content,
      is_read: false,
    }).select('id, session_id, sender_type, sender_name, content, created_at, is_read').single();
    if (data) {
      setMessages(prev => [...prev, data as ChatMessage]);
      await supabase.from('chat_sessions').update({
        last_message_at: new Date().toISOString(),
        last_message_preview: content.slice(0, 100),
      }).eq('id', activeSession.id);
      loadSessions();
    }
    setSending(false);
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  }

  function getSessionIcon(type: string) {
    if (type === 'super_admin') return Headphones;
    return Building2;
  }

  function getSessionLabel(s: ChatSession) {
    if (s.contact_type === 'super_admin') return 'Cargolio Support';
    return s.subject ?? s.contact_name ?? 'Dispatch Company';
  }

  return (
    <div className="flex h-[calc(100vh-120px)] max-w-6xl">
      {/* Sessions list */}
      <div className="w-64 shrink-0 bg-dark-900 border border-dark-700 rounded-l-xl flex flex-col">
        <div className="px-4 py-3.5 border-b border-dark-700">
          <h1 className="text-sm font-semibold text-white">Live Chat</h1>
          <p className="text-[11px] text-white/40 mt-0.5">Your conversations</p>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin p-2 space-y-1">
          {loading ? <p className="text-xs text-white/30 text-center py-4">Loading...</p> :
           sessions.length === 0 ? (
            <div className="text-center py-8">
              <MessageSquare className="w-8 h-8 text-white/10 mx-auto mb-2" />
              <p className="text-xs text-white/30">No conversations yet</p>
            </div>
           ) : sessions.map(s => {
            const Icon = getSessionIcon(s.contact_type);
            return (
              <button key={s.id} onClick={() => setActiveSession(s)}
                className={cn('w-full text-left p-3 rounded-lg transition-all',
                  activeSession?.id === s.id ? 'bg-brand-500/10 border border-brand-500/30' : 'hover:bg-white/4 border border-transparent')}>
                <div className="flex items-center gap-2 mb-1">
                  <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                    s.contact_type === 'super_admin' ? 'bg-emerald-500/10' : 'bg-brand-500/10')}>
                    <Icon className={cn('w-3.5 h-3.5', s.contact_type === 'super_admin' ? 'text-emerald-400' : 'text-brand-400')} />
                  </div>
                  <span className="text-sm font-semibold text-white truncate flex-1">{getSessionLabel(s)}</span>
                </div>
                {s.last_message_preview && <p className="text-xs text-white/40 truncate">{s.last_message_preview}</p>}
                {s.unread_count > 0 && <span className="text-[10px] font-bold bg-brand-500 text-white rounded-full px-1.5 py-0.5 mt-1 inline-block">{s.unread_count} new</span>}
              </button>
            );
           })}
        </div>
      </div>

      {/* Chat panel */}
      <div className="flex-1 bg-dark-900 border border-l-0 border-dark-700 rounded-r-xl flex flex-col">
        {activeSession ? (
          <>
            <div className="px-5 py-3.5 border-b border-dark-700 flex items-center gap-3">
              <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center',
                activeSession.contact_type === 'super_admin' ? 'bg-emerald-500/10' : 'bg-brand-500/10')}>
                {(() => { const Icon = getSessionIcon(activeSession.contact_type); return <Icon className={cn('w-4.5 h-4.5', activeSession.contact_type === 'super_admin' ? 'text-emerald-400' : 'text-brand-400')} />; })()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white">{getSessionLabel(activeSession)}</p>
                <p className="text-xs text-emerald-400/70 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Active
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-3">
              {messages.length === 0 ? (
                <div className="text-center py-12">
                  <MessageSquare className="w-10 h-10 text-white/10 mx-auto mb-3" />
                  <p className="text-sm text-white/40">Start the conversation</p>
                  <p className="text-xs text-white/30 mt-1">Send a message below</p>
                </div>
              ) : messages.map((m, i) => {
                const showDate = i === 0 || formatDate(m.created_at) !== formatDate(messages[i - 1].created_at);
                const isMe = m.sender_type === 'user';
                return (
                  <div key={m.id}>
                    {showDate && <div className="text-center text-[10px] text-white/30 my-3">{formatDate(m.created_at)}</div>}
                    <div className={cn('flex', isMe ? 'justify-end' : 'justify-start')}>
                      <div className={cn('max-w-[75%] rounded-xl px-3.5 py-2',
                        isMe ? 'bg-brand-500 text-white' : m.sender_type === 'ai' ? 'bg-violet-500/15 text-white border border-violet-500/20' : 'bg-dark-800 text-white')}>
                        {!isMe && m.sender_name && <p className="text-[10px] font-semibold text-white/50 mb-0.5">{m.sender_name}</p>}
                        <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                        <div className={cn('flex items-center gap-1 mt-1', isMe ? 'justify-end' : '')}>
                          <span className="text-[10px] text-white/40">{formatTime(m.created_at)}</span>
                          {isMe && (m.is_read ? <CheckCheck className="w-3 h-3 text-white/50" /> : <Check className="w-3 h-3 text-white/40" />)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="px-4 py-3 border-t border-dark-700 flex items-center gap-2">
              <button className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-dark-800 transition-colors" title="Attach file">
                <Paperclip className="w-4 h-4" />
              </button>
              <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKey}
                placeholder="Type a message..." disabled={sending}
                className="flex-1 bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40 disabled:opacity-50" />
              <button onClick={sendMessage} disabled={!input.trim() || sending}
                className="p-2 rounded-lg bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50 transition-colors">
                <Send className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <MessageSquare className="w-12 h-12 text-white/10 mx-auto mb-4" />
              <p className="text-sm text-white/40">Select a conversation to start chatting</p>
              <p className="text-xs text-white/30 mt-1">You can chat with your dispatch company and Cargolio Support</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
