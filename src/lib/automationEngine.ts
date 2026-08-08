// Automation Engine
// Evaluates active rules for a given trigger event and executes their actions.
// Called from BarcodeScanner, Transfers, DeliveryDetails, and anywhere
// shipment events occur. Future communication services (email, SMS, push)
// plug in by adding new action type handlers below.

import { supabase } from './supabase';

// ── Trigger event catalogue ────────────────────────────────────────────────

export const TRIGGER_EVENTS: { value: string; label: string; group: string }[] = [
  { value: 'shipment_created',     label: 'Shipment Created',          group: 'Shipment' },
  { value: 'driver_assigned',      label: 'Driver Assigned',           group: 'Shipment' },
  { value: 'pickup_completed',     label: 'Pickup Completed',          group: 'Shipment' },
  { value: 'delivery_completed',   label: 'Delivery Completed',        group: 'Shipment' },
  { value: 'shipment_delayed',     label: 'Shipment Delayed',          group: 'Shipment' },
  { value: 'return_scanned',       label: 'Return Scanned',            group: 'Shipment' },
  { value: 'hub_arrival',          label: 'Shipment Arrives at Hub',   group: 'Hub' },
  { value: 'hub_departure',        label: 'Shipment Departs Hub',      group: 'Hub' },
  { value: 'transfer_created',     label: 'Transfer Created',          group: 'Transfer' },
  { value: 'transfer_completed',   label: 'Transfer Completed',        group: 'Transfer' },
  { value: 'exception_occurred',   label: 'Exception Occurred',        group: 'Exception' },
  { value: 'barcode_scanned',      label: 'Any Barcode Scanned',       group: 'Scanning' },
  { value: 'driver_pickup_confirm',label: 'Driver Pickup Confirmed',   group: 'Scanning' },
];

// ── Action type catalogue ──────────────────────────────────────────────────

export const ACTION_TYPES: { value: string; label: string; description: string }[] = [
  {
    value: 'create_notification',
    label: 'Create Notification',
    description: 'Add a notification to the Notification Center',
  },
  {
    value: 'update_shipment_status',
    label: 'Update Shipment Status',
    description: 'Automatically set the shipment status',
  },
  {
    value: 'log_activity',
    label: 'Log Activity',
    description: 'Write an entry to the Shipment Activity Log',
  },
  {
    value: 'set_priority',
    label: 'Set Priority Alert',
    description: 'Flag the shipment as high priority',
  },
];

// ── Types ──────────────────────────────────────────────────────────────────

export interface AutomationAction {
  type: string;
  params: Record<string, string>;
}

export interface AutomationRule {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  trigger_event: string;
  trigger_conditions: Record<string, string>;
  actions: AutomationAction[];
  active: boolean;
  run_count: number;
  last_run_at: string | null;
  created_by: string;
  created_at: string;
}

export interface TriggerContext {
  tenantId: string;
  actorName: string;
  actorType: string;
  shipmentId?: string;
  shipmentNumber?: string;
  orderNumber?: string;
  driverName?: string;
  hubName?: string;
  scanType?: string;
  transferType?: string;
  // Extra context for condition matching and notification body
  extra?: Record<string, string>;
}

// ── Condition matcher ──────────────────────────────────────────────────────

function matchesConditions(
  conditions: Record<string, string>,
  ctx: TriggerContext,
): boolean {
  const flat: Record<string, string> = {
    scan_type:     ctx.scanType ?? '',
    driver_name:   ctx.driverName ?? '',
    hub_name:      ctx.hubName ?? '',
    transfer_type: ctx.transferType ?? '',
    ...(ctx.extra ?? {}),
  };
  for (const [k, v] of Object.entries(conditions)) {
    if (flat[k] !== v) return false;
  }
  return true;
}

// ── Action handlers ────────────────────────────────────────────────────────

async function handleCreateNotification(
  params: Record<string, string>,
  rule: AutomationRule,
  ctx: TriggerContext,
) {
  const title = interpolate(params.title ?? rule.name, ctx);
  const message = interpolate(
    params.message ?? `Rule "${rule.name}" fired for shipment ${ctx.shipmentNumber || ctx.orderNumber || ''}.`,
    ctx,
  );

  await supabase.from('system_notifications').insert({
    tenant_id:         ctx.tenantId,
    title,
    message,
    notification_type: (params.notification_type ?? 'shipment') as string,
    priority:          (params.priority ?? 'normal') as string,
    shipment_id:       ctx.shipmentId ?? null,
    shipment_number:   ctx.shipmentNumber ?? '',
    order_number:      ctx.orderNumber ?? '',
    trigger_event:     rule.trigger_event,
    rule_id:           rule.id,
    rule_name:         rule.name,
    recipient_type:    (params.recipient_type ?? 'dispatcher') as string,
    recipient_name:    ctx.actorName,
    is_read:           false,
    metadata: {
      hub_name:      ctx.hubName,
      driver_name:   ctx.driverName,
      scan_type:     ctx.scanType,
      transfer_type: ctx.transferType,
      actor:         ctx.actorName,
      ...(ctx.extra ?? {}),
    },
  });
}

async function handleLogActivity(
  params: Record<string, string>,
  rule: AutomationRule,
  ctx: TriggerContext,
) {
  if (!ctx.shipmentId) return;
  const label = interpolate(
    params.label ?? `Automation: ${rule.name}`,
    ctx,
  );
  await supabase.from('shipment_activity_log').insert({
    shipment_id:  ctx.shipmentId,
    tenant_id:    ctx.tenantId,
    event_type:   'automation',
    event_label:  label,
    actor_name:   `Automation: ${rule.name}`,
    actor_type:   'system',
    metadata: {
      rule_id:    rule.id,
      rule_name:  rule.name,
      trigger:    rule.trigger_event,
      hub_name:   ctx.hubName,
      driver_name:ctx.driverName,
    },
  });
}

async function handleUpdateShipmentStatus(
  params: Record<string, string>,
  _rule: AutomationRule,
  ctx: TriggerContext,
) {
  if (!ctx.shipmentId || !params.status) return;
  await supabase
    .from('delivery_orders')
    .update({ status: params.status })
    .eq('id', ctx.shipmentId);
}

async function handleSetPriority(
  params: Record<string, string>,
  rule: AutomationRule,
  ctx: TriggerContext,
) {
  // Creates a critical notification as a high-priority alert
  await handleCreateNotification(
    {
      ...params,
      priority:          'critical',
      notification_type: 'exception',
      title:             params.title ?? `High Priority Alert: ${rule.name}`,
    },
    rule,
    ctx,
  );
}

// ── String interpolation ───────────────────────────────────────────────────

function interpolate(template: string, ctx: TriggerContext): string {
  return template
    .replace(/\{shipment_number\}/g, ctx.shipmentNumber ?? '')
    .replace(/\{order_number\}/g,    ctx.orderNumber ?? '')
    .replace(/\{driver_name\}/g,     ctx.driverName ?? '')
    .replace(/\{hub_name\}/g,        ctx.hubName ?? '')
    .replace(/\{scan_type\}/g,       ctx.scanType ?? '')
    .replace(/\{actor\}/g,           ctx.actorName ?? '');
}

// ── Main entry point ───────────────────────────────────────────────────────

export async function fireAutomationEvent(
  triggerEvent: string,
  ctx: TriggerContext,
): Promise<void> {
  // Load active rules for this tenant and trigger
  const { data: rules, error } = await supabase
    .from('automation_rules')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('trigger_event', triggerEvent)
    .eq('active', true);

  if (error || !rules || rules.length === 0) return;

  for (const rawRule of rules) {
    const rule = rawRule as AutomationRule;

    // Check conditions (empty conditions always match)
    if (!matchesConditions(rule.trigger_conditions ?? {}, ctx)) continue;

    // Execute each action in order
    for (const action of (rule.actions ?? [])) {
      try {
        switch (action.type) {
          case 'create_notification':
            await handleCreateNotification(action.params, rule, ctx);
            break;
          case 'log_activity':
            await handleLogActivity(action.params, rule, ctx);
            break;
          case 'update_shipment_status':
            await handleUpdateShipmentStatus(action.params, rule, ctx);
            break;
          case 'set_priority':
            await handleSetPriority(action.params, rule, ctx);
            break;
          // Future action types (email, sms, push) plug in here
        }
      } catch {
        // Non-fatal — log but don't block the calling flow
        console.error(`[Automation] Action "${action.type}" failed for rule "${rule.name}"`);
      }
    }

    // Update run stats (best-effort, don't await)
    supabase
      .from('automation_rules')
      .update({ run_count: rule.run_count + 1, last_run_at: new Date().toISOString() })
      .eq('id', rule.id)
      .then(() => {/* no-op */});
  }
}
