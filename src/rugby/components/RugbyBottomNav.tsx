"use client";

import { usePathname } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { HelpIcon, HomeIcon, PodiumIcon, ShieldIcon, UserIcon } from "@/components/icons";

const ITEMS = [
  { href: "/", key: "home", icon: HomeIcon },
  { href: "/classement", key: "standings", icon: PodiumIcon },
  { href: "/regles", key: "rules", icon: HelpIcon },
  { href: "/compte", key: "account", icon: UserIcon },
] as const;

/** Menu du bas de RugbyPronos (même style que la F1) : Accueil, Classement, Règles, Compte, Admin. */
export function RugbyBottomNav({ labels, isAdmin }: { labels: Record<"home" | "standings" | "rules" | "account" | "admin", string>; isAdmin: boolean }) {
  const pathname = usePathname();
  // Chemin vu par le navigateur : /fr, /fr/classement… (le middleware ajoute /rugby en interne).
  const rest = pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "").replace(/^\/rugby(?=\/|$)/, "") || "/";
  const isActive = (href: string) => (href === "/" ? rest === "/" || rest.startsWith("/competition") || rest.startsWith("/match") : rest.startsWith(href));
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
