import { useState } from 'react';
import { Route, Tag, Percent, Clock, FileText, CircleCheck as CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';

export type PayMethod = 'company_default' | 'per_mile' | 'flat_rate' | 'percentage' | 'hourly' | 'contract';

export interface DriverComp {
  method: PayMethod;
  perMile: { base: number; rate: number; min: number; tollReimb: boolean };
  flatRates: { id: string; service: string; amount: number }[];
  percentage: number;
  hourly: { rate: number; ot: number };
  contract: { id: string; route: string; amount: number; period: string }[];
}

export const DEFAULT_COMP: DriverComp = {
  method: 'company_default',
  perMile: { base: 5, rate: 1.25, min: 10, tollReimb: true },
  flatRates: [{ id: '1', service: 'Airport Delivery', amount: 18 }, { id: '2', service: 'Rush Delivery', amount: 20 }],
  percentage: 65,
  hourly: { rate: 18, ot: 27 },
  contract: [{ id: '1', route: 'Airport Route', amount: 175, period: 'day' }],
};

const PAY_METHODS: { value: PayMethod; label: string; icon: React.ElementType }[] = [
  { value: 'company_default', label: 'Company Default', icon: CheckCircle2 },
  { value: 'per_mile',        label: 'Per Mile',         icon: Route },
  { value: 'flat_rate',       label: 'Flat Rate',        icon: Tag },
  { value: 'percentage',      label: 'Percentage',       icon: Percent },
  { value: 'hourly',          label: 'Hourly',           icon: Clock },
  { value: 'contract',        label: 'Contract',         icon: FileText },
];

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors',
        on ? 'bg-blue-500' : 'bg-white/10',
      )}
    >
      <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'translate-x-5' : 'translate-x-0')} />
    </button>
  );
}

function MField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[10px] font-medium text-dark-500 uppercase tracking-wider block mb-1">{label}</label>
      {children}
    </div>
  );
}

function MInput({ value, onChange, suffix, prefix = '$' }: {
  value: number; onChange: (v: number) => void; suffix?: string; prefix?: string;
}) {
  return (
    <div className="relative">
      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dark-500 text-xs">{prefix}</span>
      <input type="number" min={0} step={0.01} value={value || ''} onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="w-full bg-[#0d0e11] border border-dark-700/50 rounded-lg py-1.5 pl-6 pr-2 text-xs text-white outline-none focus:border-brand-500/50 transition-all" />
      {suffix && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-dark-500">{suffix}</span>}
    </div>
  );
}

export function CompensationTab({ comp, onChange }: { comp: DriverComp; onChange: (c: DriverComp) => void }) {
  const [addingFlat, setAddingFlat] = useState(false);
  const [flatName, setFlatName] = useState('');
  const [flatAmt, setFlatAmt] = useState('');
  const [addingContract, setAddingContract] = useState(false);
  const [contractRoute, setContractRoute] = useState('');
  const [contractAmt, setContractAmt] = useState('');
  const [contractPeriod, setContractPeriod] = useState<'day' | 'week'>('day');

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5">
        {PAY_METHODS.map(({ value, label, icon: Icon }) => (
          <button key={value} onClick={() => onChange({ ...comp, method: value })}
            className={cn('flex flex-col items-start gap-1 px-2.5 py-2 rounded-lg border text-left transition-all',
              comp.method === value ? 'bg-brand-500/10 border-brand-500/40 text-brand-400' : 'bg-[#0d0e11] border-dark-700/40 text-dark-400 hover:bg-dark-800')}>
            <Icon className="w-3.5 h-3.5" />
            <span className="text-[10px] font-medium leading-tight">{label}</span>
          </button>
        ))}
      </div>

      {comp.method === 'company_default' && (
        <div className="px-3 py-2.5 bg-[#0d0e11] rounded-lg border border-dark-700/40">
          <p className="text-xs text-dark-400">Using company default pay structure.</p>
        </div>
      )}
      {comp.method === 'per_mile' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <MField label="Base Pay"><MInput value={comp.perMile.base} onChange={(v) => onChange({ ...comp, perMile: { ...comp.perMile, base: v } })} /></MField>
            <MField label="Per Mile"><MInput value={comp.perMile.rate} onChange={(v) => onChange({ ...comp, perMile: { ...comp.perMile, rate: v } })} suffix="/ mi" /></MField>
            <MField label="Minimum Pay"><MInput value={comp.perMile.min} onChange={(v) => onChange({ ...comp, perMile: { ...comp.perMile, min: v } })} /></MField>
          </div>
          <div className="flex items-center justify-between px-3 py-2 bg-[#0d0e11] rounded-lg border border-dark-700/40">
            <span className="text-xs text-dark-300">Toll Reimbursement</span>
            <Toggle on={comp.perMile.tollReimb} onToggle={() => onChange({ ...comp, perMile: { ...comp.perMile, tollReimb: !comp.perMile.tollReimb } })} />
          </div>
        </div>
      )}
      {comp.method === 'flat_rate' && (
        <div className="space-y-1.5">
          {comp.flatRates.map((r) => (
            <div key={r.id} className="flex items-center justify-between px-3 py-2 bg-[#0d0e11] rounded-lg border border-dark-700/40 group">
              <span className="text-xs text-dark-200">{r.service}</span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">${r.amount.toFixed(2)}</span>
                <button onClick={() => onChange({ ...comp, flatRates: comp.flatRates.filter((x) => x.id !== r.id) })} className="text-dark-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"><Trash2 className="w-3 h-3" /></button>
              </div>
            </div>
          ))}
          {addingFlat ? (
            <div className="flex items-center gap-1.5 bg-[#0d0e11] rounded-lg px-2 py-1.5 border border-dark-700/50">
              <input autoFocus placeholder="Service name" value={flatName} onChange={(e) => setFlatName(e.target.value)} className="flex-1 bg-transparent outline-none text-xs text-white placeholder-dark-600" />
              <div className="relative w-20 shrink-0">
                <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-dark-500 text-xs">$</span>
                <input type="number" placeholder="0" value={flatAmt} onChange={(e) => setFlatAmt(e.target.value)} className="w-full bg-dark-700 rounded py-1 pl-5 pr-1.5 text-xs text-white outline-none" />
              </div>
              <button onClick={() => { if (!flatName.trim()) return; onChange({ ...comp, flatRates: [...comp.flatRates, { id: Date.now().toString(), service: flatName.trim(), amount: parseFloat(flatAmt) || 0 }] }); setFlatName(''); setFlatAmt(''); setAddingFlat(false); }} className="px-2 py-1 rounded bg-brand-500 text-white text-[10px] font-medium">Add</button>
              <button onClick={() => setAddingFlat(false)} className="px-2 py-1 rounded bg-dark-700 text-dark-300 text-[10px]">✕</button>
            </div>
          ) : (
            <button onClick={() => setAddingFlat(true)} className="flex items-center gap-1.5 text-[10px] text-brand-400 hover:text-brand-300 transition-colors"><Plus className="w-3 h-3" /> Add Rate</button>
          )}
        </div>
      )}
      {comp.method === 'percentage' && (
        <div className="space-y-2">
          <MField label="Revenue Share (%)">
            <div className="relative">
              <input type="number" min={1} max={100} value={comp.percentage} onChange={(e) => onChange({ ...comp, percentage: Math.min(100, Math.max(1, parseInt(e.target.value) || 0)) })} className="w-full bg-[#0d0e11] border border-dark-700/50 rounded-lg py-1.5 pl-3 pr-8 text-xs text-white outline-none focus:border-brand-500/50 transition-all" />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dark-400 text-xs">%</span>
            </div>
          </MField>
          <div className="flex gap-1.5 flex-wrap">
            {[55, 60, 65, 70, 75].map((p) => (
              <button key={p} onClick={() => onChange({ ...comp, percentage: p })} className={cn('px-2.5 py-1 rounded-lg text-xs font-medium border transition-all', comp.percentage === p ? 'bg-brand-500/10 border-brand-500/40 text-brand-400' : 'bg-[#0d0e11] border-dark-700/50 text-dark-300 hover:bg-dark-700')}>{p}%</button>
            ))}
          </div>
        </div>
      )}
      {comp.method === 'hourly' && (
        <div className="grid grid-cols-2 gap-2">
          <MField label="Hourly Rate"><MInput value={comp.hourly.rate} onChange={(v) => onChange({ ...comp, hourly: { ...comp.hourly, rate: v } })} suffix="/ hr" /></MField>
          <MField label="Overtime Rate"><MInput value={comp.hourly.ot} onChange={(v) => onChange({ ...comp, hourly: { ...comp.hourly, ot: v } })} suffix="/ hr" /></MField>
        </div>
      )}
      {comp.method === 'contract' && (
        <div className="space-y-1.5">
          {comp.contract.map((c) => (
            <div key={c.id} className="flex items-center justify-between px-3 py-2 bg-[#0d0e11] rounded-lg border border-dark-700/40 group">
              <span className="text-xs text-dark-200">{c.route}</span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">${c.amount}/{c.period}</span>
                <button onClick={() => onChange({ ...comp, contract: comp.contract.filter((x) => x.id !== c.id) })} className="text-dark-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"><Trash2 className="w-3 h-3" /></button>
              </div>
            </div>
          ))}
          {addingContract ? (
            <div className="bg-[#0d0e11] rounded-lg p-2 border border-dark-700/50 space-y-1.5">
              <input autoFocus placeholder="Route name" value={contractRoute} onChange={(e) => setContractRoute(e.target.value)} className="w-full bg-dark-700 rounded py-1 px-2 text-xs text-white placeholder-dark-600 outline-none" />
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-dark-500 text-xs">$</span>
                  <input type="number" placeholder="Amount" value={contractAmt} onChange={(e) => setContractAmt(e.target.value)} className="w-full bg-dark-700 rounded py-1 pl-5 pr-2 text-xs text-white outline-none" />
                </div>
                <select value={contractPeriod} onChange={(e) => setContractPeriod(e.target.value as 'day' | 'week')} className="bg-dark-700 rounded py-1 px-2 text-xs text-white outline-none">
                  <option value="day">/ day</option>
                  <option value="week">/ week</option>
                </select>
              </div>
              <div className="flex gap-1.5">
                <button onClick={() => { if (!contractRoute.trim()) return; onChange({ ...comp, contract: [...comp.contract, { id: Date.now().toString(), route: contractRoute.trim(), amount: parseFloat(contractAmt) || 0, period: contractPeriod }] }); setContractRoute(''); setContractAmt(''); setContractPeriod('day'); setAddingContract(false); }} className="px-2 py-1 rounded bg-brand-500 text-white text-[10px] font-medium">Add</button>
                <button onClick={() => setAddingContract(false)} className="px-2 py-1 rounded bg-dark-700 text-dark-300 text-[10px]">Cancel</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAddingContract(true)} className="flex items-center gap-1.5 text-[10px] text-brand-400 hover:text-brand-300 transition-colors"><Plus className="w-3 h-3" /> Add Contract</button>
          )}
        </div>
      )}
    </div>
  );
}
