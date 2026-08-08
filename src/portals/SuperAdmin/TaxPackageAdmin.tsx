import { useState, useEffect } from 'react';
import {
  Package, Send, RefreshCw, History, TriangleAlert as AlertTriangle,
  Check, Loader as Loader2, MailCheck, Building2, CreditCard,
  ChevronDown, Search, ShieldCheck, FileText,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface TaxPkg {
  id: string;
  tax_year: number;
  status: string;
  filter_type: string;
  created_by_name: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  sent_at: string | null;
  completed_at: string | null;
  created_at: string;
  tenant_id: string;
}

interface AuditEntry {
  id: string;
  action: string;
  performed_by_name: string;
  details: Record<string, unknown> | null;
  performed_at: string;
  package_id: string | null;
}

interface Tenant {
  id: string;
  name: string;
  subscription_status: string;
  trial_lifetime_access: boolean;
}

interface Plan { id: string; name: string; price_monthly: number }

interface PlatformSetting { key: string; value: string }

const PKG_STATUS: Record<string, { label: string; color: string; bg: string; border: string }> = {
  draft:   { label: 'Draft',   color: 'text-white/40',    bg: 'bg-white/5',        border: 'border-white/10' },
  ready:   { label: 'Ready',   color: 'text-blue-400',    bg: 'bg-blue-500/10',    border: 'border-blue-500/20' },
  sending: { label: 'Sending', color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/20' },
  sent:    { label: 'Sent',    color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  failed:  { label: 'Failed',  color: 'text-red-400',     bg: 'bg-red-500/10',     border: 'border-red-500/20' },
};

function fmtTs(s: string | null) {
  if (!s) return '—';
  return new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)}
      className={cn('relative w-11 h-6 rounded-full transition-colors duration-200', value ? 'bg-blue-600' : 'bg-white/10')}>
      <span className={cn('absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200', value && 'translate-x-5')} />
    </button>
  );
}

export default function SuperAdminTaxPackage() {
  const [packages, setPackages]     = useState<TaxPkg[]>([]);
  const [auditLog, setAuditLog]     = useState<AuditEntry[]>([]);
  const [tenants, setTenants]       = useState<Tenant[]>([]);
  const [plans, setPlans]           = useState<Plan[]>([]);
  const [loading, setLoading]       = useState(true);
  const [activeTab, setActiveTab]   = useState<'overview' | 'tenants' | 'access' | 'settings' | 'audit'>('overview');
  const [toast, setToast]           = useState('');
  const [saving, setSaving]         = useState(false);
  const [tenantSearch, setTenantSearch] = useState('');

  // Settings
  const [enabled, setEnabled]                 = useState(true);
  const [includeInPlans, setIncludeInPlans]   = useState<string[]>([]);
  const [filingDeadline, setFilingDeadline]   = useState('January 31');
  const [defaultTemplate, setDefaultTemplate] = useState('standard');

  // Stats
  const totalSent       = packages.filter(p => p.status === 'sent').length;
  const totalFailed     = packages.filter(p => p.status === 'failed').length;
  const totalRecipients = packages.reduce((s, p) => s + (p.sent_count ?? 0), 0);
  const uniqueTenants   = new Set(packages.map(p => p.tenant_id)).size;

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    setLoading(true);
    const [pkgRes, auditRes, settingsRes, tenantsRes, plansRes] = await Promise.all([
      supabase.from('annual_tax_packages').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('annual_tax_package_audit_log').select('*').order('performed_at', { ascending: false }).limit(200),
      supabase.from('platform_settings').select('key,value').in('key', [
        'tax_package_enabled', 'tax_filing_deadline', 'tax_email_template', 'tax_package_plan_ids',
      ]),
      supabase.from('tenants').select('id, name, subscription_status, trial_lifetime_access').order('name'),
      supabase.from('subscription_plans').select('id, name, price_monthly').eq('is_active', true).order('position'),
    ]);
    setPackages((pkgRes.data ?? []) as TaxPkg[]);
    setAuditLog((auditRes.data ?? []) as AuditEntry[]);
    setTenants((tenantsRes.data ?? []) as Tenant[]);
    setPlans((plansRes.data ?? []) as Plan[]);

    const settings = (settingsRes.data ?? []) as PlatformSetting[];
    const m = Object.fromEntries(settings.map(s => [s.key, s.value]));
    if (m.tax_package_enabled !== undefined) setEnabled(m.tax_package_enabled !== 'false');
    if (m.tax_filing_deadline) setFilingDeadline(m.tax_filing_deadline);
    if (m.tax_email_template)  setDefaultTemplate(m.tax_email_template);
    if (m.tax_package_plan_ids) {
      try { setIncludeInPlans(JSON.parse(m.tax_package_plan_ids)); } catch { /* ignore */ }
    }

    setLoading(false);
  }

  async function saveSettings() {
    setSaving(true);
    const upserts = [
      { key: 'tax_package_enabled',  value: String(enabled),                updated_at: new Date().toISOString() },
      { key: 'tax_filing_deadline',  value: filingDeadline,                  updated_at: new Date().toISOString() },
      { key: 'tax_email_template',   value: defaultTemplate,                 updated_at: new Date().toISOString() },
      { key: 'tax_package_plan_ids', value: JSON.stringify(includeInPlans),  updated_at: new Date().toISOString() },
    ];
    for (const u of upserts) {
      await supabase.from('platform_settings').upsert(u, { onConflict: 'key' });
    }
    setSaving(false);
    showToast('Settings saved successfully.');
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  function actionLabel(action: string) {
    const map: Record<string, string> = {
      package_created: 'Package Created', package_sent: 'Package Sent',
      package_completed: 'Package Completed', recipient_sent: 'Email Sent',
      recipient_opened: 'Email Opened', recipient_downloaded: 'Documents Downloaded',
      recipient_failed: 'Delivery Failed', package_resent: 'Package Resent',
    };
    return map[action] ?? action.replace(/_/g, ' ');
  }

  const filteredTenants = tenants.filter(t =>
    !tenantSearch || t.name.toLowerCase().includes(tenantSearch.toLowerCase())
  );

  const TABS = [
    { id: 'overview' as const, label: 'Delivery Logs',     icon: Send },
    { id: 'tenants'  as const, label: 'Company Usage',      icon: Building2 },
    { id: 'access'   as const, label: 'Plan Access',        icon: CreditCard },
    { id: 'settings' as const, label: 'Platform Settings',  icon: ShieldCheck },
    { id: 'audit'    as const, label: 'Audit History',       icon: History },
  ];

  return (
    <div className="space-y-6">

      {toast && (
        <div className="fixed bottom-5 right-5 z-[300] flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#161616] border border-[#2a2a2a] text-sm text-white shadow-xl">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" /> {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-500/15 border border-brand-500/25 flex items-center justify-center">
            <Package className="w-5 h-5 text-brand-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Annual Tax Package</h1>
            <p className="text-xs text-white/40 mt-0.5">Platform-wide monitoring, access controls, and settings</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn('flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border',
            enabled ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-red-500/10 border-red-500/20 text-red-400')}>
            <span className={cn('w-1.5 h-1.5 rounded-full', enabled ? 'bg-emerald-400 animate-pulse' : 'bg-red-400')} />
            {enabled ? 'Feature Enabled' : 'Feature Disabled'}
          </span>
          <button onClick={loadData} className="p-2 rounded-xl bg-white/5 hover:bg-white/8 border border-white/10 text-white/40 hover:text-white transition-all">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        {[
          { label: 'Total Packages',    value: packages.length, icon: Package,       color: 'text-brand-400',   bg: 'bg-brand-500/10'   },
          { label: 'Active Companies',   value: uniqueTenants,    icon: Building2,     color: 'text-sky-400',     bg: 'bg-sky-500/10'     },
          { label: 'Packages Sent',     value: totalSent,        icon: Send,          color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
          { label: 'Failed',            value: totalFailed,      icon: AlertTriangle, color: 'text-red-400',     bg: 'bg-red-500/10'     },
          { label: 'Recipients Served', value: totalRecipients,  icon: MailCheck,     color: 'text-amber-400',   bg: 'bg-amber-500/10'   },
        ].map(s => (
          <div key={s.label} className="bg-[#161616] border border-[#2a2a2a] rounded-xl px-4 py-3 flex items-center gap-3">
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', s.bg)}>
              <s.icon className={cn('w-4 h-4', s.color)} />
            </div>
            <div>
              <p className="text-xl font-black text-white">{loading ? '—' : s.value}</p>
              <p className="text-[10px] text-white/30">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-0 border-b border-[#2a2a2a]">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={cn('flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-all -mb-px',
              activeTab === tab.id ? 'border-brand-500 text-brand-400' : 'border-transparent text-white/40 hover:text-white')}>
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Delivery Logs ── */}
      {activeTab === 'overview' && (
        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-white/30">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : packages.length === 0 ? (
            <div className="py-14 text-center">
              <Package className="w-8 h-8 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/30">No tax packages have been sent yet across the platform.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#2a2a2a]">
                    {['Company ID', 'Tax Year', 'Recipients', 'Status', 'Sent / Failed', 'Created By', 'Sent At'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-white/30">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {packages.map(pkg => {
                    const s = PKG_STATUS[pkg.status] ?? { label: pkg.status, color: 'text-white/40', bg: 'bg-white/5', border: 'border-white/10' };
                    return (
                      <tr key={pkg.id} className="border-b border-[#2a2a2a]/50 hover:bg-white/2 transition-colors">
                        <td className="px-4 py-3 text-xs text-white/40 font-mono">{pkg.tenant_id?.slice(0, 8)}…</td>
                        <td className="px-4 py-3 text-sm font-bold text-white">{pkg.tax_year}</td>
                        <td className="px-4 py-3 text-sm text-white/70">{pkg.total_recipients}</td>
                        <td className="px-4 py-3">
                          <span className={cn('text-xs font-bold px-2 py-0.5 rounded-full border', s.color, s.bg, s.border)}>
                            {s.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="text-emerald-400 font-bold">{pkg.sent_count}</span>
                          {pkg.failed_count > 0 && <span className="text-red-400 font-bold ml-2">/ {pkg.failed_count}</span>}
                        </td>
                        <td className="px-4 py-3 text-xs text-white/50">{pkg.created_by_name}</td>
                        <td className="px-4 py-3 text-xs text-white/40">{fmtTs(pkg.sent_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Tenant Usage ── */}
      {activeTab === 'tenants' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-[#161616] border border-[#2a2a2a] rounded-xl px-3 py-2 flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-white/30 shrink-0" />
              <input
                type="text"
                placeholder="Search company..."
                value={tenantSearch}
                onChange={e => setTenantSearch(e.target.value)}
                className="bg-transparent border-none outline-none text-sm text-white placeholder-white/20 w-full"
              />
            </div>
            <span className="text-xs text-white/30">{filteredTenants.length} companies</span>
          </div>

          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#2a2a2a]">
                    {['Company', 'Status', 'Packages Sent', 'Last Package', 'Access'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-white/30">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredTenants.map(t => {
                    const tenantPkgs = packages.filter(p => p.tenant_id === t.id);
                    const lastPkg = tenantPkgs[0];
                    return (
                      <tr key={t.id} className="border-b border-[#2a2a2a]/50 hover:bg-white/2 transition-colors">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-white/50 text-[10px] font-bold shrink-0">
                              {t.name.slice(0,2).toUpperCase()}
                            </div>
                            <span className="text-sm font-medium text-white">{t.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full border',
                            t.subscription_status === 'active' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                            t.trial_lifetime_access ? 'bg-amber-500/10 border-amber-500/20 text-amber-400' :
                            'bg-white/5 border-white/10 text-white/40')}>
                            {t.trial_lifetime_access ? 'Lifetime' : t.subscription_status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-sm text-white">{tenantPkgs.length}</td>
                        <td className="px-4 py-3.5 text-xs text-white/40">{lastPkg ? fmtTs(lastPkg.sent_at ?? lastPkg.created_at) : '—'}</td>
                        <td className="px-4 py-3.5">
                          <span className={cn('text-xs font-semibold',
                            enabled ? 'text-emerald-400' : 'text-red-400')}>
                            {enabled ? 'Enabled' : 'Disabled (Global)'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── Plan Access ── */}
      {activeTab === 'access' && (
        <div className="space-y-4">
          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#2a2a2a]">
              <h3 className="text-sm font-semibold text-white">Tax Center Plan Inclusion</h3>
              <p className="text-xs text-white/40 mt-0.5">
                Select which subscription plans include the Tax Center and Annual Tax Package feature.
                Companies on these plans get immediate access; others see an upgrade prompt.
              </p>
            </div>
            <div className="p-5 space-y-3">
              {plans.length === 0 ? (
                <p className="text-sm text-white/30">No subscription plans found. Create plans first.</p>
              ) : (
                plans.map(plan => {
                  const included = includeInPlans.includes(plan.id);
                  return (
                    <div key={plan.id} className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#161616] border border-[#2a2a2a]">
                      <div className="flex items-center gap-3">
                        <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center border',
                          included ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-white/5 border-white/10')}>
                          <CreditCard className={cn('w-4 h-4', included ? 'text-emerald-400' : 'text-white/30')} />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-white">{plan.name}</p>
                          <p className="text-xs text-white/40">${plan.price_monthly}/mo</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={cn('text-xs font-semibold', included ? 'text-emerald-400' : 'text-white/30')}>
                          {included ? 'Included' : 'Not included'}
                        </span>
                        <Toggle
                          value={included}
                          onChange={v => setIncludeInPlans(prev =>
                            v ? [...prev, plan.id] : prev.filter(id => id !== plan.id)
                          )}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-5 py-4 border-t border-[#2a2a2a] bg-[#161616]/50 flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-white/30 shrink-0 mt-0.5" />
                <p className="text-xs text-white/40">
                  Companies on plans <em>not</em> listed above will see a "Purchase" or "Upgrade" prompt in their Tax Center.
                  The feature remains accessible in demo mode for preview.
                </p>
              </div>
              <button onClick={saveSettings} disabled={saving}
                className="shrink-0 flex items-center gap-2 px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white text-sm font-bold transition-all whitespace-nowrap">
                {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : <><Check className="w-4 h-4" /> Save</>}
              </button>
            </div>
          </div>

          {/* Future: per-tenant override */}
          <div className="bg-[#161616] border border-amber-500/20 rounded-xl px-5 py-4 flex items-start gap-3 opacity-60">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">Per-Company Override</p>
              <p className="text-xs text-white/40 mt-0.5">Grant or revoke Tax Center access for individual companies regardless of their plan. Coming soon.</p>
            </div>
            <span className="ml-auto shrink-0 text-[10px] font-bold px-2 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">Coming Soon</span>
          </div>
        </div>
      )}

      {/* ── Platform Settings ── */}
      {activeTab === 'settings' && (
        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2a2a2a]">
            <h3 className="text-sm font-semibold text-white">Annual Tax Package Settings</h3>
            <p className="text-xs text-white/40 mt-0.5">Configure platform-wide behavior for company tax package features</p>
          </div>
          <div className="p-5 space-y-0 divide-y divide-[#2a2a2a]">
            <div className="flex items-start justify-between gap-6 py-4">
              <div>
                <p className="text-sm font-semibold text-white">Enable Tax Center Globally</p>
                <p className="text-xs text-white/40 mt-0.5">When disabled, no company can access the Tax Center or Annual Tax Package feature.</p>
              </div>
              <Toggle value={enabled} onChange={setEnabled} />
            </div>
            <div className="flex items-start justify-between gap-6 py-4">
              <div>
                <p className="text-sm font-semibold text-white">Default Filing Deadline</p>
                <p className="text-xs text-white/40 mt-0.5">Displayed as a reminder in the Annual Tax Package wizard.</p>
              </div>
              <div className="relative">
                <select value={filingDeadline} onChange={e => setFilingDeadline(e.target.value)}
                  className="appearance-none bg-[#1a2030] border border-[#2a3548] rounded-lg px-3 py-1.5 text-sm text-white outline-none focus:border-brand-500/40 transition-colors pr-7">
                  {['January 31', 'February 15', 'February 28', 'March 15', 'April 15'].map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/30 pointer-events-none" />
              </div>
            </div>
            <div className="flex items-start justify-between gap-6 py-4">
              <div>
                <p className="text-sm font-semibold text-white">Default Email Template</p>
                <p className="text-xs text-white/40 mt-0.5">Template style used for tax package delivery emails.</p>
              </div>
              <div className="relative">
                <select value={defaultTemplate} onChange={e => setDefaultTemplate(e.target.value)}
                  className="appearance-none bg-[#1a2030] border border-[#2a3548] rounded-lg px-3 py-1.5 text-sm text-white outline-none focus:border-brand-500/40 transition-colors pr-7">
                  <option value="standard">Standard (Recommended)</option>
                  <option value="minimal">Minimal</option>
                  <option value="formal">Formal / Legal</option>
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-white/30 pointer-events-none" />
              </div>
            </div>
            <div className="flex items-start justify-between gap-6 py-4 opacity-50">
              <div>
                <p className="text-sm font-semibold text-white">IRS e-Filing Integration</p>
                <p className="text-xs text-white/40 mt-0.5">Direct 1099-NEC submission to the IRS FIRE system.</p>
              </div>
              <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">Coming Soon</span>
            </div>
            <div className="flex items-start justify-between gap-6 py-4 opacity-50">
              <div>
                <p className="text-sm font-semibold text-white">Electronic Signatures</p>
                <p className="text-xs text-white/40 mt-0.5">Allow contractors to sign documents electronically via DocuSign or HelloSign.</p>
              </div>
              <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">Coming Soon</span>
            </div>
          </div>
          <div className="px-5 py-4 border-t border-[#2a2a2a] flex justify-end">
            <button onClick={saveSettings} disabled={saving}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white text-sm font-bold transition-all">
              {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : <><Check className="w-4 h-4" /> Save Settings</>}
            </button>
          </div>
        </div>
      )}

      {/* ── Audit History ── */}
      {activeTab === 'audit' && (
        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#2a2a2a]">
            <p className="text-xs font-semibold text-white">{auditLog.length} Audit Entries (Platform-Wide)</p>
          </div>
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-white/30">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : auditLog.length === 0 ? (
            <div className="py-14 text-center">
              <History className="w-8 h-8 text-white/10 mx-auto mb-3" />
              <p className="text-sm text-white/30">No audit entries yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#2a2a2a]">
                    {['Action', 'Performed By', 'Package', 'Details', 'Date'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-white/30">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {auditLog.map(entry => (
                    <tr key={entry.id} className="border-b border-[#2a2a2a]/50 hover:bg-white/2 transition-colors">
                      <td className="px-4 py-3">
                        <span className={cn('text-xs font-semibold',
                          entry.action.includes('failed') ? 'text-red-400' :
                          entry.action.includes('completed') || entry.action.includes('downloaded') ? 'text-emerald-400' :
                          entry.action.includes('opened') ? 'text-amber-400' :
                          'text-white/70')}>
                          {actionLabel(entry.action)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-white/50">{entry.performed_by_name}</td>
                      <td className="px-4 py-3 text-xs text-white/30 font-mono">{entry.package_id?.slice(0,8) ?? '—'}…</td>
                      <td className="px-4 py-3">
                        {entry.details && (
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(entry.details).slice(0, 3).map(([k, v]) => (
                              <span key={k} className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-white/30">
                                {k.replace(/_/g, ' ')}: {String(v)}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[10px] text-white/30">{fmtTs(entry.performed_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
