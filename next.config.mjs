import createNextIntlPlugin from "next-intl/plugin";

// Site de test multi-sport (16/12/2026) : Vercel refuse de redéfinir pour une seule branche une
// variable déjà définie pour toutes. Les variables TEST_SUPABASE_* (Preview, branche de test)
// remplacent donc celles de la vraie base ; la clé service_role est lue dans lib/supabase/server.ts.
if (process.env.TEST_SUPABASE_URL) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.TEST_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY;
}

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Par défaut, Next 14 garde 30 s dans le navigateur une page déjà visitée : en revenant sur
    // l'accueil après avoir modifié un pronostic, on revoyait l'ancienne version. À 0, chaque
    // navigation redemande la page au serveur (les données sont toujours à jour).
    staleTimes: { dynamic: 0 },
  },
};

export default withNextIntl(nextConfig);
