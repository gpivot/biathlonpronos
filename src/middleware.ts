import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { routing } from "./i18n/routing";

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
  // Back-office (hors [locale], non traduit) : seulement le renouvellement de session.
  const response = request.nextUrl.pathname.startsWith("/admin")
    ? NextResponse.next({ request: { headers: request.headers } })
    : intlMiddleware(request);
  for (const { name, value, options } of cookies) response.cookies.set({ name, value, ...options });
  return response;
}

export const config = {
  // Toutes les routes sauf API, callback OAuth, assets Next.js et fichiers statiques. Le back-office
  // (/admin) passe par le middleware pour la session, mais pas par la traduction.
  matcher: ["/((?!api|auth|_next|_vercel|.*\\..*).*)"],
};
