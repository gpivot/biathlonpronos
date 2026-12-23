"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Joueurs, messages et notifications sont communs à tous les sports : pages de l'admin commune.
const items = [
  { href: "/admin", label: "Grands Prix & résultats", own: true },
  { href: "/admin/pilotes", label: "Pilotes & cotes", own: false },
  { href: "/admin/joueurs", label: "Joueurs & rôles", own: false },
  { href: "/admin/messages", label: "Messages", own: false },
  // Horloge simulée commune à tous les sports (décalage dans le profil de l'admin).
  { href: "/admin/horloge", label: "Horloge simulée", own: false },
];

export function F1AdminNav() {
  const pathname = usePathname();
  return (
    <nav className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border pb-3 text-sm">
      <a
        href="/fr"
        aria-label="Retour à l'accueil"
        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card text-text-dim hover:text-ice"
      >
        ←
      </a>
      <span className="font-extrabold">
        F1<span className="text-ice">Pronos</span> admin
      </span>
      {items.map((item) => {
        const active =
          item.href === "/admin/pilotes" ? pathname.startsWith("/admin/pilotes") || pathname.startsWith("/admin/f1/pilotes") : item.own && (pathname === "/admin" || pathname.startsWith("/admin/gp") || pathname.startsWith("/admin/f1/gp"));
        return (
          <Link key={item.href} href={item.href} className={active ? "font-semibold text-ice" : "text-text-dim hover:text-ice"}>
            {item.label}
          </Link>
        );
      })}
      <span className="ml-auto">
        <a href="/fr/sports" className="text-text-dim hover:text-ice">
          Changer de sport
        </a>
      </span>
    </nav>
  );
}
