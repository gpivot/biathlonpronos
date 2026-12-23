/**
 * Sport de cette appli. Les comptes sont communs à tous les sports de la base ; la table
 * player_sports (migration 0059) dit à quels sports joue chaque compte. Le classement, les
 * rappels et les annonces ne s'adressent qu'aux joueurs de ce sport.
 *
 * Le code de `src/lib` est celui du biathlon (schéma public) ; celui du vélo vit dans `src/velo`
 * (schéma velo, migration 0060) et utilise VELO_SPORT.
 */
export const SPORT = "biathlon" as const;
export const VELO_SPORT = "velo" as const;
/** Tennis (jeu Roland-Garros, 17/12/2026) : code dans `src/tennis`, schéma tennis (migration 0061). */
export const TENNIS_SPORT = "tennis" as const;
/** F1 (jeu F1Pronos, 21/12/2026) : code dans `src/f1`, schéma f1 (migration 0063). */
export const F1_SPORT = "f1" as const;
/** Rugby (jeu RugbyPronos, 21/12/2026) : code dans `src/rugby` (moteur commun `src/teamsport`), schéma rugby (0064). */
export const RUGBY_SPORT = "rugby" as const;

export const SPORTS = [SPORT, VELO_SPORT, TENNIS_SPORT, F1_SPORT, RUGBY_SPORT] as const;
export type Sport = (typeof SPORTS)[number];

/** Nom du jeu de chaque sport (admin, e-mails envoyés à ses joueurs). */
export const SPORT_BRANDS: Record<Sport, string> = {
  [SPORT]: "BiathlonPronos",
  [VELO_SPORT]: "VéloPronos",
  [TENNIS_SPORT]: "TennisPronos",
  [F1_SPORT]: "F1Pronos",
  [RUGBY_SPORT]: "RugbyPronos",
};

/**
 * Accueil LesBonsPronos (17/12/2026) : page commune /[locale]/sports, une carte par sport. Valeur
 * de l'en-tête x-sport sur cette page (pas un sport : aucun univers n'y est chargé).
 */
export const HUB = "hub" as const;
export const HUB_PATH = "/sports";

/** Domaines dont la page d'accueil est celle de LesBonsPronos (sans sport mémorisé). */
const HUB_HOSTS = [/(^|\.)lesbons?pronos\./i, /\.vercel\.app$/i, /^localhost$/i];

export function isHubHost(host: string | null): boolean {
  const h = (host ?? "").split(":")[0];
  return HUB_HOSTS.some((p) => p.test(h));
}

/** Page d'accueil LesBonsPronos (/fr/sports…) ? */
export function isHubPath(pathname: string, locales: readonly string[]): boolean {
  const m = pathname.match(/^\/([a-z]{2})(\/.*)?$/);
  return !!m && locales.includes(m[1]) && (m[2] === HUB_PATH || m[2] === HUB_PATH + "/");
}

/** En-tête posé par le middleware pour dire aux pages quel univers afficher. */
export const SPORT_HEADER = "x-sport";
/** Cookie du sport choisi (posé par `?sport=velo`), prioritaire sur le nom de domaine. */
export const SPORT_COOKIE = "sport";

/**
 * Lancement progressif (23/12/2026, choix de Guillaume) : sur le vrai site du biathlon, les autres
 * sports et l'accueil multi-sport restent cachés aux joueurs. Seul un admin qui a activé
 * l'aperçu (cookie posé depuis /admin/horloge) les voit. Sites de test (vercel.app, localhost) :
 * tout est ouvert. Pour tout ouvrir en prod, vider cette liste.
 * Le cookie est posé automatiquement quand un admin ouvre /admin (et revérifié par les pages).
 */
// velopronos.fr et lesbonspronos.fr (achetés, 23/12/2026) restent fermés aussi s'ils sont branchés
// sur ce projet avant l'ouverture.
const MULTISPORT_CLOSED_HOSTS = [/(^|\.)biathlonpronos\.fr$/i, /(^|\.)velopronos\.fr$/i, /(^|\.)lesbons?pronos\.fr$/i];
export const MULTISPORT_PREVIEW_COOKIE = "multisport_preview";
/**
 * En-tête posé par le middleware : "1" multi-sport ouvert, "0" caché (biathlon seulement), "admin"
 * ouvert par le cookie d'aperçu : les pages vérifient alors que le joueur est bien admin.
 */
export const MULTISPORT_HEADER = "x-multisport";
export type MultiSportAccess = "1" | "0" | "admin";

export function isMultiSportClosedHost(host: string | null): boolean {
  const h = (host ?? "").split(":")[0];
  return MULTISPORT_CLOSED_HOSTS.some((p) => p.test(h));
}

export function multiSportAccess(host: string | null, previewCookie: string | null | undefined): MultiSportAccess {
  if (!isMultiSportClosedHost(host)) return "1";
  return previewCookie === "1" ? "admin" : "0";
}

export function multiSportOpen(host: string | null, previewCookie: string | null | undefined): boolean {
  return multiSportAccess(host, previewCookie) !== "0";
}

/** Domaines qui ouvrent directement un univers (hors biathlon, le défaut). */
const SPORT_HOSTS: { sport: Sport; pattern: RegExp }[] = [
  { sport: VELO_SPORT, pattern: /(^|\.)velopronos\./i },
  { sport: TENNIS_SPORT, pattern: /(^|\.)tennispronos\./i },
  { sport: F1_SPORT, pattern: /(^|\.)f1pronos\./i },
  { sport: RUGBY_SPORT, pattern: /(^|\.)rugbypronos\./i },
];

/** Sport dont les pages vivent sous /[locale]/<sport> et /admin/<sport> (tous sauf le biathlon). */
export function sportFromPath(pathname: string): Sport | null {
  for (const sport of SPORTS) {
    if (sport === SPORT) continue;
    if (new RegExp(`^/[a-z]{2}/${sport}(/|$)`).test(pathname) || new RegExp(`^/admin/${sport}(/|$)`).test(pathname)) return sport;
  }
  return null;
}

export function isSport(value: string | null | undefined): value is Sport {
  return !!value && (SPORTS as readonly string[]).includes(value);
}

/** Univers d'une requête : `?sport=` puis cookie puis nom de domaine, biathlon par défaut. */
export function sportForRequest(host: string | null, cookie: string | null | undefined, query?: string | null): Sport {
  if (isSport(query)) return query;
  if (isSport(cookie)) return cookie;
  const h = (host ?? "").split(":")[0];
  return SPORT_HOSTS.find((s) => s.pattern.test(h))?.sport ?? SPORT;
}

/**
 * Chemin interne d'une page pour un univers : le vélo vit sous /[locale]/velo et /admin/velo (le
 * tennis sous /[locale]/tennis…),
 * mais ses liens restent ceux de VéloPronos (/fr/courses…) ; le middleware les réécrit.
 * Renvoie null quand il n'y a rien à réécrire.
 */
/**
 * Pages propres à un univers encore partiel : premier segment d'adresse servi par le sport (les
 * autres, comme /sign-in ou /compte, restent les pages communes). Absent = toutes les pages.
 */
const SPORT_OWN_ROOTS: Partial<Record<Sport, { pages: string[]; admin: string[] }>> = {
  // Admin tennis : tournois, résultats et horloge ; joueurs, messages, notifications restent communs.
  [TENNIS_SPORT]: { pages: ["", "tournois", "classement", "regles"], admin: ["", "tournois", "horloge"] },
  // F1 : Grands Prix, classement, règles ; admin des Grands Prix et des pilotes.
  [F1_SPORT]: { pages: ["", "gp", "classement", "regles"], admin: ["", "gp", "pilotes", "horloge"] },
  // Rugby : compétitions, matchs, classement, règles ; admin des compétitions, matchs et équipes.
  [RUGBY_SPORT]: { pages: ["", "competition", "match", "classement", "regles"], admin: ["", "competition", "match", "equipes", "horloge"] },
};

/** Étage général de l'admin : pages communes à tous les sports, jamais réécrites vers un univers. */
const ADMIN_COMMON_ROOTS = ["joueurs", "messages", "notifications"];

export function sportRewritePath(pathname: string, sport: Sport, locales: readonly string[]): string | null {
  if (sport === SPORT) return null;
  const prefix = `/${sport}`;
  const own = SPORT_OWN_ROOTS[sport];
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const rest = pathname.slice("/admin".length);
    if (rest === prefix || rest.startsWith(prefix + "/")) return null;
    if (ADMIN_COMMON_ROOTS.includes(rest.split("/")[1] ?? "")) return null;
    if (own && !own.admin.includes(rest.split("/")[1] ?? "")) return null;
    return "/admin" + prefix + rest;
  }
  const m = pathname.match(/^\/([a-z]{2})(\/.*)?$/);
  if (!m || !locales.includes(m[1])) return null;
  const rest = m[2] ?? "";
  if (rest === HUB_PATH || rest.startsWith(HUB_PATH + "/")) return null;
  if (rest === prefix || rest.startsWith(prefix + "/")) return null;
  if (own && !own.pages.includes(rest.split("/")[1] ?? "")) return null;
  return `/${m[1]}${prefix}${rest}`;
}
