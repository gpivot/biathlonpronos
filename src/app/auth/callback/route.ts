import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { AUTH_NEXT_COOKIE, safeNextPath } from "@/lib/auth/nextPath";

// Point d'entrée du flux OAuth (Google / Apple / Facebook) — échange le code retourné
// par Supabase contre une session, puis redirige vers l'accueil. En cas d'échec (refus du
// fournisseur, compte sans e-mail, code expiré…), renvoie vers la page de connexion avec le
// détail de l'erreur, affiché sous les boutons.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const providerError = searchParams.get("error_description") ?? searchParams.get("error");

  let detail = providerError;
  if (!detail && code) {
    const supabase = createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) detail = error.message;
  } else if (!detail) {
    detail = "missing code";
  }

  if (detail) {
    return NextResponse.redirect(`${origin}/sign-in?oauth_error=${encodeURIComponent(detail)}`);
  }
  // Page d'où l'on venait avant la connexion (cookie posé par la page de connexion).
  const next = safeNextPath(cookies().get(AUTH_NEXT_COOKIE)?.value);
  const response = NextResponse.redirect(`${origin}${next ?? "/"}`);
  if (next) response.cookies.set(AUTH_NEXT_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
