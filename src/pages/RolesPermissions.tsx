import { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Plus, CreditCard as Edit2, Trash2, X, Save, Eye, PenLine, Trash, SquareCheck as CheckSquare, CircleCheck as CheckCircle2, CircleAlert as AlertCircle, ChevronDown, Users, Lock } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

// ── Types ─────────────────────────────────────────────────────────────────────

type PermKey = 'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_approve' | 'can_export' | 'can_manage';

interface PermRow {
  id?: string;
  module: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_approve: boolean;
  can_export: boolean;
  can_manage: boolean;
}

interface Role {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  color: string;
  created_at: string;
  permissions: PermRow[];
  member_count?: number;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const MODULES = [
  { key: 'dashboard',         label: 'Dashboard' },
  { key: 'live_dispatch',     label: 'Live Dispatch' },
  { key: 'route_dispatch',    label: 'Route Dispatch' },
  { key: 'drivers',           label: 'Drivers' },
  { key: 'customers',         label: 'Customers' },
  { key: 'vendors',           label: 'Vendors' },
  { key: 'calendar',          label: 'Calendar' },
  { key: 'invoices',          label: 'Invoices' },
  { key: 'payments',          label: 'Payments' },
  { key: 'payroll',           label: 'Payroll' },
  { key: 'service_pricing',   label: 'Service Pricing' },
  { key: 'reimbursements',    label: 'Reimbursements' },
  { key: 'tax_center',        label: 'Tax Center' },
  { key: 'analytics',         label: 'Analytics' },
  { key: 'reports',           label: 'Reports' },
  { key: 'ai_assistant',      label: 'AI Assistant' },
  { key: 'support',           label: 'Support' },
  { key: 'company_settings',  label: 'Company Settings' },
  { key: 'integrations',      label: 'Integrations' },
];

const PERM_COLS: { key: PermKey; label: string; icon: React.ElementType }[] = [
  { key: 'can_view',    label: 'View',    icon: Eye },
  { key: 'can_create',  label: 'Create',  icon: Plus },
  { key: 'can_edit',    label: 'Edit',    icon: PenLine },
  { key: 'can_delete',  label: 'Delete',  icon: Trash },
  { key: 'can_approve', label: 'Approve', icon: CheckSquare },
  { key: 'can_export',  label: 'Export',  icon: ChevronDown },
  { key: 'can_manage',  label: 'Manage',  icon: Lock },
];

const ROLE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#6b7280'];

const SYSTEM_ROLE_DEFAULTS: Record<string, Partial<PermRow>> = {
  Owner:        { can_view: true, can_create: true, can_edit: true, can_delete: true, can_approve: true, can_export: true, can_manage: true },
  Administrator:{ can_view: true, can_create: true, can_edit: true, can_delete: true, can_approve: true, can_export: true, can_manage: true },
  Dispatcher:   { can_view: true, can_create: true, can_edit: true, can_delete: false, can_approve: false, can_export: false, can_manage: false },
  Accounting:   { can_view: true, can_create: true, can_edit: true, can_delete: false, can_approve: true, can_export: true, can_manage: false },
  'Customer Support': { can_view: true, can_create: false, can_edit: false, can_delete: false, can_approve: false, can_export: false, can_manage: false },
  'Operations Manager': { can_view: true, can_create: true, can_edit: true, can_delete: true, can_approve: true, can_export: true, can_manage: false },
};

function defaultPerms(roleName: string): PermRow[] {
  const def = SYSTEM_ROLE_DEFAULTS[roleName] ?? { can_view: true };
  return MODULES.map(m => ({ module: m.key, can_view: false, can_create: false, can_edit: false, can_delete: false, can_approve: false, can_export: false, can_manage: false, ...def }));
}

// ── Permission Matrix ─────────────────────────────────────────────────────────

function PermMatrix({ perms, onChange, readonly }: {
  perms: PermRow[];
  onChange: (module: string, key: PermKey, val: boolean) => void;
  readonly: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-[#1e2836]">
            <th className="text-left px-3 py-2 text-dark-400 font-medium w-40">Module</th>
            {PERM_COLS.map(c => (
              <th key={c.key} className="px-2 py-2 text-center text-dark-400 font-medium">
                <span className="hidden sm:block">{c.label}</span>
                <c.icon className="w-3.5 h-3.5 sm:hidden mx-auto" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1e2836]/50">
          {MODULES.map(mod => {
            const row = perms.find(p => p.module === mod.key) ?? {
              module: mod.key, can_view: false, can_create: false, can_edit: false,
              can_delete: false, can_approve: false, can_export: false, can_manage: false,
            };
            return (
              <tr key={mod.key} className={cn('transition-colors', !readonly && 'hover:bg-white/[0.02]')}>
                <td className="px-3 py-2 text-dark-200 font-medium">{mod.label}</td>
                {PERM_COLS.map(c => (
                  <td key={c.key} className="px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={row[c.key]}
                      disabled={readonly}
                      onChange={e => onChange(mod.key, c.key, e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-dark-600 bg-dark-800 accent-brand-500 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Role Card ─────────────────────────────────────────────────────────────────

function RoleCard({ role, onEdit, onDelete }: {
  role: Role;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const activePerms = role.permissions.reduce((acc, p) => {
    return acc + PERM_COLS.filter(c => p[c.key]).length;
  }, 0);

  return (
    <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: role.color + '22', border: `1px solid ${role.color}44` }}>
          <ShieldCheck className="w-4.5 h-4.5" style={{ color: role.color }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-white">{role.name}</p>
            {role.is_system && (
              <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-dark-700 text-dark-400">System</span>
            )}
          </div>
          {role.description && <p className="text-xs text-dark-400 mt-0.5 truncate">{role.description}</p>}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right hidden sm:block">
            <p className="text-xs font-semibold text-white">{activePerms}</p>
            <p className="text-[10px] text-dark-500">permissions</p>
          </div>
          {role.member_count !== undefined && (
            <div className="flex items-center gap-1 text-xs text-dark-400">
              <Users className="w-3.5 h-3.5" />
              <span>{role.member_count}</span>
            </div>
          )}
          {!role.is_system && (
            <div className="flex items-center gap-1">
              <button onClick={onEdit}
                className="w-7 h-7 rounded-lg bg-dark-700 flex items-center justify-center text-dark-400 hover:text-white transition-colors">
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button onClick={onDelete}
                className="w-7 h-7 rounded-lg bg-dark-700 flex items-center justify-center text-dark-400 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <button onClick={() => setExpanded(v => !v)}
            className="w-7 h-7 rounded-lg bg-dark-700 flex items-center justify-center text-dark-400 hover:text-white transition-colors">
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', expanded && 'rotate-180')} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[#1e2836]">
          <PermMatrix perms={role.permissions} onChange={() => {}} readonly />
        </div>
      )}
    </div>
  );
}

// ── Role Form Modal ───────────────────────────────────────────────────────────

function RoleModal({ role, onClose, onSave }: {
  role?: Role;
  onClose: () => void;
  onSave: (name: string, desc: string, color: string, perms: PermRow[]) => Promise<void>;
}) {
  const [name, setName]   = useState(role?.name ?? '');
  const [desc, setDesc]   = useState(role?.description ?? '');
  const [color, setColor] = useState(role?.color ?? ROLE_COLORS[0]);
  const [perms, setPerms] = useState<PermRow[]>(role?.permissions ?? defaultPerms(''));
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  const inp = 'w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all';

  function handlePermChange(module: string, key: PermKey, val: boolean) {
    setPerms(prev => {
      const existing = prev.find(p => p.module === module);
      if (existing) {
        return prev.map(p => p.module === module ? { ...p, [key]: val } : p);
      }
      const base = MODULES.find(m => m.key === module);
      if (!base) return prev;
      return [...prev, { module, can_view: false, can_create: false, can_edit: false, can_delete: false, can_approve: false, can_export: false, can_manage: false, [key]: val }];
    });
  }

  function toggleAll(val: boolean) {
    setPerms(MODULES.map(m => ({
      module: m.key, can_view: val, can_create: val, can_edit: val,
      can_delete: val, can_approve: val, can_export: val, can_manage: val,
    })));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Role name is required.'); return; }
    setSaving(true);
    setError('');
    try {
      await onSave(name.trim(), desc.trim(), color, perms);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-6 px-4 pb-4 bg-black/60 overflow-y-auto">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-3xl shadow-2xl my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836]">
          <h3 className="text-base font-semibold text-white">{role ? 'Edit Role' : 'Create New Role'}</h3>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-dark-700 flex items-center justify-center text-dark-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="px-6 py-5 space-y-4 border-b border-[#1e2836]">
            {error && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />{error}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-dark-300 mb-1.5">Role Name *</label>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Regional Manager" className={inp} />
              </div>
              <div>
                <label className="block text-xs font-medium text-dark-300 mb-1.5">Description</label>
                <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Brief description..." className={inp} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-300 mb-2">Role Color</label>
              <div className="flex gap-2">
                {ROLE_COLORS.map(c => (
                  <button key={c} type="button" onClick={() => setColor(c)}
                    className={cn('w-6 h-6 rounded-full transition-transform', color === c && 'ring-2 ring-white ring-offset-2 ring-offset-[#0d1117] scale-110')}
                    style={{ backgroundColor: c }} />
                ))}
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-b border-[#1e2836]">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-white">Module Permissions</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => toggleAll(true)}
                  className="px-2.5 py-1 rounded-lg bg-brand-500/10 text-brand-400 text-xs font-medium hover:bg-brand-500/20 transition-colors">
                  Grant All
                </button>
                <button type="button" onClick={() => toggleAll(false)}
                  className="px-2.5 py-1 rounded-lg bg-dark-700 text-dark-400 text-xs font-medium hover:bg-dark-600 transition-colors">
                  Revoke All
                </button>
              </div>
            </div>
            <PermMatrix perms={perms} onChange={handlePermChange} readonly={false} />
          </div>

          <div className="px-6 py-4 flex items-center gap-3">
            <button type="submit" disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 disabled:opacity-60 transition-colors">
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : role ? 'Save Changes' : 'Create Role'}
            </button>
            <button type="button" onClick={onClose}
              className="px-4 py-2 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function RolesPermissions() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [roles, setRoles]         = useState<Role[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editRole, setEditRole]   = useState<Role | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);
  const [toast, setToast]         = useState('');

  const showToast = (msg: string) => {
    setToast(msg); setTimeout(() => setToast(''), 2800);
  };

  const load = useCallback(async () => {
    if (!tenantId) { setLoading(false); return; }
    const [{ data: rolesData }, { data: permsData }, { data: membersData }] = await Promise.all([
      supabase.from('custom_roles').select('*').eq('tenant_id', tenantId).order('is_system', { ascending: false }).order('name'),
      supabase.from('role_permissions').select('*, custom_roles!inner(tenant_id)').eq('custom_roles.tenant_id', tenantId),
      supabase.from('team_members').select('id, custom_role_id').eq('tenant_id', tenantId),
    ]);

    if (!rolesData) { setLoading(false); return; }

    const permsMap: Record<string, PermRow[]> = {};
    (permsData ?? []).forEach((p: PermRow & { role_id: string }) => {
      if (!permsMap[p.role_id]) permsMap[p.role_id] = [];
      permsMap[p.role_id].push(p);
    });

    const countMap: Record<string, number> = {};
    (membersData ?? []).forEach((m: { custom_role_id: string | null }) => {
      if (m.custom_role_id) countMap[m.custom_role_id] = (countMap[m.custom_role_id] ?? 0) + 1;
    });

    const parsed: Role[] = rolesData.map(r => ({
      ...r,
      permissions: permsMap[r.id] ?? defaultPerms(r.name),
      member_count: countMap[r.id] ?? 0,
    }));

    // If no system roles exist yet, seed them
    if (!parsed.some(r => r.is_system)) {
      await seedSystemRoles(tenantId);
      return load();
    }

    setRoles(parsed);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  async function seedSystemRoles(tid: string) {
    const systemRoles = [
      { name: 'Owner', description: 'Full access to everything', color: '#f59e0b', is_system: true },
      { name: 'Administrator', description: 'Full administrative access', color: '#3b82f6', is_system: true },
      { name: 'Dispatcher', description: 'Manage dispatches and deliveries', color: '#10b981', is_system: true },
      { name: 'Accounting', description: 'Manage invoices, payments and payroll', color: '#06b6d4', is_system: true },
      { name: 'Customer Support', description: 'View orders and communicate with customers', color: '#8b5cf6', is_system: true },
      { name: 'Operations Manager', description: 'Oversee operations and driver management', color: '#f97316', is_system: true },
    ];
    for (const r of systemRoles) {
      const { data: created } = await supabase.from('custom_roles').insert({ tenant_id: tid, ...r }).select().maybeSingle();
      if (created) {
        const perms = defaultPerms(r.name);
        await supabase.from('role_permissions').insert(perms.map(p => ({ role_id: created.id, ...p })));
      }
    }
  }

  async function handleSave(name: string, desc: string, color: string, perms: PermRow[]) {
    if (!tenantId) return;

    if (editRole) {
      await supabase.from('custom_roles').update({ name, description: desc, color, updated_at: new Date().toISOString() }).eq('id', editRole.id);
      await supabase.from('role_permissions').delete().eq('role_id', editRole.id);
      await supabase.from('role_permissions').insert(perms.map(p => ({ role_id: editRole.id, ...p })));
      showToast('Role updated.');
    } else {
      const { data: created, error } = await supabase.from('custom_roles')
        .insert({ tenant_id: tenantId, name, description: desc, color, is_system: false })
        .select().maybeSingle();
      if (error) throw new Error(error.message);
      if (created) {
        await supabase.from('role_permissions').insert(perms.map(p => ({ role_id: created.id, ...p })));
      }
      showToast('Role created.');
    }
    await supabase.from('company_audit_log').insert({
      tenant_id: tenantId, actor_name: `${profile?.first_name} ${profile?.last_name}`,
      action: editRole ? 'role_updated' : 'role_created', resource_type: 'role', resource_name: name,
    });
    setEditRole(null);
    await load();
  }

  async function handleDelete(role: Role) {
    await supabase.from('custom_roles').delete().eq('id', role.id);
    await supabase.from('company_audit_log').insert({
      tenant_id: tenantId, actor_name: `${profile?.first_name} ${profile?.last_name}`,
      action: 'role_deleted', resource_type: 'role', resource_name: role.name,
    });
    showToast('Role deleted.');
    setDeleteTarget(null);
    await load();
  }

  const systemRoles = roles.filter(r => r.is_system);
  const customRoles = roles.filter(r => !r.is_system);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Roles & Permissions</h1>
            <p className="text-dark-400 text-sm mt-0.5">Control what each team member can access and do</p>
          </div>
          <button onClick={() => { setEditRole(null); setShowModal(true); }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors">
            <Plus className="w-4 h-4" />
            Create Role
          </button>
        </div>

        {/* Permission legend */}
        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl px-4 py-3">
          <p className="text-xs font-semibold text-dark-400 uppercase tracking-wider mb-2">Permission Types</p>
          <div className="flex flex-wrap gap-3">
            {PERM_COLS.map(c => (
              <div key={c.key} className="flex items-center gap-1.5 text-xs text-dark-300">
                <c.icon className="w-3.5 h-3.5 text-dark-500" />
                {c.label}
              </div>
            ))}
          </div>
        </div>

        {/* System roles */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-dark-500 mb-3">System Roles</p>
          <div className="space-y-3">
            {systemRoles.map(r => (
              <RoleCard key={r.id} role={r}
                onEdit={() => { setEditRole(r); setShowModal(true); }}
                onDelete={() => setDeleteTarget(r)}
              />
            ))}
          </div>
        </div>

        {/* Custom roles */}
        {customRoles.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-dark-500 mb-3">Custom Roles</p>
            <div className="space-y-3">
              {customRoles.map(r => (
                <RoleCard key={r.id} role={r}
                  onEdit={() => { setEditRole(r); setShowModal(true); }}
                  onDelete={() => setDeleteTarget(r)}
                />
              ))}
            </div>
          </div>
        )}

        {customRoles.length === 0 && (
          <button onClick={() => { setEditRole(null); setShowModal(true); }}
            className="w-full flex items-center justify-center gap-2 py-6 border-2 border-dashed border-[#1e2836] rounded-xl text-dark-500 hover:border-brand-500/30 hover:text-brand-400 transition-colors">
            <Plus className="w-4 h-4" />
            <span className="text-sm font-medium">Create Custom Role</span>
          </button>
        )}

        {/* Owner protection note */}
        <div className="flex items-start gap-3 p-4 bg-brand-500/5 border border-brand-500/15 rounded-xl">
          <ShieldCheck className="w-4 h-4 text-brand-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-brand-300">Multiple Administrators</p>
            <p className="text-xs text-dark-400 mt-0.5">
              A company may have multiple administrators with different permission sets.
              Each administrator can be granted specific access while restricting sensitive areas like payroll or billing.
            </p>
          </div>
        </div>
      </div>

      {/* Create / Edit modal */}
      {showModal && (
        <RoleModal
          role={editRole ?? undefined}
          onClose={() => { setShowModal(false); setEditRole(null); }}
          onSave={handleSave}
        />
      )}

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-red-500/10 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6 text-red-400" />
            </div>
            <h3 className="text-base font-semibold text-white text-center mb-1">Delete Role</h3>
            <p className="text-sm text-dark-400 text-center">
              Delete the <span className="text-white font-medium">{deleteTarget.name}</span> role?
              Team members assigned to this role will need to be reassigned.
            </p>
            <div className="flex gap-3 mt-5">
              <button onClick={() => handleDelete(deleteTarget)}
                className="flex-1 py-2 rounded-lg bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors">
                Delete
              </button>
              <button onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      <div className={cn(
        'fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-dark-800 border border-dark-700/50 shadow-2xl text-sm font-medium text-white transition-all duration-300',
        toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
      )}>
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        {toast}
      </div>
    </>
  );
}
