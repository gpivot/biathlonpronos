import { NextResponse } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { joinedDuringCampaign, leagueInviteActive } from "@/lib/leagueInvite";

export const dynamic = "force-dynamic";

/**
 * Invitation à la ligue de la campagne (ligue avec une étape de départ de la saison active) pour un
 * joueur qui vient de créer son compte, lue par LeagueInvitePopup. Requête GET plutôt qu'action
 * serveur, comme /api/live-questions (ne retarde pas les changements de page).
 * `final: true` : le joueur ne sera jamais invité (compte ancien, déjà membre…), le navigateur
 * arrête de demander. `final: false` : pas encore (visiteur, invité), à redemander plus tard.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const none = (final: boolean) => NextResponse.json({ league: null, final }, { headers });
  if (!leagueInviteActive(new Date())) return none(true);

  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return none(false);

  const supabase = createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("signup_pending, account_completed_at")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile || (profile as any).signup_pending) return none(false);
  if (!joinedDuringCampaign(user.created_at ?? null, (profile as any).account_completed_at ?? null)) return none(true);

  const { data: season } = await supabase.from("seasons").select("id").eq("status", "active").maybeSingle();
  if (!season) return none(true);
  const { data: league } = await supabase
    .from("leagues")
    .select("id, name")
    .eq("season_id", season.id)
    .not("start_stage_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!league) return none(true);

  const { count } = await supabase
    .from("league_memberships")
    .select("user_id", { count: "exact", head: true })
    .eq("league_id", league.id)
    .eq("user_id", user.id);
  if (count) return none(true);

  return NextResponse.json({ league: { id: league.id, name: league.name }, final: false }, { headers });
}
