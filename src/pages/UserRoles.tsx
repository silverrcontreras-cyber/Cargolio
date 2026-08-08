import { useState } from 'react';
import { ShieldCheck, Users, CreditCard as Edit2, Trash2, Plus } from 'lucide-react';
// import { cn } from '../lib/utils';
import type { UserRole } from '../data/mockData';

const allPermissions = [
  'deliveries:read', 'deliveries:write',
  'drivers:read', 'drivers:write',
  'vendors:read', 'vendors:write',
  'customers:read', 'customers:write',
  'dispatch:read', 'dispatch:write',
  'invoices:read', 'invoices:write',
  'payments:read', 'payments:write',
  'reports:read', 'analytics:read',
  'support:read', 'support:write',
  'settings:read', 'settings:write',
  'users:read', 'users:write',
];

export default function UserRoles() {
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{ name: string; description: string; permissions: string[] } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', permissions: [] as string[] });

  const startEdit = (roleId: string) => {
    const role = roles.find((r) => r.id === roleId);
    if (!role) return;
    setEditing(roleId);
    setEditForm({ name: role.name, description: role.description, permissions: [...role.permissions] });
  };

  const saveEdit = () => {
    if (!editing || !editForm) return;
    setRoles((prev) => prev.map((r) => (r.id === editing ? { ...r, ...editForm } : r)));
    setEditing(null);
    setEditForm(null);
  };

  const cancelEdit = () => {
    setEditing(null);
    setEditForm(null);
  };

  const deleteRole = (id: string) => {
    setRoles((prev) => prev.filter((r) => r.id !== id));
  };

  const togglePermission = (perm: string, isCreate: boolean) => {
    if (isCreate) {
      setCreateForm((prev) => ({
        ...prev,
        permissions: prev.permissions.includes(perm)
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm],
      }));
    } else if (editForm) {
      setEditForm((prev) =>
        prev
          ? {
              ...prev,
              permissions: prev.permissions.includes(perm)
                ? prev.permissions.filter((p) => p !== perm)
                : [...prev.permissions, perm],
            }
          : null
      );
    }
  };

  const handleCreate = () => {
    if (!createForm.name.trim()) return;
    const newRole = {
      id: `r${Date.now()}`,
      name: createForm.name,
      description: createForm.description,
      permissions: createForm.permissions,
      userCount: 0,
    };
    setRoles((prev) => [...prev, newRole]);
    setShowCreate(false);
    setCreateForm({ name: '', description: '', permissions: [] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">User Roles & Permissions</h1>
          <p className="text-dark-400 text-sm mt-0.5">Manage access control for your team</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Create Role
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {roles.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
            <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center mb-3">
              <ShieldCheck className="w-6 h-6 text-white/30" />
            </div>
            <p className="text-sm text-white/50 font-medium">No roles yet</p>
            <p className="text-xs text-white/30 mt-1">Create your first role to manage team access.</p>
          </div>
        )}
        {roles.map((role) => (
          <div key={role.id} className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-5">
            {editing === role.id && editForm ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-dark-400 mb-1">Role Name</label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white outline-none focus:border-brand-500/50 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dark-400 mb-1">Description</label>
                  <input
                    type="text"
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white outline-none focus:border-brand-500/50 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs text-dark-400 mb-2">Permissions</label>
                  <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto scrollbar-thin">
                    {allPermissions.map((perm) => (
                      <label key={perm} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.permissions.includes(perm) || editForm.permissions.includes('all')}
                          onChange={() => togglePermission(perm, false)}
                          className="w-4 h-4 rounded border-dark-600 bg-dark-800 text-brand-500 focus:ring-brand-500/20"
                        />
                        <span className="text-xs text-dark-300">{perm}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={saveEdit} className="px-3 py-1.5 rounded-lg bg-brand-500 text-dark-950 text-xs font-semibold hover:bg-brand-400 transition-colors">
                    Save
                  </button>
                  <button onClick={cancelEdit} className="px-3 py-1.5 rounded-lg bg-dark-700 text-dark-200 text-xs font-medium hover:bg-dark-600 transition-colors">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-brand-500/10 flex items-center justify-center">
                      <ShieldCheck className="w-5 h-5 text-brand-400" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">{role.name}</p>
                      <p className="text-xs text-dark-400">{role.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => startEdit(role.id)} className="p-1.5 rounded-lg bg-dark-700 text-dark-300 hover:bg-dark-600 hover:text-white transition-colors">
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => deleteRole(role.id)} className="p-1.5 rounded-lg bg-dark-700 text-dark-300 hover:bg-red-500/20 hover:text-red-400 transition-colors">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-4">
                  <Users className="w-4 h-4 text-dark-400" />
                  <span className="text-sm text-dark-300">{role.userCount} users</span>
                </div>

                <div className="mt-3">
                  <p className="text-xs text-dark-500 mb-2">Permissions ({role.permissions.length})</p>
                  <div className="flex flex-wrap gap-1.5">
                    {role.permissions.slice(0, 6).map((perm) => (
                      <span key={perm} className="text-[10px] px-2 py-0.5 rounded-full bg-[#080c12] text-dark-300 border border-[#1e2836]">
                        {perm}
                      </span>
                    ))}
                    {role.permissions.length > 6 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-dark-800 text-dark-300 border border-dark-700/50">
                        +{role.permissions.length - 6} more
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-6 w-full max-w-lg max-h-[80vh] overflow-y-auto scrollbar-thin">
            <h3 className="text-lg font-semibold text-white mb-4">Create New Role</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-dark-400 mb-1">Role Name</label>
                <input
                  type="text"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="e.g. Regional Manager"
                  className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs text-dark-400 mb-1">Description</label>
                <input
                  type="text"
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  placeholder="Brief description of this role"
                  className="w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs text-dark-400 mb-2">Permissions</label>
                <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto scrollbar-thin">
                  {allPermissions.map((perm) => (
                    <label key={perm} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createForm.permissions.includes(perm)}
                        onChange={() => togglePermission(perm, true)}
                        className="w-4 h-4 rounded border-dark-600 bg-dark-800 text-brand-500 focus:ring-brand-500/20"
                      />
                      <span className="text-xs text-dark-300">{perm}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-6">
              <button onClick={handleCreate} className="px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors">
                Create Role
              </button>
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
