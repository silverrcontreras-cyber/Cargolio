import { useAuth } from '../../lib/auth';
import { Package, Truck, CircleCheck as CheckCircle2, Clock, Search } from 'lucide-react';
import { cn } from '../../lib/utils';

const SAMPLE_ORDERS = [
  { id: '1', tracking: 'CGO-782350', desc: 'Office Supplies', status: 'in_transit', eta: 'Today 3:00 PM',  amount: 24.50 },
  { id: '2', tracking: 'CGO-782340', desc: 'Electronics Box', status: 'delivered',  eta: 'Yesterday',      amount: 89.00 },
  { id: '3', tracking: 'CGO-782330', desc: 'Auto Parts',      status: 'delivered',  eta: 'Jun 25',         amount: 145.00 },
];

const STATUS_MAP: Record<string, { label: string; icon: React.ElementType; cls: string }> = {
  pending:    { label: 'Awaiting Acceptance',    icon: Clock,        cls: 'bg-amber-500/10 text-amber-400' },
  in_transit: { label: 'In Transit', icon: Truck,        cls: 'bg-blue-500/10 text-blue-400' },
  delivered:  { label: 'Delivered',  icon: CheckCircle2, cls: 'bg-emerald-500/10 text-emerald-400' },
};

export default function ClientDashboard() {
  const { profile } = useAuth();
  const tenantColor = profile?.tenant?.primary_color ?? '#3b82f6';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">
          Welcome, {profile?.first_name || 'there'}!
        </h1>
        <p className="text-white/40 text-sm mt-1">Track your orders and delivery history.</p>
      </div>

      {/* Quick track */}
      <div className="bg-white/4 border border-white/8 rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-white mb-3">Track a Package</h2>
        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
            <input placeholder="Enter tracking number (e.g. CGO-782350)"
              className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-9 pr-4 text-sm text-white placeholder-white/20 outline-none focus:border-brand-500/40 transition-all" />
          </div>
          <button className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white transition-colors"
            style={{ background: tenantColor, opacity: 1 }}>
            Track
          </button>
        </div>
      </div>

      {/* Active delivery */}
      {SAMPLE_ORDERS.filter(o => o.status === 'in_transit').map(o => {
        const s = STATUS_MAP[o.status];
        const Icon = s.icon;
        return (
          <div key={o.id} className="rounded-2xl p-5 border" style={{ background: tenantColor + '0a', borderColor: tenantColor + '25' }}>
            <div className="flex items-center gap-2 mb-3">
              <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1', s.cls)}>
                <Icon className="w-3 h-3" /> {s.label}
              </span>
              <span className="text-xs text-white/30">ETA: {o.eta}</span>
            </div>
            <p className="font-bold text-white text-lg font-mono mb-1">{o.tracking}</p>
            <p className="text-white/60 text-sm">{o.desc}</p>
            <div className="flex items-center gap-2 mt-4">
              <div className="flex items-center gap-2 flex-1">
                {['Order Placed', 'Picked Up', 'In Transit', 'Delivered'].map((step, i) => {
                  const done = i < 3;
                  return (
                    <div key={step} className="flex items-center gap-1 flex-1 min-w-0">
                      <div className={cn('w-2 h-2 rounded-full shrink-0', done ? '' : 'bg-white/10')}
                        style={done ? { background: tenantColor } : {}} />
                      <div className={cn('h-px flex-1 rounded', i === 3 ? 'hidden' : '', done && i < 2 ? '' : 'bg-white/10')}
                        style={done && i < 2 ? { background: tenantColor } : {}} />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}

      {/* Order history */}
      <div>
        <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider mb-3">Recent Orders</h2>
        <div className="space-y-2">
          {SAMPLE_ORDERS.map(o => {
            const s = STATUS_MAP[o.status];
            const Icon = s.icon;
            return (
              <div key={o.id} className="bg-white/4 border border-white/8 rounded-xl p-4 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                  <Package className="w-5 h-5 text-white/30" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-white text-sm font-mono">{o.tracking}</p>
                  <div className="flex items-center gap-3 mt-0.5">
                    <p className="text-xs text-white/40">{o.desc}</p>
                    <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-medium flex items-center gap-1', s.cls)}>
                      <Icon className="w-3 h-3" /> {s.label}
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-white text-sm">${o.amount.toFixed(2)}</p>
                  <p className="text-xs text-white/30">{o.eta}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
