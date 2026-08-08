import { X, Package, MapPin, User, Phone, Mail, Truck, Calendar, Clock, Tag, FileText, TriangleAlert as AlertTriangle, CircleCheck as CheckCircle, Hash, Weight, Info, UserCheck, CalendarClock } from 'lucide-react';
import { cn } from '../lib/utils';

export interface ScheduledOrder {
  id: string;
  shipment_number: string;
  order_number: string;
  status: string;
  scheduled_at: string | null;
  deliver_by: string | null;
  estimated_delivery: string;
  // Pickup
  vendor_company: string;
  pickup_contact_name: string;
  pickup_contact_phone: string;
  pickup_contact_email: string;
  pickup_address: string;
  // Delivery
  customer_name: string;
  customer_phone: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_email: string;
  delivery_address: string;
  text_tracking_enabled: boolean;
  // Shipment
  item_description: string;
  package_size: string;
  weight: string;
  quantity: number;
  special_instructions: string;
  attachment_url: string | null;
  // Additional
  assigned_driver_name: string | null;
  customer_notes: string;
  internal_notes: string;
  priority: string;
  created_at: string;
}

interface Props {
  order: ScheduledOrder;
  onClose: () => void;
}

const PRIORITY_CFG: Record<string, { label: string; cls: string }> = {
  normal:   { label: 'Normal',   cls: 'bg-dark-800 text-dark-300 border-dark-700' },
  rush:     { label: 'Rush',     cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  critical: { label: 'Critical', cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
};

const STATUS_CFG: Record<string, { label: string; cls: string }> = {
  scheduled:  { label: 'Scheduled',  cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
  pending:    { label: 'Awaiting Acceptance',    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  active:     { label: 'Active',     cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  in_transit: { label: 'In Transit', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
  delivered:  { label: 'Delivered',  cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  completed:  { label: 'Completed',  cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  cancelled:  { label: 'Cancelled',  cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
};

const PKG_SIZE_LABEL: Record<string, string> = {
  small: 'Small', medium: 'Medium', large: 'Large', xl: 'XL', pallet: 'Pallet',
};

function fmt(ts: string | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function fmtDate(ts: string | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function Row({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-[#1a2130] last:border-0">
      <div className="w-7 h-7 rounded-lg bg-dark-800 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className="w-3.5 h-3.5 text-dark-400" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-semibold text-dark-600 uppercase tracking-wider mb-0.5">{label}</p>
        <p className="text-sm text-dark-200 leading-snug break-words">{value || <span className="text-dark-600">—</span>}</p>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h3 className="text-[11px] font-bold text-dark-500 uppercase tracking-widest mb-2 px-4">{title}</h3>
      <div className="bg-[#0b0e14] border border-[#1a2130] rounded-xl overflow-hidden px-4">
        {children}
      </div>
    </div>
  );
}

export default function ScheduledOrderPanel({ order, onClose }: Props) {
  const priorityCfg = PRIORITY_CFG[order.priority] ?? PRIORITY_CFG.normal;
  const statusCfg   = STATUS_CFG[order.status]   ?? STATUS_CFG.scheduled;
  const pickupDisplay  = order.pickup_contact_name  || order.vendor_company    || '—';
  const recipientDisplay = order.recipient_name || order.customer_name || '—';

  return (
    <div className="fixed inset-0 z-[9990] flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />

      {/* Panel */}
      <div className="w-full max-w-[480px] h-full bg-[#070a10] border-l border-[#1a2130] flex flex-col shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-[#1a2130] shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className={cn('text-[11px] font-bold px-2.5 py-0.5 rounded-full border', statusCfg.cls)}>
                {statusCfg.label}
              </span>
              <span className={cn('text-[11px] font-bold px-2.5 py-0.5 rounded-full border', priorityCfg.cls)}>
                {priorityCfg.label}
              </span>
              {order.assigned_driver_name && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                  <UserCheck className="w-3 h-3" /> Assigned
                </span>
              )}
            </div>
            <h2 className="text-lg font-black text-white tracking-tight">{order.shipment_number}</h2>
            <p className="text-xs text-dark-500 mt-0.5">Order #{order.order_number}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-dark-800 hover:bg-dark-700 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4 text-dark-400" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto py-4">

          {/* 1 — Order Information */}
          <Section title="Order Information">
            <Row icon={Hash}      label="Tracking Number"      value={order.shipment_number} />
            <Row icon={Tag}       label="Status"               value={statusCfg.label} />
            <Row icon={Calendar}  label="Pickup Date & Time"   value={fmt(order.scheduled_at)} />
            <Row icon={Clock}     label="Delivery Deadline"    value={fmt(order.deliver_by)} />
            <Row icon={Clock}     label="Estimated Delivery"   value={order.estimated_delivery || '—'} />
          </Section>

          {/* 2 — Pickup Information */}
          <Section title="Pickup Information">
            <Row icon={Truck}    label="Vendor Company"       value={order.vendor_company} />
            <Row icon={User}     label="Pickup Contact"       value={pickupDisplay} />
            <Row icon={Phone}    label="Phone"                value={order.pickup_contact_phone || order.customer_phone} />
            <Row icon={Mail}     label="Email"                value={order.pickup_contact_email} />
            <Row icon={MapPin}   label="Pickup Address"       value={order.pickup_address} />
          </Section>

          {/* 3 — Delivery Information */}
          <Section title="Delivery Information">
            <Row icon={User}     label="Recipient Name"       value={recipientDisplay} />
            <Row icon={Phone}    label="Phone"                value={order.recipient_phone || order.customer_phone} />
            <Row icon={Mail}     label="Email"                value={order.recipient_email} />
            <Row icon={MapPin}   label="Delivery Address"     value={order.delivery_address} />
            <Row
              icon={CheckCircle}
              label="Text Tracking Number"
              value={order.text_tracking_enabled ? 'Enabled' : 'Disabled'}
            />
          </Section>

          {/* 4 — Shipment Details */}
          <Section title="Shipment Details">
            <Row icon={FileText} label="Item Description"     value={order.item_description} />
            <Row icon={Package}  label="Package Size"         value={PKG_SIZE_LABEL[order.package_size] ?? order.package_size} />
            <Row icon={Weight}   label="Weight"               value={order.weight} />
            <Row icon={Package}  label="Quantity"             value={order.quantity > 0 ? String(order.quantity) : '—'} />
            <Row icon={FileText} label="Special Instructions" value={order.special_instructions} />
            {order.attachment_url && (
              <div className="py-2.5 border-b border-[#1a2130] last:border-0">
                <p className="text-[10px] font-semibold text-dark-600 uppercase tracking-wider mb-1.5">Attachment</p>
                <a
                  href={order.attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-2 break-all"
                >
                  View Attachment
                </a>
              </div>
            )}
          </Section>

          {/* 5 — Additional Information */}
          <Section title="Additional Information">
            <Row icon={Truck}          label="Driver Assigned"      value={order.assigned_driver_name ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="text-emerald-400 font-medium">{order.assigned_driver_name}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">ASSIGNED</span>
              </span>
            ) : (
              <span className="text-amber-400/70 italic">No driver assigned yet</span>
            )} />
            <Row icon={CalendarClock}  label="Dispatches In"        value={order.scheduled_at ? (() => {
              const ms = new Date(order.scheduled_at).getTime() - Date.now();
              if (ms <= 0) return 'Ready for dispatch';
              const hrs = Math.floor(ms / 3.6e6);
              const mins = Math.floor((ms % 3.6e6) / 6e4);
              return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
            })() : '—'} />
            <Row icon={User}           label="Customer Notes"       value={order.customer_notes} />
            <Row icon={Info}           label="Dispatcher Notes"     value={order.internal_notes} />
            <Row icon={AlertTriangle}  label="Priority"             value={priorityCfg.label} />
          </Section>

          {/* Footer meta */}
          <p className="text-center text-[11px] text-dark-700 pb-6">
            Created {fmtDate(order.created_at)}
          </p>
        </div>
      </div>
    </div>
  );
}
