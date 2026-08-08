import { useState, useEffect, useCallback, useRef } from 'react';
import { Brain, Zap, ChevronRight, Star, MapPin, Clock, Route, Gauge, CircleCheck as CheckCircle, X, RefreshCw, Users, Package, TrendingDown, CircleAlert as AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import {
  generateRecommendation, optimizeRoutes,
  type AIDispatchRecommendation, type AIDriverCandidate,
  type ShipmentInput, type DriverInput, type RouteOptimizationResult,
} from '../lib/aiDispatch';

// ── Confidence ring ───────────────────────────────────────────────────────────

function ConfidenceRing({ score }: { score: number }) {
  const r = 22;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  const color = score >= 75 ? '#22c55e' : score >= 50 ? '#f59e0b' : '#ef4444';

  return (
    <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
      <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="4" stroke="rgba(255,255,255,0.06)" />
        <circle
          cx="28" cy="28" r={r} fill="none" strokeWidth="4"
          stroke={color} strokeLinecap="round"
          strokeDasharray={`${dash} ${circ - dash}`}
          style={{ transition: 'stroke-dasharray 0.5s ease' }}
        />
      </svg>
      <div className="flex flex-col items-center leading-none">
        <span className="text-sm font-black text-white">{score}</span>
        <span className="text-[8px] text-dark-500 uppercase tracking-wider">score</span>
      </div>
    </div>
  );
}

// ── Vehicle badge ─────────────────────────────────────────────────────────────

const VEHICLE_CLS: Record<string, string> = {
  sedan: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
  suv:   'bg-violet-500/15 text-violet-300 border-violet-500/25',
  truck: 'bg-orange-500/15 text-orange-300 border-orange-500/25',
  van:   'bg-teal-500/15 text-teal-300 border-teal-500/25',
};

function VehicleBadge({ cat }: { cat: string }) {
  const cls = VEHICLE_CLS[cat] ?? VEHICLE_CLS.sedan;
  return (
    <span className={cn('text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-widest border', cls)}>
      {cat}
    </span>
  );
}

// ── Stat pill ─────────────────────────────────────────────────────────────────

function StatPill({ icon: Icon, label, value, color = 'text-dark-300' }: {
  icon: React.ElementType;
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-dark-900/60 border border-dark-700/40">
      <Icon className={cn('w-3 h-3 shrink-0', color)} />
      <div className="min-w-0">
        <p className="text-[9px] text-dark-600 uppercase tracking-wider leading-none">{label}</p>
        <p className={cn('text-[11px] font-bold leading-tight mt-0.5', color)}>{value}</p>
      </div>
    </div>
  );
}

// ── Driver row ────────────────────────────────────────────────────────────────

function DriverRow({
  candidate, rank, onSelect, isTop,
}: {
  candidate: AIDriverCandidate;
  rank: number;
  onSelect: (c: AIDriverCandidate) => void;
  isTop: boolean;
}) {
  const initials = candidate.driverName.split(' ').map(n => n[0]).join('');
  const bgColor = isTop
    ? 'bg-brand-500/15 border-brand-500/25'
    : 'bg-dark-900/40 border-dark-700/30';

  return (
    <div className={cn('flex items-center gap-3 p-3 rounded-xl border transition-all', bgColor)}>
      <div className="flex items-center gap-1.5 w-6 shrink-0">
        <span className="text-[10px] text-dark-600 font-mono">#{rank}</span>
      </div>
      <div className={cn(
        'w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
        isTop ? 'bg-brand-500/20 text-brand-300' : 'bg-dark-700 text-dark-400',
      )}>
        {initials}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={cn('text-xs font-semibold', isTop ? 'text-white' : 'text-dark-300')}>
            {candidate.driverName}
          </span>
          <VehicleBadge cat={candidate.vehicleCategory} />
          {candidate.rating > 0 && (
            <span className="flex items-center gap-0.5 text-[10px] text-amber-400">
              <Star className="w-2.5 h-2.5 fill-amber-400" />{candidate.rating.toFixed(1)}
            </span>
          )}
        </div>
        <p className="text-[10px] text-dark-600 mt-0.5">{candidate.distanceMiles.toFixed(1)} mi away</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <div className="text-right">
          <p className={cn('text-sm font-black leading-none', candidate.score >= 75 ? 'text-emerald-400' : candidate.score >= 50 ? 'text-amber-400' : 'text-red-400')}>
            {candidate.score}
          </p>
          <p className="text-[9px] text-dark-600">score</p>
        </div>
        <button
          onClick={() => onSelect(candidate)}
          className={cn(
            'px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all',
            isTop
              ? 'bg-brand-500 text-white hover:bg-brand-400'
              : 'bg-dark-800 text-dark-300 border border-dark-700 hover:bg-dark-700 hover:text-white',
          )}
        >
          Select
        </button>
      </div>
    </div>
  );
}

// ── Single-shipment recommendation panel ─────────────────────────────────────

export function AIDispatchRecommendationPanel({
  shipment,
  drivers,
  otherShipments = [],
  onSelectDriver,
  onDismiss,
}: {
  shipment: ShipmentInput;
  drivers: DriverInput[];
  otherShipments?: ShipmentInput[];
  onSelectDriver: (candidate: AIDriverCandidate, recommendation: AIDispatchRecommendation) => void;
  onDismiss?: () => void;
}) {
  const [rec, setRec] = useState<AIDispatchRecommendation | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const hasAutoRun = useRef(false);

  const run = useCallback(() => {
    setLoading(true);
    // Small async tick to let loading state render
    setTimeout(() => {
      const result = generateRecommendation(shipment, drivers, otherShipments);
      setRec(result);
      setLoading(false);
    }, 320);
  }, [shipment, drivers, otherShipments]);

  // Only auto-run once on mount or when the shipment ID changes — not on every prop identity change
  useEffect(() => {
    hasAutoRun.current = false;
  }, [shipment.id]);

  useEffect(() => {
    if (hasAutoRun.current) return;
    hasAutoRun.current = true;
    run();
  }, [run]);

  if (loading) {
    return (
      <div className="rounded-xl border border-brand-500/20 bg-brand-500/5 p-4 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-brand-500/15 flex items-center justify-center shrink-0">
          <Brain className="w-4 h-4 text-brand-400 animate-pulse" />
        </div>
        <div>
          <p className="text-xs font-semibold text-white">AI Analyzing...</p>
          <p className="text-[10px] text-dark-500 mt-0.5">Scoring {drivers.length} drivers</p>
        </div>
        <div className="ml-auto">
          <div className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!rec) return null;

  const top = rec.recommendedDriver;

  return (
    <div className="rounded-xl border border-brand-500/25 bg-gradient-to-b from-brand-500/6 to-transparent overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-brand-500/15 bg-brand-500/5">
        <div className="w-7 h-7 rounded-lg bg-brand-500/20 flex items-center justify-center shrink-0">
          <Brain className="w-3.5 h-3.5 text-brand-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-white leading-tight">AI Dispatch Recommendation</p>
          <p className="text-[10px] text-brand-400/70 mt-0.5">{shipment.shipmentNumber || shipment.orderNumber}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={run}
            className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-dark-500 hover:text-white transition-all"
            title="Refresh recommendation"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          {onDismiss && (
            <button
              onClick={onDismiss}
              className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-dark-500 hover:text-white transition-all"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* No drivers available */}
      {!top && (
        <div className="px-4 py-5 text-center">
          <AlertCircle className="w-6 h-6 text-dark-600 mx-auto mb-2" />
          <p className="text-xs text-dark-400 font-medium">No drivers currently available</p>
          <p className="text-[10px] text-dark-600 mt-1">Check driver status or broadcast the route</p>
        </div>
      )}

      {top && (
        <>
          {/* Top recommendation */}
          <div className="px-4 py-3">
            <div className="flex items-center gap-3 mb-3">
              <ConfidenceRing score={rec.confidenceScore} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  <span className="text-sm font-bold text-white">{top.driverName}</span>
                  <VehicleBadge cat={top.vehicleCategory} />
                  {top.rating > 0 && (
                    <span className="flex items-center gap-0.5 text-[10px] text-amber-400">
                      <Star className="w-2.5 h-2.5 fill-amber-400" />{top.rating.toFixed(1)}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-dark-500">{top.vehicleType} · {top.vehiclePlate}</p>
                <p className="text-[10px] text-emerald-400 mt-0.5">{top.distanceMiles.toFixed(1)} mi from pickup</p>
              </div>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              <StatPill icon={Clock}  label="ETA" value={`~${rec.estimatedEtaMinutes}m`}  color="text-cyan-400" />
              <StatPill icon={Route}  label="Route" value={`~${rec.estimatedRouteMinutes}m`} color="text-violet-400" />
              <StatPill icon={Gauge}  label="Miles" value={`~${rec.estimatedMileage} mi`}  color="text-amber-400" />
            </div>

            {/* Reasons */}
            <div className="space-y-1 mb-3">
              {rec.recommendationReasons.slice(0, 3).map((r, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <CheckCircle className="w-3 h-3 text-brand-400 shrink-0 mt-0.5" />
                  <p className="text-[10px] text-dark-400 leading-snug">{r}</p>
                </div>
              ))}
            </div>

            {/* Batch suggestion */}
            {rec.batchSuggestions.length > 0 && (
              <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/8 border border-amber-500/20 mb-3">
                <TrendingDown className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[10px] text-amber-300 leading-snug">{rec.batchSuggestions[0].reason}</p>
              </div>
            )}

            {/* Route */}
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-dark-900/40 border border-dark-700/30 mb-3">
              <MapPin className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[9px] text-dark-600 uppercase tracking-wider mb-0.5">Suggested Route</p>
                <p className="text-[10px] text-dark-300 leading-snug truncate">{shipment.pickupAddress}</p>
                <div className="flex items-center gap-1 my-0.5">
                  <ChevronRight className="w-2.5 h-2.5 text-dark-600" />
                </div>
                <p className="text-[10px] text-dark-300 leading-snug truncate">{shipment.deliveryAddress}</p>
              </div>
            </div>

            {/* Assign button */}
            <button
              onClick={() => onSelectDriver(top, rec)}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-400 text-white text-xs font-bold transition-all"
            >
              <Zap className="w-3.5 h-3.5" />
              Assign {top.driverName}
            </button>
          </div>

          {/* Alternatives toggle */}
          {rec.alternativeDrivers.length > 0 && (
            <>
              <button
                onClick={() => setExpanded(v => !v)}
                className="w-full flex items-center justify-between px-4 py-2.5 border-t border-brand-500/10 text-[11px] text-dark-500 hover:text-white hover:bg-white/3 transition-all"
              >
                <span className="flex items-center gap-1.5">
                  <Users className="w-3 h-3" />
                  {rec.alternativeDrivers.length} alternative{rec.alternativeDrivers.length > 1 ? 's' : ''}
                </span>
                <ChevronRight className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')} />
              </button>

              {expanded && (
                <div className="px-4 pb-3 space-y-2 border-t border-brand-500/10 pt-3">
                  {rec.alternativeDrivers.map((alt, i) => (
                    <DriverRow
                      key={alt.driverId}
                      candidate={alt}
                      rank={i + 2}
                      onSelect={(c) => onSelectDriver(c, rec)}
                      isTop={false}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Footer disclaimer */}
      <div className="px-4 py-2 border-t border-brand-500/10 bg-brand-500/3">
        <p className="text-[9px] text-dark-700 text-center">
          AI recommendation only — dispatcher retains final approval
        </p>
      </div>
    </div>
  );
}

// ── Route optimization panel (for multi-shipment / Route Dispatch) ────────────

export function AIRouteOptimizationPanel({
  shipments,
  drivers,
  onSelectGroup,
}: {
  shipments: ShipmentInput[];
  drivers: DriverInput[];
  onSelectGroup?: (groupIndex: number, result: RouteOptimizationResult) => void;
}) {
  const [result, setResult] = useState<RouteOptimizationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<number | null>(null);
  const hasAutoRun = useRef(false);

  const run = useCallback(() => {
    setLoading(true);
    setTimeout(() => {
      setResult(optimizeRoutes(shipments, drivers));
      setLoading(false);
    }, 350);
  }, [shipments, drivers]);

  useEffect(() => {
    hasAutoRun.current = false;
  }, [shipments.length]);

  useEffect(() => {
    if (hasAutoRun.current || shipments.length === 0) return;
    hasAutoRun.current = true;
    run();
  }, [run, shipments.length]);

  if (shipments.length === 0) return null;

  return (
    <div className="rounded-xl border border-violet-500/25 bg-gradient-to-b from-violet-500/6 to-transparent overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-violet-500/15">
        <div className="w-7 h-7 rounded-lg bg-violet-500/20 flex items-center justify-center shrink-0">
          <Route className="w-3.5 h-3.5 text-violet-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-white">Route Optimization</p>
          <p className="text-[10px] text-violet-400/70">{shipments.length} shipments analyzed</p>
        </div>
        <button
          onClick={run}
          className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-dark-500 hover:text-white transition-all"
        >
          {loading ? <div className="w-3 h-3 border border-violet-400 border-t-transparent rounded-full animate-spin" /> : <RefreshCw className="w-3 h-3" />}
        </button>
      </div>

      {loading && (
        <div className="px-4 py-4 flex items-center gap-3">
          <div className="w-4 h-4 border-2 border-violet-500 border-t-transparent rounded-full animate-spin shrink-0" />
          <p className="text-xs text-dark-500">Optimizing routes...</p>
        </div>
      )}

      {result && !loading && (
        <>
          {/* Summary strip */}
          <div className="px-4 py-3 border-b border-violet-500/10">
            <p className="text-[11px] text-violet-300 font-medium leading-snug">{result.recommendation}</p>
            {result.totalSavedMiles > 0 && (
              <div className="flex items-center gap-3 mt-2">
                <div className="flex items-center gap-1 text-[10px] text-emerald-400">
                  <TrendingDown className="w-3 h-3" />
                  ~{result.totalSavedMiles} mi saved
                </div>
                <div className="flex items-center gap-1 text-[10px] text-cyan-400">
                  <Clock className="w-3 h-3" />
                  ~{result.totalSavedMinutes} min saved
                </div>
              </div>
            )}
          </div>

          {/* Groups */}
          <div className="divide-y divide-violet-500/10">
            {result.groups.map((group, gi) => (
              <div key={gi} className="px-4 py-3">
                <div className="flex items-start gap-2 mb-2">
                  <div className="w-5 h-5 rounded-full bg-violet-500/20 flex items-center justify-center text-[9px] font-bold text-violet-300 shrink-0 mt-0.5">
                    {gi + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] text-dark-300 font-medium leading-snug">{group.groupReason}</p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-[10px] text-dark-600">{group.stops.length} stop{group.stops.length > 1 ? 's' : ''}</span>
                      <span className="text-[10px] text-dark-600">~{group.estimatedMiles.toFixed(1)} mi</span>
                      <span className="text-[10px] text-dark-600">~{group.estimatedMinutes}m</span>
                      <span className={cn(
                        'text-[9px] px-1.5 py-0.5 rounded border font-semibold uppercase',
                        VEHICLE_CLS[group.vehicleRequired] ?? 'bg-dark-700 text-dark-400 border-dark-600',
                      )}>
                        {group.vehicleRequired}
                      </span>
                    </div>
                  </div>
                  {onSelectGroup && (
                    <button
                      onClick={() => onSelectGroup(gi, result)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-violet-500/15 text-violet-300 border border-violet-500/25 text-[10px] font-semibold hover:bg-violet-500/25 transition-colors"
                    >
                      Create Route
                    </button>
                  )}
                </div>

                {/* Suggested driver */}
                {group.suggestedDriver && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-dark-900/50 border border-dark-700/30 mb-2">
                    <Users className="w-3 h-3 text-dark-500 shrink-0" />
                    <span className="text-[10px] text-dark-400">Recommended: </span>
                    <span className="text-[10px] text-white font-semibold">{group.suggestedDriver.driverName}</span>
                    <VehicleBadge cat={group.suggestedDriver.vehicleCategory} />
                    <span className="text-[10px] text-emerald-400 ml-auto">{group.suggestedDriver.score}/100</span>
                  </div>
                )}

                {/* Stop list toggle */}
                {group.stops.length > 1 && (
                  <button
                    onClick={() => setExpandedGroup(expandedGroup === gi ? null : gi)}
                    className="flex items-center gap-1 text-[10px] text-dark-600 hover:text-dark-300 transition-colors"
                  >
                    <Package className="w-3 h-3" />
                    {expandedGroup === gi ? 'Hide' : 'Show'} stops
                    <ChevronRight className={cn('w-2.5 h-2.5 transition-transform', expandedGroup === gi && 'rotate-90')} />
                  </button>
                )}
                {expandedGroup === gi && (
                  <div className="mt-2 space-y-1">
                    {group.stops.map((stop, si) => (
                      <div key={si} className="flex items-start gap-2 px-2 py-1.5 rounded-lg bg-dark-900/30">
                        <span className="w-4 h-4 rounded-full bg-dark-700 flex items-center justify-center text-[8px] font-bold text-dark-400 shrink-0 mt-0.5">{si + 1}</span>
                        <p className="text-[10px] text-dark-400 leading-snug">{stop.address}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="px-4 py-2 border-t border-violet-500/10 bg-violet-500/3">
            <p className="text-[9px] text-dark-700 text-center">
              AI suggestions only — dispatcher retains final route approval
            </p>
          </div>
        </>
      )}
    </div>
  );
}

// ── Compact AI badge for order cards ─────────────────────────────────────────

export function AIConfidenceBadge({
  score, driverName,
}: {
  score: number;
  driverName: string;
}) {
  const color = score >= 75 ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/20'
    : score >= 50 ? 'bg-amber-500/12 text-amber-300 border-amber-500/20'
    : 'bg-red-500/12 text-red-300 border-red-500/20';

  return (
    <span className={cn('inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded border font-semibold', color)}>
      <Brain className="w-2.5 h-2.5" />
      {score}% · {driverName}
    </span>
  );
}
