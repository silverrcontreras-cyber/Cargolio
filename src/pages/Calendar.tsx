import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../lib/auth';
import {
  ChevronLeft, ChevronRight, Plus, X, Clock, Trash2,
  Bell, FileText, DollarSign, Calendar as CalendarIcon,
  Save, Loader as Loader2, StickyNote as StickyNoteIcon,
  Pin, PinOff, ChevronDown, ChevronUp, Copy, Palette, Truck,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import ScheduledOrderPanel, { type ScheduledOrder } from '../components/ScheduledOrderPanel';

// ── Types ─────────────────────────────────────────────────────────────────────

type EventType = 'general' | 'payday' | 'vendor_payment' | 'reminder' | 'memo' | 'delivery';
type CalView = 'month' | 'year';

interface CalEvent {
  id: string;
  title: string;
  description: string | null;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  event_type: EventType;
  vendor_name: string | null;
  reminder_enabled: boolean;
  reminder_minutes: number;
  created_at: string;
}

interface EventForm {
  title: string;
  description: string;
  event_date: string;
  start_time: string;
  end_time: string;
  event_type: EventType;
  vendor_name: string;
  reminder_enabled: boolean;
  reminder_minutes: number;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const EVENT_TYPE_OPTIONS: { value: EventType; label: string; icon: React.ElementType }[] = [
  { value: 'general',        label: 'General',        icon: CalendarIcon },
  { value: 'payday',         label: 'Payday',          icon: DollarSign  },
  { value: 'vendor_payment', label: 'Vendor Payment',  icon: FileText    },
  { value: 'reminder',       label: 'Reminder',        icon: Bell        },
  { value: 'memo',           label: 'Memo / Note',     icon: FileText    },
  { value: 'delivery',       label: 'Scheduled Delivery', icon: Truck    },
];

type ColorCfg = { bar: string; badge: string; card: string };

const COLORS: Record<EventType, ColorCfg> = {
  general:        { bar: 'bg-blue-500',    badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',          card: 'bg-blue-500'    },
  payday:         { bar: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', card: 'bg-emerald-500' },
  vendor_payment: { bar: 'bg-orange-500',  badge: 'bg-orange-500/15 text-orange-300 border-orange-500/30',   card: 'bg-orange-500'  },
  reminder:       { bar: 'bg-amber-500',   badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',       card: 'bg-amber-500'   },
  memo:           { bar: 'bg-cyan-500',    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',          card: 'bg-cyan-500'    },
  delivery:       { bar: 'bg-blue-500',    badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',          card: 'bg-blue-500'    },
};

const EMPTY_FORM: EventForm = {
  title: '', description: '', event_date: '', start_time: '', end_time: '',
  event_type: 'general', vendor_name: '', reminder_enabled: false, reminder_minutes: 30,
};

// ── Sticky note types ─────────────────────────────────────────────────────────

interface StickyNoteData {
  id: string;
  title: string | null;
  content: string;
  color: NoteColor;
  position: number;
  pos_x: number;
  pos_y: number;
  width: number;
  height: number;
  is_pinned: boolean;
  minimized: boolean;
  created_at: string;
  updated_at: string;
  tenant_id: string | null;
}

type NoteColor = 'yellow' | 'blue' | 'orange' | 'purple' | 'black' | 'white' | 'red';

interface NoteColorDef {
  key: NoteColor;
  label: string;
  swatch: string;
  bg: string;
  text: string;
  tape: string;
  dateText: string;
  ph: string;
}

const NOTE_COLOR_DEFS: NoteColorDef[] = [
  { key: 'yellow', label: 'Yellow', swatch: '#FDE047', bg: 'from-yellow-300 to-yellow-400', text: 'text-yellow-950',  tape: 'bg-yellow-200/60', dateText: 'text-yellow-800/60', ph: 'placeholder-yellow-800/40' },
  { key: 'blue',   label: 'Blue',   swatch: '#3B82F6', bg: 'from-blue-400 to-blue-600',     text: 'text-white',      tape: 'bg-blue-300/40',   dateText: 'text-blue-100/60',   ph: 'placeholder-blue-200/50'   },
  { key: 'orange', label: 'Orange', swatch: '#F97316', bg: 'from-orange-400 to-orange-500', text: 'text-white',      tape: 'bg-orange-300/40', dateText: 'text-orange-100/60', ph: 'placeholder-orange-200/50' },
  { key: 'purple', label: 'Purple', swatch: '#A855F7', bg: 'from-purple-400 to-purple-600', text: 'text-white',      tape: 'bg-purple-300/40', dateText: 'text-purple-100/60', ph: 'placeholder-purple-200/50' },
  { key: 'black',  label: 'Black',  swatch: '#1F2937', bg: 'from-gray-800 to-gray-950',     text: 'text-gray-100',   tape: 'bg-gray-700/60',   dateText: 'text-gray-400/70',   ph: 'placeholder-gray-500/60'   },
  { key: 'white',  label: 'White',  swatch: '#F9FAFB', bg: 'from-gray-50 to-gray-100',      text: 'text-gray-800',   tape: 'bg-gray-300/60',   dateText: 'text-gray-400/70',   ph: 'placeholder-gray-400/60'   },
  { key: 'red',    label: 'Red',    swatch: '#EF4444', bg: 'from-red-400 to-red-600',       text: 'text-white',      tape: 'bg-red-300/40',    dateText: 'text-red-100/60',    ph: 'placeholder-red-200/50'    },
];

const NOTE_COLOR_MAP = Object.fromEntries(NOTE_COLOR_DEFS.map(d => [d.key, d])) as Record<NoteColor, NoteColorDef>;

const NOTE_DEFAULT_W = 220;
const NOTE_DEFAULT_H = 190;

// ── Helpers ───────────────────────────────────────────────────────────────────

function calDays(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  let dow = first.getDay();
  dow = dow === 0 ? 6 : dow - 1; // Mon=0, Sun=6
  const start = new Date(year, month, 1 - dow);
  return Array.from({ length: 42 }, (_, i) =>
    new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  );
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtTime(t: string | null): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ap}`;
}

// ── Toggle ────────────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle}
      className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors',
        on ? 'bg-blue-500' : 'bg-dark-700')}>
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
        on ? 'translate-x-4' : 'translate-x-0')} />
    </button>
  );
}

// ── Event Modal ───────────────────────────────────────────────────────────────

function EventModal({ initial, onSave, onDelete, onClose }: {
  initial: Partial<EventForm> & { id?: string };
  onSave: (form: EventForm, id?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<EventForm>({ ...EMPTY_FORM, ...initial });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function set<K extends keyof EventForm>(k: K, v: EventForm[K]) {
    setForm(p => ({ ...p, [k]: v }));
  }

  async function handleSave() {
    if (!form.title.trim()) { setErr('Title is required'); return; }
    if (!form.event_date)   { setErr('Date is required');  return; }
    setErr(null);
    setSaving(true);
    await onSave(form, initial.id);
    setSaving(false);
  }

  async function handleDelete() {
    if (!initial.id || !onDelete) return;
    setDeleting(true);
    await onDelete(initial.id);
    setDeleting(false);
  }

  const isEdit = !!initial.id;

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/75 backdrop-blur-sm px-4">
      <div className="bg-[#07080a] border border-[#1e2836] rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836] shrink-0">
          <h2 className="text-sm font-bold text-white">{isEdit ? 'Edit Event' : 'New Event'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-dark-400 hover:text-white hover:bg-[#1e2836] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-4">
          {err && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{err}</p>
          )}

          {/* Title */}
          <div>
            <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Title *</label>
            <input value={form.title} onChange={e => set('title', e.target.value)}
              placeholder="Event title..."
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 px-3.5 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/20 transition-all" />
          </div>

          {/* Type */}
          <div>
            <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Event Type</label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {EVENT_TYPE_OPTIONS.map(({ value, label }) => (
                <button key={value} type="button" onClick={() => set('event_type', value)}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-all text-left',
                    form.event_type === value
                      ? cn(COLORS[value].badge, 'border-opacity-50')
                      : 'bg-[#0d1117] border-[#1e2836] text-dark-400 hover:bg-[#1e2836]',
                  )}>
                  <span className={cn('w-2 h-2 rounded-full shrink-0', COLORS[value].bar)} />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Date + Start Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Date *</label>
              <input type="date" value={form.event_date} onChange={e => set('event_date', e.target.value)}
                className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-blue-500/60 transition-all" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Start Time</label>
              <input type="time" value={form.start_time} onChange={e => set('start_time', e.target.value)}
                className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-blue-500/60 transition-all" />
            </div>
          </div>

          {/* End Time */}
          <div>
            <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">End Time</label>
            <input type="time" value={form.end_time} onChange={e => set('end_time', e.target.value)}
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 px-3.5 text-sm text-white outline-none focus:border-blue-500/60 transition-all" />
          </div>

          {/* Vendor name — visible only for vendor_payment */}
          {form.event_type === 'vendor_payment' && (
            <div>
              <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Vendor Name</label>
              <input value={form.vendor_name} onChange={e => set('vendor_name', e.target.value)}
                placeholder="Vendor / company name..."
                className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 px-3.5 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/60 transition-all" />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider block mb-1.5">Notes / Description</label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={3}
              placeholder="Add memos, notes, or details…"
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl py-2.5 px-3.5 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/60 transition-all resize-none" />
          </div>

          {/* Reminder */}
          <div className="p-3 bg-[#0d1117] rounded-xl border border-[#1e2836] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <p className="text-sm font-medium text-dark-200">Enable Reminder</p>
              </div>
              <Toggle on={form.reminder_enabled} onToggle={() => set('reminder_enabled', !form.reminder_enabled)} />
            </div>
            {form.reminder_enabled && (
              <div>
                <label className="text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1">
                  Remind me (minutes before)
                </label>
                <input type="number" min={5} step={5} value={form.reminder_minutes}
                  onChange={e => set('reminder_minutes', parseInt(e.target.value) || 30)}
                  className="w-full bg-[#07080a] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white outline-none focus:border-blue-500/60 transition-all" />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 px-6 py-4 border-t border-[#1e2836] shrink-0">
          {isEdit && onDelete && (
            <button onClick={handleDelete} disabled={deleting}
              className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50">
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            </button>
          )}
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-[#0d1117] border border-[#1e2836] text-dark-300 text-sm font-medium hover:bg-[#1e2836] transition-colors">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {isEdit ? 'Update' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Sticky Note Card ──────────────────────────────────────────────────────────

function StickyNoteCard({
  note,
  onUpdate,
  onDelete,
  onDuplicate,
}: {
  note: StickyNoteData;
  onUpdate: (id: string, patch: Partial<StickyNoteData>) => void;
  onDelete: (id: string) => void;
  onDuplicate: (note: StickyNoteData) => void;
}) {
  const c = NOTE_COLOR_MAP[note.color] ?? NOTE_COLOR_MAP.yellow;
  const [showColorPicker, setShowColorPicker] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function scheduleSave(patch: Partial<StickyNoteData>) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => onUpdate(note.id, patch), 500);
  }

  return (
    <div className="sticky-note-enter group flex flex-col h-full">
      {/* Tape strip */}
      <div className="flex justify-center shrink-0 -mb-px">
        <div className={cn('h-2 w-12 rounded-b-full', c.tape)} />
      </div>

      {/* Card body */}
      <div
        className={cn(
          'flex-1 bg-gradient-to-br rounded-[4px] shadow-[3px_5px_16px_rgba(0,0,0,0.01)] flex flex-col overflow-hidden',
          c.bg,
        )}
      >
        {/* Title bar */}
        <div className="flex items-center gap-0.5 px-2.5 pt-2 pb-1 shrink-0">
          {note.is_pinned && <Pin className={cn('w-2.5 h-2.5 shrink-0 mr-0.5', c.text)} style={{ opacity: 0.6 }} />}
          {note.title && (
            <span className={cn('text-[11px] font-bold flex-1 truncate', c.text)} style={{ opacity: 0.9 }}>
              {note.title}
            </span>
          )}
          {/* Action buttons — appear on hover */}
          <div className="flex items-center gap-0.5 ml-auto opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => { onUpdate(note.id, { is_pinned: !note.is_pinned }); scheduleSave({ is_pinned: !note.is_pinned }); }}
              title={note.is_pinned ? 'Unpin' : 'Pin'}
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-black/10 transition-colors"
            >
              {note.is_pinned ? <PinOff className={cn('w-2.5 h-2.5', c.text)} /> : <Pin className={cn('w-2.5 h-2.5', c.text)} />}
            </button>
            <button
              onClick={() => { onUpdate(note.id, { minimized: !note.minimized }); scheduleSave({ minimized: !note.minimized }); }}
              title={note.minimized ? 'Expand' : 'Collapse'}
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-black/10 transition-colors"
            >
              {note.minimized ? <ChevronDown className={cn('w-2.5 h-2.5', c.text)} /> : <ChevronUp className={cn('w-2.5 h-2.5', c.text)} />}
            </button>
            <button
              onClick={() => setShowColorPicker(p => !p)}
              title="Change color"
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-black/10 transition-colors relative"
            >
              <Palette className={cn('w-2.5 h-2.5', c.text)} />
              {showColorPicker && (
                <div
                  className="absolute top-6 right-0 z-50 flex gap-1 p-1.5 rounded-lg bg-[#0d1117] border border-[#1e2836] shadow-2xl"
                  onClick={e => e.stopPropagation()}
                >
                  {NOTE_COLOR_DEFS.map(col => (
                    <button
                      key={col.key}
                      title={col.label}
                      onClick={() => { onUpdate(note.id, { color: col.key }); scheduleSave({ color: col.key }); setShowColorPicker(false); }}
                      className="w-4 h-4 rounded-full border-2 transition-transform hover:scale-125"
                      style={{ background: col.swatch, borderColor: note.color === col.key ? '#fff' : 'transparent' }}
                    />
                  ))}
                </div>
              )}
            </button>
            <button
              onClick={() => onDuplicate(note)}
              title="Duplicate"
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-black/10 transition-colors"
            >
              <Copy className={cn('w-2.5 h-2.5', c.text)} />
            </button>
            <button
              onClick={() => onDelete(note.id)}
              title="Delete"
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-red-500/30 transition-colors"
            >
              <X className="w-2.5 h-2.5 text-red-600" />
            </button>
          </div>
        </div>

        {/* Content */}
        {!note.minimized && (
          <div className="flex-1 px-2.5 pb-1 min-h-0">
            <textarea
              ref={textareaRef}
              value={note.content}
              onChange={e => {
                onUpdate(note.id, { content: e.target.value });
                scheduleSave({ content: e.target.value });
              }}
              placeholder="Write a note…"
              className={cn(
                'w-full h-full bg-transparent resize-none outline-none text-[12px] leading-[1.65] font-medium',
                c.text, c.ph,
              )}
              style={{ minHeight: 80 }}
            />
          </div>
        )}

        {/* Footer */}
        <div className={cn('px-2.5 pb-2.5 flex items-center justify-between shrink-0', note.minimized ? 'pt-1.5' : 'pt-1')}>
          <span className={cn('text-[9px] font-medium', c.dateText)}>
            {new Date(note.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            {NOTE_COLOR_DEFS.map(col => (
              <button
                key={col.key}
                onClick={() => { onUpdate(note.id, { color: col.key }); scheduleSave({ color: col.key }); }}
                className="w-2.5 h-2.5 rounded-full border transition-transform hover:scale-125"
                style={{ background: col.swatch, borderColor: note.color === col.key ? '#fff' : 'transparent' }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Delete Confirm Modal ──────────────────────────────────────────────────────

function StickyDeleteConfirm({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onCancel(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-xs p-5 shadow-2xl">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
            <Trash2 className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Delete this note permanently?</h3>
            <p className="text-xs text-dark-400 mt-1">This action cannot be undone.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={onCancel}
            className="flex-1 py-2 rounded-xl text-xs font-semibold text-dark-300 bg-dark-800 hover:bg-dark-700 transition-colors">
            Cancel
          </button>
          <button onClick={onConfirm}
            className="flex-1 py-2 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-500 transition-colors">
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

// ── New Note Modal ────────────────────────────────────────────────────────────

interface NewNoteModalProps {
  activeColor: NoteColor;
  onClose: () => void;
  onCreate: (content: string, title: string, color: NoteColor) => Promise<boolean>;
}

function NewNoteModal({ activeColor, onClose, onCreate }: NewNoteModalProps) {
  const [color, setColor] = useState<NoteColor>(activeColor);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const c = NOTE_COLOR_MAP[color];

  async function handleCreate() {
    if (!content.trim()) return;
    console.log('[StickyNotes] handleCreate called, content length:', content.trim().length);
    setSaving(true);
    setSaveErr('');
    const ok = await onCreate(content.trim(), title.trim(), color);
    setSaving(false);
    if (ok) {
      console.log('[StickyNotes] note created successfully, closing modal');
      onClose();
    } else {
      console.warn('[StickyNotes] note creation failed, keeping modal open');
      setSaveErr('Failed to save — check console for details.');
    }
  }

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative w-full max-w-sm rounded-[4px] shadow-2xl flex flex-col overflow-hidden"
        style={{ transform: 'rotate(-0.5deg)' }}
      >
        {/* Tape strip */}
        <div className={cn('h-2 w-14 mx-auto rounded-b-full shrink-0 z-10 relative', c.tape)} />

        {/* Body */}
        <div className={cn('bg-gradient-to-br flex flex-col', c.bg)}>
          {/* Title input */}
          <div className="px-4 pt-2 pb-1">
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Title (optional)…"
              className={cn('w-full bg-transparent border-b border-black/10 py-1 text-[13px] font-bold outline-none placeholder-opacity-40', c.text, c.ph)}
            />
          </div>

          {/* Content textarea */}
          <div className="px-4 pb-3">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="Write your note here…"
              rows={7}
              className={cn('w-full bg-transparent resize-none outline-none text-[13px] leading-relaxed font-medium', c.text, c.ph)}
            />
          </div>

          {/* Color picker */}
          <div className="px-4 pb-3 flex items-center gap-2 flex-wrap">
            {NOTE_COLOR_DEFS.map(col => (
              <button
                key={col.key}
                type="button"
                title={col.label}
                onClick={() => setColor(col.key)}
                className="w-5 h-5 rounded-full border-2 transition-transform hover:scale-125"
                style={{
                  background: col.swatch,
                  borderColor: color === col.key ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.15)',
                  transform: color === col.key ? 'scale(1.25)' : 'scale(1)',
                }}
              />
            ))}
          </div>

          {/* Footer actions */}
          <div className="px-4 pb-4 flex flex-col gap-2">
            {saveErr && (
              <p className="text-[11px] font-semibold text-red-700 bg-red-100/60 rounded px-2 py-1">{saveErr}</p>
            )}
            <div className="flex items-center gap-2">
            <button
              onClick={handleCreate}
              disabled={saving || !content.trim()}
              className={cn(
                'flex-1 py-2 rounded-[3px] text-xs font-bold transition-all flex items-center justify-center gap-1.5',
                'bg-black/20 hover:bg-black/30 disabled:opacity-40 disabled:cursor-not-allowed',
                c.text,
              )}
            >
              {saving
                ? <><span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" /> Saving…</>
                : 'Post It'}
            </button>
            <button
              onClick={onClose}
              type="button"
              disabled={saving}
              className={cn('px-4 py-2 rounded-[3px] text-xs font-semibold transition-all bg-black/10 hover:bg-black/20', c.text)}
            >
              Back
            </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const LS_KEY = 'cargolio_sticky_notes_local';

function lsLoadNotes(): StickyNoteData[] {
  try { return JSON.parse(localStorage.getItem(LS_KEY) ?? '[]'); } catch { return []; }
}
function lsSaveNote(note: StickyNoteData) {
  try {
    const existing = lsLoadNotes();
    localStorage.setItem(LS_KEY, JSON.stringify([...existing, note]));
  } catch { /* ignore */ }
}
function lsDeleteNote(id: string) {
  try {
    const existing = lsLoadNotes().filter(n => n.id !== id);
    localStorage.setItem(LS_KEY, JSON.stringify(existing));
  } catch { /* ignore */ }
}
function lsUpdateNote(id: string, patch: Partial<StickyNoteData>) {
  try {
    const existing = lsLoadNotes().map(n => n.id === id ? { ...n, ...patch } : n);
    localStorage.setItem(LS_KEY, JSON.stringify(existing));
  } catch { /* ignore */ }
}

// ── Sticky Notes Section ──────────────────────────────────────────────────────

function StickyNotesSection() {
  const { user, profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const userId   = user?.id ?? null;

  const [notes, setNotes] = useState<StickyNoteData[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [activeColor, setActiveColor] = useState<NoteColor>('yellow');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      console.log('[StickyNotes] loading notes, tenantId:', tenantId, 'userId:', userId);
      const { data, error } = await supabase
        .from('sticky_notes')
        .select('*')
        .order('is_pinned', { ascending: false })
        .order('position', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) {
        console.error('[StickyNotes] load failed, falling back to localStorage:', error.message);
        setNotes(lsLoadNotes());
      } else {
        // Merge DB notes with any localStorage-only notes (offline fallback notes)
        const dbIds = new Set((data ?? []).map((n: StickyNoteData) => n.id));
        const localOnly = lsLoadNotes().filter(n => !dbIds.has(n.id));
        setNotes([...(data ?? []) as StickyNoteData[], ...localOnly]);
      }
      setLoading(false);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addNote(content: string, title: string, color: NoteColor): Promise<boolean> {
    if (adding) return false;
    setAdding(true);
    console.log('[StickyNotes] addNote called — tenantId:', tenantId, 'userId:', userId);

    const insertPayload: Record<string, unknown> = {
      content,
      title: title || null,
      color,
      position: notes.length,
      pos_x: 0,
      pos_y: 0,
      width: NOTE_DEFAULT_W,
      height: NOTE_DEFAULT_H,
      is_pinned: false,
      minimized: false,
      created_by: userId,
    };
    // Only set tenant_id if we have one — column is now nullable
    if (tenantId) insertPayload.tenant_id = tenantId;

    console.log('[StickyNotes] inserting payload:', insertPayload);
    const { data, error } = await supabase
      .from('sticky_notes')
      .insert(insertPayload)
      .select()
      .single();
    setAdding(false);

    if (error) {
      console.error('[StickyNotes] Supabase insert failed:', error.code, error.message, error);
      console.warn('[StickyNotes] falling back to localStorage');
      // localStorage fallback — create a local note so the user isn't blocked
      const localNote: StickyNoteData = {
        id: `local_${Date.now()}`,
        title: title || null,
        content,
        color,
        position: notes.length,
        pos_x: 0,
        pos_y: 0,
        width: NOTE_DEFAULT_W,
        height: NOTE_DEFAULT_H,
        is_pinned: false,
        minimized: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tenant_id: tenantId,
      };
      lsSaveNote(localNote);
      setNotes(prev => [...prev, localNote]);
      return true; // success via localStorage
    }

    console.log('[StickyNotes] insert succeeded, data:', data);
    setNotes(prev => [...prev, data as StickyNoteData]);
    return true;
  }

  const updateNote = useCallback((id: string, patch: Partial<StickyNoteData>) => {
    setNotes(prev => prev.map(n => n.id === id ? { ...n, ...patch, updated_at: new Date().toISOString() } : n));
  }, []);

  async function persistNote(id: string, patch: Partial<StickyNoteData>) {
    if (id.startsWith('local_')) { lsUpdateNote(id, patch); return; }
    await supabase.from('sticky_notes').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
  }

  // updateNote for immediate UI + schedule DB save
  const handleUpdate = useCallback((id: string, patch: Partial<StickyNoteData>) => {
    updateNote(id, patch);
    // DB persist is handled by the card's debounced scheduleSave calling onUpdate
    // but onUpdate here is just UI — we need to also write to DB from card
    // Actually we pass this onUpdate to the card which calls it for both UI and DB
    persistNote(id, patch);
  }, [updateNote]);

  async function duplicateNote(note: StickyNoteData) {
    const { data, error } = await supabase
      .from('sticky_notes')
      .insert({
        content: note.content,
        title: note.title,
        color: note.color,
        position: notes.length,
        pos_x: 0,
        pos_y: 0,
        width: note.width,
        height: note.height,
        is_pinned: false,
        minimized: note.minimized,
        tenant_id: tenantId,
        created_by: userId,
      })
      .select()
      .single();
    if (error) {
      console.error('[StickyNotes] duplicate failed:', error.message, error);
    } else if (data) {
      setNotes(prev => [...prev, data as StickyNoteData]);
    }
  }

  async function confirmDelete() {
    if (!deleteId) return;
    if (deleteId.startsWith('local_')) {
      lsDeleteNote(deleteId);
    } else {
      await supabase.from('sticky_notes').delete().eq('id', deleteId);
    }
    setNotes(prev => prev.filter(n => n.id !== deleteId));
    setDeleteId(null);
  }

  const activeDef = NOTE_COLOR_MAP[activeColor];

  return (
    <div className="mt-6 pt-6 border-t border-blue-500/40">

      {deleteId && (
        <StickyDeleteConfirm
          onConfirm={confirmDelete}
          onCancel={() => setDeleteId(null)}
        />
      )}

      {modalOpen && (
        <NewNoteModal
          activeColor={activeColor}
          onClose={() => setModalOpen(false)}
          onCreate={addNote}
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <StickyNoteIcon className="w-4 h-4 text-yellow-400" />
          <h2 className="text-sm font-bold text-dark-300">Sticky Notes</h2>
          {notes.length > 0 && (
            <span className="text-[10px] text-dark-600 font-medium">
              {notes.length} note{notes.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Color picker strip */}
          <div className="flex items-center gap-1 px-2 py-1.5 rounded-full border border-[#1e2836] bg-[#0d1117]">
            {NOTE_COLOR_DEFS.map(({ key, swatch }) => (
              <button
                key={key}
                type="button"
                title={key}
                onClick={() => setActiveColor(key)}
                className={cn('w-3.5 h-3.5 rounded-full border transition-transform hover:scale-125', activeColor === key ? 'border-white scale-125' : 'border-transparent')}
                style={{ background: swatch }}
              />
            ))}
          </div>

          {/* Add button */}
          <button
            onClick={() => { console.log('[StickyNotes] + button clicked, opening modal'); setModalOpen(true); }}
            disabled={adding}
            title={`Add ${activeDef.label} note`}
            className="w-8 h-8 rounded-full bg-blue-500 hover:bg-blue-600 flex items-center justify-center text-white transition-all shadow-[0_0_14px_rgba(59,130,246,0.01)] hover:shadow-[0_0_20px_rgba(59,130,246,0.14)] hover:scale-110 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {adding
              ? <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              : <Plus className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Notes canvas */}
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-dark-600 py-8">
          <span className="w-3.5 h-3.5 border-2 border-dark-600 border-t-dark-400 rounded-full animate-spin" />
          Loading notes…
        </div>
      ) : notes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 gap-3 text-center border border-dashed border-[#1e2836] rounded-xl">
          <div className="w-12 h-12 rounded-xl bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center">
            <StickyNoteIcon className="w-6 h-6 text-yellow-400/50" />
          </div>
          <div>
            <p className="text-sm font-semibold text-dark-400">No notes yet</p>
            <p className="text-xs text-dark-600 mt-1">Click the <span className="text-blue-400 font-bold">+</span> button to create your first sticky note</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-5 p-1">
          {notes.map(note => (
            <div
              key={note.id}
              className="w-[220px] h-[220px] shrink-0 hover:scale-[1.02] transition-transform duration-150"
            >
              <StickyNoteCard
                note={note}
                onUpdate={handleUpdate}
                onDelete={setDeleteId}
                onDuplicate={duplicateNote}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

// A thin calendar-facing view of a scheduled delivery
interface DeliveryCalItem {
  kind: 'delivery';
  id: string;
  dateStr: string;    // YYYY-MM-DD from scheduled_at
  time: string | null;
  title: string;
  order: ScheduledOrder;
}

type ModalState = { open: false } | { open: true; event?: CalEvent; defaultDate?: string };

export default function Calendar() {
  const today = new Date();
  const [year, setYear]   = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [view, setView]   = useState<CalView>('month');
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [deliveryOrders, setDeliveryOrders] = useState<ScheduledOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<ModalState>({ open: false });
  const [orderPanel, setOrderPanel] = useState<ScheduledOrder | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    async function loadAll() {
      setLoading(true);
      const [evRes, ordRes] = await Promise.all([
        supabase.from('calendar_events').select('*').order('event_date'),
        supabase
          .from('delivery_orders')
          .select('id,shipment_number,order_number,status,scheduled_at,deliver_by,estimated_delivery,vendor_company,pickup_contact_name,pickup_contact_phone,pickup_contact_email,pickup_address,customer_name,customer_phone,recipient_name,recipient_phone,recipient_email,delivery_address,text_tracking_enabled,item_description,package_size,weight,quantity,special_instructions,attachment_url,customer_notes,internal_notes,priority,assigned_driver_name,created_at')
          .eq('status', 'scheduled')
          .not('scheduled_at', 'is', null)
          .order('scheduled_at', { ascending: true }),
      ]);
      setEvents(evRes.data ?? []);
      setDeliveryOrders((ordRes.data ?? []) as ScheduledOrder[]);
      setLoading(false);
    }

    loadAll();

    // Real-time: refresh delivery orders when any scheduled order is created/updated/deleted
    const ch = supabase.channel('calendar-deliveries-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_orders' }, async () => {
        const { data } = await supabase
          .from('delivery_orders')
          .select('id,shipment_number,order_number,status,scheduled_at,deliver_by,estimated_delivery,vendor_company,pickup_contact_name,pickup_contact_phone,pickup_contact_email,pickup_address,customer_name,customer_phone,recipient_name,recipient_phone,recipient_email,delivery_address,text_tracking_enabled,item_description,package_size,weight,quantity,special_instructions,attachment_url,customer_notes,internal_notes,priority,assigned_driver_name,created_at')
          .eq('status', 'scheduled')
          .not('scheduled_at', 'is', null)
          .order('scheduled_at', { ascending: true });
        setDeliveryOrders((data ?? []) as ScheduledOrder[]);
      })
      .subscribe();

    return () => { supabase.removeChannel(ch); };
  }, []);

  // Convert delivery orders to calendar items keyed by date string
  const deliveryByDate = deliveryOrders.reduce<Record<string, DeliveryCalItem[]>>((acc, ord) => {
    if (!ord.scheduled_at) return acc;
    const d = new Date(ord.scheduled_at);
    const ds = toDateStr(d);
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const item: DeliveryCalItem = {
      kind: 'delivery',
      id: ord.id,
      dateStr: ds,
      time,
      title: `${ord.shipment_number || ord.order_number} — ${ord.customer_name || 'Delivery'}`,
      order: ord,
    };
    (acc[ds] ??= []).push(item);
    return acc;
  }, {});

  async function saveEvent(form: EventForm, id?: string) {
    const payload = {
      title:            form.title.trim(),
      description:      form.description.trim() || null,
      event_date:       form.event_date,
      start_time:       form.start_time || null,
      end_time:         form.end_time   || null,
      event_type:       form.event_type,
      vendor_name:      form.vendor_name.trim() || null,
      reminder_enabled: form.reminder_enabled,
      reminder_minutes: form.reminder_minutes,
    };
    if (id) {
      const { data, error } = await supabase
        .from('calendar_events')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', id).select().maybeSingle();
      if (!error && data) setEvents(prev => prev.map(e => e.id === id ? data as CalEvent : e));
    } else {
      const { data, error } = await supabase
        .from('calendar_events').insert(payload).select().single();
      if (!error && data) setEvents(prev => [...prev, data as CalEvent]);
    }
    setModal({ open: false });
  }

  async function deleteEvent(id: string) {
    await supabase.from('calendar_events').delete().eq('id', id);
    setEvents(prev => prev.filter(e => e.id !== id));
    setModal({ open: false });
  }

  function prevMonth() {
    if (month === 0) { setMonth(11); setYear(y => y - 1); }
    else setMonth(m => m - 1);
  }
  function nextMonth() {
    if (month === 11) { setMonth(0); setYear(y => y + 1); }
    else setMonth(m => m + 1);
  }

  const days     = calDays(year, month);
  const todayStr = toDateStr(today);

  const byDate = events.reduce<Record<string, CalEvent[]>>((acc, ev) => {
    (acc[ev.event_date] ??= []).push(ev);
    return acc;
  }, {});

  const upcoming = events
    .filter(e => e.event_date >= todayStr)
    .sort((a, b) => a.event_date.localeCompare(b.event_date))
    .slice(0, 5);

  const upcomingDeliveries = deliveryOrders
    .filter(o => o.scheduled_at && o.scheduled_at >= new Date().toISOString());

  return (
    <div className="flex gap-5 min-h-0 pb-4">

      {/* ── Calendar area ── */}
      <div className="flex-1 min-w-0 space-y-4">

        {/* Page header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white">
              {MONTH_NAMES[month]} <span className="text-dark-400">{year}</span>
            </h1>
            <div className="flex items-center gap-1">
              <button onClick={prevMonth}
                className="w-7 h-7 rounded-lg bg-[#0d1117] border border-[#1e2836] flex items-center justify-center text-dark-300 hover:text-white hover:bg-[#1e2836] transition-colors">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button onClick={nextMonth}
                className="w-7 h-7 rounded-lg bg-[#0d1117] border border-[#1e2836] flex items-center justify-center text-dark-300 hover:text-white hover:bg-[#1e2836] transition-colors">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View toggle */}
            <div className="flex items-center gap-0.5 p-1 bg-[#0d1117] border border-[#1e2836] rounded-xl">
              {(['month', 'year'] as CalView[]).map(v => (
                <button key={v} onClick={() => setView(v)}
                  className={cn('px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all',
                    view === v ? 'bg-blue-500 text-white shadow-[0_0_10px_rgba(59,130,246,0.09)]' : 'text-dark-400 hover:text-white')}>
                  {v}
                </button>
              ))}
            </div>
            <button
              onClick={() => setModal({ open: true })}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-bold transition-colors shadow-[0_0_16px_rgba(59,130,246,0.01)]">
              <Plus className="w-3.5 h-3.5" /> Add Event
            </button>
          </div>
        </div>

        {/* ── Month view ── */}
        {view === 'month' && (
          <div className="rounded-xl overflow-hidden border border-black">
            {/* Day headers */}
            <div className="grid grid-cols-7">
              {DAY_LABELS.map((d, idx) => (
                <div key={d} className={cn(
                  'py-2.5 text-center text-[11px] font-semibold text-white uppercase tracking-wider bg-blue-500',
                  idx < 6 && 'border-r border-black',
                )}>
                  {d}
                </div>
              ))}
            </div>
            <div className="border-b border-black" />

            {/* Grid cells */}
            <div className="grid grid-cols-7">
              {days.map((day, i) => {
                const ds          = toDateStr(day);
                const isCurMonth  = day.getMonth() === month;
                const isToday     = ds === todayStr;
                const dayEvs      = byDate[ds] ?? [];
                const dayDels     = deliveryByDate[ds] ?? [];
                const totalItems  = dayEvs.length + dayDels.length;
                const borderRight = (i + 1) % 7 !== 0;
                const borderBot   = i < 35;

                return (
                  <div key={i}
                    onClick={() => { setSelectedDate(ds); setModal({ open: true, defaultDate: ds }); }}
                    className={cn(
                      'min-h-[88px] p-1.5 cursor-pointer transition-colors',
                      borderRight && 'border-r border-black',
                      borderBot   && 'border-b border-black',
                      isToday
                        ? 'bg-[#1D4ED8] hover:bg-[#1D4ED8]'
                        : selectedDate === ds
                          ? 'bg-[#2563EB] hover:bg-[#2563EB]'
                          : 'bg-[#0B1F3D] hover:bg-[#12315C]',
                      !isCurMonth && 'opacity-30',
                    )}>
                    <div className={cn(
                      'w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold mb-1',
                      isToday ? 'bg-white text-blue-600' : isCurMonth ? 'text-white' : 'text-blue-200/50',
                    )}>
                      {day.getDate()}
                    </div>
                    <div className="space-y-0.5">
                      {/* Calendar events */}
                      {dayEvs.slice(0, 2 - Math.min(dayDels.length, 1)).map(ev => (
                        <button key={ev.id}
                          onClick={e => { e.stopPropagation(); setModal({ open: true, event: ev }); }}
                          className={cn(
                            'w-full text-left text-[10px] font-semibold text-white px-1.5 py-0.5 rounded truncate hover:opacity-80 transition-opacity',
                            COLORS[ev.event_type].bar,
                          )}>
                          {ev.title}
                        </button>
                      ))}
                      {/* Delivery order events */}
                      {dayDels.slice(0, 1).map(del => (
                        <button key={del.id}
                          onClick={e => { e.stopPropagation(); setOrderPanel(del.order); }}
                          className="w-full text-left text-[10px] font-semibold text-white px-1.5 py-0.5 rounded truncate hover:opacity-80 transition-opacity bg-blue-600 flex items-center gap-1"
                        >
                          <Truck className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{del.order.shipment_number || del.order.order_number}</span>
                        </button>
                      ))}
                      {totalItems > 2 && (
                        <p className="text-[9px] text-dark-500 px-1">+{totalItems - 2} more</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Year view ── */}
        {view === 'year' && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {MONTH_NAMES.map((mName, mi) => {
              const mDays   = calDays(year, mi);
              const mEvDates = new Set(
                events
                  .filter(e => { const [ey, em] = e.event_date.split('-').map(Number); return ey === year && em - 1 === mi; })
                  .map(e => e.event_date),
              );
              const count = mEvDates.size;

              return (
                <div key={mi}
                  onClick={() => { setMonth(mi); setView('month'); }}
                  className={cn(
                    'bg-[#0d1117] border rounded-xl p-3 cursor-pointer transition-all hover:border-[#253040]',
                    month === mi ? 'border-blue-500/50' : 'border-[#1e2836]',
                  )}>
                  <p className={cn('text-xs font-bold mb-2', month === mi ? 'text-blue-400' : 'text-dark-200')}>
                    {mName}
                  </p>
                  <div className="grid grid-cols-7 gap-px">
                    {['M','T','W','T','F','S','S'].map((d, di) => (
                      <div key={di} className="text-[8px] text-dark-600 text-center">{d}</div>
                    ))}
                    {mDays.map((d, di) => {
                      const ds    = toDateStr(d);
                      const hasEv = mEvDates.has(ds);
                      const isCur = d.getMonth() === mi;
                      const isT   = ds === todayStr;
                      return (
                        <div key={di} className={cn(
                          'text-[8px] text-center rounded-sm py-px relative',
                          isT   ? 'bg-blue-500 text-white font-bold rounded-full' :
                          isCur ? 'text-dark-400' : 'text-dark-700',
                        )}>
                          {d.getDate()}
                          {hasEv && !isT && (
                            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-0.5 h-0.5 rounded-full bg-blue-400" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {count > 0 && (
                    <p className="text-[9px] text-dark-500 mt-1.5">{count} event{count !== 1 ? 's' : ''}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Sticky notes ── */}
        <StickyNotesSection />
      </div>

      {/* ── Right sidebar ── */}
      <div className="w-[220px] xl:w-[240px] shrink-0 space-y-4 overflow-y-auto">

        {/* Today button */}
        <div className="flex items-center justify-between">
          <h2 className="text-[10px] font-bold text-dark-500 uppercase tracking-wider">Schedule</h2>
          <button
            onClick={() => { setYear(today.getFullYear()); setMonth(today.getMonth()); setView('month'); }}
            className="text-[10px] text-blue-400 hover:text-blue-300 font-medium transition-colors">
            Today
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-4 h-4 animate-spin text-dark-500" />
          </div>
        )}

        {/* ── Scheduled Deliveries section ── */}
        {!loading && (
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-5 h-5 rounded-md bg-blue-500/15 flex items-center justify-center">
                <Truck className="w-3 h-3 text-blue-400" />
              </div>
              <h3 className="text-[10px] font-bold text-blue-400 uppercase tracking-wider">
                Scheduled Deliveries
              </h3>
              {upcomingDeliveries.length > 0 && (
                <span className="text-[10px] font-bold text-blue-400/60 bg-blue-500/10 px-1.5 py-0.5 rounded-full ml-auto">
                  {upcomingDeliveries.length}
                </span>
              )}
            </div>

            {upcomingDeliveries.length === 0 ? (
              <div className="py-4 text-center bg-[#0b0e14] border border-[#1e2836] rounded-xl">
                <Truck className="w-6 h-6 text-dark-700 mx-auto mb-1.5" />
                <p className="text-[11px] text-dark-600">No scheduled deliveries</p>
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingDeliveries.map(ord => {
                  const d = new Date(ord.scheduled_at!);
                  const isToday = toDateStr(d) === todayStr;
                  return (
                    <button key={ord.id}
                      onClick={() => setOrderPanel(ord)}
                      className="w-full bg-[#0d1117] border border-blue-500/15 rounded-xl overflow-hidden hover:border-blue-500/35 transition-all text-left group">
                      <div className="flex items-stretch">
                        <div className={cn(
                          'flex flex-col items-center justify-center w-11 py-2.5 shrink-0',
                          isToday ? 'bg-blue-500' : 'bg-blue-600/80',
                        )}>
                          <span className="text-base font-black text-white leading-none">{d.getDate()}</span>
                          <span className="text-[8px] font-bold text-white/75 uppercase tracking-wide">{MONTH_SHORT[d.getMonth()]}</span>
                        </div>
                        <div className="flex-1 min-w-0 px-2.5 py-2">
                          <p className="text-[11px] font-bold text-white truncate leading-tight">{ord.shipment_number || ord.order_number}</p>
                          <div className="flex items-center gap-1 mt-0.5">
                            <Clock className="w-2.5 h-2.5 text-dark-600 shrink-0" />
                            <span className="text-[10px] text-dark-500">
                              {d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                            </span>
                          </div>
                          {(ord.customer_name || ord.vendor_company) && (
                            <p className="text-[10px] text-dark-600 truncate mt-0.5">
                              {ord.vendor_company || ord.customer_name}
                            </p>
                          )}
                          {ord.priority && ord.priority !== 'normal' && (
                            <span className={cn(
                              'text-[9px] font-bold px-1.5 py-px rounded-full mt-1 inline-block',
                              ord.priority === 'critical' ? 'bg-red-500/15 text-red-400' : 'bg-amber-500/15 text-amber-300',
                            )}>
                              {ord.priority.toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Calendar Events section ── */}
        {!loading && upcoming.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-2 pt-1 border-t border-[#1e2836]">
              <CalendarIcon className="w-3 h-3 text-dark-500" />
              <h3 className="text-[10px] font-bold text-dark-500 uppercase tracking-wider">Calendar Events</h3>
            </div>
            <div className="space-y-2">
              {upcoming.map(ev => {
                const [, mo, d] = ev.event_date.split('-').map(Number);
                const c = COLORS[ev.event_type];
                return (
                  <button key={ev.id}
                    onClick={() => setModal({ open: true, event: ev })}
                    className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden hover:border-[#253040] transition-colors text-left">
                    <div className="flex items-stretch">
                      <div className={cn('flex flex-col items-center justify-center w-11 py-2.5 shrink-0', c.card)}>
                        <span className="text-base font-black text-white leading-none">{d}</span>
                        <span className="text-[8px] font-bold text-white/75 uppercase tracking-wide">{MONTH_SHORT[mo - 1]}</span>
                      </div>
                      <div className="flex-1 min-w-0 px-2.5 py-2">
                        <p className="text-[11px] font-bold text-white truncate leading-tight">{ev.title}</p>
                        {ev.start_time && (
                          <div className="flex items-center gap-1 mt-0.5">
                            <Clock className="w-2.5 h-2.5 text-dark-600 shrink-0" />
                            <span className="text-[10px] text-dark-500">{fmtTime(ev.start_time)}</span>
                          </div>
                        )}
                        {ev.vendor_name && (
                          <p className="text-[10px] text-dark-600 truncate mt-0.5">{ev.vendor_name}</p>
                        )}
                        {ev.reminder_enabled && (
                          <div className="flex items-center gap-1 mt-0.5">
                            <Bell className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                            <span className="text-[10px] text-amber-400">{ev.reminder_minutes}m</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Color legend */}
        {!loading && (
          <div className="pt-3 border-t border-[#1e2836] space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full shrink-0 bg-blue-500" />
              <span className="text-[10px] text-dark-500">Scheduled Delivery</span>
            </div>
            {EVENT_TYPE_OPTIONS.filter(o => o.value !== 'delivery').map(({ value, label }) => (
              <div key={value} className="flex items-center gap-2">
                <span className={cn('w-2 h-2 rounded-full shrink-0', COLORS[value].bar)} />
                <span className="text-[10px] text-dark-500">{label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Event modal ── */}
      {modal.open && (
        <EventModal
          initial={
            modal.event
              ? {
                  id:               modal.event.id,
                  title:            modal.event.title,
                  description:      modal.event.description ?? '',
                  event_date:       modal.event.event_date,
                  start_time:       modal.event.start_time ?? '',
                  end_time:         modal.event.end_time ?? '',
                  event_type:       modal.event.event_type,
                  vendor_name:      modal.event.vendor_name ?? '',
                  reminder_enabled: modal.event.reminder_enabled,
                  reminder_minutes: modal.event.reminder_minutes,
                }
              : { event_date: modal.defaultDate ?? '' }
          }
          onSave={saveEvent}
          onDelete={modal.event ? deleteEvent : undefined}
          onClose={() => setModal({ open: false })}
        />
      )}

      {/* ── Scheduled order detail panel ── */}
      {orderPanel && (
        <ScheduledOrderPanel
          order={orderPanel}
          onClose={() => setOrderPanel(null)}
        />
      )}
    </div>
  );
}
