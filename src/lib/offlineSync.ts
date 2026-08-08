import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

export type NetworkStatus = 'online' | 'offline' | 'syncing' | 'synced';

// ── IndexedDB helpers ────────────────────────────────────────────────────────

const DB_NAME = 'cargolio_offline';
const DB_VERSION = 1;
const STORE = 'sync_queue';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        store.createIndex('tenant_id', 'tenant_id', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface QueuedOperation {
  id?: number;
  tenant_id: string;
  table: string;
  operation: 'insert' | 'update' | 'delete';
  record: Record<string, unknown>;
  conflict_key?: string; // unique key to identify a record for upsert (e.g. "id:uuid")
  created_at: number;
  status: 'pending' | 'failed';
  error?: string;
}

async function enqueue(op: Omit<QueuedOperation, 'id' | 'status' | 'created_at'>): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).add({ ...op, status: 'pending', created_at: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getPendingOps(tenantId: string): Promise<QueuedOperation[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const index = tx.objectStore(STORE).index('tenant_id');
    const req = index.getAll(tenantId);
    req.onsuccess = () => resolve((req.result as QueuedOperation[]).filter(r => r.status === 'pending'));
    req.onerror = () => reject(req.error);
  });
}

async function markDone(id: number): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function markFailed(id: number, error: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      const record = req.result as QueuedOperation;
      if (record) {
        record.status = 'failed';
        record.error = error;
        store.put(record);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ── Sync engine ──────────────────────────────────────────────────────────────

async function flushQueue(tenantId: string): Promise<{ flushed: number; failed: number }> {
  const ops = await getPendingOps(tenantId);
  if (ops.length === 0) return { flushed: 0, failed: 0 };

  let flushed = 0;
  let failed = 0;

  for (const op of ops) {
    try {
      let err: { message: string } | null = null;

      if (op.operation === 'insert' || op.operation === 'update') {
        // Upsert by conflict_key to prevent duplicates
        if (op.conflict_key) {
          const [col, val] = op.conflict_key.split(':');
          const { error } = await (supabase
            .from(op.table)
            .upsert(op.record, { onConflict: col }) as unknown as Promise<{ error: { message: string } | null }>);
          if (error) {
            // Try matching by the key value if upsert fails
            const { error: e2 } = await (supabase
              .from(op.table)
              .update(op.record)
              .eq(col, val) as unknown as Promise<{ error: { message: string } | null }>);
            err = e2;
          }
        } else {
          const { error } = await (supabase
            .from(op.table)
            .insert(op.record) as unknown as Promise<{ error: { message: string } | null }>);
          err = error;
        }
      } else if (op.operation === 'delete' && op.conflict_key) {
        const [col, val] = op.conflict_key.split(':');
        const { error } = await (supabase
          .from(op.table)
          .delete()
          .eq(col, val) as unknown as Promise<{ error: { message: string } | null }>);
        err = error;
      }

      if (err) {
        await markFailed(op.id!, err.message);
        failed++;
      } else {
        await markDone(op.id!);
        flushed++;
      }
    } catch (e) {
      await markFailed(op.id!, String(e));
      failed++;
    }
  }

  return { flushed, failed };
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Queue a write operation when offline. Call this instead of supabase.from().insert/update/delete
 * when you want offline-safe mutations.
 */
export async function queueOfflineOp(op: Omit<QueuedOperation, 'id' | 'status' | 'created_at'>): Promise<void> {
  await enqueue(op);
}

/**
 * Returns the count of pending (unsynced) operations for the current tenant.
 */
export async function getPendingCount(tenantId: string): Promise<number> {
  const ops = await getPendingOps(tenantId);
  return ops.length;
}

// ── React hook ───────────────────────────────────────────────────────────────

export function useOfflineSync(tenantId: string | null | undefined) {
  const [status, setStatus] = useState<NetworkStatus>(navigator.onLine ? 'online' : 'offline');
  const [pendingCount, setPendingCount] = useState(0);
  const syncRef = useRef(false);

  // Refresh pending count
  async function refreshCount() {
    if (!tenantId) return;
    const n = await getPendingCount(tenantId);
    setPendingCount(n);
  }

  // Sync logic
  async function sync() {
    if (!tenantId || syncRef.current) return;
    syncRef.current = true;
    setStatus('syncing');
    try {
      await flushQueue(tenantId);
      await refreshCount();
      setStatus('synced');
      // Return to 'online' after a short display window
      setTimeout(() => setStatus('online'), 3000);
    } catch {
      setStatus('online');
    } finally {
      syncRef.current = false;
    }
  }

  useEffect(() => {
    refreshCount();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  useEffect(() => {
    function handleOnline() {
      setStatus(prev => prev === 'offline' ? 'syncing' : prev);
      sync();
    }
    function handleOffline() {
      setStatus('offline');
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // If we start online but have pending ops, sync immediately
    if (navigator.onLine && tenantId) {
      refreshCount().then(async () => {
        const n = await getPendingCount(tenantId);
        if (n > 0) sync();
      });
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  return { status, pendingCount, sync, refreshCount };
}
