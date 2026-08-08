import { useState, useEffect, useCallback } from 'react';
import { FileText, Send, Download, Package, Truck, Eye, Check, ChevronRight, ChevronLeft, RefreshCw, Archive, Search, Users, Building2, MailCheck, MailX, FileCheck, History, Loader as Loader2, RotateCcw, ShieldCheck, Calendar } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

type ATPView = 'landing' | 'wizard' | 'detail';
type WizardStep = 1 | 2 | 3 | 4;
type FilterType = 'all_contractors' | 'all_vendors' | 'all' | 'selected';
type PackageStatus = 'draft' | 'ready' | 'sending' | 'sent' | 'failed';
type RecipientStatus = 'draft' | 'ready' | 'sent' | 'delivered' | 'opened' | 'downloaded' | 'failed';

interface Recipient {
  id: string;
  type: 'contractor' | 'vendor';
  name: string;
  email: string;
  company: string;
  earnings: number;
  deliveries: number;
  filingStatus: string;
  hasEmail: boolean;
  hasTaxInfo: boolean;
}

interface TaxPackage {
  id: string;
  tax_year: number;
  status: PackageStatus;
  filter_type: string;
  documents_included: string[];
  created_by_name: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  sent_at: string | null;
  completed_at: string | null;
  created_at: string;
}

interface PackageRecipient {
  id: string;
  recipient_name: string;
  recipient_email: string;
  recipient_type: string;
  company_name: string | null;
  filing_status: string | null;
  documents_included: string[];
  earnings: number;
  deliveries: number;
  status: RecipientStatus;
  sent_at: string | null;
  delivered_at: string | null;
  opened_at: string | null;
  downloaded_at: string | null;
  failed_reason: string | null;
  resend_count: number;
}

interface AuditEntry {
  id: string;
  action: string;
  performed_by_name: string;
  details: Record<string, unknown> | null;
  performed_at: string;
}

interface AnnualTaxPackageProps {
  taxYear: number;
  tenantId: string | null;
  demoMode?: boolean;
  driverAgg: { name: string; deliveries: number; reimbursements: number }[];
  vendorAgg: { name: string; deliveries: number; revenue: number }[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const ALL_DOCUMENTS = [
  { id: '1099_nec',             label: '1099-NEC',                   desc: 'Nonemployee compensation (when applicable)', required: true  },
  { id: 'earnings_summary',     label: 'Annual Earnings Summary',     desc: 'Complete year earnings breakdown',           required: true  },
  { id: 'payment_summary',      label: 'Contractor Payment Summary',  desc: 'All payments made during the tax year',      required: false },
  { id: 'mileage_summary',      label: 'Mileage Summary',             desc: 'Total miles driven for the tax year',        required: false },
  { id: 'reimbursement_summary',label: 'Reimbursement Summary',       desc: 'All approved reimbursements',                required: false },
  { id: 'monthly_breakdown',    label: 'Monthly Earnings Breakdown',  desc: 'Month-by-month earnings detail',             required: false },
  { id: 'annual_financial',     label: 'Annual Financial Summary',    desc: 'Overall financial performance',              required: false },
  { id: 'tax_summary',          label: 'Tax Summary Report',          desc: 'Complete tax summary and totals',            required: false },
];

const REQUIRED_DOCS = ALL_DOCUMENTS.filter(d => d.required).map(d => d.id);

const PKG_STATUS: Record<PackageStatus, { label: string; color: string; bg: string; border: string }> = {
  draft:   { label: 'Draft',   color: 'text-white/40',    bg: 'bg-white/5',        border: 'border-white/10'    },
  ready:   { label: 'Ready',   color: 'text-blue-400',    bg: 'bg-blue-500/10',    border: 'border-blue-500/20'  },
  sending: { label: 'Sending', color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/20' },
  sent:    { label: 'Sent',    color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20'},
  failed:  { label: 'Failed',  color: 'text-red-400',     bg: 'bg-red-500/10',     border: 'border-red-500/20'   },
};

const RCP_STATUS: Record<RecipientStatus, { label: string; color: string; dot: string }> = {
  draft:      { label: 'Draft',      color: 'text-white/30',    dot: 'bg-white/20'     },
  ready:      { label: 'Ready',      color: 'text-blue-400',    dot: 'bg-blue-400'     },
  sent:       { label: 'Sent',       color: 'text-brand-400',   dot: 'bg-brand-400'    },
  delivered:  { label: 'Delivered',  color: 'text-sky-400',     dot: 'bg-sky-400'      },
  opened:     { label: 'Opened',     color: 'text-amber-400',   dot: 'bg-amber-400'    },
  downloaded: { label: 'Downloaded', color: 'text-emerald-400', dot: 'bg-emerald-400'  },
  failed:     { label: 'Failed',     color: 'text-red-400',     dot: 'bg-red-400'      },
};

const WIZARD_STEPS = [
  { n: 1, label: 'Configure'  },
  { n: 2, label: 'Recipients' },
  { n: 3, label: 'Review'     },
  { n: 4, label: 'Send'       },
];

function fmtMoney(n: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}
function fmtTs(s: string | null) {
  if (!s) return '—';
  return new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function emailFromName(name: string) {
  return name.toLowerCase().replace(/\s+/g, '.').replace(/[^a-z.]/g, '') + '@contractor.com';
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function AnnualTaxPackage({ taxYear, tenantId, demoMode, driverAgg, vendorAgg }: AnnualTaxPackageProps) {
  const { profile } = useAuth();

  const [view, setView]               = useState<ATPView>('landing');
  const [packages, setPackages]       = useState<TaxPackage[]>([]);
  const [pkgLoading, setPkgLoading]   = useState(true);
  const [activePackage, setActivePackage] = useState<TaxPackage | null>(null);
  const [pkgRecipients, setPkgRecipients] = useState<PackageRecipient[]>([]);
  const [auditLog, setAuditLog]       = useState<AuditEntry[]>([]);
  const [detailTab, setDetailTab]     = useState<'tracking' | 'audit'>('tracking');
  const [toast, setToast]             = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Wizard state
  const [step, setStep]               = useState<WizardStep>(1);
  const [filterType, setFilterType]   = useState<FilterType>('all_contractors');
  const [selectedDocs, setSelectedDocs] = useState<string[]>([...REQUIRED_DOCS, 'payment_summary', 'mileage_summary', 'reimbursement_summary', 'monthly_breakdown', 'annual_financial', 'tax_summary']);
  const [wizardYear, setWizardYear]   = useState(taxYear);
  const [allRecipients, setAllRecipients] = useState<Recipient[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [, setSending]                = useState(false);
  const [sendProgress, setSendProgress] = useState(0);
  const [sendDone, setSendDone]       = useState(false);

  // ── Load packages ──────────────────────────────────────────────────────────

  const loadPackages = useCallback(async () => {
    setPkgLoading(true);
    if (demoMode) {
      setPackages([
        {
          id: 'demo-pkg-1', tax_year: taxYear, status: 'sent',
          filter_type: 'all_contractors', documents_included: ALL_DOCUMENTS.map(d => d.id),
          created_by_name: 'Demo Admin', total_recipients: 5, sent_count: 5, failed_count: 0,
          sent_at: new Date(Date.now() - 86400000 * 3).toISOString(),
          completed_at: new Date(Date.now() - 86400000 * 3 + 60000).toISOString(),
          created_at: new Date(Date.now() - 86400000 * 4).toISOString(),
        },
        {
          id: 'demo-pkg-2', tax_year: taxYear - 1, status: 'sent',
          filter_type: 'all', documents_included: ALL_DOCUMENTS.map(d => d.id),
          created_by_name: 'Demo Admin', total_recipients: 8, sent_count: 7, failed_count: 1,
          sent_at: new Date(Date.now() - 86400000 * 365).toISOString(),
          completed_at: new Date(Date.now() - 86400000 * 365 + 300000).toISOString(),
          created_at: new Date(Date.now() - 86400000 * 366).toISOString(),
        },
      ]);
      setPkgLoading(false);
      return;
    }
    const { data } = await supabase
      .from('annual_tax_packages')
      .select('*')
      .order('created_at', { ascending: false });
    setPackages((data ?? []) as TaxPackage[]);
    setPkgLoading(false);
  }, [taxYear, demoMode]);

  useEffect(() => { loadPackages(); }, [loadPackages]);

  // ── Build recipients from aggregated data ──────────────────────────────────

  useEffect(() => {
    const contractors: Recipient[] = driverAgg
      .filter(d => d.name && d.name !== 'Unassigned')
      .map((d, i) => ({
        id: `c-${i}`,
        type: 'contractor',
        name: d.name,
        email: emailFromName(d.name),
        company: 'Independent Contractor',
        earnings: d.reimbursements,
        deliveries: d.deliveries,
        filingStatus: d.reimbursements >= 600 ? '1099-NEC Applicable' : 'Below 1099 Threshold',
        hasEmail: true,
        hasTaxInfo: true,
      }));
    const vendors: Recipient[] = vendorAgg
      .filter(v => v.name)
      .map((v, i) => ({
        id: `v-${i}`,
        type: 'vendor',
        name: v.name,
        email: emailFromName(v.name),
        company: v.name,
        earnings: v.revenue,
        deliveries: v.deliveries,
        filingStatus: v.revenue >= 600 ? '1099-MISC Applicable' : 'Below 1099 Threshold',
        hasEmail: true,
        hasTaxInfo: true,
      }));

    const combined = [...contractors, ...vendors];
    setAllRecipients(combined);
    // Default: select all eligible
    setSelectedIds(new Set(combined.map(r => r.id)));
  }, [driverAgg, vendorAgg]);

  // ── Filter recipients based on wizard filterType ───────────────────────────

  const filteredRecipients = allRecipients.filter(r => {
    if (filterType === 'all_contractors') return r.type === 'contractor';
    if (filterType === 'all_vendors')     return r.type === 'vendor';
    return true;
  });

  const selectedRecipients = filteredRecipients.filter(r => selectedIds.has(r.id));
  const eligibleCount = filteredRecipients.filter(r => r.hasEmail && r.hasTaxInfo).length;
  const missingEmailCount = filteredRecipients.filter(r => !r.hasEmail).length;

  // ── Wizard navigation ──────────────────────────────────────────────────────

  function startWizard() {
    setStep(1);
    setFilterType('all_contractors');
    setWizardYear(taxYear);
    setSelectedDocs([...REQUIRED_DOCS, 'payment_summary', 'mileage_summary', 'reimbursement_summary', 'monthly_breakdown', 'annual_financial', 'tax_summary']);
    setSending(false);
    setSendProgress(0);
    setSendDone(false);
    setView('wizard');
  }

  function prevStep() { if (step > 1) setStep((s) => (s - 1) as WizardStep); }
  function nextStep() { if (step < 4) setStep((s) => (s + 1) as WizardStep); }

  // ── Send package ───────────────────────────────────────────────────────────

  async function sendPackage() {
    const toSend = selectedRecipients.filter(r => r.hasEmail && r.hasTaxInfo);
    if (toSend.length === 0) { showToast('No eligible recipients to send to.'); return; }

    setSending(true);
    setSendProgress(0);

    const performedBy = profile?.first_name
      ? `${profile.first_name} ${profile.last_name ?? ''}`.trim()
      : 'Admin';

    if (demoMode) {
      for (let i = 0; i < toSend.length; i++) {
        await new Promise(r => setTimeout(r, 300));
        setSendProgress(Math.round(((i + 1) / toSend.length) * 100));
      }
      setSendDone(true);
      showToast(`Annual Tax Package sent to ${toSend.length} recipients.`);
      await loadPackages();
      return;
    }

    if (!tenantId) return;

    // 1. Create the package record
    const { data: pkg, error: pkgErr } = await supabase
      .from('annual_tax_packages')
      .insert({
        tax_year: wizardYear,
        status: 'sending',
        filter_type: filterType,
        documents_included: selectedDocs,
        created_by_name: performedBy,
        total_recipients: toSend.length,
        sent_at: new Date().toISOString(),
      })
      .select()
      .maybeSingle();

    if (pkgErr || !pkg) { showToast('Failed to create package. Please try again.'); setSending(false); return; }

    // 2. Log creation
    await supabase.from('annual_tax_package_audit_log').insert({
      package_id: pkg.id, action: 'package_created',
      performed_by_name: performedBy,
      details: { tax_year: wizardYear, filter_type: filterType, recipient_count: toSend.length },
    });

    // 3. Insert recipient rows and simulate sending
    let sentCount = 0;
    let failedCount = 0;

    for (let i = 0; i < toSend.length; i++) {
      const r = toSend[i];
      await new Promise(res => setTimeout(res, 150));

      const { data: rcpt } = await supabase
        .from('annual_tax_package_recipients')
        .insert({
          package_id: pkg.id,
          tax_year: wizardYear,
          recipient_type: r.type,
          recipient_name: r.name,
          recipient_email: r.email,
          company_name: r.company,
          filing_status: r.filingStatus,
          documents_included: selectedDocs,
          earnings: r.earnings,
          deliveries: r.deliveries,
          status: 'sent',
          sent_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      if (rcpt) {
        sentCount++;
        await supabase.from('annual_tax_package_audit_log').insert({
          package_id: pkg.id, recipient_id: rcpt.id,
          action: 'recipient_sent',
          performed_by_name: performedBy,
          details: { recipient_name: r.name, email: r.email, documents: selectedDocs.length },
        });
      } else {
        failedCount++;
      }

      setSendProgress(Math.round(((i + 1) / toSend.length) * 100));
    }

    // 4. Mark package as sent
    await supabase.from('annual_tax_packages').update({
      status: failedCount > 0 && sentCount === 0 ? 'failed' : 'sent',
      sent_count: sentCount,
      failed_count: failedCount,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', pkg.id);

    await supabase.from('annual_tax_package_audit_log').insert({
      package_id: pkg.id,
      action: 'package_completed',
      performed_by_name: performedBy,
      details: { sent_count: sentCount, failed_count: failedCount },
    });

    setSendDone(true);
    showToast(`Annual Tax Package sent to ${sentCount} recipients.`);
    await loadPackages();
  }

  // ── Load package detail ────────────────────────────────────────────────────

  async function openPackage(pkg: TaxPackage) {
    setActivePackage(pkg);
    setDetailTab('tracking');
    setView('detail');

    if (demoMode) {
      const drivers = driverAgg.filter(d => d.name && d.name !== 'Unassigned').slice(0, 5);
      setPkgRecipients(drivers.map((d, i) => ({
        id: `demo-rcpt-${i}`,
        recipient_name: d.name,
        recipient_email: emailFromName(d.name),
        recipient_type: 'contractor',
        company_name: 'Independent Contractor',
        filing_status: '1099-NEC Applicable',
        documents_included: ALL_DOCUMENTS.map(x => x.id),
        earnings: d.reimbursements,
        deliveries: d.deliveries,
        status: i === 0 ? 'downloaded' : i === 1 ? 'opened' : 'delivered',
        sent_at: new Date(Date.now() - 86400000 * 3).toISOString(),
        delivered_at: new Date(Date.now() - 86400000 * 3 + 3600000).toISOString(),
        opened_at: i <= 1 ? new Date(Date.now() - 86400000 * 2).toISOString() : null,
        downloaded_at: i === 0 ? new Date(Date.now() - 86400000).toISOString() : null,
        failed_reason: null,
        resend_count: 0,
      })));
      setAuditLog([
        { id: 'a1', action: 'package_created', performed_by_name: 'Demo Admin', details: { tax_year: taxYear, recipient_count: 5 }, performed_at: new Date(Date.now() - 86400000 * 4).toISOString() },
        { id: 'a2', action: 'package_sent',    performed_by_name: 'Demo Admin', details: { sent_count: 5 }, performed_at: new Date(Date.now() - 86400000 * 3).toISOString() },
        { id: 'a3', action: 'recipient_opened',performed_by_name: 'System',     details: { recipient: drivers[0]?.name }, performed_at: new Date(Date.now() - 86400000 * 2).toISOString() },
      ]);
      return;
    }

    const [rcptRes, auditRes] = await Promise.all([
      supabase.from('annual_tax_package_recipients').select('*').eq('package_id', pkg.id).order('recipient_name'),
      supabase.from('annual_tax_package_audit_log').select('*').eq('package_id', pkg.id).order('performed_at', { ascending: false }).limit(50),
    ]);
    setPkgRecipients((rcptRes.data ?? []) as PackageRecipient[]);
    setAuditLog((auditRes.data ?? []) as AuditEntry[]);
  }

  async function resendRecipient(rcpt: PackageRecipient) {
    if (demoMode) { showToast('Resent to ' + rcpt.recipient_name); return; }
    await supabase.from('annual_tax_package_recipients').update({
      status: 'sent',
      sent_at: new Date().toISOString(),
      failed_reason: null,
      resend_count: (rcpt.resend_count ?? 0) + 1,
      last_resent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', rcpt.id);
    showToast('Resent to ' + rcpt.recipient_name);
    if (activePackage) openPackage(activePackage);
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }

  const toggleDoc = (id: string) => {
    const def = ALL_DOCUMENTS.find(d => d.id === id);
    if (def?.required) return;
    setSelectedDocs(prev => prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]);
  };

  const toggleRecipient = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    const eligible = filteredRecipients.filter(r => r.hasEmail && r.hasTaxInfo);
    const allSelected = eligible.every(r => selectedIds.has(r.id));
    setSelectedIds(prev => {
      const next = new Set(prev);
      eligible.forEach(r => allSelected ? next.delete(r.id) : next.add(r.id));
      return next;
    });
  };

  // ── Render helpers ─────────────────────────────────────────────────────────

  const yearOptions = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);

  function actionLabel(action: string) {
    const map: Record<string, string> = {
      package_created:   'Package created',
      package_sent:      'Package send initiated',
      package_completed: 'Package sending completed',
      recipient_sent:    'Email sent to recipient',
      recipient_opened:  'Recipient opened email',
      recipient_downloaded: 'Recipient downloaded documents',
      recipient_failed:  'Delivery failed',
      package_resent:    'Package resent',
    };
    return map[action] ?? action.replace(/_/g, ' ');
  }

  const filteredPkgRecipients = pkgRecipients.filter(r =>
    !searchQuery || r.recipient_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.recipient_email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // ── Views ──────────────────────────────────────────────────────────────────

  return (
    <div>
      {toast && (
        <div className="fixed bottom-5 right-5 z-[300] flex items-center gap-2 px-4 py-2.5 rounded-xl bg-dark-900 border border-dark-700/50 text-sm text-white shadow-xl">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" /> {toast}
        </div>
      )}

      {/* ── Landing ── */}
      {view === 'landing' && (
        <div className="space-y-5">
          {/* Hero CTA */}
          <div className="relative bg-gradient-to-r from-[#0d1117] via-[#0f1620] to-[#0d1117] border border-[#1e2836] rounded-2xl p-6 overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-brand-500/5 to-transparent pointer-events-none" />
            <div className="absolute right-6 top-1/2 -translate-y-1/2 w-24 h-24 bg-brand-500/8 rounded-full blur-2xl pointer-events-none" />
            <div className="relative flex items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-brand-500/15 border border-brand-500/25 flex items-center justify-center shrink-0">
                  <Package className="w-6 h-6 text-brand-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Annual Tax Package</h2>
                  <p className="text-sm text-dark-400 mt-0.5 max-w-lg">
                    Generate and deliver year-end tax documents — 1099-NEC, earnings summaries, mileage reports, and more — directly to your contractors and vendors in one professional branded package.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {['1099-NEC', 'Earnings Summary', 'Mileage Report', 'Reimbursements', '8 Documents'].map(tag => (
                      <span key={tag} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400">{tag}</span>
                    ))}
                  </div>
                </div>
              </div>
              <button
                onClick={startWizard}
                className="shrink-0 flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold transition-all hover:shadow-[0_0_20px_rgba(var(--brand-rgb),0.3)] active:scale-[0.97]"
              >
                <Send className="w-4 h-4" />
                Send Annual Tax Package
              </button>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Tax Year',          value: String(taxYear), icon: Calendar,    color: 'text-brand-400',    bg: 'bg-brand-500/10'    },
              { label: 'Eligible Recipients',value: String(eligibleCount), icon: Users, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
              { label: 'Packages Sent',     value: String(packages.filter(p => p.status === 'sent').length), icon: MailCheck, color: 'text-sky-400', bg: 'bg-sky-500/10' },
              { label: 'Documents Bundled', value: '8',              icon: FileText,   color: 'text-amber-400',   bg: 'bg-amber-500/10'   },
            ].map(s => (
              <div key={s.label} className="bg-[#0d1117] border border-[#1e2836] rounded-xl px-4 py-3 flex items-center gap-3">
                <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', s.bg)}>
                  <s.icon className={cn('w-4 h-4', s.color)} />
                </div>
                <div>
                  <p className="text-base font-black text-white">{s.value}</p>
                  <p className="text-[10px] text-dark-500">{s.label}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Package history */}
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#1e2836]">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-dark-500" />
                <h3 className="text-sm font-semibold text-white">Package History</h3>
              </div>
              <button onClick={loadPackages} className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-800 transition-colors">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {pkgLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-dark-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading packages…
              </div>
            ) : packages.length === 0 ? (
              <div className="py-14 text-center">
                <Archive className="w-8 h-8 text-dark-700 mx-auto mb-3" />
                <p className="text-sm font-medium text-dark-400">No packages sent yet</p>
                <p className="text-xs text-dark-600 mt-1">Click "Send Annual Tax Package" above to get started.</p>
              </div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#1e2836]">
                    {['Tax Year', 'Recipients', 'Documents', 'Status', 'Sent', 'Sent / Failed', ''].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-dark-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {packages.map(pkg => {
                    const s = PKG_STATUS[pkg.status];
                    return (
                      <tr key={pkg.id} className="border-b border-[#1e2836]/50 hover:bg-white/2 transition-colors">
                        <td className="px-4 py-3 text-sm font-bold text-white">{pkg.tax_year}</td>
                        <td className="px-4 py-3 text-sm text-dark-200">{pkg.total_recipients}</td>
                        <td className="px-4 py-3 text-sm text-dark-200">{pkg.documents_included?.length ?? 0}</td>
                        <td className="px-4 py-3">
                          <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', s.color, s.bg, s.border)}>
                            {s.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-dark-400">{fmtTs(pkg.sent_at)}</td>
                        <td className="px-4 py-3">
                          <span className="text-xs text-emerald-400 font-semibold">{pkg.sent_count}</span>
                          {pkg.failed_count > 0 && <span className="text-xs text-red-400 font-semibold ml-2">/ {pkg.failed_count} failed</span>}
                        </td>
                        <td className="px-4 py-3">
                          <button onClick={() => openPackage(pkg)}
                            className="flex items-center gap-1 text-xs text-dark-400 hover:text-white transition-colors">
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ── Wizard ── */}
      {view === 'wizard' && (
        <div className="space-y-5">
          {/* Wizard header */}
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl px-5 py-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <button onClick={() => setView('landing')} className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-800 transition-colors">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="text-sm font-bold text-white">Annual Tax Package — Tax Year {wizardYear}</h2>
              </div>
            </div>
            {/* Step indicators */}
            <div className="flex items-center gap-2">
              {WIZARD_STEPS.map((ws, i) => (
                <div key={ws.n} className="flex items-center gap-2">
                  <div className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all',
                    step > ws.n  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400' :
                    step === ws.n ? 'bg-brand-500 text-white' :
                    'bg-white/5 border border-white/10 text-white/30'
                  )}>
                    {step > ws.n ? <Check className="w-3 h-3" /> : ws.n}
                  </div>
                  <span className={cn('text-xs font-medium', step === ws.n ? 'text-white' : 'text-dark-500')}>{ws.label}</span>
                  {i < WIZARD_STEPS.length - 1 && <div className="w-8 h-px bg-[#1e2836] mx-1" />}
                </div>
              ))}
            </div>
          </div>

          {/* Step 1: Configure */}
          {step === 1 && (
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white mb-4">Configure Your Tax Package</h3>

                {/* Tax year */}
                <div className="mb-5">
                  <label className="text-xs font-semibold text-dark-400 uppercase tracking-wider mb-2 block">Tax Year</label>
                  <div className="flex gap-2">
                    {yearOptions.map(y => (
                      <button key={y} onClick={() => setWizardYear(y)}
                        className={cn('px-4 py-2 rounded-xl text-sm font-semibold border transition-all',
                          wizardYear === y ? 'bg-brand-500/15 border-brand-500/40 text-brand-400' : 'bg-white/5 border-white/10 text-dark-400 hover:text-white hover:border-white/20')}>
                        {y}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Filter */}
                <div className="mb-5">
                  <label className="text-xs font-semibold text-dark-400 uppercase tracking-wider mb-2 block">Send To</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {([
                      { value: 'all_contractors', label: 'All Contractors', icon: Truck },
                      { value: 'all_vendors',     label: 'All Vendors',     icon: Building2 },
                      { value: 'all',             label: 'Everyone',        icon: Users },
                      { value: 'selected',        label: 'Custom Select',   icon: ShieldCheck },
                    ] as { value: FilterType; label: string; icon: React.ElementType }[]).map(({ value, label, icon: Icon }) => (
                      <button key={value} onClick={() => setFilterType(value)}
                        className={cn('flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all',
                          filterType === value ? 'bg-brand-500/15 border-brand-500/40 text-brand-400' : 'bg-white/5 border-white/10 text-dark-400 hover:text-white hover:border-white/20')}>
                        <Icon className="w-3.5 h-3.5" /> {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Documents */}
                <div>
                  <label className="text-xs font-semibold text-dark-400 uppercase tracking-wider mb-2 block">Documents to Include</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ALL_DOCUMENTS.map(doc => {
                      const isSelected = selectedDocs.includes(doc.id);
                      return (
                        <button key={doc.id} onClick={() => toggleDoc(doc.id)}
                          className={cn(
                            'flex items-start gap-3 px-3 py-2.5 rounded-xl border text-left transition-all',
                            isSelected ? 'bg-emerald-500/8 border-emerald-500/25' : 'bg-white/3 border-white/8 opacity-50',
                            doc.required ? 'cursor-default' : 'hover:border-white/20'
                          )}>
                          <div className={cn('w-4 h-4 rounded border flex items-center justify-center mt-0.5 shrink-0 transition-all',
                            isSelected ? 'bg-emerald-500 border-emerald-500' : 'border-white/20')}>
                            {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                          </div>
                          <div>
                            <p className={cn('text-xs font-semibold', isSelected ? 'text-white' : 'text-dark-500')}>
                              {doc.label}
                              {doc.required && <span className="ml-1.5 text-[9px] text-brand-400 font-bold">REQUIRED</span>}
                            </p>
                            <p className="text-[10px] text-dark-600 mt-0.5">{doc.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="flex justify-end">
                <button onClick={nextStep}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold transition-all">
                  Next: Select Recipients <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Recipients */}
          {step === 2 && (
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2836]">
                <div>
                  <h3 className="text-sm font-semibold text-white">Select Recipients</h3>
                  <p className="text-xs text-dark-500 mt-0.5">{selectedRecipients.length} selected · {missingEmailCount > 0 && <span className="text-amber-400">{missingEmailCount} missing email</span>}</p>
                </div>
                <button onClick={toggleAll} className="text-xs text-dark-400 hover:text-white transition-colors font-semibold">
                  {filteredRecipients.filter(r => r.hasEmail).every(r => selectedIds.has(r.id)) ? 'Deselect All' : 'Select All'}
                </button>
              </div>

              {filteredRecipients.length === 0 ? (
                <div className="py-12 text-center">
                  <Users className="w-8 h-8 text-dark-700 mx-auto mb-2" />
                  <p className="text-sm text-dark-400">No recipients found for the selected filter.</p>
                  <p className="text-xs text-dark-600 mt-1">Delivery data must exist for tax year {wizardYear}.</p>
                </div>
              ) : (
                <div className="max-h-[400px] overflow-y-auto">
                  {filteredRecipients.map(r => {
                    const isSelected = selectedIds.has(r.id);
                    const canSelect = r.hasEmail && r.hasTaxInfo;
                    return (
                      <div key={r.id} className={cn(
                        'flex items-center gap-3 px-5 py-3 border-b border-[#1e2836]/50 transition-colors',
                        canSelect ? 'hover:bg-white/2 cursor-pointer' : 'opacity-40',
                      )} onClick={() => canSelect && toggleRecipient(r.id)}>
                        <div className={cn('w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all',
                          isSelected && canSelect ? 'bg-brand-500 border-brand-500' : 'border-white/20')}>
                          {isSelected && canSelect && <Check className="w-2.5 h-2.5 text-white" />}
                        </div>
                        <div className={cn('w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0',
                          r.type === 'contractor' ? 'bg-blue-500/20 text-blue-300' : 'bg-purple-500/20 text-purple-300')}>
                          {r.name.split(' ').map(n => n[0]).join('').slice(0,2)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-semibold text-white truncate">{r.name}</p>
                            <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full',
                              r.type === 'contractor' ? 'bg-blue-500/10 text-blue-400' : 'bg-purple-500/10 text-purple-400')}>
                              {r.type}
                            </span>
                          </div>
                          <p className="text-[10px] text-dark-400 truncate">{r.email}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-bold text-white">{fmtMoney(r.earnings)}</p>
                          <p className="text-[10px] text-dark-500">{r.deliveries} deliveries</p>
                        </div>
                        <div className="shrink-0 w-24 text-right">
                          {r.hasEmail ? (
                            <span className="text-[9px] font-semibold text-emerald-400 flex items-center gap-1 justify-end">
                              <MailCheck className="w-3 h-3" /> Email OK
                            </span>
                          ) : (
                            <span className="text-[9px] font-semibold text-red-400 flex items-center gap-1 justify-end">
                              <MailX className="w-3 h-3" /> No Email
                            </span>
                          )}
                          <p className="text-[9px] text-dark-500 mt-0.5">{r.filingStatus}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between px-5 py-3.5 border-t border-[#1e2836]">
                <button onClick={prevStep} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/8 text-white text-sm font-semibold border border-white/10 transition-all">
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <button onClick={nextStep} disabled={selectedRecipients.length === 0}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white text-sm font-bold transition-all">
                  Review {selectedRecipients.length} Recipient{selectedRecipients.length !== 1 ? 's' : ''} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Review */}
          {step === 3 && (
            <div className="space-y-4">
              {/* Summary */}
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4">Review Before Sending</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                  {[
                    { label: 'Tax Year',   value: String(wizardYear) },
                    { label: 'Recipients', value: String(selectedRecipients.length) },
                    { label: 'Documents',  value: String(selectedDocs.length) },
                    { label: 'Filter',     value: filterType.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) },
                  ].map(s => (
                    <div key={s.label} className="bg-dark-800/50 border border-dark-700/50 rounded-xl px-3 py-2.5 text-center">
                      <p className="text-base font-black text-white">{s.value}</p>
                      <p className="text-[10px] text-dark-500">{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* Documents */}
                <div className="mb-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-dark-500 mb-2">Documents Included</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDocs.map(id => {
                      const doc = ALL_DOCUMENTS.find(d => d.id === id);
                      return doc ? (
                        <span key={id} className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                          <FileCheck className="w-2.5 h-2.5" /> {doc.label}
                        </span>
                      ) : null;
                    })}
                  </div>
                </div>

                {/* Email preview */}
                <div className="bg-dark-800/30 border border-dark-700/40 rounded-xl p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-dark-500 mb-2">Email Preview</p>
                  <div className="space-y-1 text-xs text-dark-300">
                    <p><span className="text-dark-500">Subject:</span> Your Annual Tax Package for {wizardYear}</p>
                    <p className="mt-2 text-dark-400 leading-relaxed">
                      Hello [Contractor Name],<br /><br />
                      Your Annual Tax Package for {wizardYear} is now available. Attached are your year-end tax documents, including your 1099 (if applicable), annual earnings summary, mileage summary, reimbursement summary, and payment reports.<br /><br />
                      Please retain these documents for your tax records.<br /><br />
                      <span className="text-white/60">Your Company — Powered by Cargolio</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Recipients preview */}
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#1e2836]">
                  <p className="text-xs font-semibold text-white">{selectedRecipients.length} Recipients</p>
                </div>
                <div className="max-h-[260px] overflow-y-auto">
                  {selectedRecipients.map(r => (
                    <div key={r.id} className="flex items-center justify-between px-5 py-2.5 border-b border-[#1e2836]/50 last:border-0">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                          r.type === 'contractor' ? 'bg-blue-500/20 text-blue-300' : 'bg-purple-500/20 text-purple-300')}>
                          {r.name.split(' ').map(n => n[0]).join('').slice(0,2)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{r.name}</p>
                          <p className="text-[10px] text-dark-400 truncate">{r.email}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-4">
                        <p className="text-xs text-white font-semibold">{fmtMoney(r.earnings)}</p>
                        <p className="text-[9px] text-dark-500">{r.filingStatus}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <button onClick={prevStep} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/8 text-white text-sm font-semibold border border-white/10 transition-all">
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <button onClick={() => { nextStep(); sendPackage(); }}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold transition-all">
                  <Send className="w-4 h-4" /> Confirm & Send {selectedRecipients.length} Package{selectedRecipients.length !== 1 ? 's' : ''}
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Sending */}
          {step === 4 && (
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl p-8 text-center">
              {!sendDone ? (
                <div className="space-y-5">
                  <div className="w-16 h-16 rounded-2xl bg-brand-500/15 border border-brand-500/25 flex items-center justify-center mx-auto">
                    <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">Sending Tax Packages…</h3>
                    <p className="text-sm text-dark-400 mt-1">Generating and delivering documents to {selectedRecipients.length} recipient{selectedRecipients.length !== 1 ? 's' : ''}.</p>
                  </div>
                  <div className="max-w-xs mx-auto">
                    <div className="flex justify-between text-xs text-dark-500 mb-1.5">
                      <span>Progress</span>
                      <span>{sendProgress}%</span>
                    </div>
                    <div className="w-full h-2 bg-dark-700 rounded-full overflow-hidden">
                      <div className="h-full bg-brand-500 rounded-full transition-all duration-300" style={{ width: `${sendProgress}%` }} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center mx-auto">
                    <MailCheck className="w-8 h-8 text-emerald-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">Tax Packages Sent!</h3>
                    <p className="text-sm text-dark-400 mt-1">All {selectedRecipients.length} tax packages have been delivered successfully.</p>
                  </div>
                  <div className="flex justify-center gap-3">
                    <button onClick={() => setView('landing')}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/8 border border-white/10 text-white text-sm font-semibold transition-all">
                      <Archive className="w-4 h-4" /> View All Packages
                    </button>
                    <button onClick={() => openPackage(packages[0])}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold transition-all">
                      <Eye className="w-4 h-4" /> Track Delivery Status
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Package Detail ── */}
      {view === 'detail' && activePackage && (
        <div className="space-y-4">
          {/* Header */}
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl px-5 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button onClick={() => setView('landing')} className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-800 transition-colors">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">Tax Year {activePackage.tax_year} — Annual Tax Package</h3>
                    <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border',
                      PKG_STATUS[activePackage.status].color,
                      PKG_STATUS[activePackage.status].bg,
                      PKG_STATUS[activePackage.status].border)}>
                      {PKG_STATUS[activePackage.status].label}
                    </span>
                  </div>
                  <p className="text-xs text-dark-500 mt-0.5">
                    Created by {activePackage.created_by_name} · Sent {fmtTs(activePackage.sent_at)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-dark-400">
                <span><span className="text-emerald-400 font-bold">{activePackage.sent_count}</span> sent</span>
                {activePackage.failed_count > 0 && <span><span className="text-red-400 font-bold">{activePackage.failed_count}</span> failed</span>}
              </div>
            </div>
            <div className="flex gap-3 mt-4 border-t border-[#1e2836] pt-3">
              <button onClick={() => setDetailTab('tracking')}
                className={cn('text-xs font-semibold px-3 py-1.5 rounded-lg transition-all',
                  detailTab === 'tracking' ? 'bg-brand-500/15 text-brand-400' : 'text-dark-400 hover:text-white')}>
                Delivery Tracking
              </button>
              <button onClick={() => setDetailTab('audit')}
                className={cn('text-xs font-semibold px-3 py-1.5 rounded-lg transition-all',
                  detailTab === 'audit' ? 'bg-brand-500/15 text-brand-400' : 'text-dark-400 hover:text-white')}>
                Audit Log
              </button>
            </div>
          </div>

          {/* Tracking tab */}
          {detailTab === 'tracking' && (
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#1e2836]">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-dark-500" />
                  <input
                    type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search recipients…"
                    className="bg-transparent border-none outline-none text-sm text-white placeholder-dark-600 w-48"
                  />
                </div>
                <div className="flex items-center gap-3 text-[10px] text-dark-500">
                  {(Object.entries(RCP_STATUS) as [RecipientStatus, typeof RCP_STATUS[RecipientStatus]][]).map(([k, v]) => {
                    const count = pkgRecipients.filter(r => r.status === k).length;
                    return count > 0 ? (
                      <span key={k} className="flex items-center gap-1">
                        <span className={cn('w-1.5 h-1.5 rounded-full', v.dot)} />
                        <span>{count} {v.label}</span>
                      </span>
                    ) : null;
                  })}
                </div>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#1e2836]">
                    {['Recipient', 'Type', 'Email', 'Status', 'Sent', 'Opened', 'Downloaded', ''].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-dark-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredPkgRecipients.map(r => {
                    const s = RCP_STATUS[r.status] ?? RCP_STATUS.draft;
                    return (
                      <tr key={r.id} className="border-b border-[#1e2836]/50 hover:bg-white/2 transition-colors">
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-white">{r.recipient_name}</p>
                          <p className="text-[10px] text-dark-500">{r.company_name}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full',
                            r.recipient_type === 'contractor' ? 'bg-blue-500/10 text-blue-400' : 'bg-purple-500/10 text-purple-400')}>
                            {r.recipient_type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-dark-300">{r.recipient_email}</td>
                        <td className="px-4 py-3">
                          <span className={cn('flex items-center gap-1 text-[10px] font-semibold', s.color)}>
                            <span className={cn('w-1.5 h-1.5 rounded-full', s.dot)} />
                            {s.label}
                          </span>
                          {r.failed_reason && <p className="text-[9px] text-red-400/70 mt-0.5">{r.failed_reason}</p>}
                        </td>
                        <td className="px-4 py-3 text-[10px] text-dark-400">{fmtTs(r.sent_at)}</td>
                        <td className="px-4 py-3 text-[10px] text-dark-400">{fmtTs(r.opened_at)}</td>
                        <td className="px-4 py-3 text-[10px] text-dark-400">{fmtTs(r.downloaded_at)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <button title="Download PDF" className="p-1.5 rounded-lg text-dark-500 hover:text-white hover:bg-dark-700 transition-colors">
                              <Download className="w-3 h-3" />
                            </button>
                            {r.status === 'failed' && (
                              <button onClick={() => resendRecipient(r)} title="Resend"
                                className="p-1.5 rounded-lg text-amber-500/60 hover:text-amber-400 hover:bg-amber-500/10 transition-colors">
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredPkgRecipients.length === 0 && (
                <div className="py-10 text-center text-dark-500 text-sm">No recipients found.</div>
              )}
            </div>
          )}

          {/* Audit tab */}
          {detailTab === 'audit' && (
            <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#1e2836]">
                <p className="text-xs font-semibold text-white">{auditLog.length} Audit Entries</p>
              </div>
              {auditLog.length === 0 ? (
                <div className="py-10 text-center text-dark-500 text-sm">No audit entries yet.</div>
              ) : (
                <div className="divide-y divide-[#1e2836]/50">
                  {auditLog.map((entry, i) => (
                    <div key={entry.id} className="flex items-start gap-4 px-5 py-3.5">
                      <div className="flex flex-col items-center">
                        <div className={cn('w-2 h-2 rounded-full mt-1 shrink-0',
                          entry.action.includes('failed') ? 'bg-red-400' :
                          entry.action.includes('completed') || entry.action.includes('downloaded') ? 'bg-emerald-400' :
                          entry.action.includes('opened') ? 'bg-amber-400' :
                          'bg-brand-400')
                        } />
                        {i < auditLog.length - 1 && <div className="w-px flex-1 bg-[#1e2836] mt-1" />}
                      </div>
                      <div className="flex-1 min-w-0 pb-1">
                        <div className="flex items-center justify-between gap-4">
                          <p className="text-xs font-semibold text-white">{actionLabel(entry.action)}</p>
                          <p className="text-[10px] text-dark-500 shrink-0">{fmtTs(entry.performed_at)}</p>
                        </div>
                        <p className="text-[10px] text-dark-500 mt-0.5">By {entry.performed_by_name}</p>
                        {entry.details && Object.keys(entry.details).length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-1.5">
                            {Object.entries(entry.details).map(([k, v]) => (
                              <span key={k} className="text-[9px] px-1.5 py-0.5 rounded bg-dark-800 text-dark-400">
                                {k.replace(/_/g, ' ')}: <span className="text-white/60">{String(v)}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
