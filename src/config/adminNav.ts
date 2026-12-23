import { F1_SPORT, RUGBY_SPORT, SPORT, TENNIS_SPORT, VELO_SPORT, type Sport } from "./sport";

/**
 * Organisation du back-office en deux étages (23/12/2026) :
 * - « Général » : ce qui concerne tous les sports (joueurs et rôles, messages, notifications) ;
 * - un étage par sport : tout le reste.
 * Une page se range ici, dans un seul étage. Les adresses restent /admin/… ; le middleware ouvre
 * celles du sport choisi (`?sport=`), sauf les pages générales (ADMIN_COMMON_ROOTS dans sport.ts).
 */
export type AdminSection = "general" | Sport;

export interface AdminTab {
  href: string;
  label: string;
  /** Autres adresses qui allument cet onglet (fiche d'une course, d'un tournoi…). */
  matches?: string[];
}

const CLOCK: AdminTab = { href: "/admin/horloge", label: "Horloge simulée" };
const STATS: AdminTab = { href: "/admin/statistiques", label: "Statistiques" };
const CARDS: AdminTab = { href: "/admin/cartes", label: "Cartes bonus" };

export const ADMIN_SECTIONS: Record<AdminSection, { label: string; tabs: AdminTab[] }> = {
  general: {
    label: "Général",
    tabs: [
      { href: "/admin/joueurs", label: "Joueurs & rôles" },
      { href: "/admin/messages", label: "Messages" },
      { href: "/admin/notifications", label: "Notifications" },
    ],
  },
  [SPORT]: {
    label: "Biathlon",
    tabs: [
      { href: "/admin", label: "Calendrier & résultats", matches: ["/admin/races", "/admin/stages"] },
      { href: "/admin/athletes", label: "Athlètes & cotes" },
      CARDS,
      STATS,
      CLOCK,
    ],
  },
  [VELO_SPORT]: {
    label: "Vélo",
    tabs: [
      {
        href: "/admin",
        label: "Calendrier & résultats",
        matches: ["/admin/races", "/admin/stages", "/admin/seasons", "/admin/champions"],
      },
      { href: "/admin/athletes", label: "Coureurs & cotes" },
      CARDS,
      STATS,
      CLOCK,
    ],
  },
  [TENNIS_SPORT]: {
    label: "Tennis",
    tabs: [{ href: "/admin", label: "Tournois & résultats", matches: ["/admin/tournois"] }, CLOCK],
  },
  [F1_SPORT]: {
    label: "F1",
    tabs: [
      { href: "/admin", label: "Grands Prix & résultats", matches: ["/admin/gp"] },
      { href: "/admin/pilotes", label: "Pilotes & cotes" },
      CLOCK,
    ],
  },
  [RUGBY_SPORT]: {
    label: "Rugby",
    tabs: [
      { href: "/admin", label: "Compétitions & matchs", matches: ["/admin/competition", "/admin/match"] },
      { href: "/admin/equipes", label: "Équipes & joueurs" },
      CLOCK,
    ],
  },
};

/** Première page d'un étage. Un sport s'ouvre avec `?sport=`, que le middleware mémorise. */
export function adminSectionHref(section: AdminSection): string {
  return section === "general" ? ADMIN_SECTIONS.general.tabs[0].href : `/admin?sport=${section}`;
}

/** Onglet allumé pour une adresse (celle du navigateur ou l'adresse interne réécrite /admin/<sport>/…). */
export function activeAdminTab(section: AdminSection, pathname: string): AdminTab | undefined {
  const path = section === "general" ? pathname : pathname.replace(new RegExp(`^/admin/${section}(?=/|$)`), "/admin");
  const under = (root: string) => path === root || path.startsWith(`${root}/`);
  return ADMIN_SECTIONS[section].tabs.find((tab) =>
    tab.href === "/admin" ? path === "/admin" || (tab.matches ?? []).some(under) : [tab.href, ...(tab.matches ?? [])].some(under)
  );
}
