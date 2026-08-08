import { useState, useEffect, useCallback, useRef } from 'react';
import ReactDOM from 'react-dom';
import { FileText, Download, RefreshCw, Search, ChevronDown, DollarSign, Truck, TrendingUp, Receipt, FileCheck, Send, TriangleAlert as AlertTriangle, Check, Shield, Users, Package, Mail, Eye, Printer, RotateCcw, Plus, X, Settings, CircleCheck as CheckCircle, Clock, Circle as XCircle, Zap, Bell } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

type TaxTab = 'overview' | '1099s' | 'expenses' | 'documents';

interface Record1099 {
  id: string;
  tenant_id: string;
  driver_id: string | null;
  driver_name: string;
  driver_email: string;
  tax_year: number;
  total_paid: number;
  status: 'pending' | 'generated' | 'sent' | 'error';
  generated_at: string | null;
  sent_at: string | null;
  notes: string | null;
  created_at: string;
}

interface TaxDocument {
  id: string;
  name: string;
  doc_type: '1099' | 'tax_report' | 'expense_report' | 'annual_summary' | 'uploaded';
  tax_year: number;
  file_url: string | null;
  size_kb: number;
  created_at: string;
}

interface AutomationSettings {
  auto_generate_enabled: boolean;
  auto_email_enabled: boolean;
  generation_month: number;
  generation_day: number;
  threshold_amount: number;
  delivery_date: string | null;
}

interface EventLog {
  id: string;
  event_type: string;
  driver_name: string;
  driver_email: string;
  tax_year: number;
  notes: string | null;
  created_at: string;
}

interface DriverAgg {
  id: string;
  name: string;
  email: string;
  deliveries: number;
  earnings: number;
  reimbursements: number;
  eligible1099: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt$ = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

const fmtDate = (s: string | null) => {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const THRESHOLD = 600;

function statusBadge(status: Record1099['status']) {
  const map = {
    pending:   { cls: 'bg-amber-500/10 border-amber-500/20 text-amber-400',   icon: Clock,         label: 'Pending' },
    generated: { cls: 'bg-blue-500/10 border-blue-500/20 text-blue-400',      icon: FileCheck,     label: 'Generated' },
    sent:      { cls: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400', icon: CheckCircle, label: 'Sent' },
    error:     { cls: 'bg-red-500/10 border-red-500/20 text-red-400',         icon: XCircle,       label: 'Error' },
  };
  return map[status] ?? map.pending;
}

// ── KPI Card (Dashboard-style) ────────────────────────────────────────────────

interface KpiCardProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  iconBg: string;
  iconColor: string;
  valueColor?: string;
  accentColor?: string;
  trend?: 'up' | 'down';
}

function KpiCard({ icon: Icon, label, value, sub, iconBg, iconColor, valueColor = 'text-white', accentColor = 'border-white/[0.06]', trend }: KpiCardProps) {
  return (
    <div className={cn(
      'relative flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[#0d1117] border transition-all duration-200',
      'hover:scale-[1.02] hover:-translate-y-0.5',
      'shadow-[0_2px_12px_rgba(0,0,0,0.01)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.01)]',
      accentColor,
    )}>
      <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
        <Icon className={cn('w-3.5 h-3.5', iconColor)} />
      </div>
      <p className={cn('text-2xl font-black leading-none tabular-nums tracking-tight', valueColor)}>{value}</p>
      <p className="text-[10px] text-white/40 font-medium leading-tight text-center">{label}</p>
      {(sub || trend) && (
        <div className="flex items-center gap-0.5 text-[9px] font-semibold text-white/30">
          {trend === 'up'   && <TrendingUp className="w-2.5 h-2.5 text-emerald-400" />}
          {trend === 'down' && <TrendingUp className="w-2.5 h-2.5 text-red-400 rotate-180" />}
          {sub && <span>{sub}</span>}
        </div>
      )}
    </div>
  );
}

// ── Export Dropdown (portal) ──────────────────────────────────────────────────

function ExportDropdown({ onAction }: { onAction: (type: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos]   = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);

  function openMenu() {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, left: r.right - 192 });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('#tax-export-portal')) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const items = [
    { label: 'Print',          icon: Printer  },
    { label: 'PDF',            icon: FileText },
    { label: 'Excel (.xlsx)',  icon: FileText },
    { label: 'CSV',            icon: FileText },
    { label: 'Google Sheets',  icon: FileText },
    { label: 'Email',          icon: Mail     },
  ];

  const portal = open ? ReactDOM.createPortal(
    <div id="tax-export-portal"
      style={{ position: 'fixed', top: pos.top, left: pos.left, minWidth: 192, zIndex: 9999 }}
      className="bg-[#0d1117] border border-blue-500/20 rounded-xl shadow-2xl shadow-black/60 py-1 overflow-hidden">
      <p className="text-[9px] font-bold uppercase tracking-widest text-white/25 px-3 pt-2 pb-1">Export as</p>
      {items.map(({ label, icon: Icon }) => (
        <button key={label} onClick={() => { onAction(label); setOpen(false); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-white/60 hover:text-white hover:bg-white/5 transition-colors">
          <Icon className="w-3.5 h-3.5 shrink-0 text-white/30" />
          {label}
        </button>
      ))}
    </div>,
    document.body
  ) : null;

  return (
    <>
      <button ref={btnRef} onClick={openMenu}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-semibold text-white/60 hover:text-white hover:bg-white/10 hover:border-white/20 transition-all">
        <Download className="w-3.5 h-3.5" />
        Export
        <ChevronDown className={cn('w-3 h-3 transition-transform', open && 'rotate-180')} />
      </button>
      {portal}
    </>
  );
}

// ── 1099 Detail Drawer ────────────────────────────────────────────────────────

function Drawer1099({ rec, tenantId, onClose, onRefresh }: {
  rec: Record1099;
  tenantId: string;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const badge = statusBadge(rec.status);

  async function logEvent(type: EventLog['event_type'], notes?: string) {
    await supabase.from('tax_event_log').insert({
      tenant_id:   tenantId,
      record_id:   rec.id,
      event_type:  type,
      driver_name:  rec.driver_name,
      driver_email: rec.driver_email,
      tax_year:    rec.tax_year,
      notes:       notes ?? null,
    });
  }

  async function markGenerated() {
    setBusy(true);
    await supabase.from('tax_1099_records').update({ status: 'generated', generated_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', rec.id);
    await logEvent('generated');
    onRefresh();
    setBusy(false);
  }

  async function markSent() {
    setBusy(true);
    await supabase.from('tax_1099_records').update({ status: 'sent', sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', rec.id);
    await logEvent('emailed', `Sent to ${rec.driver_email}`);
    onRefresh();
    setBusy(false);
  }

  async function resend() {
    setBusy(true);
    await supabase.from('tax_1099_records').update({ sent_at: new Date().toISOString(), status: 'sent', updated_at: new Date().toISOString() }).eq('id', rec.id);
    await logEvent('resent', `Resent to ${rec.driver_email}`);
    onRefresh();
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="w-[440px] bg-[#080b10] border-l border-white/[0.07] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-white">{rec.driver_name}</p>
            <p className="text-[11px] text-white/40">{rec.driver_email}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/5 text-white/40 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Summary */}
          <div className="bg-[#0d1117] border border-blue-500/15 rounded-2xl p-4 space-y-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/30">1099 Summary</p>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Tax Year',   value: String(rec.tax_year) },
                { label: 'Total Paid', value: fmt$(rec.total_paid) },
                { label: 'Status',     value: badge.label },
                { label: '1099 Req.',  value: rec.total_paid >= THRESHOLD ? 'Yes' : 'No' },
                { label: 'Generated',  value: fmtDate(rec.generated_at) },
                { label: 'Sent',       value: fmtDate(rec.sent_at) },
              ].map(({ label, value }) => (
                <div key={label}>
                  <p className="text-[9px] text-white/25 uppercase tracking-wider">{label}</p>
                  <p className="text-xs font-semibold text-white">{value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Status badge */}
          <div className={cn('flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold', badge.cls)}>
            <badge.icon className="w-3.5 h-3.5" />
            {badge.label}
          </div>

          {/* Actions */}
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/30">Actions</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Print',      icon: Printer,    action: () => { window.print(); logEvent('downloaded', 'Print'); } },
                { label: 'Download PDF', icon: Download, action: () => logEvent('downloaded', 'PDF') },
                { label: 'Excel',      icon: FileText,   action: () => logEvent('downloaded', 'Excel') },
                { label: 'CSV',        icon: FileText,   action: () => logEvent('downloaded', 'CSV') },
                { label: 'Google Sheets', icon: FileText, action: () => logEvent('downloaded', 'Google Sheets') },
                { label: 'Email',      icon: Mail,       action: markSent },
              ].map(({ label, icon: Icon, action }) => (
                <button key={label} onClick={action} disabled={busy}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs font-medium text-white/60 hover:text-white hover:bg-white/[0.08] hover:border-white/[0.12] transition-all disabled:opacity-40">
                  <Icon className="w-3.5 h-3.5 text-white/30" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Workflow buttons */}
          <div className="space-y-2 border-t border-white/[0.06] pt-4">
            {rec.status === 'pending' && (
              <button onClick={markGenerated} disabled={busy}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-sm font-semibold text-blue-400 hover:bg-blue-500/20 hover:border-blue-500/40 transition-all disabled:opacity-40">
                <FileCheck className="w-4 h-4" />
                Generate 1099
              </button>
            )}
            {rec.status === 'generated' && (
              <button onClick={markSent} disabled={busy}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/40 transition-all disabled:opacity-40">
                <Send className="w-4 h-4" />
                Send to Driver
              </button>
            )}
            {rec.status === 'sent' && (
              <button onClick={resend} disabled={busy}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-sm font-semibold text-amber-400 hover:bg-amber-500/20 hover:border-amber-500/40 transition-all disabled:opacity-40">
                <RotateCcw className="w-4 h-4" />
                Resend 1099
              </button>
            )}
          </div>

          {rec.notes && (
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-3">
              <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1">Notes</p>
              <p className="text-xs text-white/60">{rec.notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────────────────────────────────

function OverviewTab({ records, expenses, totalRevenue, netProfit, totalDeliveries }: {
  records: Record1099[];
  expenses: number;
  totalRevenue: number;
  netProfit: number;
  totalDeliveries: number;
}) {
  const totalPaid    = records.reduce((s, r) => s + r.total_paid, 0);
  const eligible     = records.filter(r => r.total_paid >= THRESHOLD);
  const sent         = records.filter(r => r.status === 'sent');
  const pending      = records.filter(r => r.status === 'pending');

  return (
    <div className="space-y-5">
      {/* Status summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { label: '1099 Eligible Drivers', value: String(eligible.length), icon: Users,      iconBg: 'bg-blue-500/15',    iconColor: 'text-blue-400',    accentColor: 'border-blue-500/40' },
          { label: 'Total 1099 Sent',        value: String(sent.length),    icon: CheckCircle, iconBg: 'bg-emerald-500/15', iconColor: 'text-emerald-400', valueColor: 'text-emerald-400', accentColor: 'border-emerald-500/45' },
          { label: 'Pending 1099s',          value: String(pending.length), icon: Clock,       iconBg: 'bg-amber-500/15',   iconColor: 'text-amber-400',   valueColor: 'text-amber-400',   accentColor: 'border-amber-500/50' },
          { label: 'Threshold (IRS)',        value: fmt$(THRESHOLD),        icon: Shield,      iconBg: 'bg-violet-500/15',  iconColor: 'text-violet-400', accentColor: 'border-violet-500/45' },
        ].map(p => <KpiCard key={p.label} {...p} />)}
      </div>

      {/* Financial summary */}
      <div className="bg-[#0d1117] border border-blue-500/15 rounded-2xl p-5">
        <p className="text-sm font-bold text-white mb-4">Tax Year Summary</p>
        <div className="space-y-3">
          {[
            { label: 'Total Revenue',          value: fmt$(totalRevenue),  color: 'text-emerald-400' },
            { label: 'Driver Payments (1099)', value: fmt$(totalPaid),     color: 'text-blue-400' },
            { label: 'Business Expenses',      value: fmt$(expenses),      color: 'text-red-400' },
            { label: 'Net Profit',             value: fmt$(netProfit),     color: netProfit >= 0 ? 'text-emerald-400' : 'text-red-400' },
            { label: 'Total Deliveries',       value: String(totalDeliveries), color: 'text-white' },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex items-center justify-between py-2.5 border-b border-white/[0.04] last:border-0">
              <p className="text-xs text-white/50">{label}</p>
              <p className={cn('text-sm font-bold tabular-nums', color)}>{value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 1099 status breakdown */}
      <div className="bg-[#0d1117] border border-white/[0.06] rounded-2xl p-5">
        <p className="text-sm font-bold text-white mb-4">1099 Status Breakdown</p>
        {records.length === 0 ? (
          <p className="text-sm text-white/30 text-center py-6">No 1099 records for this year.</p>
        ) : (
          <div className="space-y-2">
            {(['pending', 'generated', 'sent', 'error'] as const).map(s => {
              const count = records.filter(r => r.status === s).length;
              if (count === 0) return null;
              const b = statusBadge(s);
              return (
                <div key={s} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                  <div className={cn('flex items-center gap-2 text-xs font-semibold', b.cls.split(' ').filter(c => c.startsWith('text-')).join(' '))}>
                    <b.icon className="w-3.5 h-3.5" />
                    {b.label}
                  </div>
                  <span className="text-sm font-black text-white">{count}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Driver 1099s Tab ──────────────────────────────────────────────────────────

function Driver1099sTab({ records, tenantId, onRefresh }: {
  records: Record1099[];
  tenantId: string;
  onRefresh: () => void;
}) {
  const [search,   setSearch]   = useState('');
  const [selected, setSelected] = useState<Record1099 | null>(null);
  const [busy,     setBusy]     = useState(false);

  const filtered = records.filter(r =>
    !search || r.driver_name.toLowerCase().includes(search.toLowerCase()) || r.driver_email.toLowerCase().includes(search.toLowerCase())
  );

  async function generateAll() {
    setBusy(true);
    const pending = records.filter(r => r.status === 'pending' && r.total_paid >= THRESHOLD);
    for (const r of pending) {
      await supabase.from('tax_1099_records').update({
        status: 'generated', generated_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', r.id);
      await supabase.from('tax_event_log').insert({
        tenant_id: tenantId, record_id: r.id, event_type: 'generated',
        driver_name: r.driver_name, driver_email: r.driver_email, tax_year: r.tax_year,
      });
    }
    onRefresh();
    setBusy(false);
  }

  async function emailAll() {
    setBusy(true);
    const generated = records.filter(r => r.status === 'generated' && r.total_paid >= THRESHOLD);
    for (const r of generated) {
      await supabase.from('tax_1099_records').update({
        status: 'sent', sent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', r.id);
      await supabase.from('tax_event_log').insert({
        tenant_id: tenantId, record_id: r.id, event_type: 'emailed',
        driver_name: r.driver_name, driver_email: r.driver_email, tax_year: r.tax_year,
        notes: `Sent to ${r.driver_email}`,
      });
    }
    onRefresh();
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search drivers…"
            className="w-full pl-9 pr-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-blue-500/40 transition-colors" />
        </div>
        <button onClick={generateAll} disabled={busy || records.filter(r => r.status === 'pending' && r.total_paid >= THRESHOLD).length === 0}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs font-semibold text-blue-400 hover:bg-blue-500/20 hover:border-blue-500/40 transition-all disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap">
          <FileCheck className="w-3.5 h-3.5" />
          Generate All
        </button>
        <button onClick={emailAll} disabled={busy || records.filter(r => r.status === 'generated' && r.total_paid >= THRESHOLD).length === 0}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/40 transition-all disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap">
          <Send className="w-3.5 h-3.5" />
          Email All
        </button>
      </div>

      <div className="bg-[#0d1117] border border-white/[0.06] rounded-2xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/[0.06]">
              {['Driver', 'Email', 'Tax Year', 'Total Paid', 'Status', 'Sent Date', 'Actions'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-white/30">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-white/30">
                  {search ? 'No drivers match your search.' : 'No 1099 records for this year.'}
                </td>
              </tr>
            ) : filtered.map(r => {
              const badge = statusBadge(r.status);
              return (
                <tr key={r.id} className="border-b border-white/[0.04] last:border-0 hover:bg-white/[0.025] transition-colors">
                  <td className="px-4 py-3 text-sm font-semibold text-white">{r.driver_name || '—'}</td>
                  <td className="px-4 py-3 text-xs text-white/50">{r.driver_email || '—'}</td>
                  <td className="px-4 py-3 text-xs text-white/60">{r.tax_year}</td>
                  <td className="px-4 py-3 text-sm font-bold text-emerald-400 tabular-nums">{fmt$(r.total_paid)}</td>
                  <td className="px-4 py-3">
                    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold', badge.cls)}>
                      <badge.icon className="w-2.5 h-2.5" />
                      {badge.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-white/40">{fmtDate(r.sent_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => setSelected(r)} title="View"
                        className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-blue-500/10 text-white/30 hover:text-blue-400 transition-colors">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setSelected(r)} title="Download"
                        className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-white/5 text-white/30 hover:text-white transition-colors">
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setSelected(r)} title="Resend"
                        className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-amber-500/10 text-white/30 hover:text-amber-400 transition-colors">
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selected && (
        <Drawer1099
          rec={selected}
          tenantId={tenantId}
          onClose={() => setSelected(null)}
          onRefresh={() => { onRefresh(); setSelected(null); }}
        />
      )}
    </div>
  );
}

// ── Expenses Tab ──────────────────────────────────────────────────────────────

function ExpensesTab({ drivers, totalReimb }: { drivers: DriverAgg[]; totalReimb: number }) {
  const [search, setSearch] = useState('');
  const filtered = drivers.filter(d => !search || d.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        <KpiCard icon={Receipt}    label="Total Reimbursements"  value={fmt$(totalReimb)}        iconBg="bg-red-500/15"    iconColor="text-red-400"    valueColor="text-red-400"  accentColor="border-red-500/50" />
        <KpiCard icon={Truck}      label="Drivers with Expenses" value={String(drivers.filter(d => d.reimbursements > 0).length)} iconBg="bg-amber-500/15" iconColor="text-amber-400" accentColor="border-amber-500/50" />
        <KpiCard icon={DollarSign} label="Avg. Per Driver"       value={drivers.length > 0 ? fmt$(totalReimb / drivers.length) : '—'} iconBg="bg-blue-500/15" iconColor="text-blue-400" accentColor="border-blue-500/40" />
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search drivers…"
            className="w-full pl-9 pr-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-blue-500/40 transition-colors" />
        </div>
        <ExportDropdown onAction={() => {}} />
      </div>

      <div className="bg-[#0d1117] border border-white/[0.06] rounded-2xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/[0.06]">
              {['Driver', 'Deliveries', 'Earnings', 'Reimbursements', '1099 Eligible'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-white/30">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm text-white/30">No driver expense data.</td>
              </tr>
            ) : filtered.map(d => (
              <tr key={d.id} className="border-b border-white/[0.04] last:border-0 hover:bg-white/[0.025] transition-colors">
                <td className="px-4 py-3 text-sm font-semibold text-white">{d.name}</td>
                <td className="px-4 py-3 text-xs text-white/60 tabular-nums">{d.deliveries}</td>
                <td className="px-4 py-3 text-sm font-bold text-emerald-400 tabular-nums">{fmt$(d.earnings)}</td>
                <td className="px-4 py-3 text-sm font-bold text-red-400 tabular-nums">{fmt$(d.reimbursements)}</td>
                <td className="px-4 py-3">
                  {d.eligible1099
                    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-semibold text-emerald-400"><Check className="w-2.5 h-2.5" />Yes</span>
                    : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold text-white/30">No</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Tax Documents Tab ─────────────────────────────────────────────────────────

const DOC_TYPE_LABELS: Record<TaxDocument['doc_type'], string> = {
  '1099':          '1099 Form',
  tax_report:      'Tax Report',
  expense_report:  'Expense Report',
  annual_summary:  'Annual Summary',
  uploaded:        'Uploaded',
};

const DOC_TYPE_COLORS: Record<TaxDocument['doc_type'], string> = {
  '1099':          'bg-blue-500/10 border-blue-500/20 text-blue-400',
  tax_report:      'bg-violet-500/10 border-violet-500/20 text-violet-400',
  expense_report:  'bg-red-500/10 border-red-500/20 text-red-400',
  annual_summary:  'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  uploaded:        'bg-white/5 border-white/10 text-white/50',
};

function TaxDocumentsTab({ docs, tenantId, taxYear, onRefresh }: {
  docs: TaxDocument[];
  tenantId: string;
  taxYear: number;
  onRefresh: () => void;
}) {
  const [search,  setSearch]  = useState('');
  const [adding,  setAdding]  = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<TaxDocument['doc_type']>('uploaded');
  const [busy,    setBusy]    = useState(false);

  const filtered = docs.filter(d => !search || d.name.toLowerCase().includes(search.toLowerCase()));

  async function addDoc() {
    if (!newName.trim()) return;
    setBusy(true);
    await supabase.from('tax_documents').insert({
      tenant_id: tenantId, name: newName.trim(), doc_type: newType, tax_year: taxYear, size_kb: 0,
    });
    setNewName(''); setAdding(false);
    onRefresh();
    setBusy(false);
  }

  async function removeDoc(id: string) {
    await supabase.from('tax_documents').delete().eq('id', id);
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search documents…"
            className="w-full pl-9 pr-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-blue-500/40 transition-colors" />
        </div>
        <button onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs font-semibold text-blue-400 hover:bg-blue-500/20 hover:border-blue-500/40 transition-all whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" />
          Add Document
        </button>
        <ExportDropdown onAction={() => {}} />
      </div>

      {adding && (
        <div className="bg-[#0d1117] border border-blue-500/20 rounded-2xl p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px]">
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1">Document Name</p>
            <input value={newName} onChange={e => setNewName(e.target.value)}
              placeholder="e.g. 2025 Annual Tax Summary"
              className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-blue-500/40 transition-colors" />
          </div>
          <div>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1">Type</p>
            <select value={newType} onChange={e => setNewType(e.target.value as TaxDocument['doc_type'])}
              className="px-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500/40 transition-colors appearance-none">
              {(Object.keys(DOC_TYPE_LABELS) as TaxDocument['doc_type'][]).map(t => (
                <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={addDoc} disabled={busy || !newName.trim()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-500 transition-colors disabled:opacity-40">
              <Check className="w-3.5 h-3.5" /> Save
            </button>
            <button onClick={() => { setAdding(false); setNewName(''); }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-white/50 hover:text-white transition-colors">
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-[#0d1117] border border-white/[0.06] rounded-2xl p-10 text-center">
          <FileText className="w-8 h-8 text-white/15 mx-auto mb-3" />
          <p className="text-sm text-white/30">No tax documents yet.</p>
          <p className="text-xs text-white/20 mt-1">Click "Add Document" to get started.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(d => (
            <div key={d.id} className="bg-[#0d1117] border border-white/[0.06] rounded-xl px-4 py-3 flex items-center gap-3 hover:border-white/[0.1] transition-colors">
              <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-white/30" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white truncate">{d.name}</p>
                <p className="text-[10px] text-white/30">{fmtDate(d.created_at)}{d.size_kb > 0 ? ` · ${d.size_kb} KB` : ''}</p>
              </div>
              <span className={cn('px-2 py-0.5 rounded-full border text-[10px] font-semibold', DOC_TYPE_COLORS[d.doc_type])}>
                {DOC_TYPE_LABELS[d.doc_type]}
              </span>
              <span className="text-[10px] text-white/25 tabular-nums">{d.tax_year}</span>
              <div className="flex items-center gap-1">
                <button title="Download" className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-white/5 text-white/30 hover:text-white transition-colors">
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => removeDoc(d.id)} title="Delete"
                  className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-red-500/10 text-white/30 hover:text-red-400 transition-colors">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Automation Panel ──────────────────────────────────────────────────────────

function AutomationPanel({ tenantId, settings, eventLog, onRefresh }: {
  tenantId: string;
  settings: AutomationSettings | null;
  eventLog: EventLog[];
  onRefresh: () => void;
}) {
  const defaults: AutomationSettings = {
    auto_generate_enabled: false,
    auto_email_enabled:    false,
    generation_month:      1,
    generation_day:        15,
    threshold_amount:      600,
    delivery_date:         null,
  };

  const [form,   setForm]   = useState<AutomationSettings>(settings ?? defaults);
  const [saving, setSaving] = useState(false);
  const [saved,  setSaved]  = useState(false);

  async function save() {
    setSaving(true);
    const { error } = await supabase.from('tax_automation_settings').upsert(
      { tenant_id: tenantId, ...form, updated_at: new Date().toISOString() },
      { onConflict: 'tenant_id' }
    );
    if (!error) { setSaved(true); setTimeout(() => setSaved(false), 2000); onRefresh(); }
    setSaving(false);
  }

  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  return (
    <div className="space-y-5">
      <div className="bg-[#0d1117] border border-blue-500/15 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
            <Zap className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <p className="text-sm font-bold text-white">Automation Settings</p>
        </div>

        {/* Toggles */}
        <div className="space-y-3">
          {[
            { key: 'auto_generate_enabled' as const, label: 'Auto-generate 1099s at year end', sub: 'Automatically create 1099 records for all eligible drivers' },
            { key: 'auto_email_enabled'    as const, label: 'Auto-email drivers their 1099',   sub: 'Send each driver their 1099 to the email on their driver profile' },
          ].map(({ key, label, sub }) => (
            <div key={key} className="flex items-start justify-between gap-4 p-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
              <div>
                <p className="text-sm font-semibold text-white">{label}</p>
                <p className="text-[11px] text-white/35 mt-0.5">{sub}</p>
              </div>
              <button onClick={() => setForm(f => ({ ...f, [key]: !f[key] }))}
                className={cn('w-10 h-6 rounded-full relative flex-shrink-0 transition-colors mt-0.5',
                  form[key] ? 'bg-blue-500' : 'bg-white/10')}>
                <span className={cn('absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-all',
                  form[key] ? 'left-[calc(100%-1.375rem)]' : 'left-0.5')} />
              </button>
            </div>
          ))}
        </div>

        {/* Schedule */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Generation Month</p>
            <select value={form.generation_month}
              onChange={e => setForm(f => ({ ...f, generation_month: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500/40 transition-colors appearance-none">
              {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Generation Day</p>
            <input type="number" min={1} max={31} value={form.generation_day}
              onChange={e => setForm(f => ({ ...f, generation_day: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500/40 transition-colors" />
          </div>
          <div>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">IRS Threshold ($)</p>
            <input type="number" min={0} value={form.threshold_amount}
              onChange={e => setForm(f => ({ ...f, threshold_amount: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500/40 transition-colors" />
          </div>
          <div>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Delivery Date Override</p>
            <input type="date" value={form.delivery_date ?? ''}
              onChange={e => setForm(f => ({ ...f, delivery_date: e.target.value || null }))}
              className="w-full px-3 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500/40 transition-colors" />
          </div>
        </div>

        <button onClick={save} disabled={saving}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-500 transition-colors disabled:opacity-50">
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : <Settings className="w-4 h-4" />}
          {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Settings'}
        </button>
      </div>

      {/* Event Log */}
      <div className="bg-[#0d1117] border border-white/[0.06] rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-white/[0.06] flex items-center gap-2">
          <Bell className="w-3.5 h-3.5 text-white/30" />
          <p className="text-sm font-bold text-white">Document Event Log</p>
          <span className="ml-auto text-[10px] text-white/30">{eventLog.length} events</span>
        </div>
        {eventLog.length === 0 ? (
          <p className="text-sm text-white/30 text-center py-8">No events logged yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.04] max-h-72 overflow-y-auto">
            {eventLog.map(e => (
              <div key={e.id} className="px-5 py-3 flex items-center gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white capitalize">{e.event_type.replace('_', ' ')} — {e.driver_name}</p>
                  <p className="text-[10px] text-white/30">{e.notes || e.driver_email}</p>
                </div>
                <p className="text-[10px] text-white/25 tabular-nums shrink-0">{fmtDate(e.created_at)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

const TABS: { id: TaxTab; label: string }[] = [
  { id: 'overview',   label: 'Overview' },
  { id: '1099s',      label: 'Driver 1099s' },
  { id: 'expenses',   label: 'Expenses' },
  { id: 'documents',  label: 'Tax Documents' },
];

const YEAR_NOW = new Date().getFullYear();
const YEARS    = Array.from({ length: 5 }, (_, i) => YEAR_NOW - i);

const DEMO_DRIVERS: DriverAgg[] = [
  { id: '1', name: 'Marcus Johnson',  email: 'marcus@demo.com',  deliveries: 312, earnings: 14200, reimbursements: 540,  eligible1099: true },
  { id: '2', name: 'Sarah Chen',      email: 'sarah@demo.com',   deliveries: 287, earnings: 12800, reimbursements: 320,  eligible1099: true },
  { id: '3', name: 'David Kim',       email: 'david@demo.com',   deliveries: 198, earnings: 9400,  reimbursements: 210,  eligible1099: true },
  { id: '4', name: 'Aisha Patel',     email: 'aisha@demo.com',   deliveries: 156, earnings: 7100,  reimbursements: 180,  eligible1099: true },
  { id: '5', name: 'Tom Nguyen',      email: 'tom@demo.com',     deliveries: 44,  earnings: 1800,  reimbursements: 80,   eligible1099: false },
];

const DEMO_RECORDS: Record1099[] = DEMO_DRIVERS.map((d, i) => ({
  id: d.id, tenant_id: 'demo', driver_id: d.id,
  driver_name: d.name, driver_email: d.email,
  tax_year: YEAR_NOW, total_paid: d.earnings,
  status: (['sent','sent','generated','pending','pending'] as const)[i],
  generated_at: i < 3 ? new Date(Date.UTC(YEAR_NOW, 0, 15)).toISOString() : null,
  sent_at:      i < 2 ? new Date(Date.UTC(YEAR_NOW, 0, 18)).toISOString() : null,
  notes: null, created_at: new Date().toISOString(),
}));

export default function TaxCenter() {
  const { profile } = useAuth();
  const tenantId    = profile?.tenant_id ?? '';
  const isDemo      = !tenantId || tenantId === 'demo';

  const [tab,      setTab]      = useState<TaxTab>('overview');
  const [taxYear,  setTaxYear]  = useState(YEAR_NOW);
  const [loading,  setLoading]  = useState(false);

  const [records,    setRecords]    = useState<Record1099[]>([]);
  const [drivers,    setDrivers]    = useState<DriverAgg[]>([]);
  const [docs,       setDocs]       = useState<TaxDocument[]>([]);
  const [automation, setAutomation] = useState<AutomationSettings | null>(null);
  const [eventLog,   setEventLog]   = useState<EventLog[]>([]);

  // Financial aggregates read from delivery_orders (single source of truth)
  const [totalRevenue,    setTotalRevenue]    = useState(0);
  const [totalDeliveries, setTotalDeliveries] = useState(0);

  const load = useCallback(async () => {
    if (isDemo) {
      setRecords(DEMO_RECORDS);
      setDrivers(DEMO_DRIVERS);
      setTotalRevenue(DEMO_DRIVERS.reduce((s, d) => s + d.earnings, 0) / 0.78);
      setTotalDeliveries(DEMO_DRIVERS.reduce((s, d) => s + d.deliveries, 0));
      setDocs([
        { id: '1', name: '2025 Annual Tax Summary', doc_type: 'annual_summary', tax_year: YEAR_NOW, file_url: null, size_kb: 142, created_at: new Date().toISOString() },
        { id: '2', name: '2025 Expense Report Q4',  doc_type: 'expense_report', tax_year: YEAR_NOW, file_url: null, size_kb: 88,  created_at: new Date().toISOString() },
      ]);
      return;
    }

    setLoading(true);
    const yearStart = `${taxYear}-01-01`;
    const yearEnd   = `${taxYear + 1}-01-01`;

    const [doRes, recRes, docRes, autoRes, logRes] = await Promise.all([
      supabase.from('delivery_orders').select('assigned_driver_id,assigned_driver_name,revenue,created_at')
        .eq('tenant_id', tenantId).eq('status', 'delivered')
        .gte('created_at', yearStart).lt('created_at', yearEnd),
      supabase.from('tax_1099_records').select('*')
        .eq('tenant_id', tenantId).eq('tax_year', taxYear)
        .order('total_paid', { ascending: false }),
      supabase.from('tax_documents').select('*')
        .eq('tenant_id', tenantId).order('created_at', { ascending: false }),
      supabase.from('tax_automation_settings').select('*').eq('tenant_id', tenantId).maybeSingle(),
      supabase.from('tax_event_log').select('*')
        .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(100),
    ]);

    const orders = doRes.data ?? [];
    const totalRev = orders.reduce((s: number, o: { revenue?: number }) => s + (o.revenue ?? 0), 0);
    const totalDel = orders.length;
    setTotalRevenue(totalRev);
    setTotalDeliveries(totalDel);

    // Aggregate per driver from delivery_orders
    const map: Record<string, DriverAgg> = {};
    for (const o of orders) {
      const dId   = (o as { assigned_driver_id?: string }).assigned_driver_id ?? 'unknown';
      const dName = (o as { assigned_driver_name?: string }).assigned_driver_name ?? 'Unknown';
      if (!map[dId]) map[dId] = { id: dId, name: dName, email: '', deliveries: 0, earnings: 0, reimbursements: 0, eligible1099: false };
      const rev = (o as { revenue?: number }).revenue ?? 0;
      map[dId].deliveries  += 1;
      map[dId].earnings    += rev * 0.78; // driver pay approximation from same source as Reports
    }
    const aggs = Object.values(map).map(d => ({ ...d, eligible1099: d.earnings >= THRESHOLD }));
    setDrivers(aggs);

    setRecords((recRes.data as Record1099[]) ?? []);
    setDocs((docRes.data as TaxDocument[]) ?? []);
    setAutomation(autoRes.data as AutomationSettings | null);
    setEventLog((logRes.data as EventLog[]) ?? []);
    setLoading(false);
  }, [isDemo, tenantId, taxYear]);

  useEffect(() => { load(); }, [load]);

  // Derived totals
  const totalPaid   = records.reduce((s, r) => s + r.total_paid, 0);
  const totalReimb  = drivers.reduce((s, d) => s + d.reimbursements, 0);
  const expenses    = totalReimb;
  const netProfit   = totalRevenue - totalPaid - expenses;
  const count1099   = records.filter(r => r.total_paid >= THRESHOLD).length;

  return (
    <div className="min-h-screen p-4 sm:p-6">
      {/* Demo banner */}
      {isDemo && (
        <div className="flex items-start gap-3 px-4 py-3 mb-5 rounded-xl bg-amber-500/8 border border-amber-500/20">
          <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-300/80">Demo mode — showing sample tax data. Real data loads once you sign in.</p>
        </div>
      )}

      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-black text-white">Tax Center</h1>
          <p className="text-xs text-white/35 mt-0.5">1099s, expenses, and tax-ready documents</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Year selector */}
          <div className="relative">
            <select value={taxYear} onChange={e => setTaxYear(Number(e.target.value))}
              className="appearance-none pl-3 pr-8 py-2 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm font-semibold text-white focus:outline-none focus:border-blue-500/30 transition-colors">
              {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30 pointer-events-none" />
          </div>
          <button onClick={load} disabled={loading}
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/40 hover:text-white hover:border-white/[0.15] transition-colors disabled:opacity-40">
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 mb-6">
        <KpiCard icon={TrendingUp}  label="Total Revenue"     value={fmt$(totalRevenue)} iconBg="bg-emerald-500/15" iconColor="text-emerald-400" valueColor="text-emerald-400" accentColor="border-emerald-500/45" trend="up" />
        <KpiCard icon={Truck}       label="Driver Payments"   value={fmt$(totalPaid)}    iconBg="bg-blue-500/15"    iconColor="text-blue-400"    valueColor="text-white"        accentColor="border-blue-500/40" />
        <KpiCard icon={Receipt}     label="Business Expenses" value={fmt$(expenses)}     iconBg="bg-red-500/15"     iconColor="text-red-400"     valueColor="text-red-400"      accentColor="border-red-500/50" />
        <KpiCard icon={DollarSign}  label="Net Profit"        value={fmt$(netProfit)}    iconBg={netProfit >= 0 ? 'bg-emerald-500/15' : 'bg-red-500/15'} iconColor={netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'} valueColor={netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'} accentColor={netProfit >= 0 ? 'border-emerald-500/45' : 'border-red-500/50'} />
        <KpiCard icon={Package}     label="Total Deliveries"  value={String(totalDeliveries)} iconBg="bg-amber-500/15"  iconColor="text-amber-400"   valueColor="text-white"   accentColor="border-amber-500/50" />
        <KpiCard icon={Users}       label="1099 Drivers"      value={String(count1099)}  iconBg="bg-violet-500/15"  iconColor="text-violet-400"  valueColor="text-violet-400"   accentColor="border-violet-500/45" />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-5 bg-white/[0.03] border border-white/[0.06] rounded-2xl p-1 w-fit">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-semibold transition-all',
              tab === t.id
                ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20'
                : 'text-white/40 hover:text-white/70',
            )}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'overview'  && <OverviewTab records={records} expenses={expenses} totalRevenue={totalRevenue} netProfit={netProfit} totalDeliveries={totalDeliveries} />}
      {tab === '1099s'     && <Driver1099sTab records={records} tenantId={tenantId} onRefresh={load} />}
      {tab === 'expenses'  && <ExpensesTab drivers={drivers} totalReimb={totalReimb} />}
      {tab === 'documents' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5">
          <TaxDocumentsTab docs={docs} tenantId={tenantId} taxYear={taxYear} onRefresh={load} />
          <AutomationPanel tenantId={tenantId} settings={automation} eventLog={eventLog} onRefresh={load} />
        </div>
      )}
    </div>
  );
}
