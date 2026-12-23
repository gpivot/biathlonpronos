import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { audienceSport, loadNewsRecipients, parseAudience, withSport } from "../notifications/audience";
import { renderEmail, senderFor } from "../notifications/email";

type Row = Record<string, any>;

/** Faux client : applique les filtres utilisés par loadNewsRecipients. */
function fakeClient(tables: Record<string, Row[]>, anonymous: string[] = []) {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      const query = {
        select: () => query,
        eq: (col: string, value: unknown) => ((rows = rows.filter((r) => r[col] === value)), query),
        in: (_col: string, values: string[]) => ((rows = rows.filter((r) => r.sports.some((s: string) => values.includes(s)))), query),
        order: () => query,
        range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
      };
      return query;
    },
    auth: { admin: { listUsers: async () => ({ data: { users: anonymous.map((id) => ({ id, is_anonymous: true })) }, error: null }) } },
  } as unknown as SupabaseClient;
}

const client = fakeClient(
  {
    profiles: [
      { id: "bia", signup_pending: false, sports: ["biathlon"] },
      { id: "ten", signup_pending: false, sports: ["tennis"] },
      { id: "both", signup_pending: false, sports: ["biathlon", "tennis"] },
      { id: "invite", signup_pending: true, sports: ["biathlon"] },
      { id: "anonyme", signup_pending: false, sports: ["biathlon"] },
      { id: "coupe", signup_pending: false, sports: ["biathlon"] },
    ],
    push_tokens: ["bia", "ten", "both", "both", "invite", "anonyme", "coupe"].map((user_id) => ({ user_id })),
    notification_preferences: [
      { user_id: "bia", news_push: true, news_email: true },
      { user_id: "ten", news_push: true, news_email: true },
      { user_id: "coupe", news_push: false, news_email: false },
    ],
  },
  ["anonyme"]
);

describe("destinataires d'une nouvelle", () => {
  it("un sport : seulement ses joueurs classés, sans invités ni joueurs qui ont coupé les nouvelles", async () => {
    expect(await loadNewsRecipients(client, { type: "sports", sports: ["biathlon"] })).toEqual({ push: ["bia", "both"], email: ["bia"] });
    expect(await loadNewsRecipients(client, { type: "sports", sports: ["tennis"] })).toEqual({ push: ["ten", "both"], email: ["ten"] });
    expect(await loadNewsRecipients(client, { type: "sports", sports: ["f1"] })).toEqual({ push: [], email: [] });
  });

  it("plusieurs sports : chaque joueur une seule fois", async () => {
    const { push } = await loadNewsRecipients(client, { type: "sports", sports: ["biathlon", "tennis"] });
    expect(push).toEqual(["bia", "ten", "both"]);
  });

  it("globale : tous les comptes, réglages du profil respectés", async () => {
    const { push, email } = await loadNewsRecipients(client, { type: "all" });
    expect(push).toEqual(["bia", "ten", "both", "invite", "anonyme"]);
    expect(email).toEqual(["bia", "ten"]);
  });

  it("aucun choix valable : refusé, jamais tout le monde", () => {
    expect(parseAudience(undefined)).toBeNull();
    expect(parseAudience({ type: "sports", sports: [] })).toBeNull();
    expect(parseAudience({ type: "sports", sports: ["foot"] })).toBeNull();
    expect(parseAudience({ type: "sports", sports: ["tennis", "tennis"] })).toEqual({ type: "sports", sports: ["tennis"] });
    expect(parseAudience({ type: "all" })).toEqual({ type: "all" });
  });

  it("un seul sport : le lien s'ouvre dans ce sport", () => {
    expect(withSport("/", audienceSport({ type: "sports", sports: ["tennis"] }))).toBe("/?sport=tennis");
    expect(withSport("/tournois/1?tour=2#haut", "tennis")).toBe("/tournois/1?tour=2&sport=tennis#haut");
    expect(withSport("/x?sport=f1", "tennis")).toBe("/x?sport=f1");
    expect(withSport("/courses", audienceSport({ type: "all" }))).toBe("/courses");
  });

  it("e-mail au nom du sport, même adresse d'expéditeur", () => {
    expect(senderFor("TennisPronos", "BiathlonPronos <n@x.fr>")).toBe("TennisPronos <n@x.fr>");
    expect(senderFor("BiathlonPronos", "Jeu <n@x.fr>")).toBe("Jeu <n@x.fr>");
    const layout = { title: "T", bodyHtml: "", bodyText: "", button: { label: "", url: "" }, footer: "", unsubscribeLabel: "", unsubscribeUrl: "", manageLabel: "", manageUrl: "" };
    expect(renderEmail(layout).html).toContain('>Biathlon<span style="color:#3FD3DC">Pronos<');
    expect(renderEmail({ ...layout, brand: "TennisPronos" }).html).toContain('>Tennis<span style="color:#3FD3DC">Pronos<');
  });
});
