"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { ADMIN_SECTIONS, activeAdminTab, adminSectionHref, type AdminSection } from "@/config/adminNav";
import { ArrowLeftIcon } from "./icons";

const rowClass =
  "flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden";

/**
 * Menu du back-office, commun à tous les sports, sur deux lignes : l'étage (Général, puis un par
 * sport) et les pages de cet étage. Sur téléphone, chaque ligne défile de côté (l'élément actif est
 * ramené à l'écran), flèche retour fixe à gauche.
 */
export function AdminNav({ section, sections, homeHref = "/fr" }: { section: AdminSection; sections: AdminSection[]; homeHref?: string }) {
  const pathname = usePathname();
  const activeTab = activeAdminTab(section, pathname);
  const sectionRef = useRef<HTMLAnchorElement>(null);
  const tabRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    sectionRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
    tabRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <header className="-mx-4 mb-6 flex flex-col gap-3 border-b border-border bg-bg/95 px-4 py-3 text-sm sm:-mx-6 sm:px-6">
      <div className="flex items-center gap-3">
        {/* Liens natifs vers l'accueil et les autres étages : la page change entièrement (couleurs, textes). */}
        <a
          href={homeHref}
          aria-label="Retour à l'accueil"
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card text-text-dim hover:text-ice"
        >
          <ArrowLeftIcon className="h-5 w-5" />
        </a>
        <nav aria-label="Étages de l'admin" className={rowClass}>
          {sections.map((s) => {
            const isActive = s === section;
            return (
              <a
                key={s}
                href={adminSectionHref(s)}
                ref={isActive ? sectionRef : undefined}
                aria-current={isActive ? "true" : undefined}
                className={`flex-shrink-0 whitespace-nowrap rounded-lg px-3 py-2 font-bold ${
                  isActive ? "bg-ice text-on-ice" : "bg-card text-text-dim hover:text-ice"
                }`}
              >
                {ADMIN_SECTIONS[s].label}
              </a>
            );
          })}
        </nav>
      </div>
      <nav aria-label={`Pages : ${ADMIN_SECTIONS[section].label}`} className={rowClass}>
        {ADMIN_SECTIONS[section].tabs.map((tab) => {
          const isActive = tab === activeTab;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              ref={isActive ? tabRef : undefined}
              aria-current={isActive ? "page" : undefined}
              className={`flex-shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 ${
                isActive ? "border-ice bg-ice-soft font-semibold text-ice" : "border-border text-text-dim hover:text-ice"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
