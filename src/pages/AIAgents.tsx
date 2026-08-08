import { useEffect, useState } from 'react';
import {
  Headphones, Users, PhoneCall, Route, TrendingUp, Receipt,
  Truck, MapPin, Activity, Mail, ShieldCheck, Bot,
  Sparkles, ArrowRight, RefreshCw, Info,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Icon map ──────────────────────────────────────────────────────────────────

const ICON_MAP: Record<string, React.ElementType> = {
  'headphones':   Headphones,
  'users':        Users,
  'phone-call':   PhoneCall,
  'navigation':   Route,
  'trending-up':  TrendingUp,
  'receipt':      Receipt,
  'truck':        Truck,
  'map-pin':      MapPin,
  'activity':     Activity,
  'mail':         Mail,
  'shield-check': ShieldCheck,
};

function AgentIcon({ slug, color }: { slug: string; color: string }) {
  const Icon = ICON_MAP[slug] ?? Bot;
  return (
    <div
      className="w-16 h-16 rounded-2xl flex items-center justify-center mb-5 shrink-0 border"
      style={{
        background:   color + '18',
        borderColor:  color + '30',
        boxShadow:    `0 0 20px ${color}03`,
      }}
    >
      <Icon className="w-7 h-7" style={{ color }} />
    </div>
  );
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface Agent {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string;
  icon_slug: string;
  icon_color: string;
  category: string;
  status: 'available' | 'beta' | 'coming_soon';
  badge_text: string | null;
  button_label: string;
  min_role: string;
  position: number;
}

// ── Status helpers ─────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  available:    { dot: 'bg-emerald-500', label: 'Available',    badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  beta:         { dot: 'bg-amber-500',   label: 'Beta',         badge: 'bg-amber-500/10 text-amber-300 border-amber-500/20' },
  coming_soon:  { dot: 'bg-white/20',    label: 'Coming Soon',  badge: 'bg-white/5 text-white/30 border-white/10' },
};

function StatusBadge({ status }: { status: Agent['status'] }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.coming_soon;
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border uppercase tracking-wide',
      cfg.badge
    )}>
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', cfg.dot)} />
      {cfg.label}
    </span>
  );
}

// ── Agent Card ────────────────────────────────────────────────────────────────

function AgentCard({ agent, canConfigure }: { agent: Agent; canConfigure: boolean }) {
  const isAvailable = agent.status === 'available' || agent.status === 'beta';
  const isComingSoon = agent.status === 'coming_soon';

  return (
    <div className={cn(
      'relative bg-[#0d1117] border rounded-2xl p-6 flex flex-col transition-all duration-200 group',
      isAvailable
        ? 'border-dark-700/60 hover:border-dark-600/80 hover:shadow-[0_0_30px_rgba(0,0,0,0.01)] hover:-translate-y-0.5'
        : 'border-dark-700/40 opacity-80 hover:opacity-90',
    )}>
      {/* Top-right status + optional badge */}
      <div className="absolute top-4 right-4 flex items-center gap-1.5">
        {agent.badge_text && (
          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25 uppercase tracking-wider">
            {agent.badge_text}
          </span>
        )}
        <StatusBadge status={agent.status} />
      </div>

      {/* Icon */}
      <AgentIcon slug={agent.icon_slug} color={agent.icon_color} />

      {/* Name + tagline */}
      <h3 className="text-base font-bold text-white mb-1 pr-24 leading-tight">{agent.name}</h3>
      {agent.tagline && (
        <p className="text-xs font-medium mb-3 pr-4" style={{ color: agent.icon_color + 'cc' }}>
          {agent.tagline}
        </p>
      )}

      {/* Description — grows to fill card */}
      <p className="text-sm text-white/50 leading-relaxed flex-1 mb-5">
        {agent.description}
      </p>

      {/* Admin-only indicator */}
      {!canConfigure && isAvailable && (
        <p className="text-[10px] text-white/20 mb-3 flex items-center gap-1">
          <ShieldCheck className="w-3 h-3" /> Configuration requires Admin access
        </p>
      )}

      {/* CTA button */}
      <button
        disabled={isComingSoon || !canConfigure && isAvailable === false}
        className={cn(
          'w-full py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2',
          isComingSoon
            ? 'bg-white/4 text-white/20 border border-white/8 cursor-not-allowed'
            : canConfigure
              ? 'text-white border transition-all hover:brightness-110 active:scale-[0.98]'
              : 'text-white/60 border border-white/10 bg-white/5 cursor-not-allowed'
        )}
        style={isAvailable && canConfigure ? {
          background:   agent.icon_color + '20',
          borderColor:  agent.icon_color + '40',
          color:        agent.icon_color,
        } : undefined}
      >
        {isComingSoon ? (
          agent.button_label
        ) : (
          <>{agent.button_label} <ArrowRight className="w-3.5 h-3.5" /></>
        )}
      </button>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AIAgents() {
  const { profile } = useAuth();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canConfigure = profile?.role === 'super_admin' || profile?.role === 'admin';

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('ai_agents')
      .select('*')
      .eq('is_active', true)
      .order('position');
    if (err) {
      setError(err.message);
    } else {
      setAgents((data ?? []) as Agent[]);
    }
    setLoading(false);
  }

  const available  = agents.filter(a => a.status === 'available' || a.status === 'beta');
  const comingSoon = agents.filter(a => a.status === 'coming_soon');

  return (
    <div className="space-y-8 max-w-6xl">

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
              <Sparkles className="w-4.5 h-4.5 text-blue-400" />
            </div>
            <h1 className="text-2xl font-bold text-white">AI Agents</h1>
          </div>
          <p className="text-dark-400 text-sm max-w-xl leading-relaxed">
            Activate AI-powered assistants to automate operations, reduce manual work,
            and help your delivery business grow.
          </p>
        </div>
        <button
          onClick={load}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/30 hover:text-white transition-colors shrink-0"
          title="Refresh"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Permission note for non-admins */}
      {!canConfigure && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-blue-500/5 border border-blue-500/15">
          <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <p className="text-sm text-blue-300/70">
            AI Agents are visible to all team members. Configuration and activation require Admin access.
            Contact your company administrator to enable an agent.
          </p>
        </div>
      )}

      {/* ── Loading / Error ── */}
      {loading && (
        <div className="flex items-center justify-center py-20 text-white/30 gap-3">
          <span className="w-5 h-5 border-2 border-white/20 border-t-white/60 rounded-full animate-spin" />
          Loading AI Agents…
        </div>
      )}

      {!loading && error && (
        <div className="text-center py-16 text-red-400 text-sm">
          Failed to load agents: {error}
        </div>
      )}

      {/* ── Available now ── */}
      {!loading && !error && available.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">Available Now</h2>
            <div className="flex-1 h-px bg-white/5" />
            <span className="text-xs text-white/30">{available.length} agent{available.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {available.map(agent => (
              <AgentCard key={agent.id} agent={agent} canConfigure={canConfigure} />
            ))}
          </div>
        </section>
      )}

      {/* ── Coming soon ── */}
      {!loading && !error && comingSoon.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-white/40 uppercase tracking-wider">Coming Soon</h2>
            <div className="flex-1 h-px bg-white/5" />
            <span className="text-xs text-white/20">{comingSoon.length} agent{comingSoon.length !== 1 ? 's' : ''} in development</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {comingSoon.map(agent => (
              <AgentCard key={agent.id} agent={agent} canConfigure={canConfigure} />
            ))}
          </div>
        </section>
      )}

      {/* ── Info banner ── */}
      {!loading && !error && (
        <div className="bg-[#0d1117] border border-dark-700/50 rounded-2xl p-6 flex items-start gap-5">
          <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 mt-0.5">
            <Bot className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white mb-1.5">About Cargolio AI</h3>
            <p className="text-sm text-white/40 leading-relaxed max-w-2xl">
              AI Agents are designed to automate repetitive tasks, improve customer service,
              reduce labor costs, and help your delivery company scale faster.
              New AI Agents will be added regularly as part of the Cargolio AI platform.
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              {[
                { label: `${agents.length} Total Agents`, color: 'text-white/50' },
                { label: `${available.length} Available Now`, color: 'text-emerald-400' },
                { label: `${comingSoon.length} In Development`, color: 'text-white/30' },
              ].map(tag => (
                <span key={tag.label}
                  className={cn('text-xs font-medium px-3 py-1 rounded-full bg-white/5 border border-white/8', tag.color)}>
                  {tag.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
