import Anthropic from "@anthropic-ai/sdk";
import { setsToWin, ROUND_LABELS, type Draw, type Round } from "../scoring/rules";
import type { MatchOutcome } from "../scoring/match";

/**
 * Résultats d'un tour récupérés par l'IA (TennisPronos), comme pour VéloPronos : Claude cherche
 * sur le web (site officiel du tournoi, puis ATP/WTA, puis L'Équipe) et rend un résultat par match
 * de la liste fournie. Rien n'est enregistré : le formulaire de l'admin est pré-rempli et l'admin
 * valide match par match.
 */

export const RESULT_SOURCES = [
  { name: "ATP Tour", domain: "atptour.com" },
  { name: "WTA", domain: "wtatennis.com" },
  { name: "L'Équipe", domain: "lequipe.fr" },
];

const OFFICIAL_SITES: Array<[RegExp, string]> = [
  [/roland|french open/, "https://www.rolandgarros.com"],
  [/wimbledon/, "https://www.wimbledon.com"],
  [/us open/, "https://www.usopen.org"],
  [/australian open|open d.?australie/, "https://ausopen.com"],
];

export function officialTennisSiteFor(name: string): string | null {
  const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return OFFICIAL_SITES.find(([re]) => re.test(key))?.[1] ?? null;
}

export interface AiRoundQuery {
  tournamentName: string;
  /** Dates du tournoi, « 2027-05-23 ». */
  startsOn: string;
  endsOn: string;
  draw: Draw;
  round: Round;
  /** Matchs du tour, dans l'ordre du tableau : index (1…) et noms des deux joueurs. */
  matches: Array<{ index: number; player1: string; player2: string }>;
  referenceUrl?: string | null;
}

export interface AiMatchRow {
  index: number;
  /** 1 ou 2 : vainqueur ; null : match pas encore joué ou introuvable. */
  winner: 1 | 2 | null;
  outcome: MatchOutcome | null;
  sets1: number | null;
  sets2: number | null;
  score?: string;
  sources: string[];
  disputed?: boolean;
  note?: string;
}

export interface AiRoundResult {
  rows: AiMatchRow[];
  sources: Array<{ name: string; url: string }>;
  notes: string[];
}

export function buildTennisAiPrompt(q: AiRoundQuery): string {
  const drawLabel = q.draw === "M" ? "men's singles" : "women's singles";
  const official = officialTennisSiteFor(q.tournamentName);
  const sources = [
    ...(q.referenceUrl ? [`the results page given by the game admin, a trusted source (${q.referenceUrl}): read it first`] : []),
    official ? `the official tournament website (${official})` : "the official tournament website (find it)",
    ...RESULT_SOURCES.map((s) => `${s.name} (${s.domain})`),
  ];
  const need = setsToWin(q.draw);
  return [
    `Find the results of these ${drawLabel} matches of the tennis tournament ${q.tournamentName} (${q.startsOn} to ${q.endsOn}), round: ${ROUND_LABELS[q.round]} (round ${q.round} of a 128-player draw).`,
    "",
    "Matches (index. player 1 vs player 2):",
    ...q.matches.map((m) => `${m.index}. ${m.player1} vs ${m.player2}`),
    "",
    `Check these sources, in this order of priority, and cross-check them: ${sources.map((s, i) => `${i + 1}. ${s}`).join("; ")}.`,
    "If the sources disagree, keep the highest-priority source and mark the match as disputed, saying in the note what the other sources say.",
    "Only use sources about this exact tournament, year and round. Do not guess: a match that is not finished or not found gets winner null.",
    `For each match give: winner (1 or 2, as in the list), outcome ("completed", "retired" if a player retired during the match, "walkover" if the match was not played), the number of sets won by player 1 and by player 2 (a deciding match tie-break counts as a set; a completed match ends when one player has ${need} sets; for a walkover use null), and the full score as text (e.g. "6-4 3-6 7-6(5)").`,
    "",
    "Answer with a single JSON object and nothing after it, in this exact shape:",
    "```json",
    JSON.stringify(
      {
        matches: [{ index: 1, winner: 1, outcome: "completed", sets1: need, sets2: 1, score: "…", sources: ["official", "ATP Tour"], disputed: false, note: "" }],
        sources: [{ name: "official", url: "https://…" }],
        notes: ["anything the admin should know, in French"],
      },
      null,
      2
    ),
    "```",
  ].join("\n");
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asSets(v: unknown): number | null {
  const n = Number(v);
  return v != null && v !== "" && Number.isInteger(n) && n >= 0 && n <= 3 ? n : null;
}

function extractJson(text: string): unknown {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]).reverse();
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last > first) fenced.push(text.slice(first, last + 1));
  for (const c of fenced) {
    try {
      return JSON.parse(c);
    } catch {
      // essaie le suivant
    }
  }
  throw new Error("Réponse de l'IA illisible (pas de JSON).");
}

export function parseTennisAiAnswer(text: string): AiRoundResult {
  const raw = extractJson(text) as Record<string, unknown>;
  const rows: AiMatchRow[] = [];
  for (const r of Array.isArray(raw.matches) ? (raw.matches as any[]) : []) {
    const index = Number(r?.index);
    if (!Number.isInteger(index) || index < 1) continue;
    const winner = r.winner === 1 || r.winner === "1" ? 1 : r.winner === 2 || r.winner === "2" ? 2 : null;
    const outcome = ["completed", "retired", "walkover"].includes(r.outcome) ? (r.outcome as MatchOutcome) : null;
    rows.push({
      index,
      winner,
      outcome: winner ? (outcome ?? "completed") : null,
      sets1: winner && outcome !== "walkover" ? asSets(r.sets1) : null,
      sets2: winner && outcome !== "walkover" ? asSets(r.sets2) : null,
      score: asString(r.score) || undefined,
      sources: Array.isArray(r.sources) ? r.sources.map(asString).filter(Boolean) : [],
      disputed: r.disputed === true,
      note: asString(r.note) || undefined,
    });
  }
  return {
    rows,
    sources: (Array.isArray(raw.sources) ? raw.sources : [])
      .map((s: any) => ({ name: asString(s?.name), url: asString(s?.url) }))
      .filter((s) => s.url !== ""),
    notes: Array.isArray(raw.notes) ? raw.notes.map(asString).filter(Boolean) : [],
  };
}

const DEFAULT_MODEL = "claude-opus-5-5";

/** Appel à Claude avec recherche et lecture web (clé `ANTHROPIC_API_KEY`, comme pour le vélo). */
export async function fetchAiRoundResults(q: AiRoundQuery, client?: Anthropic): Promise<{ result: AiRoundResult; model: string }> {
  if (!client && !process.env.ANTHROPIC_API_KEY) {
    throw new Error("Clé ANTHROPIC_API_KEY absente : ajoute-la sur l'hébergement pour récupérer les résultats par IA.");
  }
  const anthropic = client ?? new Anthropic();
  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: buildTennisAiPrompt(q) }];
  let response: Anthropic.Beta.BetaMessage | null = null;
  for (let turn = 0; turn < 4; turn++) {
    response = await anthropic.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: "You are a meticulous tennis results checker. You only report results you have read on the web during this request, never from memory.",
      tools: [
        { type: "web_search_20260209", name: "web_search", max_uses: 8 },
        { type: "web_fetch_20260209", name: "web_fetch", max_uses: 6 },
      ],
      messages,
    });
    if (response.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: response.content });
  }
  if (!response) throw new Error("Aucune réponse de l'IA.");
  if (response.stop_reason === "refusal") throw new Error("L'IA a refusé la demande : réessaie ou saisis les résultats à la main.");
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n");
  return { result: parseTennisAiAnswer(text), model: response.model };
}
