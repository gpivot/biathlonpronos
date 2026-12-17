import { categoryOf, setsToWin, FINAL_ROUND, type Draw, type Round } from "../scoring/rules";
import { scoreMatchPick, type MatchOutcome, type MatchResult } from "../scoring/match";

/**
 * Saisie d'un résultat de match dans l'admin TennisPronos (fonctions pures) : contrôle du score,
 * place du vainqueur dans le tableau, points de chaque prono pour le grand livre.
 */

export interface ResultInput {
  winner: 1 | 2;
  outcome: MatchOutcome;
  /** Sets gagnés (vides pour un forfait). */
  sets1: number | null;
  sets2: number | null;
}

/** Message d'erreur si le score n'est pas possible, sinon null. */
export function validateResult(draw: Draw, input: ResultInput): string | null {
  if (input.outcome === "walkover") return null;
  const need = setsToWin(draw);
  const { sets1, sets2 } = input;
  if (sets1 == null || sets2 == null) return "Indique le nombre de sets gagnés par chacun.";
  if (![sets1, sets2].every((s) => Number.isInteger(s) && s >= 0 && s <= need)) return `Sets entre 0 et ${need}.`;
  const [w, l] = input.winner === 1 ? [sets1, sets2] : [sets2, sets1];
  if (l >= need) return "Le perdant ne peut pas avoir gagné le match.";
  if (input.outcome === "completed" && w !== need) return `Le vainqueur doit avoir ${need} sets (match ${draw === "M" ? "en 3 sets gagnants" : "en 2 sets gagnants"}).`;
  if (input.outcome === "retired" && w >= need) return "Abandon : le vainqueur n'a pas encore tous ses sets.";
  return null;
}

/** Match du tour suivant où va le vainqueur : position ⌈p/2⌉, en haut si p est impair. */
export function nextMatchSlot(round: Round, position: number): { round: Round; position: number; slot: 1 | 2 } | null {
  if (round >= FINAL_ROUND) return null;
  return { round: (round + 1) as Round, position: Math.ceil(position / 2), slot: position % 2 === 1 ? 1 : 2 };
}

export interface LedgerPick {
  userId: string;
  pickedId: string;
  card?: "triple" | "double" | "assurance" | null;
  sabotaged?: boolean;
}

export interface LedgerRow {
  user_id: string;
  points: number;
  detail: Record<string, unknown>;
}

/** Points de chaque prono d'un match terminé (forfait : ligne à 0, match annulé). */
export function scoreMatchPicks(
  match: { draw: Draw; round: Round; player1Id: string; player2Id: string; seed1: number | null; seed2: number | null },
  input: ResultInput,
  picks: LedgerPick[]
): LedgerRow[] {
  const result: MatchResult = {
    draw: match.draw,
    round: match.round,
    outcome: input.outcome,
    player1: { id: match.player1Id, category: categoryOf(match.seed1) },
    player2: { id: match.player2Id, category: categoryOf(match.seed2) },
    winnerId: input.winner === 1 ? match.player1Id : match.player2Id,
    sets1: input.sets1 ?? 0,
    sets2: input.sets2 ?? 0,
  };
  return picks
    .filter((p) => p.pickedId === match.player1Id || p.pickedId === match.player2Id)
    .map((p) => {
      const s = scoreMatchPick(result, p);
      return {
        user_id: p.userId,
        points: s.points,
        detail: { sets: s.sets, won: s.won, outsider: s.outsiderBonus, card: p.card ?? null, void: s.void, sabotage: s.sabotageApplied },
      };
    });
}
