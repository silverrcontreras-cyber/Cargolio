import { useState, useEffect, useRef, useCallback } from 'react';
import { MessageSquare, Search, Send, Store, Truck, User, Users, Globe, CheckCheck, MoveVertical as MoreVertical, Archive, Trash2, X, Phone, Mail, RefreshCw, Plus, ChevronLeft, Headphones, Tag, CircleAlert as AlertCircle, Clock, Building2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ──────────────────────────────────────────────────────────────────────

type ContactType = 'vendor' | 'driver' | 'customer' | 'visitor' | 'team_member';

type ChatCategory = 'business' | 'support';

interface ChatSession {
  id: string;
  contact_type: ContactType | 'super_admin';
  contact_name: string;
  contact_email: string | null;
  contact_ref_id: string | null;
  status: 'active' | 'waiting' | 'resolved' | 'transferred';
  subject: string;
  unread_count: number;
  is_archived: boolean;
  last_message_at: string | null;
  last_message_preview: string | null;
  support_request_id: string | null;
  created_at: string;
  updated_at: string;
  tenant_id: string | null;
}

interface ChatMessage {
  id: string;
  session_id: string;
  sender_type: 'user' | 'ai' | 'agent';
  sender_name: string;
  content: string;
  created_at: string;
}

interface Contact {
  ref_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  type: ContactType;
  status?: string;
}

interface SupportTicket {
  id: string;
  status: string;
  priority: string;
  subject: string;
  full_name: string;
  company_name: string | null;
  tenant_id: string | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const TYPE_META: Record<string, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  vendor:      { icon: Store,       color: 'text-purple-400',  bg: 'bg-purple-500/15',  label: 'Vendor' },
  driver:      { icon: Truck,       color: 'text-sky-400',     bg: 'bg-sky-500/15',     label: 'Driver' },
  customer:    { icon: User,        color: 'text-emerald-400', bg: 'bg-emerald-500/15', label: 'Recipient' },
  visitor:     { icon: Globe,       color: 'text-amber-400',   bg: 'bg-amber-500/15',   label: 'Visitor' },
  super_admin: { icon: Headphones,  color: 'text-blue-400',    bg: 'bg-blue-500/15',    label: 'Support' },
  team_member: { icon: Users,       color: 'text-blue-400',    bg: 'bg-blue-500/15',    label: 'Team' },
};

const SUPPORT_PRIORITY_COLOR: Record<string, string> = {
  urgent: 'text-red-400',
  high:   'text-orange-400',
  normal: 'text-white/40',
  low:    'text-white/30',
};

const SUPPORT_STATUS_COLOR: Record<string, string> = {
  new:                  'bg-blue-500/15 text-blue-300 border-blue-500/25',
  in_progress:         'bg-amber-500/15 text-amber-300 border-amber-500/25',
  waiting_on_customer: 'bg-purple-500/15 text-purple-300 border-purple-500/25',
  resolved:            'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  closed:              'bg-white/8 text-white/30 border-white/10',
};

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ── Session list item ──────────────────────────────────────────────────────────

function SessionItem({
  session, active, onClick, onMenu,
}: {
  session: ChatSession;
  active: boolean;
  onClick: () => void;
  onMenu: (e: React.MouseEvent) => void;
}) {
  const meta = TYPE_META[session.contact_type] ?? TYPE_META.visitor;
  const initial = session.contact_name.charAt(0).toUpperCase();

  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full text-left flex items-center gap-3 px-4 py-3 border-b border-[#1a2030] transition-all group relative',
        active ? 'bg-[#1a2535]' : 'hover:bg-[#111720]'
      )}
    >
      <div className={cn('w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-sm font-bold relative', meta.bg)}>
        <span className={meta.color}>{initial}</span>
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#0d1117] border-2 border-[#0d1117]">
          <span className={cn('block w-full h-full rounded-full', session.status === 'active' ? 'bg-emerald-400' : 'bg-white/20')} />
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <p className={cn('text-sm font-semibold truncate', active ? 'text-white' : 'text-white/90')}>{session.contact_name}</p>
          <span className="text-[10px] text-white/30 shrink-0">{timeAgo(session.last_message_at ?? session.updated_at)}</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <p className="text-xs text-white/40 truncate flex-1">{session.last_message_preview ?? session.subject}</p>
          {session.unread_count > 0 && (
            <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
              {session.unread_count > 9 ? '9+' : session.unread_count}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 mt-0.5">
          <span className="text-[10px] text-white/25">{meta.label}</span>
        </div>
      </div>
      <button
        onClick={(e) => { e.stopPropagation(); onMenu(e); }}
        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/8 transition-all shrink-0 absolute right-2 top-2"
      >
        <MoreVertical className="w-3.5 h-3.5" />
      </button>
    </button>
  );
}

// ── Message bubble ─────────────────────────────────────────────────────────────

function MessageBubble({ msg, showName }: { msg: ChatMessage; showName: boolean }) {
  const isOutbound = msg.sender_type === 'agent';
  const isAI = msg.sender_type === 'ai';

  return (
    <div className={cn('flex gap-2 mb-1', isOutbound ? 'flex-row-reverse' : 'flex-row')}>
      {showName && !isOutbound && (
        <div className="w-6 h-6 rounded-full bg-white/8 flex items-center justify-center text-[10px] font-bold text-white/50 shrink-0 mt-0.5 self-end">
          {msg.sender_name.charAt(0)}
        </div>
      )}
      {!showName && !isOutbound && <div className="w-6 shrink-0" />}
      <div className={cn('max-w-[68%] space-y-0.5', isOutbound ? 'items-end' : 'items-start', 'flex flex-col')}>
        {showName && !isOutbound && (
          <p className="text-[10px] text-white/30 px-1">{msg.sender_name}</p>
        )}
        <div className={cn(
          'px-3.5 py-2 text-sm leading-relaxed break-words',
          isAI
            ? 'bg-[#1e1535] text-purple-200 border border-purple-500/20 rounded-2xl rounded-br-md'
            : isOutbound
              ? 'bg-[#005c4b] text-white rounded-2xl rounded-br-md'
              : 'bg-[#1e2836] text-white/90 rounded-2xl rounded-bl-md'
        )}>
          {msg.content}
        </div>
        <div className={cn('flex items-center gap-1 px-1', isOutbound ? 'flex-row-reverse' : 'flex-row')}>
          <span className="text-[10px] text-white/20">{fmtTime(msg.created_at)}</span>
          {isOutbound && <CheckCheck className="w-3 h-3 text-emerald-400/60" />}
        </div>
      </div>
    </div>
  );
}

function DateDivider({ date }: { date: string }) {
  return (
    <div className="flex items-center justify-center my-4">
      <div className="px-3 py-1 rounded-full bg-[#1a2535] border border-[#253040]">
        <span className="text-[10px] text-white/40 font-medium">{fmtDate(date)}</span>
      </div>
    </div>
  );
}

// ── New conversation modal ─────────────────────────────────────────────────────

function NewChatModal({
  contacts, onClose, onCreate,
}: {
  contacts: Contact[];
  onClose: () => void;
  onCreate: (contact: Contact) => void;
}) {
  const [search, setSearch] = useState('');
  const filtered = contacts.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      (c.email ?? '').toLowerCase().includes(q) ||
      (c.phone ?? '').toLowerCase().includes(q) ||
      (c.company ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-[#111720] border border-[#1e2836] rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[70vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2836] shrink-0">
          <h3 className="text-sm font-bold text-white">New Business Chat</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/8 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-3 border-b border-[#1e2836] shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25" />
            <input
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search vendors, drivers, recipients…"
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 pl-9 pr-3 text-sm text-white placeholder-white/20 outline-none focus:border-emerald-500/40 transition-all"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-white/25 text-sm">No contacts found</div>
          ) : (
            filtered.map(c => {
              const meta = TYPE_META[c.type] ?? TYPE_META.visitor;
              const Icon = meta.icon;
              return (
                <button
                  key={`${c.type}-${c.ref_id}`}
                  onClick={() => onCreate(c)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors border-b border-[#1e2836]/50"
                >
                  <div className={cn('w-9 h-9 rounded-full flex items-center justify-center shrink-0', meta.bg)}>
                    <Icon className={cn('w-4 h-4', meta.color)} />
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-sm font-semibold text-white truncate">{c.name}</p>
                    <p className="text-xs text-white/35 truncate">
                      {c.company ? `${c.company} · ` : ''}{c.email ?? meta.label}
                    </p>
                  </div>
                  <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', meta.bg, meta.color)}>
                    {meta.label}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// ── Context menu ───────────────────────────────────────────────────────────────

interface ContextMenuPos { x: number; y: number; sessionId: string }

function ContextMenu({
  pos, onArchive, onClear, onDelete, onClose,
}: {
  pos: ContextMenuPos;
  onArchive: () => void;
  onClear: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        className="fixed z-50 bg-[#111720] border border-[#1e2836] rounded-xl shadow-2xl py-1 min-w-[180px]"
        style={{ left: Math.min(pos.x, window.innerWidth - 200), top: Math.min(pos.y, window.innerHeight - 140) }}
      >
        <button onClick={onArchive} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-white/60 hover:bg-white/5 hover:text-white transition-colors">
          <Archive className="w-3.5 h-3.5" /> Archive Chat
        </button>
        <button onClick={onClear} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-white/60 hover:bg-white/5 hover:text-white transition-colors">
          <X className="w-3.5 h-3.5" /> Clear My Chat
        </button>
        <div className="border-t border-[#1e2836] my-1" />
        <button onClick={onDelete} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-red-400 hover:bg-red-500/8 transition-colors">
          <Trash2 className="w-3.5 h-3.5" /> Delete Conversation
        </button>
      </div>
    </>
  );
}

// ── Support ticket info strip ──────────────────────────────────────────────────

function SupportTicketStrip({ ticket, tenantName }: { ticket: SupportTicket; tenantName: string | null }) {
  const statusCfg = SUPPORT_STATUS_COLOR[ticket.status] ?? SUPPORT_STATUS_COLOR.new;
  const priorityColor = SUPPORT_PRIORITY_COLOR[ticket.priority] ?? SUPPORT_PRIORITY_COLOR.normal;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 bg-[#0a1020] border-b border-[#1e2836]/60 shrink-0">
      <div className="flex items-center gap-1.5 text-[11px] text-white/40">
        <Tag className="w-3 h-3" />
        <span className={cn('px-1.5 py-0.5 rounded-full border text-[10px] font-semibold capitalize', statusCfg)}>
          {ticket.status.replace(/_/g, ' ')}
        </span>
      </div>
      <div className={cn('flex items-center gap-1 text-[11px] font-semibold capitalize', priorityColor)}>
        <AlertCircle className="w-3 h-3" />
        {ticket.priority} priority
      </div>
      {tenantName && (
        <div className="flex items-center gap-1.5 text-[11px] text-white/30">
          <Building2 className="w-3 h-3" />
          {tenantName}
        </div>
      )}
      <div className="flex items-center gap-1.5 text-[11px] text-white/25 ml-auto">
        <Clock className="w-3 h-3" />
        Ticket #{ticket.id.slice(0, 8).toUpperCase()}
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

type BusinessTab = 'All' | 'Vendors' | 'Drivers' | 'Recipients' | 'Archived';

export default function LiveChat() {
  const { user, profile } = useAuth();
  const [sessions, setSessions]         = useState<ChatSession[]>([]);
  const [messages, setMessages]         = useState<ChatMessage[]>([]);
  const [contacts, setContacts]         = useState<Contact[]>([]);
  const [selectedId, setSelectedId]     = useState<string | null>(null);
  const [category, setCategory]         = useState<ChatCategory>('business');
  const [tab, setTab]                   = useState<BusinessTab>('All');
  const [search, setSearch]             = useState('');
  const [input, setInput]               = useState('');
  const [loading, setLoading]           = useState(true);
  const [sending, setSending]           = useState(false);
  const [showNewChat, setShowNewChat]   = useState(false);
  const [contextMenu, setContextMenu]   = useState<ContextMenuPos | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [mobileShowConvo, setMobileShowConvo] = useState(false);
  const [supportTicket, setSupportTicket] = useState<SupportTicket | null>(null);
  const [tenantName, setTenantName]     = useState<string | null>(null);
  const [sendError, setSendError]       = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  const selected = sessions.find(s => s.id === selectedId) ?? null;
  const isSupport = selected?.contact_type === 'super_admin';

  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);

  // ── Load sessions ────────────────────────────────────────────────────────────

  const loadSessions = useCallback(async () => {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('*')
      .order('last_message_at', { ascending: false, nullsFirst: false });
    if (error) {
      console.error('Failed to load chat sessions:', error.message);
    } else {
      setSessions(data as ChatSession[]);
    }
    setLoading(false);
  }, []);

  // ── Load contacts ────────────────────────────────────────────────────────────

  const loadContacts = useCallback(async () => {
    const tenantId = profile?.tenant_id ?? (user?.user_metadata?.tenant_id as string | undefined);
    const [vendorRes, driverRes, customerRes] = await Promise.all([
      supabase.from('vendor_profiles').select('id, name, email, phone, company, status').eq('tenant_id', tenantId ?? '').limit(200),
      supabase.from('driver_profiles').select('driver_id, full_name, email, phone, active').limit(200),
      supabase.from('customers').select('id, name, email, phone, status').eq('tenant_id', tenantId ?? '').limit(200),
    ]);
    const all: Contact[] = [];
    for (const v of (vendorRes.data ?? [])) {
      all.push({ ref_id: v.id, name: v.name, email: v.email, phone: v.phone ?? null, company: v.company ?? null, type: 'vendor', status: v.status });
    }
    for (const d of (driverRes.data ?? [])) {
      all.push({ ref_id: d.driver_id, name: d.full_name, email: d.email ?? null, phone: d.phone ?? null, company: null, type: 'driver', status: d.active ? 'active' : 'inactive' });
    }
    for (const c of (customerRes.data ?? [])) {
      all.push({ ref_id: c.id, name: c.name, email: c.email ?? null, phone: c.phone ?? null, company: null, type: 'customer', status: c.status });
    }
    setContacts(all);
  }, [user, profile]);

  // ── Load messages ────────────────────────────────────────────────────────────

  async function loadMessages(sessionId: string) {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    if (error) {
      console.error('Failed to load messages:', error.message);
      setMessages([]);
    } else {
      setMessages(data as ChatMessage[]);
    }
    await supabase.from('chat_sessions').update({ unread_count: 0 }).eq('id', sessionId);
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, unread_count: 0 } : s));
  }

  // ── Load support ticket for a session ────────────────────────────────────────

  async function loadSupportTicket(session: ChatSession) {
    if (!session.support_request_id) {
      setSupportTicket(null);
      setTenantName(null);
      return;
    }
    const { data } = await supabase
      .from('support_requests')
      .select('id, status, priority, subject, full_name, company_name, tenant_id')
      .eq('id', session.support_request_id)
      .maybeSingle();
    if (data) {
      setSupportTicket(data as SupportTicket);
      if (data.tenant_id) {
        const { data: t } = await supabase.from('tenants').select('name').eq('id', data.tenant_id).maybeSingle();
        setTenantName(t?.name ?? null);
      } else {
        setTenantName(null);
      }
    } else {
      setSupportTicket(null);
      setTenantName(null);
    }
  }

  // ── Ensure support session exists for current user ───────────────────────────

  async function ensureSupportSession(): Promise<string | null> {
    const existing = sessions.find(s => s.contact_type === 'super_admin' && !s.is_archived);
    if (existing) return existing.id;

    const tenantId = profile?.tenant_id ?? (user?.user_metadata?.tenant_id as string | undefined);
    const userName = profile
      ? `${profile.first_name} ${profile.last_name}`.trim()
      : (user?.email ?? 'User');
    const userEmail = profile?.email ?? user?.email ?? null;
    const userRole = profile?.role ?? 'user';

    // Create linked support ticket
    const { data: ticket, error: ticketErr } = await supabase.from('support_requests').insert({
      full_name:    userName,
      company_name: profile?.tenant?.name ?? null,
      email:        userEmail ?? '',
      subject:      `Support request from ${userName}`,
      message:      `Initiated via Live Chat`,
      category:     'general_question',
      status:       'new',
      priority:     'normal',
      source:       'live_chat',
      tenant_id:    tenantId ?? null,
    }).select('id').maybeSingle();

    if (ticketErr || !ticket) {
      console.error('Failed to create support ticket:', ticketErr?.message);
      setSendError('Failed to open support chat. Please try again.');
      return null;
    }

    const { data: session, error: sessionErr } = await supabase.from('chat_sessions').insert({
      contact_type:       'super_admin',
      contact_name:       'Cargolio Support',
      contact_email:      null,
      contact_ref_id:     user?.id ?? null,
      status:             'active',
      subject:            `Support – ${userName} (${userRole})`,
      unread_count:       0,
      is_archived:        false,
      tenant_id:          tenantId ?? null,
      support_request_id: ticket.id,
    }).select().maybeSingle();

    if (sessionErr || !session) {
      console.error('Failed to create support chat session:', sessionErr?.message);
      setSendError('Failed to open support chat. Please try again.');
      return null;
    }
    const s = session as ChatSession;
    setSessions(prev => [s, ...prev]);
    return s.id;
  }

  // ── Send message ─────────────────────────────────────────────────────────────

  async function sendMessage() {
    if (!input.trim() || !selectedId || sending) return;
    setSending(true);
    setSendError(null);
    const content = input.trim();
    setInput('');
    const userName = profile
      ? `${profile.first_name} ${profile.last_name}`.trim()
      : 'Cargolio Team';

    // For support chats, the user is sending (not the agent)
    const senderType = isSupport ? 'user' : 'agent';
    const senderName = isSupport ? userName : 'Cargolio Team';

    const { data, error } = await supabase.from('chat_messages').insert({
      session_id:  selectedId,
      sender_type: senderType,
      sender_name: senderName,
      content,
    }).select().maybeSingle();

    if (error || !data) {
      setSendError('Failed to send message. Please try again.');
      setInput(content);
    } else {
      const msg = data as ChatMessage;
      setMessages(prev => {
        if (prev.some(m => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      setSessions(prev => prev.map(s =>
        s.id === selectedId
          ? { ...s, last_message_preview: content, last_message_at: msg.created_at }
          : s
      ));
    }
    setSending(false);
  }

  // ── Create new business chat ──────────────────────────────────────────────────

  async function handleCreateChat(contact: Contact) {
    setShowNewChat(false);
    const existing = sessions.find(s => s.contact_ref_id === contact.ref_id && !s.is_archived);
    if (existing) {
      setSelectedId(existing.id);
      setMobileShowConvo(true);
      return;
    }
    const tenantId = profile?.tenant_id ?? (user?.user_metadata?.tenant_id as string | undefined);
    const { data, error } = await supabase.from('chat_sessions').insert({
      contact_type:  contact.type,
      contact_name:  contact.name,
      contact_email: contact.email,
      contact_ref_id: contact.ref_id,
      status:        'active',
      subject:       `Chat with ${contact.name}`,
      unread_count:  0,
      is_archived:   false,
      tenant_id:     tenantId ?? null,
    }).select().maybeSingle();
    if (error || !data) {
      setSendError('Failed to create conversation. Please try again.');
    } else {
      const s = data as ChatSession;
      setSessions(prev => [s, ...prev]);
      setSelectedId(s.id);
      setMobileShowConvo(true);
    }
  }

  // ── Open support chat ────────────────────────────────────────────────────────

  async function openSupportChat() {
    const sessionId = await ensureSupportSession();
    if (sessionId) {
      setSelectedId(sessionId);
      setMobileShowConvo(true);
    }
  }

  // ── Archive / clear / delete ──────────────────────────────────────────────────

  async function handleArchive(sessionId: string) {
    await supabase.from('chat_sessions').update({ is_archived: true }).eq('id', sessionId);
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, is_archived: true } : s));
    if (selectedId === sessionId) setSelectedId(null);
    setContextMenu(null);
  }

  async function handleClear(sessionId: string) {
    await supabase.from('chat_messages').delete().eq('session_id', sessionId);
    if (selectedId === sessionId) setMessages([]);
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, last_message_preview: null, unread_count: 0 } : s));
    setContextMenu(null);
  }

  async function handleDelete(sessionId: string) {
    await supabase.from('chat_sessions').delete().eq('id', sessionId);
    setSessions(prev => prev.filter(s => s.id !== sessionId));
    if (selectedId === sessionId) { setSelectedId(null); setMessages([]); }
    setDeleteConfirm(null);
    setContextMenu(null);
  }

  // ── Real-time subscription ────────────────────────────────────────────────────

  useEffect(() => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    const channel = supabase
      .channel('live_chat_realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, payload => {
        const msg = payload.new as ChatMessage;
        const sel = selectedIdRef.current;
        if (msg.session_id === sel) {
          setMessages(prev => {
            if (prev.some(m => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          supabase.from('chat_sessions').update({ unread_count: 0 }).eq('id', msg.session_id);
        }
        setSessions(prev => {
          const updated = prev.map(s =>
            s.id === msg.session_id
              ? {
                  ...s,
                  last_message_preview: msg.content,
                  last_message_at:      msg.created_at,
                  unread_count:         msg.session_id === sel ? 0 : s.unread_count + 1,
                }
              : s
          );
          return updated.sort((a, b) =>
            new Date(b.last_message_at ?? b.updated_at).getTime() -
            new Date(a.last_message_at ?? a.updated_at).getTime()
          );
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_sessions' }, payload => {
        const s = payload.new as ChatSession;
        setSessions(prev => [s, ...prev.filter(x => x.id !== s.id)]);
      })
      .subscribe();
    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => { loadSessions(); loadContacts(); }, [loadSessions, loadContacts]);

  useEffect(() => {
    if (selectedId) {
      loadMessages(selectedId);
      const s = sessions.find(x => x.id === selectedId);
      if (s?.contact_type === 'super_admin') {
        loadSupportTicket(s);
      } else {
        setSupportTicket(null);
        setTenantName(null);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // ── Filter sessions ───────────────────────────────────────────────────────────

  const businessSessions = sessions.filter(s => s.contact_type !== 'super_admin').filter(s => {
    if (tab === 'Archived') return s.is_archived;
    if (s.is_archived) return false;
    if (tab === 'Vendors')   return s.contact_type === 'vendor';
    if (tab === 'Drivers')   return s.contact_type === 'driver';
    if (tab === 'Recipients') return s.contact_type === 'customer' || s.contact_type === 'visitor';
    return true;
  }).filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.contact_name.toLowerCase().includes(q) ||
      s.subject.toLowerCase().includes(q) ||
      (s.last_message_preview ?? '').toLowerCase().includes(q) ||
      (s.contact_email ?? '').toLowerCase().includes(q)
    );
  });

  const supportSessions = sessions.filter(s => s.contact_type === 'super_admin').filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return s.contact_name.toLowerCase().includes(q) || s.subject.toLowerCase().includes(q) || (s.last_message_preview ?? '').toLowerCase().includes(q);
  });

  const visibleSessions = category === 'business' ? businessSessions : supportSessions;

  const totalUnread = sessions.filter(s => !s.is_archived).reduce((n, s) => n + s.unread_count, 0);
  const supportUnread = supportSessions.reduce((n, s) => n + s.unread_count, 0);
  const businessUnread = businessSessions.reduce((n, s) => n + s.unread_count, 0);

  // ── Group messages by date ────────────────────────────────────────────────────

  const messageGroups: { date: string; msgs: ChatMessage[] }[] = [];
  for (const msg of messages) {
    const d = new Date(msg.created_at).toDateString();
    const last = messageGroups[messageGroups.length - 1];
    if (last && last.date === d) last.msgs.push(msg);
    else messageGroups.push({ date: d, msgs: [msg] });
  }

  const BUSINESS_TABS: BusinessTab[] = ['All', 'Vendors', 'Drivers', 'Recipients', 'Archived'];

  const selectedMeta = selected ? (TYPE_META[selected.contact_type] ?? TYPE_META.visitor) : null;
  const SelectedIcon = selectedMeta?.icon ?? MessageSquare;

  // When switching category, deselect if the selected session doesn't belong
  function switchCategory(cat: ChatCategory) {
    setCategory(cat);
    setSearch('');
    if (cat === 'business' && selected?.contact_type === 'super_admin') {
      setSelectedId(null);
      setMobileShowConvo(false);
    }
    if (cat === 'support' && selected?.contact_type !== 'super_admin') {
      setSelectedId(null);
      setMobileShowConvo(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-88px)] -m-4 lg:-m-6 overflow-hidden bg-[#0a0e15]">

      {/* ── Left panel ───────────────────────────────────────────────────────── */}
      <div className={cn(
        'flex flex-col bg-[#0d1117] border-r border-[#1a2030] shrink-0',
        'w-full lg:w-[320px] xl:w-[360px]',
        mobileShowConvo ? 'hidden lg:flex' : 'flex'
      )}>
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-[#1a2030] shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Chats</h2>
              {totalUnread > 0 && (
                <span className="px-1.5 min-w-[20px] h-5 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center">{totalUnread}</span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => { setLoading(true); loadSessions(); loadContacts(); }}
                className="p-2 rounded-xl text-white/25 hover:text-white hover:bg-white/5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              {category === 'business' && (
                <button
                  onClick={() => setShowNewChat(true)}
                  className="p-2 rounded-xl text-white/25 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                  title="New business chat"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Category switcher */}
          <div className="flex gap-1 p-1 bg-[#080c12] rounded-xl border border-[#1a2030] mb-3">
            <button
              onClick={() => switchCategory('business')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all',
                category === 'business'
                  ? 'bg-[#1a2535] text-white shadow-sm'
                  : 'text-white/30 hover:text-white/60'
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Business
              {businessUnread > 0 && (
                <span className="w-4 h-4 rounded-full bg-emerald-500 text-[9px] font-bold text-white flex items-center justify-center">{businessUnread > 9 ? '9+' : businessUnread}</span>
              )}
            </button>
            <button
              onClick={() => switchCategory('support')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all',
                category === 'support'
                  ? 'bg-blue-500/15 text-blue-300 shadow-sm border border-blue-500/30'
                  : 'text-white/30 hover:text-white/60'
              )}
            >
              <Headphones className="w-3.5 h-3.5" />
              Support
              {supportUnread > 0 && (
                <span className="w-4 h-4 rounded-full bg-blue-500 text-[9px] font-bold text-white flex items-center justify-center">{supportUnread > 9 ? '9+' : supportUnread}</span>
              )}
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={category === 'business' ? 'Search conversations…' : 'Search support…'}
              className="w-full bg-[#141c28] border border-transparent rounded-xl py-2.5 pl-9 pr-3 text-sm text-white placeholder-white/20 outline-none focus:border-emerald-500/30 transition-all"
            />
          </div>
        </div>

        {/* Business tabs */}
        {category === 'business' && (
          <div className="flex gap-0.5 px-3 py-2 border-b border-[#1a2030] shrink-0 overflow-x-auto scrollbar-none">
            {BUSINESS_TABS.map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all',
                  tab === t ? 'bg-emerald-500/15 text-emerald-400' : 'text-white/30 hover:text-white/60 hover:bg-white/4'
                )}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {/* Support header */}
        {category === 'support' && (
          <div className="px-4 py-2.5 border-b border-[#1a2030] shrink-0 bg-[#080e1a]">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-white/35">Cargolio Support channel for your account</p>
              <button
                onClick={openSupportChat}
                className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold transition-colors"
              >
                Open
              </button>
            </div>
          </div>
        )}

        {/* Session list */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-5 h-5 rounded-full border-2 border-emerald-500/30 border-t-emerald-500 animate-spin" />
            </div>
          ) : visibleSessions.length === 0 ? (
            <div className="py-16 text-center px-6">
              {category === 'support' ? (
                <>
                  <Headphones className="w-10 h-10 text-white/10 mx-auto mb-3" />
                  <p className="text-sm text-white/30 font-medium">No support conversations</p>
                  <p className="text-xs text-white/15 mt-1">Tap Open above to contact Cargolio Support</p>
                </>
              ) : (
                <>
                  <MessageSquare className="w-10 h-10 text-white/10 mx-auto mb-3" />
                  <p className="text-sm text-white/30 font-medium">No conversations yet</p>
                  <p className="text-xs text-white/15 mt-1">Tap + to start a new chat</p>
                </>
              )}
            </div>
          ) : (
            visibleSessions.map(s => (
              <SessionItem
                key={s.id}
                session={s}
                active={s.id === selectedId}
                onClick={() => { setSelectedId(s.id); setMobileShowConvo(true); }}
                onMenu={e => setContextMenu({ x: e.clientX, y: e.clientY, sessionId: s.id })}
              />
            ))
          )}
        </div>
      </div>

      {/* ── Right panel: chat window ─────────────────────────────────────────── */}
      <div className={cn(
        'flex-1 flex flex-col min-w-0',
        !mobileShowConvo && 'hidden lg:flex',
        mobileShowConvo && 'flex'
      )}>
        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-[#0a0e15]">
            <div className="w-24 h-24 rounded-full bg-[#111720] border border-[#1a2030] flex items-center justify-center mb-5">
              {category === 'support'
                ? <Headphones className="w-10 h-10 text-white/15" />
                : <MessageSquare className="w-10 h-10 text-white/15" />
              }
            </div>
            <p className="text-lg font-semibold text-white/40">
              {category === 'support' ? 'Cargolio Support' : 'Cargolio Chat'}
            </p>
            <p className="text-sm text-white/20 mt-2 max-w-xs">
              {category === 'support'
                ? 'Select a support conversation or tap Open to reach Cargolio Support.'
                : 'Select a conversation or tap + to start chatting with vendors, drivers, or recipients.'
              }
            </p>
            {category === 'support' && (
              <button
                onClick={openSupportChat}
                className="mt-5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors flex items-center gap-2"
              >
                <Headphones className="w-4 h-4" />
                Contact Cargolio Support
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div className="flex items-center gap-3 px-4 py-3 bg-[#0d1117] border-b border-[#1a2030] shrink-0">
              <button
                onClick={() => { setMobileShowConvo(false); setSelectedId(null); }}
                className="lg:hidden p-1.5 rounded-lg text-white/40 hover:text-white transition-colors shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className={cn('w-10 h-10 rounded-full flex items-center justify-center shrink-0 relative', selectedMeta!.bg)}>
                <SelectedIcon className={cn('w-5 h-5', selectedMeta!.color)} />
                <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#0d1117] border-2 border-[#0d1117]">
                  <span className={cn('block w-full h-full rounded-full', selected.status === 'active' ? 'bg-emerald-400' : 'bg-white/20')} />
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white truncate">{selected.contact_name}</p>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/30">{selectedMeta!.label}</span>
                  {isSupport && profile && (
                    <>
                      <span className="text-white/15 text-xs">·</span>
                      <span className="text-xs text-white/25 capitalize">{profile.role.replace(/_/g, ' ')}</span>
                    </>
                  )}
                  {!isSupport && selected.contact_email && (
                    <>
                      <span className="text-white/15 text-xs">·</span>
                      <span className="text-xs text-white/25 truncate flex items-center gap-1">
                        <Mail className="w-2.5 h-2.5" />{selected.contact_email}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!isSupport && selected.contact_email && (
                  <a
                    href={`mailto:${selected.contact_email}`}
                    className="p-2 rounded-xl text-white/25 hover:text-white hover:bg-white/5 transition-colors"
                    title="Send email"
                  >
                    <Mail className="w-4 h-4" />
                  </a>
                )}
                {isSupport && supportTicket && (
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-xs text-blue-300 font-semibold">
                    <Tag className="w-3 h-3" />
                    {supportTicket.status.replace(/_/g, ' ')}
                  </div>
                )}
                <button
                  onClick={e => setContextMenu({ x: e.clientX, y: e.clientY, sessionId: selected.id })}
                  className="p-2 rounded-xl text-white/25 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Support ticket strip */}
            {isSupport && supportTicket && (
              <SupportTicketStrip ticket={supportTicket} tenantName={tenantName} />
            )}

            {/* Business contact info strip */}
            {!isSupport && (selected.contact_email || selected.contact_ref_id) && (
              <div className="flex items-center gap-4 px-5 py-2 bg-[#0d1117]/60 border-b border-[#1a2030]/50 shrink-0">
                {selected.contact_email && (
                  <div className="flex items-center gap-1.5 text-[11px] text-white/30">
                    <Mail className="w-3 h-3" />
                    <span className="truncate max-w-[180px]">{selected.contact_email}</span>
                  </div>
                )}
                {selected.contact_ref_id && (
                  <div className="flex items-center gap-1.5 text-[11px] text-white/30">
                    <Phone className="w-3 h-3" />
                    <span>ID: {selected.contact_ref_id.slice(0, 8)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Support context banner (no ticket yet) */}
            {isSupport && !supportTicket && (
              <div className="px-5 py-2.5 bg-[#080e1a] border-b border-[#1a2030] shrink-0">
                <p className="text-xs text-blue-300/50">
                  Support ticket will be created when this conversation is submitted.
                </p>
              </div>
            )}

            {/* Messages area */}
            <div
              className="flex-1 overflow-y-auto scrollbar-thin px-4 py-3"
              style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.02) 1px, transparent 0)', backgroundSize: '24px 24px' }}
            >
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-16">
                  <div className={cn('w-14 h-14 rounded-full flex items-center justify-center mb-3', selectedMeta!.bg)}>
                    <SelectedIcon className={cn('w-7 h-7', selectedMeta!.color)} />
                  </div>
                  <p className="text-sm font-semibold text-white/50">
                    {isSupport ? 'Cargolio Support' : selected.contact_name}
                  </p>
                  <p className="text-xs text-white/25 mt-1">
                    {isSupport
                      ? 'Send a message to connect with the Cargolio support team.'
                      : 'No messages yet. Start a conversation.'
                    }
                  </p>
                </div>
              ) : (
                messageGroups.map(group => (
                  <div key={group.date}>
                    <DateDivider date={group.msgs[0].created_at} />
                    {group.msgs.map((msg, i) => {
                      const prev = group.msgs[i - 1];
                      const showName = !prev || prev.sender_name !== msg.sender_name || prev.sender_type !== msg.sender_type;
                      return <MessageBubble key={msg.id} msg={msg} showName={showName} />;
                    })}
                  </div>
                ))
              )}

              {/* Support ticket details footer */}
              {isSupport && supportTicket && messages.length > 0 && (
                <div className="mt-4 px-3 py-3 rounded-xl bg-[#0a1020] border border-[#1a2836] text-xs text-white/30 space-y-1">
                  <div className="flex items-center gap-2">
                    <Tag className="w-3 h-3 shrink-0" />
                    <span className="font-semibold text-white/45">{supportTicket.subject}</span>
                  </div>
                  <div className="flex items-center gap-4 pl-5">
                    {profile && (
                      <span className="capitalize">{profile.role.replace(/_/g, ' ')}</span>
                    )}
                    {tenantName && <span>{tenantName}</span>}
                    <span>{fmtDateTime(selected.created_at)}</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input bar */}
            <div className="px-4 py-3 bg-[#0d1117] border-t border-[#1a2030] shrink-0">
              {selected.status === 'resolved' ? (
                <div className="flex items-center justify-center gap-2 py-2 text-xs text-white/30">
                  <span>This conversation is resolved.</span>
                  <button
                    onClick={async () => {
                      await supabase.from('chat_sessions').update({ status: 'active' }).eq('id', selected.id);
                      setSessions(prev => prev.map(s => s.id === selected.id ? { ...s, status: 'active' } : s));
                    }}
                    className="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors"
                  >
                    Reopen
                  </button>
                </div>
              ) : (
                <>
                  {sendError && (
                    <div className="flex items-center gap-2 mb-2 text-xs text-red-400">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{sendError}</span>
                      <button onClick={() => setSendError(null)} className="ml-auto text-white/30 hover:text-white transition-colors">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <textarea
                        rows={1}
                        value={input}
                        onChange={e => { setInput(e.target.value); if (sendError) setSendError(null); }}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                        placeholder={isSupport ? 'Message Cargolio Support…' : 'Type a message…'}
                        className="w-full bg-[#141c28] border border-transparent rounded-2xl py-3 px-4 text-sm text-white placeholder-white/20 outline-none focus:border-emerald-500/30 resize-none transition-all max-h-32 scrollbar-thin"
                        style={{ minHeight: '44px' }}
                      />
                    </div>
                    <button
                      onClick={sendMessage}
                      disabled={!input.trim() || sending}
                      className={cn(
                        'w-11 h-11 rounded-full flex items-center justify-center text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0',
                        isSupport ? 'bg-blue-600 hover:bg-blue-500' : 'bg-emerald-600 hover:bg-emerald-500'
                      )}
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Modals & overlays ─────────────────────────────────────────────────── */}

      {showNewChat && (
        <NewChatModal contacts={contacts} onClose={() => setShowNewChat(false)} onCreate={handleCreateChat} />
      )}

      {contextMenu && (
        <ContextMenu
          pos={contextMenu}
          onArchive={() => handleArchive(contextMenu.sessionId)}
          onClear={() => handleClear(contextMenu.sessionId)}
          onDelete={() => { setDeleteConfirm(contextMenu.sessionId); setContextMenu(null); }}
          onClose={() => setContextMenu(null)}
        />
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDeleteConfirm(null)} />
          <div className="relative bg-[#111720] border border-[#1e2836] rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <h3 className="text-sm font-bold text-white mb-2">Delete Conversation?</h3>
            <p className="text-xs text-white/40 mb-5">This will permanently delete the conversation and all its messages. This cannot be undone.</p>
            <div className="flex gap-2">
              <button
                onClick={() => handleDelete(deleteConfirm)}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors"
              >
                Delete
              </button>
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/60 text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
