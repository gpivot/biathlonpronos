import { describe, expect, it } from "vitest";
import { BRAND, withBrand } from "../../config/brand";
import { notificationTexts } from "../notifications/texts";
import de from "../../../messages/de.json";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import it_ from "../../../messages/it.json";

describe("fiche de marque", () => {
  it("remplace le nom et l'adresse de contact dans tout l'arbre", () => {
    const out = withBrand({ a: "Bienvenue sur %BRAND% !", b: { c: ["%CONTACT_EMAIL%", 3] } });
    expect(out).toEqual({ a: `Bienvenue sur ${BRAND.name} !`, b: { c: [BRAND.contactEmail, 3] } });
  });

  it("ne laisse aucun repère dans les messages des 5 langues", () => {
    for (const messages of [fr, en, de, it_, es]) {
      expect(JSON.stringify(withBrand(messages))).not.toMatch(/%[A-Z_]+%/);
    }
  });

  it("les e-mails et notifications portent le nom de la marque", () => {
    const { t } = notificationTexts("fr");
    expect(t("weeklyTitle")).toContain(BRAND.name);
  });
});
