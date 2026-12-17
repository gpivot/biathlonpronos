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

export const SPORTS = [SPORT, VELO_SPORT] as const;
export type Sport = (typeof SPORTS)[number];

/**
 * Accueil LesBonsPronos (17/12/2026) : page commune /[locale]/sports, une carte par sport. Valeur
 * de l'en-tête x-sport sur cette page (pas un sport : aucun univers n'y est chargé).
 */
export const HUB = "hub" as const;
export const HUB_PATH = "/sports";

/** Domaines dont la page d'accueil est celle de LesBonsPronos (sans sport mémorisé). */
const HUB_HOSTS = [/(^|\.)lesbonspronos\./i, /\.vercel\.app$/i, /^localhost$/i];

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

/** Domaines qui ouvrent directement un univers (hors biathlon, le défaut). */
const SPORT_HOSTS: { sport: Sport; pattern: RegExp }[] = [{ sport: VELO_SPORT, pattern: /(^|\.)velopronos\./i }];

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
 * Chemin interne d'une page pour un univers : le vélo vit sous /[locale]/velo et /admin/velo,
 * mais ses liens restent ceux de VéloPronos (/fr/courses…) ; le middleware les réécrit.
 * Renvoie null quand il n'y a rien à réécrire.
 */
export function sportRewritePath(pathname: string, sport: Sport, locales: readonly string[]): string | null {
  if (sport !== VELO_SPORT) return null;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (pathname === "/admin/velo" || pathname.startsWith("/admin/velo/")) return null;
    return "/admin/velo" + pathname.slice("/admin".length);
  }
  const m = pathname.match(/^\/([a-z]{2})(\/.*)?$/);
  if (!m || !locales.includes(m[1])) return null;
  const rest = m[2] ?? "";
  if (rest === HUB_PATH || rest.startsWith(HUB_PATH + "/")) return null;
  if (rest === "/velo" || rest.startsWith("/velo/")) return null;
  return `/${m[1]}/velo${rest}`;
}
