/**
 * Retour après connexion (23/12/2026) : la page de connexion reçoit `?next=/fr/sports` et y
 * renvoie une fois connecté. Seuls les chemins internes sont acceptés (pas d'adresse d'un autre
 * site, ni de `//autre-site`), sinon on revient à l'accueil.
 */
export const AUTH_NEXT_COOKIE = "auth_next";

export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (/[\s\\]/.test(value) || value.length > 300) return null;
  return value;
}

/** Lien vers la page de connexion qui ramène à `path` ensuite. */
export function signInHref(path: string): string {
  return `/sign-in?next=${encodeURIComponent(path)}`;
}
