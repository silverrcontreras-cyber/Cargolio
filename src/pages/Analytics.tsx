import { useState } from 'react';
import { Users, Truck, Package, DollarSign, ChartBar as BarChart2 } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
  PieChart,
  Pie,
  LineChart,
  Line,
} from 'recharts';
import { cn } from '../lib/utils';

function StatCard({
  title,
  value,
  change,
  changeType,
  icon: Icon,
}: {
  title: string;
  value: string;
  change: string;
  changeType: 'up' | 'down' | 'neutral';
  icon: React.ElementType;
}) {
  return (
    <div className="bg-[#040507] border border-[#1e2836] rounded-xl p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-dark-400 text-sm font-medium">{title}</p>
          <p className="text-3xl font-bold leading-none text-white mt-1">{value}</p>
        </div>
        <div className="w-10 h-10 rounded-lg bg-brand-500/10 flex items-center justify-center">
          <Icon className="w-5 h-5 text-brand-400" />
        </div>
      </div>
      <div className="flex items-center gap-1 mt-3">
        <span
          className={cn(
            'text-xs font-medium',
            changeType === 'up' && 'text-emerald-400',
            changeType === 'down' && 'text-red-400',
            changeType === 'neutral' && 'text-dark-400'
          )}
        >
          {change}
        </span>
        <span className="text-dark-500 text-xs ml-1">vs last period</span>
      </div>
    </div>
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-2">
      <BarChart2 className="w-8 h-8 text-dark-700" />
      <p className="text-xs text-dark-600">{label}</p>
    </div>
  );
}

export default function Analytics() {
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d' | '1y'>('7d');

  const hasData = false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Analytics</h1>
          <p className="text-dark-400 text-sm mt-0.5">Deep insights into your delivery operations</p>
        </div>
        <div className="flex items-center gap-0 bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden w-fit">
          {(['7d', '30d', '90d', '1y'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setTimeRange(r)}
              className={cn(
                'px-4 py-2.5 text-xs font-semibold border-r border-[#1e2836] last:border-r-0 transition-colors',
                timeRange === r ? 'bg-brand-500 text-white' : 'text-dark-400 hover:text-white hover:bg-[#141c28]'
              )}
            >
              {r === '7d' ? 'Last 7 Days' : r === '30d' ? 'Last 30 Days' : r === '90d' ? 'Last 90 Days' : 'Last Year'}
            </button>
          ))}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="Total Revenue" value="$0" change="No data yet" changeType="neutral" icon={DollarSign} />
        <StatCard title="Total Deliveries" value="0" change="No data yet" changeType="neutral" icon={Package} />
        <StatCard title="Active Drivers" value="0" change="No data yet" changeType="neutral" icon={Truck} />
        <StatCard title="New Customers" value="0" change="No data yet" changeType="neutral" icon={Users} />
      </div>

      {!hasData && (
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-10 text-center">
          <BarChart2 className="w-12 h-12 text-dark-700 mx-auto mb-3" />
          <p className="text-white font-semibold">No analytics data yet</p>
          <p className="text-dark-400 text-sm mt-1">Charts and trends will appear once your workspace has delivery activity.</p>
        </div>
      )}

      {/* Charts row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Revenue Trend</h3>
          <div className="h-64">
            {hasData ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={[]}>
                  <defs>
                    <linearGradient id="revGrad2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d4a017" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#d4a017" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2e303a" vertical={false} />
                  <XAxis dataKey="name" stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v}`} />
                  <Tooltip contentStyle={{ backgroundColor: '#1f2028', border: '1px solid #2e303a', borderRadius: '8px', fontSize: '12px' }} itemStyle={{ color: '#e2e2e4' }} />
                  <Area type="monotone" dataKey="revenue" stroke="#d4a017" strokeWidth={2} fill="url(#revGrad2)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart label="Revenue data will appear here" />
            )}
          </div>
        </div>

        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Weekly Revenue vs Target</h3>
          <div className="h-64">
            {hasData ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2e303a" vertical={false} />
                  <XAxis dataKey="name" stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v}`} />
                  <Tooltip contentStyle={{ backgroundColor: '#1f2028', border: '1px solid #2e303a', borderRadius: '8px', fontSize: '12px' }} itemStyle={{ color: '#e2e2e4' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="revenue" fill="#d4a017" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="target" fill="#37373c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart label="Weekly comparison will appear here" />
            )}
          </div>
        </div>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Delivery Status</h3>
          <div className="h-48">
            {hasData ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={[]} cx="50%" cy="50%" innerRadius={40} outerRadius={65} paddingAngle={3} dataKey="value" stroke="none" />
                  <Tooltip contentStyle={{ backgroundColor: '#1f2028', border: '1px solid #2e303a', borderRadius: '8px', fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart label="Status breakdown will appear here" />
            )}
          </div>
        </div>

        <div className="lg:col-span-2 bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Hourly Traffic</h3>
          <div className="h-48">
            {hasData ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={[]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2e303a" vertical={false} />
                  <XAxis dataKey="hour" stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#1f2028', border: '1px solid #2e303a', borderRadius: '8px', fontSize: '12px' }} itemStyle={{ color: '#e2e2e4' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="orders" stroke="#d4a017" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="drivers" stroke="#5a5a62" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart label="Hourly traffic will appear here" />
            )}
          </div>
        </div>
      </div>

      {/* Driver performance */}
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Driver Performance</h3>
        <div className="h-64">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[]} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#2e303a" horizontal={false} />
                <XAxis type="number" stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" stroke="#5a5a62" fontSize={12} tickLine={false} axisLine={false} width={100} />
                <Tooltip contentStyle={{ backgroundColor: '#1f2028', border: '1px solid #2e303a', borderRadius: '8px', fontSize: '12px' }} itemStyle={{ color: '#e2e2e4' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="deliveries" fill="#d4a017" radius={[0, 4, 4, 0]} />
                <Bar dataKey="rating" fill="#5a5a62" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart label="Driver performance will appear here" />
          )}
        </div>
      </div>
    </div>
  );
}
