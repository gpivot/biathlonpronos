import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { F1AdminNav } from "@/f1/components/AdminNav";
import { SimulatedClockBanner } from "@/components/SimulatedClockBanner";
import { AdminFeedbackProvider } from "@/app/(admin-biathlon)/admin/_components/AdminFeedback";
import "../../../globals.css";

export const metadata: Metadata = { title: "F1Pronos — Admin" };
export const viewport: Viewport = { viewportFit: "cover" };

/** Back-office F1Pronos : mêmes droits que les autres sports (profiles.is_admin), jamais traduit. */
export default async function F1AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/fr/sign-in");
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) redirect("/fr");

  return (
    <html lang="fr" data-sport="f1">
      <body className="bg-bg text-text">
        <SimulatedClockBanner />
        <AdminFeedbackProvider>
          <div className="mx-auto max-w-5xl px-4 pb-24 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
            <F1AdminNav />
            {children}
          </div>
        </AdminFeedbackProvider>
      </body>
    </html>
  );
}
