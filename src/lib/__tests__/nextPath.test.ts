import { describe, expect, it } from "vitest";
import { safeNextPath, signInHref } from "../auth/nextPath";

describe("safeNextPath", () => {
  it("garde les chemins internes", () => {
    expect(safeNextPath("/fr/sports")).toBe("/fr/sports");
    expect(safeNextPath(encodeURIComponent("/fr/tennis?x=1"))).toBe("/fr/tennis?x=1");
  });
  it("refuse les autres sites et les valeurs vides", () => {
    for (const v of [null, "", "https://evil.com", "//evil.com", "/\\evil.com", "fr/sports", "/a b", "%E0%A4%A"]) {
      expect(safeNextPath(v)).toBeNull();
    }
  });
  it("construit le lien de connexion", () => {
    expect(signInHref("/fr/sports")).toBe("/sign-in?next=%2Ffr%2Fsports");
  });
});
