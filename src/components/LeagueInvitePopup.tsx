"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { leagueInviteActive } from "@/lib/leagueInvite";

const DONE_KEY = "leagueInviteDone";

/**
 * Pop-up « Bienvenue… rejoins la ligue Grand Bo 2K26 » (08/12/2026), sur toutes les pages, pour les
 * joueurs qui créent leur compte pendant la campagne (voir src/lib/leagueInvite.ts). Le bouton
 * inscrit directement le joueur dans la ligue. Rejoint ou refusé : il ne revient plus.
 */
export function LeagueInvitePopup() {
  const t = useTranslations("LeagueInvite");
  const pathname = usePathname();
  const router = useRouter();
  const [league, setLeague] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (league || !leagueInviteActive(new Date())) return;
    try {
      if (localStorage.getItem(DONE_KEY)) return;
    } catch {}
    fetch("/api/league-invite", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ league: { id: string; name: string } | null; final: boolean }>) : null))
      .then((data) => {
        if (!data) return;
        if (data.league) setLeague(data.league);
        else if (data.final) markDone();
      })
      .catch(() => {});
  }, [pathname, league]);

  // Pas pendant l'inscription ni la connexion.
  if (!league || pathname.startsWith("/sign-in") || pathname.startsWith("/inscription")) return null;

  function markDone() {
    try {
      localStorage.setItem(DONE_KEY, "1");
    } catch {}
  }

  function dismiss() {
    markDone();
    setLeague(null);
  }

  async function join() {
    if (!league) return;
    setBusy(true);
    setError(false);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error: insertError } = user
      ? await supabase.from("league_memberships").insert({ league_id: league.id, user_id: user.id })
      : { error: { code: "auth" } };
    // 23505 : déjà membre, c'est bon aussi.
    if (insertError && (insertError as { code?: string }).code !== "23505") {
      setBusy(false);
      setError(true);
      return;
    }
    const id = league.id;
    dismiss();
    router.push(`/ligues/${id}`);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      onClick={dismiss}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
    >
      <div onClick={(e) => e.stopPropagation()} className="flex w-full max-w-md flex-col gap-2">
        <div className="flex flex-col gap-4 rounded-2xl border border-gold/40 bg-gradient-to-br from-gold-soft to-card p-5">
          <div className="text-center text-3xl">🏔️</div>
          <div className="text-center font-display text-lg font-bold text-gold">{t("title")}</div>
          <div className="text-center text-[14px] leading-relaxed text-frost">{t("text")}</div>
          {error && <div className="text-center text-[12px] text-red">{t("error")}</div>}
          <button
            type="button"
            onClick={join}
            disabled={busy}
            className="rounded-full bg-gold py-3 text-center font-display text-[14px] font-bold text-on-gold disabled:opacity-60"
          >
            {t("joinButton")}
          </button>
        </div>
        <button type="button" onClick={dismiss} className="py-2 text-center font-display text-[13px] font-bold text-white/80">
          {t("later")}
        </button>
      </div>
    </div>
  );
}
