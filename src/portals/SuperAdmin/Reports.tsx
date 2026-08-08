import { useEffect, useState } from 'react';
import { FileText, Download, RefreshCw, Calendar } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  subscription_status: string;
  subscription_tier: string;
  created_at: string;
  trial_ends_at: string | null;
  plan: { name: string; price_monthly: number } | null;
}

function fmt(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function SuperAdminReports() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeReport, setActiveReport] = useState<'signup' | 'trial' | 'revenue'>('signup');

  async function load() {
    const { data } = await supabase
      .from('tenants')
      .select('id, name, slug, email, subscription_status, subscription_tier, created_at, trial_ends_at, plan:subscription_plans(name, price_monthly)')
      .order('created_at', { ascending: false });
    setTenants((data ?? []).map(r => ({ ...r, plan: Array.isArray(r.plan) ? (r.plan[0] ?? null) : r.plan })) as TenantRow[]);
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { load(); }, []);

  function exportCSV(rows: TenantRow[]) {
    const headers = ['Company', 'Email', 'Status', 'Plan', 'Registered', 'Trial Ends'];
    const csv = [headers.join(','), ...rows.map(r => [
      `"${r.name}"`, r.email ?? '', r.subscription_status,
      r.plan?.name ?? 'None', fmt(r.created_at), fmt(r.trial_ends_at),
    ].join(','))].join('\n');
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = `cargolio-report-${activeReport}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  const reports = {
    signup: {
      label: 'New Signups',
      desc: 'All companies sorted by registration date',
      rows: tenants,
    },
    trial: {
      label: 'Trial Companies',
      desc: 'All companies currently on free trial',
      rows: tenants.filter(t => t.subscription_status === 'trial'),
    },
    revenue: {
      label: 'Paying Customers',
      desc: 'Companies with active subscriptions',
      rows: tenants.filter(t => t.subscription_status === 'active'),
    },
  };

  const current = reports[activeReport];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Reports</h1>
          <p className="text-white/40 text-sm mt-1">Platform-level business reports</p>
        </div>
        <button onClick={() => { setRefreshing(true); load(); }} disabled={refreshing}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white transition-colors disabled:opacity-50">
          <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
        </button>
      </div>

      {/* Report selector */}
      <div className="flex flex-wrap gap-2">
        {(Object.entries(reports) as [typeof activeReport, typeof current][]).map(([key, r]) => (
          <button key={key} onClick={() => setActiveReport(key)}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all border',
              activeReport === key
                ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                : 'bg-white/4 text-white/40 border-white/8 hover:border-white/15 hover:text-white/70'
            )}>
            <FileText className="w-4 h-4" />
            {r.label}
            <span className="text-xs opacity-60">{r.rows.length}</span>
          </button>
        ))}
      </div>

      {/* Report table */}
      <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2a2a2a]">
          <div>
            <h2 className="text-sm font-semibold text-white">{current.label}</h2>
            <p className="text-[11px] text-white/30 mt-0.5">{current.desc} — {current.rows.length} records</p>
          </div>
          <button onClick={() => exportCSV(current.rows)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-xs transition-colors">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-white/20 text-sm">
            <span className="w-4 h-4 border-2 border-white/20 border-t-white/50 rounded-full animate-spin" /> Loading…
          </div>
        ) : current.rows.length === 0 ? (
          <div className="py-12 text-center text-white/20 text-sm">
            <FileText className="w-8 h-8 mx-auto mb-3 opacity-30" />
            No records in this report.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[10px] text-white/20 uppercase tracking-wider border-b border-[#2a2a2a]">
                  <th className="text-left px-5 py-2.5">Company</th>
                  <th className="text-left px-4 py-2.5">Email</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-left px-4 py-2.5">Plan</th>
                  <th className="text-left px-4 py-2.5 flex items-center gap-1"><Calendar className="w-3 h-3" /> Registered</th>
                  <th className="text-left px-4 py-2.5">Trial Ends</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2a2a]">
                {current.rows.map(r => (
                  <tr key={r.id} className="hover:bg-[#141c28] transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-white">{r.name}</p>
                      <p className="text-[10px] text-white/25 font-mono">{r.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-white/40 text-xs">{r.email ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/8 text-white/60 capitalize">
                        {r.subscription_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-white/40 text-xs">{r.plan?.name ?? 'None'}</td>
                    <td className="px-4 py-3 text-white/40 text-xs">{fmt(r.created_at)}</td>
                    <td className="px-4 py-3 text-white/40 text-xs">{fmt(r.trial_ends_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
