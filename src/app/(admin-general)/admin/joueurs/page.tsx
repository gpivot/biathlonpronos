import { createAdminClient, createClient } from "@/lib/supabase/server";
import { PlayerList, type PlayerRow } from "./PlayerList";
import { purgeGuests } from "./actions";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { ADMIN_SECTIONS } from "@/config/adminNav";
import { isSport, SPORTS, type Sport } from "@/config/sport";
import { listAuthUsers } from "@/lib/admin/authUsers";
import { fetchAll } from "@/lib/admin/fetchAll";
import { countRecentSignIns } from "@/lib/admin/retention";
import Link from "next/link";

/** Choix de tri de la liste des joueurs (paramètre `tri` de l'URL). */
const SORTS = [
  { key: "admins", label: "Admins d'abord" },
  { key: "recents", label: "Derniers arrivés" },
  { key: "alpha", label: "A → Z" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

export const dynamic = "force-dynamic";

export default async function AdminPlayersPage({ searchParams }: { searchParams: { q?: string; tri?: string; jeu?: string } }) {
  const admin = createAdminClient();
  const {
    data: { user: me },
  } = await createClient().auth.getUser();

  // L'email n'est pas dans `profiles` : il vient des comptes Supabase Auth (clé service_role).
  const [{ data: profiles }, authUsers, sportRows] = await Promise.all([
    admin.from("profiles").select("id, pseudo, is_admin, created_at, signup_pending"),
    listAuthUsers(admin),
    fetchAll<{ user_id: string; sport: string }>((from, to) =>
      admin.from("player_sports").select("user_id, sport").order("user_id").order("sport").range(from, to)
    ),
  ]);
  const sportsById = new Map<string, Sport[]>();
  for (const { user_id, sport } of sportRows) if (isSport(sport)) sportsById.set(user_id, [...(sportsById.get(user_id) ?? []), sport]);
  const emailById = new Map(authUsers.map((u) => [u.id, u.email ?? ""]));
  const nameById = new Map(
    authUsers.map((u) => [u.id, [u.user_metadata?.first_name, u.user_metadata?.last_name].filter(Boolean).join(" ")])
  );
  // Invités (parcours « Jouer » sans compte) : pas encore des joueurs, comptés à part.
  const guestIds = new Set(authUsers.filter((u) => u.is_anonymous).map((u) => u.id));
  const playerProfiles = (profiles ?? []).filter((p) => !guestIds.has(p.id));

  const q = (searchParams.q ?? "").trim().toLowerCase();
  const sort: SortKey = SORTS.some((o) => o.key === searchParams.tri) ? (searchParams.tri as SortKey) : "admins";
  // Paramètre `jeu` et pas `sport` : `?sport=` change d'univers (middleware).
  const sportFilter = isSport(searchParams.jeu) ? searchParams.jeu : null;
  const listHref = (change: { tri?: SortKey; jeu?: Sport | null }) => {
    const params = new URLSearchParams();
    if (searchParams.q) params.set("q", searchParams.q);
    const tri = change.tri ?? sort;
    if (tri !== "admins") params.set("tri", tri);
    const jeu = change.jeu === undefined ? sportFilter : change.jeu;
    if (jeu) params.set("jeu", jeu);
    const qs = params.toString();
    return `/admin/joueurs${qs ? `?${qs}` : ""}`;
  };
  const players: PlayerRow[] = playerProfiles
    .map((p) => ({
      id: p.id,
      pseudo: p.pseudo,
      email: emailById.get(p.id) ?? "",
      fullName: nameById.get(p.id) ?? "",
      isAdmin: p.is_admin,
      sports: SPORTS.filter((sport) => sportsById.get(p.id)?.includes(sport)),
      createdAt: p.created_at,
    }))
    .filter((p) => !sportFilter || p.sports.includes(sportFilter))
    .filter(
      (p) => !q || p.pseudo.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || p.fullName.toLowerCase().includes(q)
    )
    .sort((a, b) => {
      const alpha = a.pseudo.localeCompare(b.pseudo, "fr");
      // Derniers arrivés : date d'inscription la plus récente en haut.
      if (sort === "recents") return b.createdAt.localeCompare(a.createdAt) || alpha;
      if (sort === "alpha") return alpha;
      // Par défaut : admins d'abord, puis ordre alphabétique des pseudos.
      return Number(b.isAdmin) - Number(a.isAdmin) || alpha;
    });

  const adminCount = playerProfiles.filter((p) => p.is_admin).length;
  // Invités « e-mail seulement » : compte créé mais inscription pas terminée (absents des classements).
  const pendingCount = playerProfiles.filter((p) => p.signup_pending).length;
  const registeredCount = playerProfiles.length - pendingCount;

  const now = new Date();
  const signIns = {
    day: countRecentSignIns(authUsers, now, 1),
    week: countRecentSignIns(authUsers, now, 7),
    month: countRecentSignIns(authUsers, now, 30),
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Joueurs & rôles</h1>
        <p className="text-sm text-text-dim">
          {registeredCount} comptes inscrits, tous sports confondus, dont {adminCount} admin
          {adminCount > 1 ? "s" : ""}
          {pendingCount > 0 &&
            `, + ${pendingCount} invité${pendingCount > 1 ? "s" : ""} « e-mail seulement » en attente d'inscription (dans la liste ci-dessous, hors classement)`}
          . Un admin a accès à tous les étages de l&apos;admin.
        </p>
      </div>

      <section className="flex flex-col gap-1 rounded-lg border border-border p-4">
        <h2 className="text-sm font-bold">Connexions</h2>
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "sur 24 h", value: signIns.day },
            { label: "sur 7 jours", value: signIns.week },
            { label: "sur 30 jours", value: signIns.month },
          ].map((tile) => (
            <div key={tile.label} className="rounded-md bg-card px-3 py-2">
              <div className="text-xl font-bold">{tile.value}</div>
              <div className="text-xs text-text-dim">{tile.label}</div>
            </div>
          ))}
        </div>
        <p className="text-xs text-text-dim">
          Joueurs qui se sont identifiés (e-mail et mot de passe, lien magique…) sur la période, sur {registeredCount}{" "}
          inscrits. Un joueur resté connecté sur son téléphone n&apos;est compté qu&apos;au moment où il s&apos;est
          identifié : ce n&apos;est pas un nombre de visites. Le nombre de pronostiqueurs par course est dans l&apos;onglet
          « Statistiques » du biathlon et du vélo.
        </p>
      </section>

      <AdminForm action={purgeGuests} successMessage="Invités de plus de 7 jours purgés ✓" className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3 text-xs text-text-dim">
        <span className="flex-1">
          + {guestIds.size} invité{guestIds.size > 1 ? "s" : ""} anonyme{guestIds.size > 1 ? "s" : ""} en cours (bouton « Jouer » sans compte), non
          compté{guestIds.size > 1 ? "s" : ""} ci-dessus. Ceux qui n&apos;ont
          pas créé leur compte au bout de 7 jours sont supprimés chaque nuit si pg_cron est activé, sinon avec ce bouton.
        </span>
        <SubmitButton pendingLabel="Purge…" savedLabel="Purgé ✓" className="rounded border border-border px-3 py-1 font-semibold text-frost">
          Purger les invités de plus de 7 jours
        </SubmitButton>
      </AdminForm>

      <form className="flex gap-2">
        {sort !== "admins" && <input type="hidden" name="tri" value={sort} />}
        {sportFilter && <input type="hidden" name="jeu" value={sportFilter} />}
        <input
          name="q"
          defaultValue={searchParams.q ?? ""}
          placeholder="Rechercher un pseudo ou un email"
          className="min-w-0 flex-1 rounded border border-border bg-bg px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded border border-border px-4 py-2 text-sm font-semibold">
          Rechercher
        </button>
      </form>

      <div className="flex flex-col gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-text-dim">Sport :</span>
          <FilterLink href={listHref({ jeu: null })} active={!sportFilter} label="Tous" />
          {SPORTS.map((sport) => (
            <FilterLink key={sport} href={listHref({ jeu: sport })} active={sport === sportFilter} label={ADMIN_SECTIONS[sport].label} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-text-dim">Trier :</span>
          {SORTS.map((o) => (
            <FilterLink key={o.key} href={listHref({ tri: o.key })} active={o.key === sort} label={o.label} />
          ))}
        </div>
      </div>

      <PlayerList players={players} meId={me?.id ?? null} />
    </div>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`rounded-full px-3 py-1 font-semibold ${active ? "bg-ice text-on-ice" : "border border-border text-text-dim hover:text-text"}`}
    >
      {label}
    </Link>
  );
}
