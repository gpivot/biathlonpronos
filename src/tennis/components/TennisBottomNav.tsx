"use client";

import { usePathname } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { HomeIcon, PodiumIcon, ShieldIcon, UserIcon } from "@/components/icons";

const ITEMS = [
  { href: "/", key: "home", icon: HomeIcon },
  { href: "/classement", key: "standings", icon: PodiumIcon },
  { href: "/compte", key: "account", icon: UserIcon },
] as const;

/** Menu du bas de TennisPronos (même style que le biathlon) : Accueil, Classement, Compte, Admin. */
export function TennisBottomNav({ labels, isAdmin }: { labels: Record<"home" | "standings" | "account" | "admin", string>; isAdmin: boolean }) {
  const pathname = usePathname();
  // Chemin vu par le navigateur : /fr, /fr/classement… (le middleware ajoute /tennis en interne).
  const rest = pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "").replace(/^\/tennis(?=\/|$)/, "") || "/";
  const isActive = (href: string) => (href === "/" ? rest === "/" || rest.startsWith("/tournois") : rest.startsWith(href));
  const cls = (active: boolean) => `flex flex-col items-center gap-1 font-display text-[10px] font-semibold ${active ? "text-ice" : "text-text-dim"}`;
  return (
    <nav className="sticky bottom-0 z-40 flex items-center justify-around border-t border-border bg-nav/95 px-1 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur">
      {ITEMS.map(({ href, key, icon: Icon }) => (
        <Link key={href} href={href} className={cls(isActive(href))}>
          <Icon className="h-5 w-5" />
          {labels[key]}
        </Link>
      ))}
      {isAdmin && (
        <a href="/admin" className={cls(false)}>
          <ShieldIcon className="h-5 w-5" />
          {labels.admin}
        </a>
      )}
    </nav>
  );
}
