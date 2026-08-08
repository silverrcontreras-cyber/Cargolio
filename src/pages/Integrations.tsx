import { useState, useEffect, useCallback } from 'react';
import {
  Link2, Plus, Wifi, WifiOff, RefreshCw,
  Eye, EyeOff, ChevronDown, Webhook, Activity, FileText, Key, Clock,
  CircleCheck as CheckCircle2,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Integration {
  id: string;
  provider_slug: string;
  provider_name: string;
  enabled: boolean;
  api_key: string;
  secret_key: string;
  webhook_url: string;
  status: 'disconnected' | 'connected' | 'error' | 'testing';
  last_sync: string | null;
}

// ── Provider metadata ─────────────────────────────────────────────────────────

const PROVIDER_META: Record<string, { color: string; initials: string; category: string; description: string }> = {
  stripe:         { color: '#635BFF', initials: 'ST', category: 'Payments',    description: 'Accept payments and manage payouts' },
  quickbooks:     { color: '#2CA01C', initials: 'QB', category: 'Accounting',  description: 'Sync invoices and financial data' },
  google_maps:    { color: '#4285F4', initials: 'GM', category: 'Mapping',     description: 'Route optimization and geocoding' },
  twilio:         { color: '#F22F46', initials: 'TW', category: 'SMS',         description: 'Send SMS alerts and notifications' },
  sendgrid:       { color: '#1A82E2', initials: 'SG', category: 'Email',       description: 'Transactional and marketing emails' },
  uber_direct:    { color: '#000000', initials: 'UD', category: 'On-Demand',   description: 'Dispatch via Uber Direct network' },
  doordash_drive: { color: '#FF3008', initials: 'DD', category: 'On-Demand',   description: 'Dispatch via DoorDash Drive' },
  ontime360:      { color: '#0066CC', initials: 'OT', category: 'Logistics',   description: 'Enterprise logistics management' },
  shipday:        { color: '#6366F1', initials: 'SD', category: 'Dispatch',    description: 'Real-time delivery tracking' },
};

const FEATURED_INTEGRATIONS = ['stripe', 'quickbooks', 'google_maps', 'twilio', 'sendgrid'];

// ── Toggle ────────────────────────────────────────────────────────────────────

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none',
        checked ? 'bg-brand-500' : 'bg-dark-600', disabled && 'opacity-50 cursor-not-allowed')}>
      <span className={cn('pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200', checked ? 'translate-x-4' : 'translate-x-0')} />
    </button>
  );
}

// ── Integration Card ──────────────────────────────────────────────────────────

function IntegrationCard({ integration, onUpdate }: {
  integration: Integration;
  onUpdate: (slug: string, patch: Partial<Integration>) => void;
}) {
  const meta = PROVIDER_META[integration.provider_slug] ?? { color: '#4b5563', initials: '??', category: '', description: '' };
  const [showSecret, setShowSecret] = useState(false);
  const [testing, setTesting] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const logoStyle = {
    backgroundColor: meta.color === '#000000' || meta.color === '#111111' ? '#1f2937' : meta.color + '22',
    color: meta.color === '#000000' || meta.color === '#111111' ? '#9ca3af' : meta.color,
  };

  async function handleTest() {
    setTesting(true);
    onUpdate(integration.provider_slug, { status: 'testing' });
    await new Promise(r => setTimeout(r, 1400));
    const ok = integration.api_key.length > 0;
    onUpdate(integration.provider_slug, {
      status: ok ? 'connected' : 'error',
      last_sync: ok ? new Date().toISOString() : integration.last_sync,
    });
    setTesting(false);
  }

  const statusCls = {
    connected: 'bg-emerald-500/10 text-emerald-400',
    error:     'bg-red-500/10 text-red-400',
    testing:   'bg-amber-500/10 text-amber-400',
    disconnected: 'bg-dark-700/50 text-dark-400',
  }[integration.status];

  const inp = 'w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all';

  return (
    <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold shrink-0" style={logoStyle}>
          {meta.initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-white">{integration.provider_name}</p>
            <span className={cn('flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full', statusCls)}>
              {integration.status === 'testing'
                ? <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                : integration.status === 'connected' ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
              {integration.status}
            </span>
          </div>
          <p className="text-xs text-dark-500 mt-0.5">{meta.description}</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="hidden sm:block text-[10px] text-dark-500 font-medium">{meta.category}</span>
          <Toggle checked={integration.enabled} onChange={v => onUpdate(integration.provider_slug, { enabled: v })} />
          <button onClick={() => setExpanded(v => !v)}
            className="w-7 h-7 rounded-lg bg-dark-700 flex items-center justify-center text-dark-400 hover:text-white transition-colors">
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', expanded && 'rotate-180')} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-[#1e2836] pt-4">
          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">API Key</label>
            <input type="text" value={integration.api_key}
              onChange={e => onUpdate(integration.provider_slug, { api_key: e.target.value })}
              placeholder="Enter API key..." className={inp} />
          </div>
          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">Secret Key</label>
            <div className="relative">
              <input type={showSecret ? 'text' : 'password'} value={integration.secret_key}
                onChange={e => onUpdate(integration.provider_slug, { secret_key: e.target.value })}
                placeholder="Enter secret key..." className={cn(inp, 'pr-10')} />
              <button type="button" onClick={() => setShowSecret(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 hover:text-white transition-colors">
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">Webhook URL</label>
            <input type="url" value={integration.webhook_url}
              onChange={e => onUpdate(integration.provider_slug, { webhook_url: e.target.value })}
              placeholder="https://..." className={inp} />
          </div>
          {integration.last_sync && (
            <p className="flex items-center gap-1.5 text-xs text-dark-500">
              <Clock className="w-3.5 h-3.5" />
              Last sync: {new Date(integration.last_sync).toLocaleString()}
            </p>
          )}
          <div className="flex gap-2 pt-1">
            <button onClick={handleTest} disabled={testing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors disabled:opacity-60">
              <Wifi className="w-3.5 h-3.5" />
              {testing ? 'Testing...' : 'Test Connection'}
            </button>
            {integration.status === 'connected' && (
              <button onClick={() => onUpdate(integration.provider_slug, { status: 'disconnected', enabled: false })}
                className="px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 text-xs font-medium hover:bg-red-500/20 transition-colors">
                Disconnect
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function Integrations() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast]     = useState('');

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 2800); };

  const load = useCallback(async () => {
    if (!tenantId) { setLoading(false); return; }
    const { data } = await supabase.from('integrations').select('*').order('provider_name');
    setIntegrations((data as Integration[]) ?? []);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const updateIntegration = useCallback(async (slug: string, patch: Partial<Integration>) => {
    setIntegrations(prev => prev.map(i => i.provider_slug === slug ? { ...i, ...patch } : i));
    await supabase.from('integrations').update({ ...patch, updated_at: new Date().toISOString() }).eq('provider_slug', slug);
    if ('enabled' in patch) showToast(patch.enabled ? `${slug} enabled` : `${slug} disabled`);
  }, []);

  const connectedCount = integrations.filter(i => i.status === 'connected').length;

  const featured = integrations.filter(i => FEATURED_INTEGRATIONS.includes(i.provider_slug));
  const others   = integrations.filter(i => !FEATURED_INTEGRATIONS.includes(i.provider_slug));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Integrations</h1>
            <p className="text-dark-400 text-sm mt-0.5">
              {connectedCount} of {integrations.length} connected
            </p>
          </div>
          <button className="flex items-center gap-2 px-4 py-2 rounded-lg bg-dark-700 border border-dark-600 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
            <Plus className="w-4 h-4" />
            Add Custom Integration
          </button>
        </div>

        {/* API Tooling */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { icon: FileText, label: 'API Logs',     desc: 'Recent request history',    action: 'Browse' },
            { icon: RefreshCw, label: 'Retry Failed', desc: 'Requeue errored calls',     action: 'Retry All' },
            { icon: Webhook, label: 'Webhooks',      desc: 'Test endpoint payloads',    action: 'Run Test' },
            { icon: Activity, label: 'Rate Limits',  desc: 'View quota consumption',    action: 'View Usage' },
          ].map(({ icon: Icon, label, desc, action }) => (
            <div key={label} className="p-4 rounded-xl bg-[#0d1117] border border-[#1e2836] flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-brand-500/10 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-brand-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white">{label}</p>
                <p className="text-xs text-dark-400">{desc}</p>
                <button className="mt-1.5 text-xs text-brand-400 hover:text-brand-300 font-medium transition-colors">{action} →</button>
              </div>
            </div>
          ))}
        </div>

        {/* API Tokens */}
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-dark-700 flex items-center justify-center shrink-0">
              <Key className="w-4 h-4 text-dark-300" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">API Access Tokens</p>
              <p className="text-xs text-dark-400">Generate tokens for programmatic access to Cargolio APIs</p>
            </div>
          </div>
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
            <Plus className="w-3.5 h-3.5" />
            New Token
          </button>
        </div>

        {/* Featured integrations */}
        {featured.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-dark-500 mb-3">Core Integrations</p>
            <div className="space-y-3">
              {featured.map(i => (
                <IntegrationCard key={i.id} integration={i} onUpdate={updateIntegration} />
              ))}
            </div>
          </div>
        )}

        {/* Other integrations */}
        {others.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-dark-500 mb-3">Delivery Networks</p>
            <div className="space-y-3">
              {others.map(i => (
                <IntegrationCard key={i.id} integration={i} onUpdate={updateIntegration} />
              ))}
            </div>
          </div>
        )}

        {integrations.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 bg-[#0d1117] border border-[#1e2836] rounded-xl">
            <Link2 className="w-10 h-10 text-dark-600 mb-3" />
            <p className="text-sm font-medium text-dark-400">No integrations configured</p>
            <p className="text-xs text-dark-600 mt-1">Connect your first service to get started.</p>
          </div>
        )}
      </div>

      <div className={cn(
        'fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-dark-800 border border-dark-700/50 shadow-2xl text-sm font-medium text-white transition-all duration-300',
        toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
      )}>
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        {toast}
      </div>
    </>
  );
}
