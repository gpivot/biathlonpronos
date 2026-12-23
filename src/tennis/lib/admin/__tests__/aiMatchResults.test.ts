import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { askClaude, buildTennisAiPrompt, officialTennisSiteFor, parseTennisAiAnswer } from "../aiMatchResults";

describe("IA résultats tennis", () => {
  it("construit la demande avec les matchs et le site officiel", () => {
    const prompt = buildTennisAiPrompt({
      tournamentName: "Roland-Garros 2027",
      startsOn: "2027-05-23",
      endsOn: "2027-06-06",
      draw: "W",
      round: 1,
      matches: [{ index: 1, player1: "A B", player2: "C D" }],
    });
    expect(prompt).toContain("1. A B vs C D");
    expect(prompt).toContain("rolandgarros.com");
    expect(prompt).toContain("women's singles");
    expect(officialTennisSiteFor("Wimbledon")).toContain("wimbledon");
  });
  it("lit la réponse JSON et ignore les lignes invalides", () => {
    const text = 'Voici :\n```json\n{"matches":[{"index":1,"winner":2,"outcome":"retired","sets1":1,"sets2":1,"sources":["ATP Tour"]},{"index":2,"winner":null},{"index":"x"},{"index":3,"winner":1,"outcome":"walkover","sets1":0,"sets2":0}],"sources":[{"name":"ATP","url":"https://atptour.com"}],"notes":["ok"]}\n```';
    const r = parseTennisAiAnswer(text);
    expect(r.rows).toEqual([
      { index: 1, winner: 2, outcome: "retired", sets1: 1, sets2: 1, score: undefined, sources: ["ATP Tour"], disputed: false, note: undefined },
      { index: 2, winner: null, outcome: null, sets1: null, sets2: null, score: undefined, sources: [], disputed: false, note: undefined },
      { index: 3, winner: 1, outcome: "walkover", sets1: null, sets2: null, score: undefined, sources: [], disputed: false, note: undefined },
    ]);
    expect(r.sources).toHaveLength(1);
    expect(r.notes).toEqual(["ok"]);
  });
});

describe("askClaude", () => {
  /** Vrai SDK, réseau simulé : réponse en flux (SSE) avec le texte et la fin demandés. */
  function fakeClient(text: string, stopReason: string) {
    const bodies: any[] = [];
    const events = [
      { type: "message_start", message: { id: "msg", type: "message", role: "assistant", model: "claude-test", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: "message_stop" },
    ];
    const client = new Anthropic({
      apiKey: "test",
      maxRetries: 0,
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
      },
    });
    return { client, bodies };
  }

  it("accepte la réponse longue du tableau (32 000 jetons), en flux", async () => {
    const { client, bodies } = fakeClient('{"players":[]}', "end_turn");
    await expect(askClaude("Tableau", 32000, client)).resolves.toEqual({ text: '{"players":[]}', model: "claude-test" });
    expect(bodies[0]).toMatchObject({ stream: true, max_tokens: 32000 });
  });

  it("signale une réponse tronquée", async () => {
    const { client } = fakeClient('{"players":[', "max_tokens");
    await expect(askClaude("Tableau", 32000, client)).rejects.toThrow("tronquée");
  });
});
