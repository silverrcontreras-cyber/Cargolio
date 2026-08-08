import { useEffect, useState, useCallback } from 'react';
import { Headphones, RefreshCw, Search, X, Check, Clock, CircleAlert as AlertCircle, ChevronDown, MessageSquare, Phone, Mail, Building2, Calendar, Tag, User, Send, StickyNote, ArrowLeft, Link2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface SupportRequest {
  id: string;
  full_name: string;
  company_name: string | null;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  category: string;
  status: string;
  priority: string;
  source: string;
  tenant_id: string | null;
  assigned_to: string | null;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SupportNote {
  id: string;
  request_id: string;
  author_name: string;
  content: string;
  created_at: string;
}

const STATUS_OPTIONS = [
  { value: 'new',                 label: 'New',                 color: 'bg-blue-500/15 text-blue-300 border-blue-500/25' },
  { value: 'in_progress',        label: 'In Progress',         color: 'bg-amber-500/15 text-amber-300 border-amber-500/25' },
  { value: 'waiting_on_customer',label: 'Waiting on Customer', color: 'bg-purple-500/15 text-purple-300 border-purple-500/25' },
  { value: 'resolved',           label: 'Resolved',            color: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25' },
  { value: 'closed',             label: 'Closed',              color: 'bg-white/8 text-white/30 border-white/10' },
];

const PRIORITY_OPTIONS = [
  { value: 'urgent', color: 'text-red-400', dot: 'bg-red-400' },
  { value: 'high',   color: 'text-orange-400', dot: 'bg-orange-400' },
  { value: 'normal', color: 'text-white/40', dot: 'bg-white/20' },
];

const CATEGORY_LABELS: Record<string, string> = {
  general_question: 'General Question',
  billing:          'Billing',
  technical_issue:  'Technical Issue',
  bug_report:       'Bug Report',
  feature_request:  'Feature Request',
  account_access:   'Account Access',
  urgent:           'Urgent',
};

const SOURCE_LABELS: Record<string, string> = {
  chat_widget:   'Chat Widget',
  support_form:  'Support Form',
  email:         'Email',
  live_chat:     'Live Chat',
};

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtDateTime(d: string) {
  return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function timeAgo(d: string) {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function StatusBadge({ status }: { status: string }) {
  const opt = STATUS_OPTIONS.find(s => s.value === status) ?? STATUS_OPTIONS[0];
  return (
    <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize', opt.color)}>
      {opt.label}
    </span>
  );
}

function PriorityDot({ priority }: { priority: string }) {
  const opt = PRIORITY_OPTIONS.find(p => p.value === priority) ?? PRIORITY_OPTIONS[2];
  return (
    <div className="flex items-center gap-1">
      <div className={cn('w-1.5 h-1.5 rounded-full', opt.dot)} />
      <span className={cn('text-[10px] font-semibold capitalize', opt.color)}>{priority}</span>
    </div>
  );
}

export default function SuperAdminSupportCenter() {
  const [requests, setRequests]     = useState<SupportRequest[]>([]);
  const [tenants, setTenants]       = useState<{ id: string; name: string; slug: string }[]>([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch]         = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [selected, setSelected]     = useState<SupportRequest | null>(null);
  const [notes, setNotes]           = useState<SupportNote[]>([]);
  const [noteText, setNoteText]     = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [priorityMenuOpen, setPriorityMenuOpen] = useState(false);
  const [linkingTenant, setLinkingTenant] = useState(false);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [chatMessages, setChatMessages] = useState<{ id: string; sender_type: string; sender_name: string; content: string; created_at: string }[]>([]);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);

  async function logAdminAction(action: string, targetName: string, details?: Record<string, unknown>) {
    const { data: { session } } = await supabase.auth.getSession();
    const actorEmail = session?.user?.email ?? null;
    await supabase.from('super_admin_actions').insert({
      actor_email: actorEmail,
      action,
      target_type: 'support_request',
      target_name: targetName,
      details: details ?? null,
    });
  }

  const load = useCallback(async () => {
    const [{ data: reqData }, { data: tenantData }] = await Promise.all([
      supabase.from('support_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('tenants').select('id, name, slug').order('name'),
    ]);
    setRequests((reqData ?? []) as SupportRequest[]);
    setTenants((tenantData ?? []) as { id: string; name: string; slug: string }[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function loadNotes(requestId: string) {
    const { data } = await supabase
      .from('support_request_notes')
      .select('*')
      .eq('request_id', requestId)
      .order('created_at', { ascending: true });
    setNotes((data ?? []) as SupportNote[]);
  }

  function selectRequest(req: SupportRequest) {
    setSelected(req);
    setNotes([]);
    setChatMessages([]);
    setChatSessionId(null);
    loadNotes(req.id);
    loadChatMessages(req.id);
  }

  async function loadChatMessages(requestId: string) {
    const { data: sessions } = await supabase
      .from('chat_sessions')
      .select('id')
      .eq('support_request_id', requestId)
      .limit(1);
    const session = sessions?.[0];
    if (!session) return;
    setChatSessionId(session.id);
    const { data: msgs } = await supabase
      .from('chat_messages')
      .select('id, sender_type, sender_name, content, created_at')
      .eq('session_id', session.id)
      .order('created_at', { ascending: true });
    setChatMessages((msgs ?? []) as { id: string; sender_type: string; sender_name: string; content: string; created_at: string }[]);
  }

  async function updateStatus(id: string, status: string) {
    setUpdatingStatus(true);
    setStatusMenuOpen(false);
    await supabase.from('support_requests')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    const req = requests.find(r => r.id === id);
    if (req) await logAdminAction('support_status_changed', req.subject, { from: req.status, to: status });
    setRequests(rs => rs.map(r => r.id === id ? { ...r, status } : r));
    if (selected?.id === id) setSelected(s => s ? { ...s, status } : s);
    setUpdatingStatus(false);
  }

  async function updatePriority(id: string, priority: string) {
    setPriorityMenuOpen(false);
    await supabase.from('support_requests')
      .update({ priority, updated_at: new Date().toISOString() })
      .eq('id', id);
    const req = requests.find(r => r.id === id);
    if (req) await logAdminAction('support_priority_changed', req.subject, { from: req.priority, to: priority });
    setRequests(rs => rs.map(r => r.id === id ? { ...r, priority } : r));
    if (selected?.id === id) setSelected(s => s ? { ...s, priority } : s);
  }

  async function linkTenant(requestId: string, tenantId: string) {
    setLinkingTenant(false);
    await supabase.from('support_requests')
      .update({ tenant_id: tenantId || null, updated_at: new Date().toISOString() })
      .eq('id', requestId);
    const tenant = tenants.find(t => t.id === tenantId);
    const req = requests.find(r => r.id === requestId);
    if (req) await logAdminAction('support_tenant_linked', req.subject, { tenant: tenant?.name });
    setRequests(rs => rs.map(r => r.id === requestId ? { ...r, tenant_id: tenantId || null } : r));
    if (selected?.id === requestId) setSelected(s => s ? { ...s, tenant_id: tenantId || null } : s);
    setSelectedTenantId('');
  }

  async function addNote() {
    if (!noteText.trim() || !selected) return;
    setSavingNote(true);
    const { data, error } = await supabase.from('support_request_notes').insert({
      request_id:  selected.id,
      author_name: 'Support Team',
      content:     noteText.trim(),
    }).select().single();
    if (!error && data) {
      setNotes(ns => [...ns, data as SupportNote]);
      await logAdminAction('support_note_added', selected.subject);
      setNoteText('');
    }
    setSavingNote(false);
  }

  const filtered = requests.filter(r => {
    const q = search.toLowerCase();
    const matchQ = !q ||
      r.full_name.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.subject.toLowerCase().includes(q) ||
      (r.company_name ?? '').toLowerCase().includes(q);
    const matchS = statusFilter === 'all' || r.status === statusFilter;
    const matchP = priorityFilter === 'all' || r.priority === priorityFilter;
    return matchQ && matchS && matchP;
  });

  const counts = requests.reduce<Record<string, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});

  const newCount = counts.new ?? 0;

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white">Support Requests</h1>
            {newCount > 0 && (
              <span className="px-2 py-0.5 bg-red-500 text-white text-[11px] font-bold rounded-full animate-pulse">
                {newCount} new
              </span>
            )}
          </div>
          <p className="text-white/40 text-sm mt-0.5">Manage support requests from all Cargolio subscribers</p>
        </div>
        <button
          onClick={() => { setRefreshing(true); load(); }}
          disabled={refreshing}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors disabled:opacity-50"
        >
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
        </button>
      </div>

      {/* Status tabs */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {[
          { key: 'all',                 label: 'All',                 count: requests.length },
          { key: 'new',                 label: 'New',                 count: counts.new ?? 0 },
          { key: 'in_progress',        label: 'In Progress',         count: counts.in_progress ?? 0 },
          { key: 'waiting_on_customer',label: 'Waiting on Customer', count: counts.waiting_on_customer ?? 0 },
          { key: 'resolved',           label: 'Resolved',            count: counts.resolved ?? 0 },
          { key: 'closed',             label: 'Closed',              count: counts.closed ?? 0 },
        ].map(({ key, label, count }) => (
          <button key={key} onClick={() => setStatusFilter(key)}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all',
              statusFilter === key
                ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                : 'bg-white/4 text-white/40 border-white/8 hover:border-white/15'
            )}>
            {label}
            {count > 0 && <span className="ml-1.5 opacity-60">{count}</span>}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          {/* Priority filter */}
          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            className="bg-[#161616] border border-[#2a2a2a] rounded-xl px-3 py-1.5 text-xs text-white/60 outline-none focus:border-[#253040]"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search requests…"
              className="bg-[#161616] border border-[#2a2a2a] rounded-xl py-1.5 pl-8 pr-8 text-xs text-white placeholder-dark-500 outline-none focus:border-[#253040] transition-all w-52"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/20 hover:text-white">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main split layout */}
      <div className="flex-1 flex gap-4 min-h-0">

        {/* List panel */}
        <div className={cn(
          'flex flex-col bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden transition-all',
          selected ? 'w-[360px] shrink-0' : 'flex-1'
        )}>
          <div className="px-4 py-3 border-b border-[#2a2a2a] flex items-center justify-between shrink-0">
            <span className="text-sm font-semibold text-white">Inbox</span>
            <span className="text-xs text-white/30">{filtered.length} request{filtered.length !== 1 ? 's' : ''}</span>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-white/20 text-sm">
                <span className="w-4 h-4 border-2 border-white/20 border-t-white/50 rounded-full animate-spin" />
                Loading…
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-16 text-center">
                <Headphones className="w-8 h-8 mx-auto mb-3 text-white/10" />
                <p className="text-white/25 text-sm">
                  {search || statusFilter !== 'all' ? 'No requests match your filters.' : 'No support requests yet.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#2a2a2a]">
                {filtered.map(req => (
                  <button
                    key={req.id}
                    onClick={() => selectRequest(req)}
                    className={cn(
                      'w-full text-left px-4 py-3.5 hover:bg-[#141c28] transition-colors',
                      selected?.id === req.id && 'bg-[#141c28] border-l-2 border-brand-500'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StatusBadge status={req.status} />
                        <PriorityDot priority={req.priority} />
                      </div>
                      <span className="text-[10px] text-white/25 shrink-0">{timeAgo(req.created_at)}</span>
                    </div>
                    <p className="text-sm font-semibold text-white leading-snug mb-0.5 line-clamp-1">{req.subject}</p>
                    <p className="text-xs text-white/40">
                      {req.full_name}{req.company_name ? ` · ${req.company_name}` : ''}
                    </p>
                    <p className="text-xs text-white/25 mt-0.5 line-clamp-1">{req.message}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Detail panel */}
        {selected && (
          <div className="flex-1 flex flex-col bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden min-w-0">
            {/* Detail header */}
            <div className="px-5 py-3.5 border-b border-[#2a2a2a] flex items-center gap-3 shrink-0">
              <button
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/5 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white truncate">{selected.subject}</p>
                <p className="text-xs text-white/35">{fmtDateTime(selected.created_at)}</p>
              </div>

              {/* Status change dropdown */}
              <div className="relative">
                <button
                  onClick={() => setStatusMenuOpen(o => !o)}
                  disabled={updatingStatus}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#141c28] border border-[#2a2a2a] rounded-xl text-xs font-semibold text-white/70 hover:border-[#253040] transition-all disabled:opacity-50"
                >
                  <StatusBadge status={selected.status} />
                  <ChevronDown className={cn('w-3 h-3 transition-transform', statusMenuOpen && 'rotate-180')} />
                </button>
                {statusMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setStatusMenuOpen(false)} />
                    <div className="absolute right-0 top-[calc(100%+4px)] z-20 bg-[#161616] border border-[#2a2a2a] rounded-xl shadow-2xl py-1 min-w-[180px]">
                      {STATUS_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          onClick={() => updateStatus(selected.id, opt.value)}
                          className={cn(
                            'w-full text-left px-3 py-2 text-xs hover:bg-[#141c28] transition-colors flex items-center gap-2',
                            selected.status === opt.value && 'opacity-50 cursor-default'
                          )}
                          disabled={selected.status === opt.value}
                        >
                          <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', opt.color)}>{opt.label}</span>
                          {selected.status === opt.value && <Check className="w-3 h-3 text-white/30 ml-auto" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Priority change dropdown */}
              <div className="relative">
                <button
                  onClick={() => setPriorityMenuOpen(o => !o)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#141c28] border border-[#2a2a2a] rounded-xl text-xs font-semibold text-white/70 hover:border-[#253040] transition-all"
                >
                  <PriorityDot priority={selected.priority} />
                  <ChevronDown className={cn('w-3 h-3 transition-transform', priorityMenuOpen && 'rotate-180')} />
                </button>
                {priorityMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setPriorityMenuOpen(false)} />
                    <div className="absolute right-0 top-[calc(100%+4px)] z-20 bg-[#161616] border border-[#2a2a2a] rounded-xl shadow-2xl py-1 min-w-[140px]">
                      {PRIORITY_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          onClick={() => updatePriority(selected.id, opt.value)}
                          className={cn(
                            'w-full text-left px-3 py-2 text-xs hover:bg-[#141c28] transition-colors flex items-center gap-2',
                            selected.priority === opt.value && 'opacity-50 cursor-default'
                          )}
                          disabled={selected.priority === opt.value}
                        >
                          <div className={cn('w-1.5 h-1.5 rounded-full', opt.dot)} />
                          <span className={cn('font-semibold capitalize', opt.color)}>{opt.value}</span>
                          {selected.priority === opt.value && <Check className="w-3 h-3 text-white/30 ml-auto" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="p-5 space-y-5">

                {/* Requester info cards */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-3 space-y-2">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-white/25">Contact</p>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[11px]">
                        <User className="w-3.5 h-3.5 text-white/30 shrink-0" />
                        <span className="text-white font-medium">{selected.full_name}</span>
                      </div>
                      {selected.company_name && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <Building2 className="w-3.5 h-3.5 text-white/30 shrink-0" />
                          <span className="text-white/60">{selected.company_name}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-[11px]">
                        <Mail className="w-3.5 h-3.5 text-white/30 shrink-0" />
                        <a href={`mailto:${selected.email}`} className="text-brand-400 hover:underline truncate">{selected.email}</a>
                      </div>
                      {selected.phone && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <Phone className="w-3.5 h-3.5 text-white/30 shrink-0" />
                          <span className="text-white/60">{selected.phone}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-3 space-y-2">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-white/25">Details</p>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[11px]">
                        <Tag className="w-3.5 h-3.5 text-white/30 shrink-0" />
                        <span className="text-white/60">{CATEGORY_LABELS[selected.category] ?? selected.category}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <AlertCircle className="w-3.5 h-3.5 text-white/30 shrink-0" />
                        <PriorityDot priority={selected.priority} />
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <MessageSquare className="w-3.5 h-3.5 text-white/30 shrink-0" />
                        <span className="text-white/50 capitalize">{SOURCE_LABELS[selected.source] ?? selected.source}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <Calendar className="w-3.5 h-3.5 text-white/30 shrink-0" />
                        <span className="text-white/50">{fmtDate(selected.created_at)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Message */}
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/25 mb-2">Message</p>
                  <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4">
                    <p className="text-sm text-white/70 leading-relaxed whitespace-pre-wrap">{selected.message}</p>
                  </div>
                </div>

                {/* Internal notes */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <StickyNote className="w-3.5 h-3.5 text-white/25" />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-white/25">Internal Notes</p>
                    {notes.length > 0 && <span className="text-[10px] text-white/25">({notes.length})</span>}
                  </div>

                  {notes.length === 0 ? (
                    <p className="text-xs text-white/20 italic mb-3">No notes yet. Add a note below.</p>
                  ) : (
                    <div className="space-y-2 mb-3">
                      {notes.map(note => (
                        <div key={note.id} className="bg-amber-500/5 border border-amber-500/15 rounded-xl p-3">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[10px] font-semibold text-amber-400">{note.author_name}</span>
                            <span className="text-[10px] text-white/25">{fmtDateTime(note.created_at)}</span>
                          </div>
                          <p className="text-xs text-white/60 leading-relaxed whitespace-pre-wrap">{note.content}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <textarea
                      value={noteText}
                      onChange={e => setNoteText(e.target.value)}
                      placeholder="Add an internal note…"
                      rows={2}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addNote();
                      }}
                      className="flex-1 bg-[#161616] border border-[#2a2a2a] rounded-xl px-3 py-2 text-xs text-white placeholder-dark-600 outline-none focus:border-amber-500/30 transition-colors resize-none"
                    />
                    <button
                      onClick={addNote}
                      disabled={!noteText.trim() || savingNote}
                      className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 border border-amber-500/25 text-amber-400 rounded-xl transition-colors shrink-0"
                    >
                      {savingNote ? <span className="w-4 h-4 border-2 border-amber-400/30 border-t-amber-400 rounded-full animate-spin block" /> : <Send className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[10px] text-white/20 mt-1.5">⌘+Enter or Ctrl+Enter to save note</p>
                </div>

                {/* Tenant linking */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Link2 className="w-3.5 h-3.5 text-white/25" />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-white/25">Linked Company</p>
                  </div>
                  {selected.tenant_id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-white/60 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                        {tenants.find(t => t.id === selected.tenant_id)?.name ?? selected.tenant_id}
                      </span>
                      <button
                        onClick={() => linkTenant(selected.id, '')}
                        className="text-xs text-red-400/60 hover:text-red-400 transition-colors px-2 py-1.5 rounded-lg hover:bg-red-500/10"
                      >
                        Unlink
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {linkingTenant ? (
                        <>
                          <select
                            value={selectedTenantId}
                            onChange={e => setSelectedTenantId(e.target.value)}
                            className="bg-[#161616] border border-[#2a2a2a] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500/40 transition-all flex-1"
                          >
                            <option value="">— Select company —</option>
                            {tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                          <button
                            onClick={() => selectedTenantId && linkTenant(selected.id, selectedTenantId)}
                            disabled={!selectedTenantId}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-500 disabled:opacity-40 transition-colors"
                          >
                            Link
                          </button>
                          <button
                            onClick={() => { setLinkingTenant(false); setSelectedTenantId(''); }}
                            className="px-2.5 py-1.5 rounded-lg bg-white/5 text-white/30 text-xs hover:bg-white/8 transition-colors"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setLinkingTenant(true)}
                          className="flex items-center gap-1.5 text-xs text-white/30 hover:text-white transition-colors px-3 py-1.5 rounded-lg bg-white/4 hover:bg-white/8 border border-white/8"
                        >
                          <Link2 className="w-3 h-3" /> Link to Company
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Chat Conversation History */}
                {(chatMessages.length > 0 || chatSessionId) && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <MessageSquare className="w-3.5 h-3.5 text-blue-400/60" />
                      <p className="text-[10px] font-bold uppercase tracking-widest text-white/25">Live Chat Conversation</p>
                      {chatMessages.length > 0 && (
                        <span className="text-[10px] text-white/25">({chatMessages.length} messages)</span>
                      )}
                    </div>
                    {chatMessages.length === 0 ? (
                      <p className="text-xs text-white/20 italic">No messages in this chat session yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto scrollbar-thin pr-1">
                        {chatMessages.map(msg => {
                          const isAgent = msg.sender_type === 'agent' || msg.sender_type === 'ai';
                          return (
                            <div key={msg.id} className={cn('flex gap-2', isAgent ? 'flex-row-reverse' : 'flex-row')}>
                              <div className={cn(
                                'max-w-[75%] px-3 py-2 text-xs rounded-xl leading-relaxed break-words',
                                msg.sender_type === 'ai'
                                  ? 'bg-purple-500/10 text-purple-200 border border-purple-500/15 rounded-br-sm'
                                  : isAgent
                                    ? 'bg-[#005c4b]/60 text-white/80 rounded-br-sm'
                                    : 'bg-[#141c28] border border-[#2a2a2a] text-white/70 rounded-bl-sm'
                              )}>
                                <p className="text-[10px] font-semibold mb-0.5 opacity-60">{msg.sender_name}</p>
                                {msg.content}
                                <p className="text-[10px] opacity-40 mt-0.5 text-right">
                                  {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Quick status actions */}
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/25 mb-2">Quick Actions</p>
                  <div className="flex flex-wrap gap-2">
                    {STATUS_OPTIONS.filter(s => s.value !== selected.status).map(opt => (
                      <button
                        key={opt.value}
                        onClick={() => updateStatus(selected.id, opt.value)}
                        disabled={updatingStatus}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#161616] hover:bg-[#141c28] border border-[#2a2a2a] hover:border-[#253040] rounded-lg text-xs text-white/50 hover:text-white transition-all disabled:opacity-40"
                      >
                        <Clock className="w-3 h-3" />
                        Mark {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            </div>
          </div>
        )}

        {/* Empty detail placeholder when nothing selected */}
        {!selected && !loading && filtered.length > 0 && (
          <div className="flex-1 hidden lg:flex flex-col items-center justify-center bg-[#161616] border border-[#2a2a2a] rounded-xl text-center p-8">
            <Headphones className="w-10 h-10 text-white/10 mb-3" />
            <p className="text-white/30 text-sm font-medium">Select a request to view details</p>
            <p className="text-white/15 text-xs mt-1">Click any request from the inbox on the left</p>
          </div>
        )}

      </div>
    </div>
  );
}
