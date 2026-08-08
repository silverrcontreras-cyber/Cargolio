import { supabase } from './supabase';

export interface AuditLogParams {
  action: string;
  targetType?: string;
  targetId?: string;
  targetName?: string;
  tenantId?: string;
  tenantName?: string;
  notes?: string | null;
  details?: Record<string, unknown>;
}

export async function logSuperAdminAction(params: AuditLogParams): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('first_name, last_name')
    .eq('id', user.id)
    .maybeSingle();

  const actorName = profile ? `${profile.first_name} ${profile.last_name}`.trim() : user.email ?? 'Unknown';

  await supabase.from('super_admin_actions').insert({
    actor_email: user.email,
    actor_name: actorName,
    action: params.action,
    target_type: params.targetType ?? null,
    target_id: params.targetId ?? null,
    target_name: params.targetName ?? null,
    tenant_id: params.tenantId ?? null,
    tenant_name: params.tenantName ?? null,
    ip_address: null,
    notes: params.notes ?? null,
    details: params.details ?? null,
  });
}
