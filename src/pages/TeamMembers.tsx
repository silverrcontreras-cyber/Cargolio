import { useState, useEffect, useCallback } from 'react';
import {
  Users, Plus, Search, Mail, Phone, Shield, MoveVertical as MoreVertical,
  CreditCard as Edit2, UserX, UserCheck, RefreshCw, Send, X,
  Clock, Calendar, CircleCheck as CheckCircle2, CircleAlert as AlertCircle,
  Crown, Lock,
} from 'lucide-react';
import { cn, authRedirectUrl } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth, type UserRole, type Permission, ALL_PERMISSIONS } from '../lib/auth';

interface UserRow {
  id: string;
  email: string | null;
  role: UserRole;
  first_name: string;
  last_name: string;
  phone: string;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
  permissions: string[] | null;
}

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'dispatcher', label: 'Dispatcher' },
  { value: 'driver', label: 'Driver' },
  { value: 'vendor', label: 'Vendor' },
];

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin', admin: 'Admin', dispatcher: 'Dispatcher',
  driver: 'Driver', vendor: 'Vendor',
};

function fmt(dt: string | null) {
  if (!dt) return '—';
  return new Date(dt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtRelative(dt: string | null) {
  if (!dt) return 'Never';
  const diff = Date.now() - new Date(dt).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return fmt(dt);
}

function initials(m: Pick<UserRow, 'first_name' | 'last_name'>) {
  return [(m.first_name[0] ?? ''), (m.last_name[0] ?? '')].join('').toUpperCase();
}

const AVATAR_COLORS = ['bg-brand-500/20 text-brand-400', 'bg-emerald-500/20 text-emerald-400', 'bg-sky-500/20 text-sky-400', 'bg-violet-500/20 text-violet-400', 'bg-amber-500/20 text-amber-400'];
function avatarColor(id: string) { return AVATAR_COLORS[id.charCodeAt(0) % AVATAR_COLORS.length]; }

interface MemberForm {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: UserRole;
  permissions: Permission[];
}

const EMPTY_FORM: MemberForm = {
  first_name: '', last_name: '', email: '', phone: '', role: 'dispatcher', permissions: [],
};

function MemberModal({
  mode, member, onClose, onSave,
}: {
  mode: 'create' | 'edit';
  member?: UserRow;
  onClose: () => void;
  onSave: (form: MemberForm) => Promise<void>;
}) {
  const [form, setForm] = useState<MemberForm>(
    member ? {
      first_name: member.first_name, last_name: member.last_name,
      email: member.email ?? '', phone: member.phone ?? '',
      role: member.role, permissions: (member.permissions as Permission[]) ?? [],
    } : EMPTY_FORM
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof MemberForm>(k: K, v: MemberForm[K]) => setForm(p => ({ ...p, [k]: v }));

  function togglePermission(perm: Permission) {
    setForm(p => ({
      ...p,
      permissions: p.permissions.includes(perm)
        ? p.permissions.filter(x => x !== perm)
        : [...p.permissions, perm],
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.first_name.trim() || !form.last_name.trim() || !form.email.trim()) {
      setError('First name, last name, and email are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(form);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
      setSaving(false);
    }
  }

  const title = mode === 'edit' ? 'Edit User' : 'Add User';
  const inp = 'w-full bg-dark-800 border border-dark-700/50 rounded-lg py-2 px-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2836] sticky top-0 bg-[#0d1117] z-10">
          <h3 className="text-base font-semibold text-white">{title}</h3>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-dark-700 flex items-center justify-center text-dark-400 hover:text-white transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />{error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">First Name *</label>
              <input value={form.first_name} onChange={e => set('first_name', e.target.value)} placeholder="Jane" className={inp} />
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">Last Name *</label>
              <input value={form.last_name} onChange={e => set('last_name', e.target.value)} placeholder="Smith" className={inp} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">Email Address *</label>
            <input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="jane@company.com" className={inp} disabled={mode === 'edit'} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">Phone</label>
              <input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+1 (555) 000-0000" className={inp} />
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">Role</label>
              <select value={form.role} onChange={e => set('role', e.target.value as UserRole)} className={inp}>
                {ROLE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
          </div>

          {form.role === 'dispatcher' && (
            <div className="p-4 rounded-xl bg-dark-800/60 border border-dark-700/50">
              <p className="text-xs font-semibold text-dark-300 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Lock className="w-3 h-3" /> Additional Permissions
              </p>
              <p className="text-[11px] text-dark-400 mb-3">Grant this dispatcher access to additional features. Admins always have full access.</p>
              <div className="grid grid-cols-2 gap-2">
                {ALL_PERMISSIONS.map(p => {
                  const checked = form.permissions.includes(p.key);
                  return (
                    <button key={p.key} type="button" onClick={() => togglePermission(p.key)}
                      className={cn('flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all text-left',
                        checked ? 'bg-brand-500/10 text-brand-400 border border-brand-500/30' : 'bg-dark-800 text-dark-300 border border-dark-700/50 hover:border-dark-600')}>
                      <div className={cn('w-3.5 h-3.5 rounded flex items-center justify-center shrink-0', checked ? 'bg-brand-500' : 'bg-dark-700')}>
                        {checked && <CheckCircle2 className="w-2.5 h-2.5 text-white" />}
                      </div>
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'create' && (
            <div className="p-3 rounded-xl bg-brand-500/5 border border-brand-500/20 text-xs text-brand-300">
              An invitation email will be sent with a link to set up their account.
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button type="submit" disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 disabled:opacity-60 transition-colors">
              {mode === 'create' ? <Send className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              {saving ? 'Saving...' : mode === 'create' ? 'Send Invitation' : 'Save Changes'}
            </button>
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ActionMenu({ user, onEdit, onSuspend, onResetPw }: {
  user: UserRow;
  onEdit: () => void;
  onSuspend: () => void;
  onResetPw: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (user.role === 'admin') return null;

  return (
    <div className="relative">
      <button onClick={() => setOpen(v => !v)}
        className="w-7 h-7 rounded-lg flex items-center justify-center text-dark-400 hover:bg-dark-700 hover:text-white transition-colors">
        <MoreVertical className="w-4 h-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 w-44 bg-[#0d1117] border border-[#1e2836] rounded-xl shadow-2xl z-50 p-1 space-y-0.5">
            <button onClick={() => { setOpen(false); onEdit(); }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-dark-200 hover:bg-dark-700 hover:text-white transition-colors">
              <Edit2 className="w-3.5 h-3.5" /> Edit User
            </button>
            <button onClick={() => { setOpen(false); onResetPw(); }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-dark-200 hover:bg-dark-700 hover:text-white transition-colors">
              <RefreshCw className="w-3.5 h-3.5" /> Reset Password
            </button>
            <button onClick={() => { setOpen(false); onSuspend(); }}
              className={cn('w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors',
                user.is_active ? 'text-amber-400 hover:bg-amber-500/10' : 'text-emerald-400 hover:bg-emerald-500/10')}>
              {user.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
              {user.is_active ? 'Suspend' : 'Reactivate'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default function TeamMembers() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 2800); };

  const load = useCallback(async () => {
    if (!tenantId) { setLoading(false); return; }
    const { data } = await supabase
      .from('user_profiles')
      .select('id, email, role, first_name, last_name, phone, is_active, created_at, last_login_at, permissions')
      .eq('tenant_id', tenantId)
      .order('role').order('created_at');
    setUsers((data as UserRow[]) ?? []);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    const matchQ = !q || `${u.first_name} ${u.last_name} ${u.email ?? ''}`.toLowerCase().includes(q);
    const matchR = filterRole === 'all' || u.role === filterRole;
    return matchQ && matchR;
  });

  async function logAudit(action: string, resourceName: string, details?: Record<string, unknown>) {
    if (!tenantId) return;
    await supabase.from('company_audit_log').insert({
      tenant_id: tenantId, actor_name: `${profile?.first_name} ${profile?.last_name}`,
      actor_email: profile?.email, action, resource_type: 'user', resource_name: resourceName,
      details: details ?? {},
    });
  }

  async function handleSave(form: MemberForm) {
    if (!tenantId) return;
    const fullName = `${form.first_name} ${form.last_name}`;

    if (editTarget) {
      const { error } = await supabase.from('user_profiles').update({
        first_name: form.first_name, last_name: form.last_name,
        phone: form.phone, role: form.role,
        permissions: form.role === 'dispatcher' ? form.permissions : [],
      }).eq('id', editTarget.id);
      if (error) throw new Error(error.message);
      await logAudit('user_updated', fullName, { role: form.role, permissions: form.permissions });
      showToast('User updated.');
    } else {
      const { data: authData, error: authError } = await supabase.auth.admin.inviteUserByEmail(form.email, {
        redirectTo: authRedirectUrl('/login'),
      });
      if (authError) throw new Error(authError.message);
      const userId = authData.user?.id;
      if (!userId) throw new Error('Failed to create auth account');
      const { error: profileError } = await supabase.from('user_profiles').insert({
        id: userId, tenant_id: tenantId, role: form.role,
        first_name: form.first_name, last_name: form.last_name,
        email: form.email, phone: form.phone, is_active: true,
        permissions: form.role === 'dispatcher' ? form.permissions : [],
      });
      if (profileError) throw new Error(profileError.message);
      await logAudit('user_invited', fullName, { role: form.role });
      showToast('Invitation sent.');
    }
    await load();
    setEditTarget(null);
  }

  async function handleSuspend(u: UserRow) {
    await supabase.from('user_profiles').update({ is_active: !u.is_active }).eq('id', u.id);
    await logAudit(u.is_active ? 'user_suspended' : 'user_reactivated', `${u.first_name} ${u.last_name}`);
    showToast(u.is_active ? 'User suspended.' : 'User reactivated.');
    await load();
  }

  async function handleResetPw(u: UserRow) {
    const { error } = await supabase.auth.resetPasswordForEmail(u.email ?? '', {
      redirectTo: authRedirectUrl('/reset-password'),
    });
    showToast(error ? `Failed: ${error.message}` : `Password reset email sent to ${u.email}`);
  }

  const stats = {
    total: users.length,
    admins: users.filter(u => u.role === 'admin').length,
    dispatchers: users.filter(u => u.role === 'dispatcher').length,
    drivers: users.filter(u => u.role === 'driver').length,
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Users & Permissions</h1>
            <p className="text-dark-400 text-sm mt-0.5">Manage users in your company and their permissions</p>
          </div>
          <button onClick={() => { setEditTarget(null); setModalMode('create'); }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors">
            <Plus className="w-4 h-4" /> Add User
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Users', value: stats.total, icon: Users, cls: 'text-white' },
            { label: 'Admins', value: stats.admins, icon: Crown, cls: 'text-amber-400' },
            { label: 'Dispatchers', value: stats.dispatchers, icon: Shield, cls: 'text-brand-400' },
            { label: 'Drivers', value: stats.drivers, icon: Users, cls: 'text-sky-400' },
          ].map(s => (
            <div key={s.label} className="bg-[#0d1117] border border-[#1e2836] rounded-xl p-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-dark-800 flex items-center justify-center shrink-0">
                <s.icon className={cn('w-4.5 h-4.5', s.cls)} />
              </div>
              <div>
                <p className={cn('text-xl font-bold', s.cls)}>{s.value}</p>
                <p className="text-xs text-dark-400">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users..."
              className="w-full bg-[#0d1117] border border-[#1e2836] rounded-lg py-2 pl-9 pr-3 text-sm text-white placeholder-dark-500 outline-none focus:border-brand-500/50 transition-all" />
          </div>
          <div className="flex items-center gap-2">
            {['all', 'admin', 'dispatcher', 'driver', 'vendor'].map(r => (
              <button key={r} onClick={() => setFilterRole(r)}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors',
                  filterRole === r ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20' : 'bg-dark-800 text-dark-400 border border-dark-700/50 hover:text-white')}>
                {r === 'all' ? 'All' : ROLE_LABELS[r] ?? r}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#0d1117] border border-[#1e2836] rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-12 h-12 rounded-2xl bg-dark-800 flex items-center justify-center mb-4">
                <Users className="w-6 h-6 text-dark-500" />
              </div>
              <p className="text-white font-medium mb-1">No users found</p>
              <p className="text-dark-400 text-sm">{search ? 'Try a different search.' : 'Add your first user to get started.'}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#1e2836]">
                    {['User', 'Role', 'Status', 'Last Login', 'Permissions', 'Date Added', ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-widest text-dark-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2836]">
                  {filtered.map(u => (
                    <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0', avatarColor(u.id))}>
                            {initials(u)}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-white">{u.first_name} {u.last_name}</p>
                            <div className="flex items-center gap-3 mt-0.5">
                              <span className="flex items-center gap-1 text-xs text-dark-400"><Mail className="w-3 h-3" />{u.email}</span>
                              {u.phone && <span className="flex items-center gap-1 text-xs text-dark-400"><Phone className="w-3 h-3" />{u.phone}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-dark-500" />
                          <span className="text-sm text-dark-200">{ROLE_LABELS[u.role] ?? u.role}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border',
                          u.role === 'admin' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                          u.is_active ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20')}>
                          {u.role === 'admin' ? 'Owner' : u.is_active ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-xs text-dark-400">
                          <Clock className="w-3 h-3" />{fmtRelative(u.last_login_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {u.role === 'dispatcher' && u.permissions && u.permissions.length > 0 ? (
                          <div className="flex flex-wrap gap-1 max-w-[160px]">
                            {u.permissions.slice(0, 3).map(p => (
                              <span key={p} className="text-[9px] px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-400 border border-brand-500/20 capitalize">{p.replace(/_/g, ' ')}</span>
                            ))}
                            {u.permissions.length > 3 && <span className="text-[9px] text-dark-400">+{u.permissions.length - 3}</span>}
                          </div>
                        ) : <span className="text-dark-500 text-xs">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-xs text-dark-400">
                          <Calendar className="w-3 h-3" />{fmt(u.created_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <ActionMenu user={u} onEdit={() => { setEditTarget(u); setModalMode('edit'); }} onSuspend={() => handleSuspend(u)} onResetPw={() => handleResetPw(u)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex items-start gap-3 p-4 bg-amber-500/5 border border-amber-500/15 rounded-xl">
          <Crown className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-amber-300">Admin Protection</p>
            <p className="text-xs text-dark-400 mt-0.5">The Company Admin always has full access and cannot be suspended. Admins manage all users and permissions within the company.</p>
          </div>
        </div>
      </div>

      {modalMode && (
        <MemberModal mode={modalMode} member={modalMode === 'edit' ? editTarget ?? undefined : undefined}
          onClose={() => { setModalMode(null); setEditTarget(null); }} onSave={handleSave} />
      )}

      <div className={cn(
        'fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-dark-800 border border-dark-700/50 shadow-2xl text-sm font-medium text-white transition-all duration-300',
        toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
      )}>
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />{toast}
      </div>
    </>
  );
}
