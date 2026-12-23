import { describe, expect, it } from "vitest";
import { ADMIN_SECTIONS, activeAdminTab, adminSectionHref, type AdminSection } from "../../config/adminNav";
import { SPORT, SPORTS, sportRewritePath } from "../../config/sport";

const L = ["fr", "en"];

describe("admin à deux étages", () => {
  it("les pages générales restent communes dans tous les sports", () => {
    for (const sport of SPORTS)
      for (const { href } of ADMIN_SECTIONS.general.tabs) {
        expect(sportRewritePath(href, sport, L)).toBeNull();
        expect(sportRewritePath(`${href}/abc`, sport, L)).toBeNull();
      }
  });

  it("chaque onglet d'un sport ouvre la page de ce sport", () => {
    for (const sport of SPORTS.filter((s) => s !== SPORT))
      for (const { href, matches } of ADMIN_SECTIONS[sport].tabs)
        for (const path of [href, ...(matches ?? [])])
          expect(sportRewritePath(path, sport, L)).toBe(path.replace("/admin", `/admin/${sport}`));
  });

  it("onglet allumé, avec l'adresse affichée ou l'adresse réécrite", () => {
    const label = (s: AdminSection, p: string) => activeAdminTab(s, p)?.label;
    expect(label("biathlon", "/admin")).toBe("Calendrier & résultats");
    expect(label("biathlon", "/admin/races/1")).toBe("Calendrier & résultats");
    expect(label("velo", "/admin/velo/athletes")).toBe("Coureurs & cotes");
    expect(label("tennis", "/admin/tennis")).toBe("Tournois & résultats");
    expect(label("f1", "/admin/pilotes")).toBe("Pilotes & cotes");
    expect(label("rugby", "/admin/match/1")).toBe("Compétitions & matchs");
    expect(label("general", "/admin/messages/abc")).toBe("Messages");
  });

  it("entrée de chaque étage", () => {
    expect(adminSectionHref("general")).toBe("/admin/joueurs");
    expect(adminSectionHref("tennis")).toBe("/admin?sport=tennis");
  });
});
