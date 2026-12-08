import { describe, expect, it } from "vitest";
import { joinedDuringCampaign, leagueInviteActive } from "../leagueInvite";

describe("invitation à la ligue Grand Bo 2K26", () => {
  it("invite les comptes créés pendant la campagne", () => {
    expect(joinedDuringCampaign("2026-12-08T16:00:00Z", null)).toBe(true);
    expect(joinedDuringCampaign("2026-11-20T10:00:00Z", null)).toBe(false);
  });

  it("prend la fin d'inscription d'un invité devenu joueur", () => {
    expect(joinedDuringCampaign("2026-11-28T10:00:00Z", "2026-12-09T10:00:00Z")).toBe(true);
  });

  it("s'arrête après la campagne", () => {
    expect(leagueInviteActive(new Date("2026-12-15T12:00:00Z"))).toBe(true);
    expect(leagueInviteActive(new Date("2026-12-21T12:00:00Z"))).toBe(false);
  });
});
