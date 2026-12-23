import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { routing } from "./i18n/routing";
import {
  HUB,
  HUB_PATH,
  isHubHost,
  isHubPath,
  MULTISPORT_HEADER,
  MULTISPORT_PREVIEW_COOKIE,
  multiSportAccess,
  SPORT,
  SPORT_COOKIE,
  SPORT_HEADER,
  sportForRequest,
  sportFromPath,
  sportRewritePath,
} from "./config/sport";

const intlMiddleware = createMiddleware(routing);

/**
 * Renouvellement de la session Supabase, une seule fois par requête, avant le rendu (méthode
 * recommandée par @supabase/ssr). Sans lui, les Server Components ne peuvent pas enregistrer la
 * session renouvelée (cookies en lecture seule) : chaque page vue après l'expiration du jeton (1 h)
 * le renouvelait à nouveau, parfois plusieurs fois en parallèle. Lors de l'afflux après la
 * notification de résultats du 28/11/2026, ces renouvellements en rafale ont saturé la base.
 *
 * `getSession()` ne contacte le serveur d'auth que si le jeton a expiré (sinon simple lecture du
 * cookie) : la vérification du joueur reste faite par les pages avec `getUser()`. Visiteur sans
 * cookie de session : rien n'est fait.
 */
async function refreshSession(request: NextRequest) {
  const pending: { name: string; value: string; options: CookieOptions }[] = [];
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"))) return pending;
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      get(name: string) {
        return request.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        // Requête : le rendu qui suit lit la session renouvelée. Réponse : le navigateur la garde.
        request.cookies.set(name, value);
        pending.push({ name, value, options });
      },
      remove(name: string, options: CookieOptions) {
        request.cookies.set(name, "");
        pending.push({ name, value: "", options: { ...options, maxAge: 0 } });
      },
    },
  });
  try {
    await supabase.auth.getSession();
  } catch {
    // Auth indisponible : la page fera sa propre vérification.
  }
  return pending;
}

export default async function middleware(request: NextRequest) {
  const cookies = await refreshSession(request);
  const { pathname, searchParams } = request.nextUrl;
  // Univers du sport (multi-sport, 16/12/2026) : `?sport=velo` (mémorisé en cookie), cookie, ou
  // domaine velopronos.fr. Le vélo vit sous /[locale]/velo et /admin/velo, avec les liens de
  // VéloPronos (/fr/courses…) : réécriture interne, l'adresse affichée ne change pas.
  // Multi-sport caché sur le vrai site du biathlon (sauf aperçu admin) : biathlon seulement, et les
  // adresses des autres sports ou de l'accueil multi-sport renvoient à l'accueil du biathlon.
  const access = multiSportAccess(request.headers.get("host"), request.cookies.get(MULTISPORT_PREVIEW_COOKIE)?.value);
  const open = access !== "0";
  request.headers.set(MULTISPORT_HEADER, access);
  if (!open && (sportFromPath(pathname) || isHubPath(pathname, routing.locales))) {
    const home = pathname.startsWith("/admin") ? "/admin" : `/${pathname.split("/")[1] || routing.defaultLocale}`;
    const redirect = NextResponse.redirect(new URL(home, request.url));
    for (const { name, value, options } of cookies) redirect.cookies.set({ name, value, ...options });
    return redirect;
  }
  const querySport = open ? searchParams.get("sport") : null;
  const sport = open ? sportForRequest(request.headers.get("host"), request.cookies.get(SPORT_COOKIE)?.value, querySport) : SPORT;
  const forced = sportFromPath(pathname) ?? sport;
  // Accueil LesBonsPronos (17/12/2026) : /fr/sports, et la racine /fr sur lesbonspronos.fr (et les
  // sites de test) tant qu'aucun sport n'a été choisi.
  const rootMatch = pathname.match(/^\/([a-z]{2})\/?$/);
  const hubRoot =
    open &&
    !!rootMatch &&
    (routing.locales as readonly string[]).includes(rootMatch[1]) &&
    !querySport &&
    !request.cookies.get(SPORT_COOKIE)?.value &&
    isHubHost(request.headers.get("host"));
  const hub = hubRoot || isHubPath(pathname, routing.locales);
  request.headers.set(SPORT_HEADER, hub ? HUB : forced);

  let response: NextResponse;
  if (pathname.startsWith("/admin")) {
    // Back-office (hors [locale], non traduit) : seulement le renouvellement de session.
    const target = sportRewritePath(pathname, forced, routing.locales);
    response = target
      ? NextResponse.rewrite(new URL(target + request.nextUrl.search, request.url), { request: { headers: request.headers } })
      : NextResponse.next({ request: { headers: request.headers } });
  } else {
    response = intlMiddleware(request);
    const target =
      !response.headers.get("location") &&
      (hubRoot ? `/${rootMatch![1]}${HUB_PATH}` : hub ? null : sportRewritePath(pathname, forced, routing.locales));
    if (target) {
      const rewritten = NextResponse.rewrite(new URL(target + request.nextUrl.search, request.url), {
        request: { headers: request.headers },
      });
      response.headers.forEach((value, key) => {
        if (key.startsWith("x-middleware-request-") || key === "x-middleware-override-headers") return;
        if (key === "set-cookie" || key === "link") rewritten.headers.append(key, value);
      });
      response.cookies.getAll().forEach((c) => rewritten.cookies.set(c));
      response = rewritten;
    }
  }
  if (querySport && querySport === sport) response.cookies.set(SPORT_COOKIE, sport, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  for (const { name, value, options } of cookies) response.cookies.set({ name, value, ...options });
  return response;
}

export const config = {
  // Toutes les routes sauf API, callback OAuth, assets Next.js et fichiers statiques. Le back-office
  // (/admin) passe par le middleware pour la session, mais pas par la traduction.
  matcher: ["/((?!api|auth|_next|_vercel|.*\\..*).*)"],
};
