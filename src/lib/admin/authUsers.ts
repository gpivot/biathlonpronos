import type { SupabaseClient, User } from "@supabase/supabase-js";

/** Tous les comptes Supabase Auth (clé service_role), lus page par page (1000 au plus par page). */
export async function listAuthUsers(admin: SupabaseClient): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const rows = data?.users ?? [];
    users.push(...rows);
    if (rows.length < 1000) return users;
  }
}
