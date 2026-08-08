import { useState } from 'react';
import { Circle as HelpCircle, Search, MessageSquare, User } from 'lucide-react';
import { cn } from '../lib/utils';

type Ticket = { id: string; ticketNumber: string; subject: string; description?: string; customerName: string; assignedTo?: string; status: string; priority: string; createdAt: string; messages: { id: string; sender: string; content: string; time: string }[] };

export default function Support() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [_replyText, _setReplyText] = useState('');

  const tickets: Ticket[] = [];

  const filtered = tickets.filter((t) => {
    const matchesSearch = t.ticketNumber.toLowerCase().includes(search.toLowerCase()) || t.subject.toLowerCase().includes(search.toLowerCase()) || t.customerName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
    const matchesPriority = priorityFilter === 'all' || t.priority === priorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  });

  function statusColor(status: string) {
    const map: Record<string, string> = {
      open: 'bg-blue-500/10 text-blue-400',
      in_progress: 'bg-brand-500/10 text-brand-400',
      resolved: 'bg-emerald-500/10 text-emerald-400',
      closed: 'bg-dark-500/30 text-dark-300',
    };
    return map[status] || map.open;
  }

  function priorityColor(priority: string) {
    const map: Record<string, string> = {
      low: 'bg-dark-500/30 text-dark-300',
      medium: 'bg-blue-500/10 text-blue-400',
      high: 'bg-amber-500/10 text-amber-400',
      urgent: 'bg-red-500/10 text-red-400',
    };
    return map[priority] || map.low;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Support</h1>
          <p className="text-dark-400 text-sm mt-0.5">Manage customer support tickets</p>
        </div>
        <button className="px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors">
          + New Ticket
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <p className="text-[10px] text-dark-500">Open</p>
          <p className="text-3xl font-bold leading-none text-blue-400 mt-1">{tickets.filter((t) => t.status === 'open').length}</p>
        </div>
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <p className="text-[10px] text-dark-500">In Progress</p>
          <p className="text-3xl font-bold leading-none text-brand-400 mt-1">{tickets.filter((t) => t.status === 'in_progress').length}</p>
        </div>
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <p className="text-[10px] text-dark-500">Resolved</p>
          <p className="text-3xl font-bold leading-none text-emerald-400 mt-1">{tickets.filter((t) => t.status === 'resolved').length}</p>
        </div>
        <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-4 flex flex-col items-center justify-center text-center">
          <p className="text-[10px] text-dark-500">Avg. Response</p>
          <p className="text-3xl font-bold leading-none text-white mt-1">12m</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
          <input
            type="text"
            placeholder="Search tickets..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-dark-900 border border-dark-700/50 rounded-lg py-2 pl-10 pr-4 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
          />
        </div>
        <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {['all', 'open', 'in_progress', 'resolved', 'closed'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={cn(
                'px-4 py-2.5 text-xs font-semibold border-r border-[#1e2836] last:border-r-0 whitespace-nowrap transition-colors',
                statusFilter === s ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]'
              )}
            >
              {s === 'all' ? 'All' : s.replace('_', ' ')}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {['all', 'low', 'medium', 'high', 'urgent'].map((s) => (
            <button
              key={s}
              onClick={() => setPriorityFilter(s)}
              className={cn(
                'px-4 py-2.5 text-xs font-semibold border-r border-[#1e2836] last:border-r-0 whitespace-nowrap transition-colors',
                priorityFilter === s ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]'
              )}
            >
              {s === 'all' ? 'All Priority' : s}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {filtered.map((ticket) => (
          <div
            key={ticket.id}
            onClick={() => setExpanded(expanded === ticket.id ? null : ticket.id)}
            className={cn(
              'bg-[#0d1117] border rounded-xl p-4 cursor-pointer transition-all',
              expanded === ticket.id ? 'border-brand-500/50 ring-1 ring-brand-500/20' : 'border-[#1e2836] hover:border-[#253040]'
            )}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-brand-500/10 flex items-center justify-center">
                  <HelpCircle className="w-5 h-5 text-brand-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{ticket.ticketNumber}</span>
                    <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', statusColor(ticket.status))}>
                      {ticket.status.replace('_', ' ')}
                    </span>
                    <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', priorityColor(ticket.priority))}>
                      {ticket.priority}
                    </span>
                  </div>
                  <p className="text-sm text-dark-200 mt-0.5">{ticket.subject}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-dark-400">{ticket.customerName}</p>
                <p className="text-xs text-dark-500">{new Date(ticket.createdAt).toLocaleDateString()}</p>
              </div>
            </div>

            {expanded === ticket.id && (
              <div className="mt-4 pt-4 border-t border-[#1e2836] space-y-4">
                <div>
                  <p className="text-xs text-dark-500 uppercase tracking-wider mb-1">Description</p>
                  <p className="text-sm text-dark-200">{ticket.description}</p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-dark-400" />
                    <span className="text-sm text-dark-200">{ticket.customerName}</span>
                  </div>
                  {ticket.assignedTo && (
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-dark-400" />
                      <span className="text-sm text-dark-200">Assigned to {ticket.assignedTo}</span>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <button className="px-3 py-1.5 rounded-lg bg-brand-500 text-dark-950 text-xs font-medium hover:bg-brand-400 transition-colors">
                    Reply
                  </button>
                  <button className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
                    Assign
                  </button>
                  <button className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
                    Resolve
                  </button>
                  <button className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
                    Escalate
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-center py-12">
            <HelpCircle className="w-12 h-12 text-dark-600 mx-auto mb-3" />
            <p className="text-lg font-semibold text-white">No tickets found</p>
            <p className="text-sm text-dark-400 mt-1">Try adjusting your filters</p>
          </div>
        )}
      </div>
    </div>
  );
}
