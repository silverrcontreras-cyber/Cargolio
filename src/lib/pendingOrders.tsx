import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { PendingOrder, DriverAttempt } from '../components/PendingOrdersQueue';

// ── Context shape ─────────────────────────────────────────────────────────────

interface PendingOrdersCtx {
  orders: PendingOrder[];
  timerSeconds: number;
  setTimerSeconds: (s: number) => void;
  /** Mark an order as assigned to a driver (adds/replaces current attempt). */
  assignOrder: (orderId: string, driverId: string, driverName: string) => void;
  /** Mark a driver attempt as declined; reset countdown. */
  declineOrder: (orderId: string, driverId: string) => void;
  /** Remove an order from the pending queue (driver accepted / admin cancelled). */
  removeOrder: (orderId: string) => void;
  /** Merge a new order from an external source (e.g. CreateDelivery modal). */
  addOrder: (order: PendingOrder) => void;
  /** Mark as accepted by driver → moves to active, removes from queue. */
  acceptOrder: (orderId: string) => void;
  /** Unassign driver → moves back to new, removes from queue. */
  unassignOrder: (orderId: string) => void;
}

const PendingOrdersContext = createContext<PendingOrdersCtx>({
  orders: [],
  timerSeconds: 180,
  setTimerSeconds: () => {},
  assignOrder: () => {},
  declineOrder: () => {},
  removeOrder: () => {},
  addOrder: () => {},
  acceptOrder: () => {},
  unassignOrder: () => {},
});

// ── Provider ──────────────────────────────────────────────────────────────────

export function PendingOrdersProvider({ children }: { children: ReactNode }) {
  const [orders, setOrders] = useState<PendingOrder[]>([]);
  const [timerSeconds, setTimerSeconds] = useState(180);

  // Subscribe to DB delivery_orders changes so real orders merge in
  useEffect(() => {
    // Pull any real "pending" delivery_orders and prepend them
    supabase
      .from('delivery_orders')
      .select('id, order_number, shipment_number, status, vendor_company, pickup_contact_name, pickup_contact_phone, pickup_address, scheduled_at, customer_name, customer_phone, recipient_name, recipient_phone, delivery_address, item_description, package_size, weight, priority, special_instructions, assigned_driver_name, created_at')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (!data || data.length === 0) return;
        setOrders(prev => {
          const existingIds = new Set(prev.map(o => o.id));
          const newOrders = (data as Record<string, unknown>[])
            .filter(r => !existingIds.has(r.id as string))
            .map(r => dbRowToPendingOrder(r));
          return newOrders.length > 0 ? [...newOrders, ...prev] : prev;
        });
      });

    // Real-time: new/changed pending orders
    const channel = supabase.channel('pending-orders-rt')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'delivery_orders',
        filter: "status=eq.pending",
      }, ({ new: row }) => {
        setOrders(prev => {
          if (prev.some(o => o.id === (row as Record<string, unknown>).id)) return prev;
          return [dbRowToPendingOrder(row as Record<string, unknown>), ...prev];
        });
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'delivery_orders',
      }, ({ new: row }) => {
        const r = row as Record<string, unknown>;
        const status = r.status as string;
        if (status === 'pending') {
          // Order transitioned into pending (e.g. driver assigned) — add if not already present
          setOrders(prev => {
            if (prev.some(o => o.id === r.id)) return prev;
            return [dbRowToPendingOrder(r), ...prev];
          });
        } else {
          // Order moved out of pending — remove it
          setOrders(prev => prev.filter(o => o.id !== r.id));
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  function assignOrder(orderId: string, driverId: string, driverName: string) {
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const attempt: DriverAttempt = {
        driverId, driverName,
        result: 'current',
        distanceMiles: 1.5,
        etaMinutes: 5,
      };
      // Move previous 'current' to 'timeout', append new attempt
      const updated = o.attempts.map(a =>
        a.result === 'current' ? { ...a, result: 'timeout' as const } : a
      );
      return {
        ...o,
        attempts: [...updated, attempt],
        countdownStarted: Date.now(),
      };
    }));
    // Persist to DB for real orders
    supabase
      .from('delivery_orders')
      .update({ assigned_driver_name: driverName, status: 'pending', assigned_at: new Date().toISOString() })
      .eq('id', orderId)
      .then(() => {});
    // Update driver status to 'assigned' (awaiting acceptance)
    supabase
      .from('driver_profiles')
      .update({ status: 'assigned' })
      .eq('id', driverId)
      .then(({ error }) => { if (error) console.error('[assignOrder] driver status error:', error); });
  }

  function declineOrder(orderId: string, driverId: string) {
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      return {
        ...o,
        attempts: o.attempts.map(a =>
          a.driverId === driverId && a.result === 'current'
            ? { ...a, result: 'declined' as const }
            : a
        ),
        countdownStarted: Date.now(),
      };
    }));
  }

  function removeOrder(orderId: string) {
    setOrders(prev => prev.filter(o => o.id !== orderId));
  }

  function addOrder(order: PendingOrder) {
    setOrders(prev => {
      if (prev.some(o => o.id === order.id)) return prev;
      return [order, ...prev];
    });
  }

  function acceptOrder(orderId: string) {
    setOrders(prev => prev.filter(o => o.id !== orderId));
    supabase
      .from('delivery_orders')
      .update({ status: 'active', accepted_at: new Date().toISOString() })
      .eq('id', orderId)
      .then(({ error }) => { if (error) console.error('[acceptOrder] DB error:', error); });
    // Driver status will be updated to 'en_route_to_pickup' by the caller
    // since we don't have the driverId here
  }

  function unassignOrder(orderId: string) {
    setOrders(prev => prev.filter(o => o.id !== orderId));
    supabase
      .from('delivery_orders')
      .update({ status: 'new', assigned_driver_name: null, assigned_at: null })
      .eq('id', orderId)
      .then(({ error }) => { if (error) console.error('[unassignOrder] DB error:', error); });
    // Driver status reset will be handled by the caller
  }

  return (
    <PendingOrdersContext.Provider value={{
      orders, timerSeconds, setTimerSeconds,
      assignOrder, declineOrder, removeOrder, addOrder, acceptOrder, unassignOrder,
    }}>
      {children}
    </PendingOrdersContext.Provider>
  );
}

export function usePendingOrders() {
  return useContext(PendingOrdersContext);
}

// ── DB row → PendingOrder mapper ──────────────────────────────────────────────

export function dbRowToPendingOrder(r: Record<string, unknown>): PendingOrder {
  const description = (r.item_description as string) ?? 'Package';
  const size = (['small','medium','large','oversized'].includes(r.package_size as string)
    ? r.package_size as PendingOrder['cargo']['size']
    : 'medium');

  return {
    id: r.id as string,
    orderNumber: (r.order_number as string) ?? '',
    shipmentNumber: (r.shipment_number as string) ?? '',
    deliveryType: 'package',
    priority: (['rush','high','normal','low'].includes(r.priority as string)
      ? r.priority as PendingOrder['priority']
      : 'normal'),
    vendorName: (r.vendor_company as string) ?? '',
    vendorContact: (r.pickup_contact_name as string) ?? '',
    vendorPhone: (r.pickup_contact_phone as string) ?? '',
    pickupAddress: (r.pickup_address as string) ?? '',
    scheduledPickupTime: (r.scheduled_at as string) ?? (r.created_at as string) ?? new Date().toISOString(),
    recipientName: (r.recipient_name as string) ?? (r.customer_name as string) ?? '',
    recipientPhone: (r.recipient_phone as string) ?? (r.customer_phone as string) ?? '',
    deliveryAddress: (r.delivery_address as string) ?? '',
    cargo: {
      emoji: '📦',
      description,
      quantity: '1',
      size,
      weightLbs: (r.weight as number) ?? undefined,
      handling: [],
    },
    driverInstructions: (r.special_instructions as string) || undefined,
    attempts: (r.assigned_driver_name as string)
      ? [{ driverId: 'db-driver', driverName: r.assigned_driver_name as string, result: 'current' as const }]
      : [],
    countdownStarted: Date.now(),
    createdAt: (r.created_at as string) ?? undefined,
    assignedAt: (r.assigned_at as string) ?? undefined,
    acceptedAt: (r.accepted_at as string) ?? undefined,
    pickupDistanceMiles: 0,
    deliveryDistanceMiles: 0,
    estimatedDriveMinutes: 0,
  };
}
