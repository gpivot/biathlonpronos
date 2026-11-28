"use server";

import { revalidateTag } from "next/cache";
import { getAuthUser } from "@/lib/supabase/server";
import { PUBLIC_DATA_TAG } from "@/lib/publicCache";

/**
 * Pseudo modifié depuis le navigateur (Profil, accueil) : le classement en cache
 * (src/lib/publicCache.ts) est recalculé pour afficher le nouveau pseudo. Joueur connecté seulement.
 */
export async function refreshStandingsAfterPseudoChange(): Promise<void> {
  const {
    data: { user },
  } = await getAuthUser();
  if (user) revalidateTag(PUBLIC_DATA_TAG);
}
