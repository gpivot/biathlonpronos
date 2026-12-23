import { headers } from "next/headers";
import { MULTISPORT_HEADER } from "@/config/sport";
import { setMultiSportPreview } from "./actions";

/** Interrupteur de l'aperçu multi-sport (vrai site : autres sports cachés aux joueurs). */
export function MultiSportPreview({ on }: { on: boolean }) {
  // Sites de test : tout est déjà ouvert, l'interrupteur ne sert à rien.
  const closedForPlayers = headers().get(MULTISPORT_HEADER) !== "1";
  if (!closedForPlayers) return null;
  return (
    <form
      action={async () => {
        "use server";
        await setMultiSportPreview(!on);
      }}
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm"
    >
      <div className="font-semibold">Aperçu multi-sport</div>
      <p className="text-text-dim">
        Sur ce site, l&apos;accueil multi-sport et les autres sports (vélo, tennis, F1, rugby) sont cachés aux
        joueurs. {on
          ? "Tu les vois car tu es admin (accès activé automatiquement en ouvrant l'admin, sur ce navigateur)."
          : "Accès coupé sur ce navigateur : tu vois le site comme un joueur."}
      </p>
      <button className="self-start rounded-lg bg-ice px-3 py-1.5 font-semibold text-on-ice">
        {on ? "Voir le site comme un joueur" : "Revoir les autres sports"}
      </button>
      {on && (
        <a href="/fr/sports" className="text-xs text-ice underline">
          Ouvrir l&apos;accueil multi-sport
        </a>
      )}
    </form>
  );
}
