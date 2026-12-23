import type { Metadata, Viewport } from "next";
import { AdminShell } from "@/components/AdminShell";
import { BRAND } from "@/config/brand";
import "../../globals.css";

export const metadata: Metadata = { title: `${BRAND.name} — Admin` };

// Comme le reste du site : sans viewport-fit=cover, env(safe-area-inset-*) vaut 0 dans l'appli
// iPhone et le haut de l'admin passe sous la barre d'état (flèche retour impossible à toucher).
export const viewport: Viewport = { viewportFit: "cover" };

/** Back-office du biathlon. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell section="biathlon">{children}</AdminShell>;
}
