"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Joueurs du site, messages et horloge sont communs à tous les sports : pages de l'admin commune.
const items = [
  { href: "/admin", label: "Compétitions & matchs", own: true },
  { href: "/admin/equipes", label: "Équipes & joueurs", own: true },
  { href: "/admin/joueurs", label: "Comptes & rôles", own: false },
  { href: "/admin/messages", label: "Messages", own: false },
  { href: "/admin/horloge", label: "Horloge simulée", own: false },
];

export function RugbyAdminNav() {
  const pathname = usePathname().replace(/^\/admin\/rugby(?=\/|$)/, "/admin");
  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/competition") || pathname.startsWith("/admin/match") : pathname.startsWith(href);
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
        Rugby<span className="text-ice">Pronos</span> admin
      </span>
      {items.map((item) => (
        <Link key={item.href} href={item.href} className={item.own && isActive(item.href) ? "font-semibold text-ice" : "text-text-dim hover:text-ice"}>
          {item.label}
        </Link>
      ))}
      <span className="ml-auto">
        <a href="/fr/sports" className="text-text-dim hover:text-ice">
          Changer de sport
        </a>
      </span>
    </nav>
  );
}
