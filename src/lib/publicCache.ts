import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "./admin/fetchAll";
import { computeLeaderboard, type LeaderboardRow } from "./leaderboard";
import { computeSharedBadges, type SharedBadges } from "./playerBadges";

/**
 * Cache des données publiques du classement (économie de calcul Vercel, 28/11/2026).
 *
 * Le classement général et les pictos (victoires, dossards rouges, pronos parfaits, Pépites
 * révélées) sont les mêmes pour tout le monde, mais étaient recalculés à chaque page vue en relisant
 * toutes les lignes de points de la saison. Ils sont désormais calculés une fois pour tous les joueurs
 * et gardés tels quels jusqu'au prochain événement qui les change (revalidateTag(PUBLIC_DATA_TAG)) :
 * toute action enregistrée dans le back-office (résultats, questions bonus, globes, jokers, horloge,
 * calendrier…), pseudo modifié, invité devenu joueur, compte supprimé, et chaque nouveau déploiement.
 *
 * Lecture avec la clé anon, sans session : seules les tables lisibles par tous (policies « read all »)
 * sont utilisées, jamais de donnée personnelle. Les ×2 joués, visibles par leur seul auteur avant le
 * départ, restent lus à chaque page avec la session du joueur (voir getPlayerBadges).
 */
export const PUBLIC_DATA_TAG = "public-standings";
/** Pas d'expiration dans le temps : recalcul seulement sur revalidateTag (décision de Guillaume, 28/11/2026). */
const REVALIDATE = false as const;
/** Nouveau calcul à chaque déploiement, au cas où le code du classement aurait changé. */
const DEPLOY_KEY = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local";

function anonClient() {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const getCachedLeaderboard: (seasonId: string) => Promise<LeaderboardRow[]> = unstable_cache(
  async (seasonId: string) => computeLeaderboard(anonClient(), seasonId),
  ["leaderboard-v1", DEPLOY_KEY],
  { revalidate: REVALIDATE, tags: [PUBLIC_DATA_TAG] }
);

export const getCachedSharedBadges: (seasonId: string) => Promise<SharedBadges> = unstable_cache(
  async (seasonId: string) => computeSharedBadges(anonClient(), seasonId),
  ["shared-badges-v1", DEPLOY_KEY],
  { revalidate: REVALIDATE, tags: [PUBLIC_DATA_TAG] }
);

/** Joueurs ayant déjà marqué des points sur une course comptée (flamme de série, page Classement). */
export const getCachedScoredUserIds: (seasonId: string) => Promise<string[]> = unstable_cache(
  async (seasonId: string) => {
    const rows = await fetchAll<any>((from, to) =>
      anonClient()
        .from("score_ledger")
        .select("id, user_id")
        .eq("season_id", seasonId)
        .eq("counts_in_standings", true)
        .not("race_id", "is", null)
        .gt("points", 0)
        .order("id")
        .range(from, to)
    );
    return Array.from(new Set(rows.map((r) => r.user_id as string)));
  },
  ["scored-user-ids-v1", DEPLOY_KEY],
  { revalidate: REVALIDATE, tags: [PUBLIC_DATA_TAG] }
);
