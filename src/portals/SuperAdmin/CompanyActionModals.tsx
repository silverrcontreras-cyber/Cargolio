import { useEffect, useState } from 'react';
import { X, TriangleAlert as AlertTriangle, Archive, Trash2, RotateCcw, CreditCard as Edit, Ban, Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { logSuperAdminAction } from '../../lib/superAdminAudit';
import { cn } from '../../lib/utils';

export interface CompanyActionTarget {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  lifecycle_status: string;
  is_test_company: boolean;
  is_own_tenant: boolean;
  owner_first_name?: string | null;
  owner_last_name?: string | null;
  phone?: string | null;
}

type ModalKind = 'suspend' | 'activate' | 'archive' | 'restore' | 'delete' | 'permanent-delete' | 'edit' | null;

interface ModalProps {
  company: CompanyActionTarget;
  onClose: () => void;
  onDone: () => void;
  platformSettings: Record<string, string>;
}

// ─── Shared helpers ──────────────────────────────────────────────────────

async function getActorInfo() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { id: '', name: 'Unknown', email: '' };
  const { data: profile } = await supabase
    .from('user_profiles')
    .select('first_name, last_name')
    .eq('id', user.id)
    .maybeSingle();
  return {
    id: user.id,
    name: profile ? `${profile.first_name} ${profile.last_name}`.trim() : user.email ?? 'Unknown',
    email: user.email ?? '',
  };
}

// ─── Suspend Modal ───────────────────────────────────────────────────────

function SuspendModal({ company, onClose, onDone }: ModalProps) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSuspend() {
    setSaving(true);
    const actor = await getActorInfo();
    await supabase.from('tenants').update({
      lifecycle_status: 'suspended',
      suspended_at: new Date().toISOString(),
      suspended_by: actor.id || null,
      suspension_reason: reason.trim() || null,
    }).eq('id', company.id);
    await logSuperAdminAction({
      action: 'company_suspended',
      targetType: 'tenant',
      targetId: company.id,
      targetName: company.name,
      tenantId: company.id,
      tenantName: company.name,
      notes: reason.trim() || null,
    });
    setSaving(false);
    onDone();
  }

  return (
    <ModalShell onClose={onClose} icon={Ban} iconColor="text-amber-400" iconBg="bg-amber-500/10"
      title="Suspend Company" subtitle={company.name}>
      <div className="space-y-4">
        <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/15 text-xs text-amber-300/80 leading-relaxed">
          Suspending will prevent all users from logging in, disable API access, and pause all dispatch operations. No data will be deleted.
        </div>
        <Field label="Reason (optional)">
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3}
            placeholder="e.g. Non-payment, policy violation..."
            className={inputCls} />
        </Field>
        <ActionButtons onClose={onClose} onConfirm={handleSuspend} saving={saving}
          confirmLabel="Suspend Company" confirmClass="bg-amber-600 hover:bg-amber-500" />
      </div>
    </ModalShell>
  );
}

// ─── Activate Modal ──────────────────────────────────────────────────────

function ActivateModal({ company, onClose, onDone }: ModalProps) {
  const [saving, setSaving] = useState(false);

  async function handleActivate() {
    setSaving(true);
    await supabase.from('tenants').update({
      lifecycle_status: 'active',
      suspended_at: null,
      suspended_by: null,
      suspension_reason: null,
    }).eq('id', company.id);
    setSaving(false);
    onDone();
  }

  return (
    <ModalShell onClose={onClose} icon={Check} iconColor="text-emerald-400" iconBg="bg-emerald-500/10"
      title="Activate Company" subtitle={company.name}>
      <div className="space-y-4">
        <p className="text-sm text-white/50">This will restore full access for all users, re-enable API access, and resume dispatch operations.</p>
        <ActionButtons onClose={onClose} onConfirm={handleActivate} saving={saving}
          confirmLabel="Activate Company" confirmClass="bg-emerald-600 hover:bg-emerald-500" />
      </div>
    </ModalShell>
  );
}

// ─── Archive Modal ───────────────────────────────────────────────────────

function ArchiveModal({ company, onClose, onDone }: ModalProps) {
  const [saving, setSaving] = useState(false);

  async function handleArchive() {
    setSaving(true);
    const actor = await getActorInfo();
    await supabase.from('tenants').update({
      lifecycle_status: 'archived',
      archived_at: new Date().toISOString(),
      archived_by: actor.id || null,
    }).eq('id', company.id);
    setSaving(false);
    onDone();
  }

  return (
    <ModalShell onClose={onClose} icon={Archive} iconColor="text-white/60" iconBg="bg-white/5"
      title="Archive Company" subtitle={company.name}>
      <div className="space-y-4">
        <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-white/50 leading-relaxed">
          Archiving will hide this company from the default list. All data — shipments, users, billing, reports, and audit logs — is preserved.
        </div>
        <ActionButtons onClose={onClose} onConfirm={handleArchive} saving={saving}
          confirmLabel="Archive Company" confirmClass="bg-white/10 hover:bg-white/15" />
      </div>
    </ModalShell>
  );
}

// ─── Restore Modal ───────────────────────────────────────────────────────

function RestoreModal({ company, onClose, onDone }: ModalProps) {
  const [saving, setSaving] = useState(false);
  const isDeleted = company.lifecycle_status === 'deleted';

  async function handleRestore() {
    setSaving(true);
    const updates: Record<string, unknown> = {
      lifecycle_status: 'active',
      archived_at: null,
      archived_by: null,
    };
    if (isDeleted) {
      updates.deleted_at = null;
      updates.deleted_by = null;
      updates.delete_reason = null;
    }
    await supabase.from('tenants').update(updates).eq('id', company.id);
    await logSuperAdminAction({
      action: 'company_restored',
      targetType: 'tenant',
      targetId: company.id,
      targetName: company.name,
      tenantId: company.id,
      tenantName: company.name,
      notes: isDeleted ? 'Restored from deleted state' : 'Restored from archived state',
    });
    setSaving(false);
    onDone();
  }

  return (
    <ModalShell onClose={onClose} icon={RotateCcw} iconColor="text-blue-400" iconBg="bg-blue-500/10"
      title="Restore Company" subtitle={company.name}>
      <div className="space-y-4">
        <p className="text-sm text-white/50">
          {isDeleted
            ? 'This will restore the company from the deleted state back to active. All data is preserved.'
            : 'This will restore the company from the archived state back to active.'}
        </p>
        <ActionButtons onClose={onClose} onConfirm={handleRestore} saving={saving}
          confirmLabel="Restore Company" confirmClass="bg-blue-600 hover:bg-blue-500" />
      </div>
    </ModalShell>
  );
}

// ─── Soft Delete Modal ───────────────────────────────────────────────────

function DeleteModal({ company, onClose, onDone }: ModalProps) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleDelete() {
    setSaving(true);
    const actor = await getActorInfo();
    await supabase.from('tenants').update({
      lifecycle_status: 'deleted',
      deleted_at: new Date().toISOString(),
      deleted_by: actor.id || null,
      delete_reason: reason.trim() || null,
    }).eq('id', company.id);
    await logSuperAdminAction({
      action: 'company_deleted',
      targetType: 'tenant',
      targetId: company.id,
      targetName: company.name,
      tenantId: company.id,
      tenantName: company.name,
    });
    setSaving(false);
    onDone();
  }

  return (
    <ModalShell onClose={onClose} icon={Trash2} iconColor="text-red-400" iconBg="bg-red-500/10"
      title="Delete Company" subtitle={company.name}>
      <div className="space-y-4">
        <div className="p-3 rounded-xl bg-red-500/5 border border-red-500/15 text-xs text-red-300/80 leading-relaxed">
          This will mark the company as deleted and hide it from the normal list. The company can still be restored. No data is erased.
        </div>
        <Field label="Reason (optional)">
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3}
            placeholder="e.g. Customer cancelled, duplicate account..."
            className={inputCls} />
        </Field>
        <ActionButtons onClose={onClose} onConfirm={handleDelete} saving={saving}
          confirmLabel="Delete Company" confirmClass="bg-red-600 hover:bg-red-500" />
      </div>
    </ModalShell>
  );
}

// ─── Permanent Delete Modal ──────────────────────────────────────────────

function PermanentDeleteModal({ company, onClose, onDone, platformSettings }: ModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const [saving, setSaving] = useState(false);
  const requireNameConfirm = platformSettings['tenant_mgmt_require_name_confirmation'] !== 'false';
  const canDelete = !requireNameConfirm || confirmText === company.name;

  async function handlePermanentDelete() {
    if (!canDelete) return;
    setSaving(true);
    const actor = await getActorInfo();
    const { data, error } = await supabase.rpc('permanently_delete_tenant', {
      tenant_uuid: company.id,
      actor_uuid: actor.id,
      actor_name: actor.name,
      ip_addr: null,
      reason: 'Permanent deletion by super admin',
    });
    if (error) {
      setSaving(false);
      alert(`Failed to delete: ${error.message}`);
      return;
    }
    const result = data as { success: boolean; error?: string };
    if (!result?.success) {
      setSaving(false);
      alert(`Failed to delete: ${result?.error ?? 'Unknown error'}`);
      return;
    }
    setSaving(false);
    onDone();
  }

  const deletedItems = [
    'Company', 'Dispatchers', 'Drivers', 'Vendors', 'Customers', 'Team Members',
    'Shipments', 'Labels', 'Photos', 'GPS History', 'Proof of Delivery',
    'Invoices', 'Billing Records', 'Reports', 'Audit Logs', 'Notifications', 'Messages',
  ];

  return (
    <ModalShell onClose={onClose} icon={AlertTriangle} iconColor="text-red-400" iconBg="bg-red-500/10"
      title="Permanently Delete Company" subtitle={company.name} wide>
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-red-500/5 border border-red-500/20 text-sm text-red-300 leading-relaxed">
          <p className="font-semibold mb-2">This action cannot be undone.</p>
          <p className="text-xs text-red-300/70">This will permanently remove all data associated with this company:</p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-3 rounded-xl bg-[#161616] border border-[#2a2a2a]">
          {deletedItems.map(item => (
            <div key={item} className="flex items-center gap-2 text-xs text-white/40">
              <span className="w-1 h-1 rounded-full bg-red-400/50 shrink-0" />
              {item}
            </div>
          ))}
        </div>

        {requireNameConfirm && (
          <div className="space-y-2">
            <p className="text-sm text-white/60">To continue, type the company name exactly:</p>
            <p className="text-xs text-white/30">Company: <span className="text-white/70 font-medium">{company.name}</span></p>
            <input value={confirmText} onChange={e => setConfirmText(e.target.value)}
              placeholder={company.name}
              className={cn(inputCls, 'font-medium')} />
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm text-white/60 bg-white/5 hover:bg-white/8 transition-colors">
            Cancel
          </button>
          <button onClick={handlePermanentDelete} disabled={!canDelete || saving}
            className={cn('flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition-colors flex items-center justify-center gap-2',
              canDelete ? 'bg-red-600 hover:bg-red-500' : 'bg-red-600/30 cursor-not-allowed')}>
            {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Trash2 className="w-4 h-4" />}
            Delete Forever
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// ─── Edit Modal ──────────────────────────────────────────────────────────

function EditModal({ company, onClose, onDone }: ModalProps) {
  const [name, setName] = useState(company.name);
  const [ownerFirstName, setOwnerFirstName] = useState(company.owner_first_name ?? '');
  const [ownerLastName, setOwnerLastName] = useState(company.owner_last_name ?? '');
  const [phone, setPhone] = useState(company.phone ?? '');
  const [slug, setSlug] = useState(company.slug);
  const [email, setEmail] = useState(company.email ?? '');
  const [isTest, setIsTest] = useState(company.is_test_company);
  const [apiEnabled, setApiEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from('tenants').select('api_enabled, owner_first_name, owner_last_name, phone').eq('id', company.id).maybeSingle()
      .then(({ data }) => {
        if (data) {
          setApiEnabled((data as { api_enabled: boolean }).api_enabled);
          setOwnerFirstName((data as { owner_first_name?: string | null }).owner_first_name ?? '');
          setOwnerLastName((data as { owner_last_name?: string | null }).owner_last_name ?? '');
          setPhone((data as { phone?: string | null }).phone ?? '');
        }
      });
  }, [company.id]);

  async function handleSave() {
    setSaving(true);
    await supabase.from('tenants').update({
      name: name.trim(),
      owner_first_name: ownerFirstName.trim() || null,
      owner_last_name: ownerLastName.trim() || null,
      phone: phone.trim() || null,
      slug: slug.trim(),
      email: email.trim() || null,
      is_test_company: isTest,
      api_enabled: apiEnabled,
    }).eq('id', company.id);
    await logSuperAdminAction({
      action: 'company_settings_changed',
      targetType: 'tenant',
      targetId: company.id,
      targetName: company.name,
      tenantId: company.id,
      tenantName: company.name,
      details: { name: name.trim(), owner_first_name: ownerFirstName.trim(), owner_last_name: ownerLastName.trim(), phone: phone.trim(), is_test_company: isTest, api_enabled: apiEnabled },
    });
    setSaving(false);
    onDone();
  }

  return (
    <ModalShell onClose={onClose} icon={Edit} iconColor="text-blue-400" iconBg="bg-blue-500/10"
      title="Edit Company" subtitle={company.name}>
      <div className="space-y-3">
        <Field label="Company Name">
          <input value={name} onChange={e => setName(e.target.value)} className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Owner First Name">
            <input value={ownerFirstName} onChange={e => setOwnerFirstName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Owner Last Name">
            <input value={ownerLastName} onChange={e => setOwnerLastName(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="Company Phone Number">
          <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="(310) 555-1234" className={inputCls} />
        </Field>
        <Field label="Slug">
          <input value={slug} onChange={e => setSlug(e.target.value)} className={cn(inputCls, 'font-mono')} />
        </Field>
        <Field label="Email">
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} className={inputCls} />
        </Field>
        <label className="flex items-center gap-3 cursor-pointer py-1">
          <input type="checkbox" checked={isTest} onChange={e => setIsTest(e.target.checked)}
            className="w-4 h-4 rounded border-[#2a2a2a] accent-blue-500" />
          <span className="text-sm text-white/70">Test Company</span>
        </label>
        <label className="flex items-center gap-3 cursor-pointer py-1">
          <input type="checkbox" checked={apiEnabled} onChange={e => setApiEnabled(e.target.checked)}
            className="w-4 h-4 rounded border-[#2a2a2a] accent-blue-500" />
          <span className="text-sm text-white/70">API Access Enabled</span>
        </label>
        <ActionButtons onClose={onClose} onConfirm={handleSave} saving={saving}
          confirmLabel="Save Changes" confirmClass="bg-blue-600 hover:bg-blue-500" />
      </div>
    </ModalShell>
  );
}

// ─── Shared UI components ────────────────────────────────────────────────

const inputCls = 'w-full bg-[#161616] border border-[#2a2a2a] rounded-xl py-2.5 px-3 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#253040] transition-all';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-white/40 font-medium">{label}</label>
      {children}
    </div>
  );
}

function ModalShell({ onClose, icon: Icon, iconColor, iconBg, title, subtitle, children, wide }: {
  onClose: () => void;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  iconBg: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={cn('relative bg-[#0d1117] border border-[#2a2a2a] rounded-2xl shadow-2xl p-6 space-y-4', wide ? 'w-full max-w-lg' : 'w-full max-w-sm')}>
        <div className="flex items-center gap-3">
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
            <Icon className={cn('w-5 h-5', iconColor)} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-white">{title}</h3>
            <p className="text-xs text-white/40 truncate">{subtitle}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/8 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ActionButtons({ onClose, onConfirm, saving, confirmLabel, confirmClass }: {
  onClose: () => void;
  onConfirm: () => void;
  saving: boolean;
  confirmLabel: string;
  confirmClass: string;
}) {
  return (
    <div className="flex gap-2 pt-1">
      <button onClick={onClose}
        className="px-4 py-2.5 rounded-xl text-sm text-white/60 bg-white/5 hover:bg-white/8 transition-colors">
        Cancel
      </button>
      <button onClick={onConfirm} disabled={saving}
        className={cn('flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition-colors flex items-center justify-center gap-2 disabled:opacity-50', confirmClass)}>
        {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : null}
        {confirmLabel}
      </button>
    </div>
  );
}

// ─── Main export: dispatcher ─────────────────────────────────────────────

export type { ModalKind };
export { SuspendModal, ActivateModal, ArchiveModal, RestoreModal, DeleteModal, PermanentDeleteModal, EditModal };
