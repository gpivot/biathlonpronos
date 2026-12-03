"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { SearchField } from "@/components/SearchField";
import { normalizeSearch } from "@/lib/searchFilter";

/**
 * Liste du Classement avec un champ de recherche par pseudo (Guillaume, 03/12/2026).
 * Les lignes sont rendues côté serveur ; on ne fait que masquer celles qui ne correspondent pas.
 * Chaque joueur garde son vrai rang. Recherche sans accents ni majuscules.
 */
export function StandingsList({ items }: { items: { key: string; pseudo: string; node: ReactNode }[] }) {
  const t = useTranslations("Classement");
  const [search, setSearch] = useState("");
  const query = normalizeSearch(search);
  const visible = query ? items.filter((item) => normalizeSearch(item.pseudo).includes(query)) : items;

  return (
    <div className="flex flex-col gap-2">
      <SearchField value={search} onChange={setSearch} placeholder={t("searchPlayer")} clearLabel={t("searchClear")} />
      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-5 text-[13px] text-text-dim">
          {t("searchNoResult", { query: search.trim() })}
        </div>
      ) : (
        visible.map((item) => <Fragment key={item.key}>{item.node}</Fragment>)
      )}
    </div>
  );
}
