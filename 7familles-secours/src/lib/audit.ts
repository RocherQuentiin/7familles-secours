import { supabase } from './supabase';

export type UserRole = 'trainer' | 'admin' | 'dev';

export async function getCurrentUserRole(): Promise<{
  userId: string;
  email: string | null;
  role: UserRole;
} | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', session.user.id)
    .maybeSingle();

  if (!profile?.role || !['trainer', 'admin', 'dev'].includes(profile.role)) {
    return null;
  }

  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    role: profile.role as UserRole,
  };
}

export async function logAudit(action: string, details: string): Promise<void> {
  try {
    const actor = await getCurrentUserRole();
    await supabase.from('audit_logs').insert({
      actor_id: actor?.userId ?? null,
      actor_email: actor?.email ?? 'inconnu',
      actor_role: actor?.role ?? 'inconnu',
      action,
      details,
    });
  } catch (err) {
    console.warn("Erreur lors de l'enregistrement dans audit_logs :", err);
  }
}