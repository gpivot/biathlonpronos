/**
 * Fiche de marque : tout ce qui nomme l'appli (nom, domaine, expéditeur des e-mails, réseaux,
 * fiches des stores). C'est le seul endroit à modifier pour renommer l'appli (projet multi-sport,
 * voir docs/architecture-technique.md, « Préparation multi-sport »).
 *
 * Dans les textes traduits (messages/*.json), le nom s'écrit « %BRAND% » et l'adresse de contact
 * « %CONTACT_EMAIL% » : ils sont remplacés au chargement des messages (src/i18n/request.ts et src/lib/notifications/texts.ts).
 */
export const BRAND = {
  /** Nom affiché partout (en-têtes, e-mails, notifications, textes traduits). */
  name: "BiathlonPronos",
  /** Adresse publique du site, sans « / » final. Remplaçable par NEXT_PUBLIC_SITE_URL. */
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "https://www.biathlonpronos.fr").replace(/\/$/, ""),
  /** Expéditeur des e-mails, sur le domaine vérifié dans Resend. Remplaçable par EMAIL_FROM. */
  emailFrom: "BiathlonPronos <notifications@biathlonpronos.fr>",
  /** Adresse de contact affichée aux joueurs (CGU, confidentialité, suppression de compte). */
  contactEmail: "contact@biathlonpronos.fr",
  /** Identifiant des applis iOS et Android (mobile/capacitor.config.ts). */
  appId: "fr.biathlonpronos.app",
  appStoreUrl: "https://apps.apple.com/app/biathlonpronos/id6830079046",
  playStoreUrl: "https://play.google.com/store/apps/details?id=fr.biathlonpronos.app",
  instagramUrl: "https://www.instagram.com/biathlonpronos/",
  facebookUrl: "https://www.facebook.com/biathlonpronos/",
} as const;

/** Repères remplacés dans les textes traduits. */
export const BRAND_TOKENS: Record<string, string> = {
  "%BRAND%": BRAND.name,
  "%CONTACT_EMAIL%": BRAND.contactEmail,
};

function fill(text: string): string {
  let out = text;
  for (const [token, value] of Object.entries(BRAND_TOKENS)) out = out.split(token).join(value);
  return out;
}

/** Remplace les repères de la marque dans tout un arbre de messages traduits. */
export function withBrand<T>(messages: T): T {
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") return fill(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)]));
    }
    return value;
  };
  return walk(messages) as T;
}
