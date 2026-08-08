import { useState, useEffect } from 'react';
import { Receipt, Search, CircleCheck as CheckCircle, Clock, Circle as XCircle, Plus, DollarSign, FileText, Fuel, Wrench, Car, CircleParking as ParkingCircle, MoveHorizontal as MoreHorizontal } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

interface Reimbursement {
  id: string;
  driverName: string;
  category: 'gas' | 'tolls' | 'parking' | 'vehicle_rental' | 'maintenance' | 'other';
  description: string;
  amount: number;
  submittedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  receipt?: string;
}

const CATEGORY_META: Record<Reimbursement['category'], { label: string; icon: React.ElementType; className: string }> = {
  gas:            { label: 'Gas',            icon: Fuel,         className: 'text-amber-400 bg-amber-500/10' },
  tolls:          { label: 'Tolls',          icon: DollarSign,   className: 'text-brand-400 bg-brand-500/10' },
  parking:        { label: 'Parking',        icon: ParkingCircle, className: 'text-sky-400 bg-sky-500/10' },
  vehicle_rental: { label: 'Vehicle Rental', icon: Car,          className: 'text-violet-400 bg-violet-500/10' },
  maintenance:    { label: 'Maintenance',    icon: Wrench,       className: 'text-blue-400 bg-blue-500/10' },
  other:          { label: 'Other',          icon: FileText,     className: 'text-dark-300 bg-dark-700/60' },
};

const STATUS_META = {
  pending:  { label: 'Pending',  icon: Clock,        className: 'text-amber-400 bg-amber-500/10' },
  approved: { label: 'Approved', icon: CheckCircle,  className: 'text-emerald-400 bg-emerald-500/10' },
  rejected: { label: 'Rejected', icon: XCircle,      className: 'text-red-400 bg-red-500/10' },
};

export default function Reimbursements() {
  const [records, setRecords] = useState<Reimbursement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Reimbursement['status']>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Reimbursement['category']>('all');
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    supabase.from('reimbursements')
      .select('id, driver_name, category, description, amount, submitted_at, status')
      .order('submitted_at', { ascending: false })
      .then(({ data }) => {
        setRecords((data ?? []).map(r => ({
          id: r.id,
          driverName: r.driver_name ?? '',
          category: r.category as Reimbursement['category'],
          description: r.description ?? '',
          amount: r.amount ?? 0,
          submittedAt: r.submitted_at ?? '',
          status: r.status as Reimbursement['status'],
        })));
        setLoading(false);
      });
  }, []);

  const filtered = records.filter((r) => {
    const q = search.toLowerCase();
    const matchSearch = r.driverName.toLowerCase().includes(q) || r.description.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || r.status === statusFilter;
    const matchCat = categoryFilter === 'all' || r.category === categoryFilter;
    return matchSearch && matchStatus && matchCat;
  });

  const totalApproved = records.filter(r => r.status === 'approved').reduce((s, r) => s + r.amount, 0);
  const totalPending = records.filter(r => r.status === 'pending').reduce((s, r) => s + r.amount, 0);
  const countPending = records.filter(r => r.status === 'pending').length;
  const countRejected = records.filter(r => r.status === 'rejected').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Reimbursements</h1>
          <p className="text-dark-400 text-sm mt-0.5">Track and manage driver expense claims</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-400 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Submit Request
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-2 justify-center mb-1">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span className="text-[10px] text-dark-500">Approved</span>
          </div>
          <p className="text-3xl font-bold leading-none text-emerald-400">${totalApproved.toFixed(2)}</p>
        </div>
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-2 justify-center mb-1">
            <Clock className="w-4 h-4 text-amber-400" />
            <span className="text-[10px] text-dark-500">Pending</span>
          </div>
          <p className="text-3xl font-bold leading-none text-amber-400">${totalPending.toFixed(2)}</p>
          <p className="text-xs text-dark-500 mt-0.5">{countPending} requests</p>
        </div>
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-2 justify-center mb-1">
            <XCircle className="w-4 h-4 text-red-400" />
            <span className="text-[10px] text-dark-500">Rejected</span>
          </div>
          <p className="text-3xl font-bold leading-none text-red-400">{countRejected}</p>
          <p className="text-xs text-dark-500 mt-0.5">this period</p>
        </div>
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-2 justify-center mb-1">
            <Receipt className="w-4 h-4 text-brand-400" />
            <span className="text-[10px] text-dark-500">Total Claims</span>
          </div>
          <p className="text-3xl font-bold leading-none text-white">{records.length}</p>
          <p className="text-xs text-dark-500 mt-0.5">all time</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex items-center bg-[#0d1117] border border-[#1e2836] rounded-lg px-3 py-2 gap-2 flex-1 max-w-sm">
          <Search className="w-4 h-4 text-dark-500 shrink-0" />
          <input
            type="text"
            placeholder="Search driver, description..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="bg-transparent border-none outline-none text-sm text-dark-100 placeholder-dark-500 w-full"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
          className="bg-[#0d1117] border border-[#1e2836] rounded-lg px-3 py-2 text-sm text-dark-200 outline-none focus:border-brand-500/50"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value as typeof categoryFilter)}
          className="bg-[#0d1117] border border-[#1e2836] rounded-lg px-3 py-2 text-sm text-dark-200 outline-none focus:border-brand-500/50"
        >
          <option value="all">All Categories</option>
          <option value="gas">Gas</option>
          <option value="tolls">Tolls</option>
          <option value="parking">Parking</option>
          <option value="vehicle_rental">Vehicle Rental</option>
          <option value="maintenance">Maintenance</option>
          <option value="other">Other</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1e2836] bg-[#080c12]">
                <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3">ID</th>
                <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3">Driver</th>
                <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3">Category</th>
                <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3 hidden md:table-cell">Description</th>
                <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3 hidden sm:table-cell">Date</th>
                <th className="text-right text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3">Amount</th>
                <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-dark-500 px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141c28]">
              {loading ? (
                <tr><td colSpan={8} className="text-center text-dark-500 text-sm py-10">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-14">
                    <Receipt className="w-10 h-10 text-dark-700 mx-auto mb-3" />
                    <p className="text-dark-400 font-semibold">
                      {records.length === 0 ? 'No reimbursements yet.' : 'No reimbursements match your search.'}
                    </p>
                    {records.length === 0 && (
                      <button
                        onClick={() => setShowModal(true)}
                        className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Submit First Request
                      </button>
                    )}
                  </td>
                </tr>
              ) : null}
              {!loading && filtered.map((r) => {
                const cat = CATEGORY_META[r.category] ?? CATEGORY_META.other;
                const CatIcon = cat.icon;
                const stat = STATUS_META[r.status];
                const StatIcon = stat.icon;
                return (
                  <tr key={r.id} className="hover:bg-[#141c28] transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-dark-400">{r.id}</td>
                    <td className="px-4 py-3">
                      <span className="text-dark-100 font-medium">{r.driverName}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium', cat.className)}>
                        <CatIcon className="w-3 h-3" />
                        {cat.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-dark-400 max-w-[200px] truncate hidden md:table-cell">{r.description}</td>
                    <td className="px-4 py-3 text-dark-400 text-xs hidden sm:table-cell">{r.submittedAt}</td>
                    <td className="px-4 py-3 text-right font-semibold text-white">${r.amount.toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={cn('inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium', stat.className)}>
                        <StatIcon className="w-3 h-3" />
                        {stat.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button className="p-1 rounded text-dark-500 hover:text-dark-200 hover:bg-dark-700 transition-colors">
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-[#1e2836] flex items-center justify-between">
          <p className="text-xs text-dark-500">{filtered.length} of {records.length} requests</p>
          <p className="text-xs text-dark-400 font-medium">
            Showing total: <span className="text-white">${filtered.reduce((s, r) => s + r.amount, 0).toFixed(2)}</span>
          </p>
        </div>
      </div>

      {/* Submit Request Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2836]">
              <h2 className="text-base font-semibold text-white">Submit Reimbursement</h2>
              <button onClick={() => setShowModal(false)} className="text-dark-400 hover:text-white transition-colors">✕</button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-dark-400">Category</label>
                <select className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 outline-none focus:border-brand-500/50">
                  <option value="gas">Gas</option>
                  <option value="tolls">Tolls</option>
                  <option value="parking">Parking</option>
                  <option value="vehicle_rental">Vehicle Rental</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-dark-400">Amount ($)</label>
                <input type="number" min="0" step="0.01" placeholder="0.00" className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 outline-none focus:border-brand-500/50 placeholder-dark-600" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-dark-400">Description</label>
                <textarea rows={3} placeholder="Brief description of the expense..." className="w-full bg-dark-800 border border-dark-700/50 rounded-lg px-3 py-2 text-sm text-dark-100 outline-none focus:border-brand-500/50 placeholder-dark-600 resize-none" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-dark-400">Receipt (optional)</label>
                <div className="w-full bg-dark-800 border border-dashed border-dark-600 rounded-lg px-3 py-4 text-center cursor-pointer hover:border-brand-500/50 transition-colors">
                  <p className="text-xs text-dark-500">Click to upload or drag & drop</p>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-[#1e2836]">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg text-sm font-medium text-dark-400 hover:bg-dark-800 hover:text-white transition-colors">Cancel</button>
              <button onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-semibold hover:bg-brand-400 transition-colors">Submit</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
