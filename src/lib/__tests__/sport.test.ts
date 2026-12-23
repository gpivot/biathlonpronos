import { describe, expect, it } from "vitest";
import { sportForRequest, sportRewritePath } from "../../config/sport";

const L = ["fr", "en"];

describe("sportForRequest", () => {
  it("biathlon par défaut", () => {
    expect(sportForRequest("www.biathlonpronos.fr", null)).toBe("biathlon");
    expect(sportForRequest(null, undefined)).toBe("biathlon");
  });
  it("domaine vélo", () => {
    expect(sportForRequest("www.velopronos.fr", null)).toBe("velo");
    expect(sportForRequest("velopronos.fr:443", null)).toBe("velo");
  });
  it("paramètre puis cookie prioritaires, valeurs inconnues ignorées", () => {
    expect(sportForRequest("www.biathlonpronos.fr", "velo")).toBe("velo");
    expect(sportForRequest("www.velopronos.fr", "biathlon")).toBe("biathlon");
    expect(sportForRequest("www.biathlonpronos.fr", "velo", "biathlon")).toBe("biathlon");
    expect(sportForRequest("www.biathlonpronos.fr", "foot", "basket")).toBe("biathlon");
  });
});

describe("sportRewritePath", () => {
  it("rien pour le biathlon", () => {
    expect(sportRewritePath("/fr/courses", "biathlon", L)).toBeNull();
  });
  it("pages joueur du vélo", () => {
    expect(sportRewritePath("/fr", "velo", L)).toBe("/fr/velo");
    expect(sportRewritePath("/en/courses/abc", "velo", L)).toBe("/en/velo/courses/abc");
    expect(sportRewritePath("/fr/velo/courses", "velo", L)).toBeNull();
    expect(sportRewritePath("/xx/courses", "velo", L)).toBeNull();
  });
  it("back-office du vélo", () => {
    expect(sportRewritePath("/admin", "velo", L)).toBe("/admin/velo");
    expect(sportRewritePath("/admin/races/1", "velo", L)).toBe("/admin/velo/races/1");
    expect(sportRewritePath("/admin/velo/stages", "velo", L)).toBeNull();
  });
});

import { isHubHost, isHubPath } from "../../config/sport";

describe("accueil LesBonsPronos", () => {
  it("domaines de l'accueil commun", () => {
    expect(isHubHost("www.lesbonspronos.fr")).toBe(true);
    expect(isHubHost("biathlonpronos-git-x.vercel.app")).toBe(true);
    expect(isHubHost("localhost:3000")).toBe(true);
    expect(isHubHost("www.biathlonpronos.fr")).toBe(false);
    expect(isHubHost("www.velopronos.fr")).toBe(false);
  });
  it("page /[locale]/sports, jamais réécrite vers le vélo", () => {
    expect(isHubPath("/fr/sports", L)).toBe(true);
    expect(isHubPath("/fr/courses", L)).toBe(false);
    expect(sportRewritePath("/fr/sports", "velo", L)).toBeNull();
  });
});

import { sportFromPath } from "../../config/sport";

describe("tennis", () => {
  it("domaine, réécriture et chemin", () => {
    expect(sportForRequest("www.tennispronos.fr", null)).toBe("tennis");
    expect(sportRewritePath("/fr", "tennis", L)).toBe("/fr/tennis");
    expect(sportRewritePath("/fr/tournois/1", "tennis", L)).toBe("/fr/tennis/tournois/1");
    expect(sportRewritePath("/fr/tennis", "tennis", L)).toBeNull();
    expect(sportRewritePath("/admin", "tennis", L)).toBe("/admin/tennis");
    expect(sportRewritePath("/admin/tournois/1", "tennis", L)).toBe("/admin/tennis/tournois/1");
    expect(sportRewritePath("/admin/tennis/tournois/1", "tennis", L)).toBeNull();
    expect(sportFromPath("/fr/tennis/x")).toBe("tennis");
    expect(sportFromPath("/admin/velo")).toBe("velo");
    expect(sportFromPath("/fr/courses")).toBeNull();
  });
});

describe("univers tennis partiel", () => {
  it("pages communes et back-office non réécrits", () => {
    expect(sportRewritePath("/fr/sign-in", "tennis", L)).toBeNull();
    expect(sportRewritePath("/fr/compte", "tennis", L)).toBeNull();
    expect(sportRewritePath("/admin/races/1", "tennis", L)).toBeNull();
    expect(sportRewritePath("/admin/joueurs", "tennis", L)).toBeNull();
    expect(sportRewritePath("/fr/classement", "tennis", L)).toBe("/fr/tennis/classement");
    expect(sportRewritePath("/fr/tournois/abc", "tennis", L)).toBe("/fr/tennis/tournois/abc");
  });
});

describe("univers F1", () => {
  it("domaine, pages propres et pages communes", () => {
    expect(sportForRequest("www.f1pronos.fr", null)).toBe("f1");
    expect(sportForRequest("www.biathlonpronos.fr", null, "f1")).toBe("f1");
    expect(sportRewritePath("/fr", "f1", L)).toBe("/fr/f1");
    expect(sportRewritePath("/fr/gp/1", "f1", L)).toBe("/fr/f1/gp/1");
    expect(sportRewritePath("/fr/classement", "f1", L)).toBe("/fr/f1/classement");
    expect(sportRewritePath("/fr/compte", "f1", L)).toBeNull();
    expect(sportRewritePath("/admin", "f1", L)).toBe("/admin/f1");
    expect(sportRewritePath("/admin/pilotes", "f1", L)).toBe("/admin/f1/pilotes");
    expect(sportRewritePath("/admin/joueurs", "f1", L)).toBeNull();
    expect(sportFromPath("/admin/f1/gp/1")).toBe("f1");
  });
});

describe("univers rugby", () => {
  it("domaine, pages propres et pages communes", () => {
    expect(sportForRequest("www.rugbypronos.fr", null)).toBe("rugby");
    expect(sportRewritePath("/fr", "rugby", L)).toBe("/fr/rugby");
    expect(sportRewritePath("/fr/match/1", "rugby", L)).toBe("/fr/rugby/match/1");
    expect(sportRewritePath("/fr/competition/1", "rugby", L)).toBe("/fr/rugby/competition/1");
    expect(sportRewritePath("/fr/compte", "rugby", L)).toBeNull();
    expect(sportRewritePath("/admin/equipes", "rugby", L)).toBe("/admin/rugby/equipes");
    expect(sportRewritePath("/admin/joueurs", "rugby", L)).toBeNull();
    expect(sportFromPath("/fr/rugby/match/1")).toBe("rugby");
  });
});

describe("multiSportOpen", () => {
  it("cache le multi-sport sur le vrai site du biathlon, sauf aperçu admin", async () => {
    const { multiSportOpen } = await import("../../config/sport");
    expect(multiSportOpen("www.biathlonpronos.fr", undefined)).toBe(false);
    expect(multiSportOpen("biathlonpronos.fr", null)).toBe(false);
    expect(multiSportOpen("www.biathlonpronos.fr", "1")).toBe(true);
    expect(multiSportOpen("biathlonpronos-git-x.vercel.app", undefined)).toBe(true);
    expect(multiSportOpen("localhost:3000", undefined)).toBe(true);
    expect(multiSportOpen("www.lesbonspronos.fr", undefined)).toBe(false);
    expect(multiSportOpen("lesbonpronos.fr", undefined)).toBe(false);
    expect(multiSportOpen("www.velopronos.fr", undefined)).toBe(false);
    expect(multiSportOpen("www.velopronos.fr", "1")).toBe(true);
  });
});
