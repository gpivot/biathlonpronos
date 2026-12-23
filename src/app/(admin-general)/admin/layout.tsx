import type { Metadata, Viewport } from "next";
import { AdminShell } from "@/components/AdminShell";
import "../../globals.css";

export const metadata: Metadata = { title: "Admin général" };

// Comme le reste du site : sans viewport-fit=cover, env(safe-area-inset-*) vaut 0 dans l'appli
// iPhone et le haut de l'admin passe sous la barre d'état (flèche retour impossible à toucher).
export const viewport: Viewport = { viewportFit: "cover" };

/** Étage général du back-office, commun à tous les sports : joueurs et rôles, messages, notifications. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell section="general">{children}</AdminShell>;
}
