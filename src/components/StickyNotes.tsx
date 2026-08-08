import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Search, X, Pin, PinOff, Trash2, CreditCard as Edit3, CircleAlert as AlertCircle, ChevronDown, ChevronUp, StickyNote, GripVertical } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Color palette ─────────────────────────────────────────────────────────────

const COLORS = [
  { id: 'yellow',  label: 'Yellow',  bg: '#fef9c3', border: '#fde047', text: '#713f12', dot: '#ca8a04' },
  { id: 'blue',    label: 'Blue',    bg: '#dbeafe', border: '#93c5fd', text: '#1e3a5f', dot: '#3b82f6' },
  { id: 'green',   label: 'Green',   bg: '#dcfce7', border: '#86efac', text: '#14532d', dot: '#22c55e' },
  { id: 'red',     label: 'Red',     bg: '#fee2e2', border: '#fca5a5', text: '#7f1d1d', dot: '#ef4444' },
  { id: 'purple',  label: 'Purple',  bg: '#f3e8ff', border: '#d8b4fe', text: '#581c87', dot: '#a855f7' },
  { id: 'orange',  label: 'Orange',  bg: '#fff7ed', border: '#fdba74', text: '#7c2d12', dot: '#f97316' },
  { id: 'gray',    label: 'Gray',    bg: '#f3f4f6', border: '#d1d5db', text: '#1f2937', dot: '#6b7280' },
] as const;

type ColorId = typeof COLORS[number]['id'];

function getColor(id: string) {
  return COLORS.find(c => c.id === id) ?? COLORS[0];
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface Note {
  id: string;
  title: string | null;
  content: string;
  color: string;
  is_pinned: boolean;
  position: number;
  priority: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  tenant_id: string | null;
}

const PRIORITY_LABELS: Record<string, { label: string; cls: string }> = {
  high:   { label: 'High',   cls: 'bg-red-100 text-red-700 border-red-200' },
  medium: { label: 'Medium', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
  low:    { label: 'Low',    cls: 'bg-gray-100 text-gray-600 border-gray-200' },
};

// ── Confirm delete dialog ─────────────────────────────────────────────────────

function ConfirmDelete({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onCancel(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-dark-900 border border-dark-700/60 rounded-2xl w-full max-w-xs p-5 shadow-2xl">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
            <Trash2 className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Delete Sticky Note?</h3>
            <p className="text-xs text-dark-400 mt-1">This action cannot be undone.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={onConfirm}
            className="flex-1 py-2 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-500 transition-colors">
            Delete
          </button>
          <button onClick={onCancel}
            className="flex-1 py-2 rounded-xl text-xs font-semibold text-dark-300 bg-dark-800 hover:bg-dark-700 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Note Modal (Create / Edit) ────────────────────────────────────────────────

interface NoteModalProps {
  note: Note | null;
  onClose: () => void;
  onSaved: (note: Note, isNew: boolean) => void;
  tenantId: string | null;
  userId: string | null;
}

function NoteModal({ note, onClose, onSaved, tenantId, userId }: NoteModalProps) {
  const isEdit = note !== null;
  const [title,    setTitle]    = useState(note?.title ?? '');
  const [content,  setContent]  = useState(note?.content ?? '');
  const [color,    setColor]    = useState<ColorId>((note?.color ?? 'yellow') as ColorId);
  const [pinned,   setPinned]   = useState(note?.is_pinned ?? true);
  const [priority, setPriority] = useState(note?.priority ?? '');
  const [saving,   setSaving]   = useState(false);
  const [err,      setErr]      = useState('');
  const contentRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    contentRef.current?.focus();
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSave() {
    if (!content.trim()) { setErr('Note content is required.'); return; }
    setSaving(true); setErr('');

    const payload = {
      title:      title.trim() || null,
      content:    content.trim(),
      color,
      is_pinned:  pinned,
      priority:   priority || null,
      updated_at: new Date().toISOString(),
    };

    if (isEdit) {
      const { data, error } = await supabase
        .from('sticky_notes').update(payload).eq('id', note.id).select().maybeSingle();
      setSaving(false);
      if (error) { setErr(error.message); return; }
      onSaved(data as Note, false);
    } else {
      const maxPos = 0; // will be fetched server-side via default
      const { data, error } = await supabase
        .from('sticky_notes')
        .insert({
          ...payload,
          position:   maxPos,
          created_by: userId,
          tenant_id:  tenantId,
        })
        .select()
        .single();
      setSaving(false);
      if (error) { setErr(error.message); return; }
      onSaved(data as Note, true);
    }
  }

  const sel = getColor(color);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        className="relative w-full max-w-md rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        style={{ background: sel.bg, border: `2px solid ${sel.border}` }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: `1px solid ${sel.border}`, background: sel.bg }}>
          <h3 className="text-sm font-bold" style={{ color: sel.text }}>
            {isEdit ? 'Edit Note' : 'New Sticky Note'}
          </h3>
          <button onClick={onClose} type="button"
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:opacity-70"
            style={{ background: sel.border + '60', color: sel.text }}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3" style={{ background: sel.bg }}>
          {err && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {err}
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: sel.text, opacity: 0.7 }}>
              Title <span className="font-normal opacity-60">(optional)</span>
            </label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Add a title…"
              className="w-full rounded-xl py-2 px-3 text-sm font-semibold outline-none transition-all placeholder-opacity-40"
              style={{
                background: sel.border + '40',
                border: `1px solid ${sel.border}`,
                color: sel.text,
              }}
            />
          </div>

          {/* Content */}
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: sel.text, opacity: 0.7 }}>
              Note Content <span className="text-red-500">*</span>
            </label>
            <textarea
              ref={contentRef}
              value={content}
              onChange={e => { setContent(e.target.value); setErr(''); }}
              placeholder="Write your note here…"
              rows={5}
              className="w-full rounded-xl py-2.5 px-3 text-sm outline-none resize-none transition-all leading-relaxed"
              style={{
                background: sel.border + '30',
                border: `1px solid ${sel.border}`,
                color: sel.text,
              }}
            />
          </div>

          {/* Color picker */}
          <div>
            <label className="block text-xs font-semibold mb-2" style={{ color: sel.text, opacity: 0.7 }}>Color</label>
            <div className="flex gap-2 flex-wrap">
              {COLORS.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  title={c.label}
                  className="w-7 h-7 rounded-full transition-all"
                  style={{
                    background: c.bg,
                    border: `2px solid ${color === c.id ? c.dot : c.border}`,
                    outline: color === c.id ? `3px solid ${c.dot}40` : 'none',
                    outlineOffset: 2,
                    transform: color === c.id ? 'scale(1.15)' : 'scale(1)',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Options row */}
          <div className="flex items-center gap-3">
            {/* Pin toggle */}
            <button
              type="button"
              onClick={() => setPinned(v => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
              style={{
                background: pinned ? sel.dot + '20' : sel.border + '40',
                border: `1px solid ${pinned ? sel.dot : sel.border}`,
                color: pinned ? sel.dot : sel.text,
              }}
            >
              {pinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
              {pinned ? 'Pinned' : 'Unpinned'}
            </button>

            {/* Priority */}
            <select
              value={priority}
              onChange={e => setPriority(e.target.value)}
              className="flex-1 rounded-xl py-1.5 px-2.5 text-xs font-semibold outline-none transition-all"
              style={{
                background: sel.border + '40',
                border: `1px solid ${sel.border}`,
                color: sel.text,
              }}
            >
              <option value="">No Priority</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 flex gap-2 shrink-0" style={{ borderTop: `1px solid ${sel.border}`, background: sel.bg }}>
          <button
            onClick={handleSave}
            disabled={saving}
            className={cn('flex-1 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2',
              saving && 'opacity-60 cursor-not-allowed')}
            style={{ background: sel.dot, color: '#fff' }}
          >
            {saving
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              : isEdit ? 'Save Changes' : 'Save Note'}
          </button>
          <button
            onClick={onClose}
            type="button"
            disabled={saving}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors"
            style={{ background: sel.border + '60', color: sel.text, opacity: saving ? 0.4 : 1 }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Note Card ─────────────────────────────────────────────────────────────────

interface NoteCardProps {
  note: Note;
  onEdit: (n: Note) => void;
  onDelete: (n: Note) => void;
  onTogglePin: (n: Note) => void;
  onToggleMinimize: (id: string) => void;
  minimized: boolean;
  dragging: boolean;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent, id: string) => void;
  onDragEnd: () => void;
  dropTarget: boolean;
}

function NoteCard({
  note, onEdit, onDelete, onTogglePin, onToggleMinimize, minimized,
  dragging, onDragStart, onDragOver, onDragEnd, dropTarget,
}: NoteCardProps) {
  const col = getColor(note.color);
  const pri = note.priority ? PRIORITY_LABELS[note.priority] : null;
  const [hover, setHover] = useState(false);

  return (
    <div
      draggable
      onDragStart={e => onDragStart(e, note.id)}
      onDragOver={e => onDragOver(e, note.id)}
      onDragEnd={onDragEnd}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={cn(
        'rounded-2xl flex flex-col transition-all duration-150 select-none',
        dragging && 'opacity-40 scale-95',
        dropTarget && 'ring-2',
      )}
      style={{
        background: col.bg,
        border: `2px solid ${dropTarget ? col.dot : col.border}`,
        boxShadow: hover && !dragging ? `0 8px 24px ${col.dot}25, 0 2px 8px rgba(0,0,0,0.02)` : '0 2px 8px rgba(0,0,0,0.015)',
        minHeight: minimized ? 'auto' : 160,
        ...(dropTarget ? { '--tw-ring-color': col.dot } as React.CSSProperties : {}),
      }}
    >
      {/* Card header */}
      <div className="flex items-start gap-1.5 px-3 pt-3 pb-1">
        {/* Drag handle */}
        <div className="cursor-grab active:cursor-grabbing mt-0.5 opacity-30 hover:opacity-70 transition-opacity shrink-0">
          <GripVertical className="w-3.5 h-3.5" style={{ color: col.text }} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {note.is_pinned && (
              <Pin className="w-3 h-3 shrink-0" style={{ color: col.dot }} />
            )}
            {note.title && (
              <p className="text-sm font-bold leading-tight truncate" style={{ color: col.text }}>
                {note.title}
              </p>
            )}
            {pri && (
              <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0', pri.cls)}>
                {pri.label}
              </span>
            )}
          </div>
        </div>

        {/* Action buttons */}
        <div className={cn('flex items-center gap-0.5 shrink-0 transition-opacity', hover ? 'opacity-100' : 'opacity-0')}>
          <button onClick={() => onTogglePin(note)} title={note.is_pinned ? 'Unpin' : 'Pin'}
            className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:opacity-80"
            style={{ background: col.border + '60', color: col.text }}>
            {note.is_pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
          <button onClick={() => onToggleMinimize(note.id)} title={minimized ? 'Expand' : 'Minimize'}
            className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:opacity-80"
            style={{ background: col.border + '60', color: col.text }}>
            {minimized ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          </button>
          <button onClick={() => onEdit(note)} title="Edit"
            className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:opacity-80"
            style={{ background: col.border + '60', color: col.text }}>
            <Edit3 className="w-3 h-3" />
          </button>
          <button onClick={() => onDelete(note)} title="Delete"
            className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:opacity-80"
            style={{ background: '#fecaca90', color: '#991b1b' }}>
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Content — hidden when minimized */}
      {!minimized && (
        <div
          className="px-3 pb-2 flex-1 cursor-pointer"
          onClick={() => onEdit(note)}
        >
          <p
            className="text-sm leading-relaxed whitespace-pre-wrap break-words"
            style={{ color: col.text, opacity: 0.85 }}
          >
            {note.content}
          </p>
        </div>
      )}

      {/* Footer */}
      <div
        className="px-3 pb-2.5 flex items-center justify-between gap-2 mt-auto"
        style={{ borderTop: minimized ? 'none' : `1px solid ${col.border}60` }}
      >
        <span className="text-[10px]" style={{ color: col.text, opacity: 0.45 }}>
          {minimized ? '' : new Date(note.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        </span>
        <div className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: col.dot }} />
          <span className="text-[10px] font-medium" style={{ color: col.text, opacity: 0.5 }}>
            {minimized ? new Date(note.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Main StickyNotes panel ────────────────────────────────────────────────────

export default function StickyNotes() {
  const { user, profile } = useAuth();
  const [notes, setNotes]             = useState<Note[]>([]);
  const [loading, setLoading]         = useState(true);
  const [modal, setModal]             = useState<Note | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const [search, setSearch]           = useState('');
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [minimized, setMinimized]     = useState<Set<string>>(new Set());
  const [dragId, setDragId]           = useState<string | null>(null);
  const [dropId, setDropId]           = useState<string | null>(null);

  const tenantId = profile?.tenant_id ?? null;
  const userId   = user?.id ?? null;

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from('sticky_notes')
      .select('*')
      .order('is_pinned', { ascending: false })
      .order('position',  { ascending: true })
      .order('created_at', { ascending: false });
    setNotes((data ?? []) as Note[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function handleSaved(saved: Note, isNew: boolean) {
    if (isNew) {
      setNotes(n => [saved, ...n]);
    } else {
      setNotes(n => n.map(x => x.id === saved.id ? saved : x));
    }
    setModal(null);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    await supabase.from('sticky_notes').delete().eq('id', deleteTarget.id);
    setNotes(n => n.filter(x => x.id !== deleteTarget.id));
    setDeleteTarget(null);
  }

  async function handleTogglePin(note: Note) {
    const updated = { ...note, is_pinned: !note.is_pinned, updated_at: new Date().toISOString() };
    setNotes(n => n.map(x => x.id === note.id ? updated : x));
    await supabase.from('sticky_notes').update({ is_pinned: updated.is_pinned }).eq('id', note.id);
    // Re-sort: pinned notes first
    setNotes(n => [...n].sort((a, b) => {
      if (a.is_pinned === b.is_pinned) return a.position - b.position;
      return a.is_pinned ? -1 : 1;
    }));
  }

  function toggleMinimize(id: string) {
    setMinimized(s => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  // ── Drag & drop ────────────────────────────────────────────────────────────

  const savingPositions = useRef(false);

  function onDragStart(e: React.DragEvent, id: string) {
    e.dataTransfer.effectAllowed = 'move';
    setDragId(id);
  }

  function onDragOver(e: React.DragEvent, id: string) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (id !== dragId) setDropId(id);
  }

  const onDragEnd = useCallback(() => {
    if (!dragId || !dropId || dragId === dropId) {
      setDragId(null); setDropId(null); return;
    }

    setNotes(prev => {
      const list = [...prev];
      const fromIdx = list.findIndex(n => n.id === dragId);
      const toIdx   = list.findIndex(n => n.id === dropId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      const reindexed = list.map((n, i) => ({ ...n, position: i }));

      // Persist new positions async
      if (!savingPositions.current) {
        savingPositions.current = true;
        const updates = reindexed.map(n =>
          supabase.from('sticky_notes').update({ position: n.position }).eq('id', n.id)
        );
        Promise.all(updates).finally(() => { savingPositions.current = false; });
      }

      return reindexed;
    });

    setDragId(null); setDropId(null);
  }, [dragId, dropId]);

  // ── Filter ─────────────────────────────────────────────────────────────────

  const filtered = notes.filter(n => {
    const q = search.toLowerCase();
    const matchesSearch = !q ||
      (n.title ?? '').toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q);
    const matchesColor = !colorFilter || n.color === colorFilter;
    return matchesSearch && matchesColor;
  });

  const pinned   = filtered.filter(n => n.is_pinned);
  const unpinned = filtered.filter(n => !n.is_pinned);

  return (
    <div className="space-y-4">
      {/* Modals */}
      {modal !== null && (
        <NoteModal
          note={modal === 'new' ? null : (modal as Note)}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
          tenantId={tenantId}
          userId={userId}
        />
      )}
      {deleteTarget && (
        <ConfirmDelete
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {/* Panel header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <StickyNote className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">Sticky Notes</h2>
          {notes.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-dark-800 text-dark-400 border border-dark-700/50 font-medium">
              {notes.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Color filter */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setColorFilter(null)}
              className={cn('w-5 h-5 rounded-full transition-all border-2', !colorFilter ? 'border-white scale-110' : 'border-transparent hover:border-dark-500')}
              style={{ background: '#374151' }}
              title="All colors"
            />
            {COLORS.map(c => (
              <button key={c.id}
                onClick={() => setColorFilter(colorFilter === c.id ? null : c.id)}
                title={c.label}
                className="w-4 h-4 rounded-full transition-all border-2"
                style={{
                  background: c.bg,
                  borderColor: colorFilter === c.id ? c.dot : 'transparent',
                  transform: colorFilter === c.id ? 'scale(1.2)' : 'scale(1)',
                }}
              />
            ))}
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-dark-500" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search notes…"
              className="w-40 bg-dark-800/60 border border-dark-700/50 rounded-xl py-1.5 pl-7 pr-3 text-xs text-white placeholder-dark-600 outline-none focus:border-dark-600 transition-all"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-dark-500 hover:text-white">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Add button */}
          <button
            onClick={() => setModal('new')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-dark-950 text-xs font-bold transition-colors shadow-lg shadow-amber-900/20"
          >
            <Plus className="w-3.5 h-3.5" /> Add Note
          </button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-10">
          <div className="w-5 h-5 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin" />
        </div>
      )}

      {/* Empty state */}
      {!loading && notes.length === 0 && (
        <div className="text-center py-10 bg-dark-900/50 border border-dashed border-dark-700/50 rounded-2xl">
          <StickyNote className="w-10 h-10 text-dark-700 mx-auto mb-3" />
          <p className="text-sm font-semibold text-dark-400">No notes yet</p>
          <p className="text-xs text-dark-600 mt-1">Click "Add Note" to create your first sticky note</p>
          <button onClick={() => setModal('new')}
            className="mt-4 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-dark-950 text-xs font-bold transition-colors">
            + Create First Note
          </button>
        </div>
      )}

      {/* No results */}
      {!loading && notes.length > 0 && filtered.length === 0 && (
        <div className="text-center py-6 bg-dark-900/40 border border-dark-700/40 rounded-2xl">
          <p className="text-sm text-dark-500">No notes match your search.</p>
          <button onClick={() => { setSearch(''); setColorFilter(null); }}
            className="mt-2 text-xs text-amber-400 hover:text-amber-300 transition-colors">
            Clear filters
          </button>
        </div>
      )}

      {/* Pinned section */}
      {!loading && pinned.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Pin className="w-3 h-3 text-dark-500" />
            <span className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider">Pinned</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {pinned.map(n => (
              <NoteCard
                key={n.id} note={n}
                onEdit={setModal} onDelete={setDeleteTarget}
                onTogglePin={handleTogglePin}
                onToggleMinimize={toggleMinimize}
                minimized={minimized.has(n.id)}
                dragging={dragId === n.id}
                dropTarget={dropId === n.id}
                onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
              />
            ))}
          </div>
        </div>
      )}

      {/* Unpinned notes */}
      {!loading && unpinned.length > 0 && (
        <div className="space-y-2">
          {pinned.length > 0 && (
            <div className="flex items-center gap-1.5">
              <StickyNote className="w-3 h-3 text-dark-600" />
              <span className="text-[10px] font-semibold text-dark-600 uppercase tracking-wider">Notes</span>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {unpinned.map(n => (
              <NoteCard
                key={n.id} note={n}
                onEdit={setModal} onDelete={setDeleteTarget}
                onTogglePin={handleTogglePin}
                onToggleMinimize={toggleMinimize}
                minimized={minimized.has(n.id)}
                dragging={dragId === n.id}
                dropTarget={dropId === n.id}
                onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
