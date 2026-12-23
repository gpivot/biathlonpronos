export interface F1LedgerEntry {
  user_id: string;
  gp_id: string;
  kind: string;
  points: number;
}

export interface F1Standing {
  userId: string;
  rank: number;
  points: number;
  /** Grands Prix joués (au moins une ligne au grand livre). */
  gps: number;
  /** Meilleur score sur un Grand Prix (départage). */
  best: number;
}

/**
 * Classement de la saison F1 : total des points, puis meilleur Grand Prix, puis nombre de Grands
 * Prix joués (départage « à confirmer »).
 */
export function buildF1Standings(rows: F1LedgerEntry[]): F1Standing[] {
  const byUser = new Map<string, { points: number; perGp: Map<string, number> }>();
  for (const r of rows) {
    const s = byUser.get(r.user_id) ?? { points: 0, perGp: new Map<string, number>() };
    s.points += r.points;
    s.perGp.set(r.gp_id, (s.perGp.get(r.gp_id) ?? 0) + r.points);
    byUser.set(r.user_id, s);
  }
  const list = [...byUser.entries()].map(([userId, s]) => ({
    userId,
    points: s.points,
    gps: s.perGp.size,
    best: Math.max(0, ...s.perGp.values()),
  }));
  const cmp = (a: (typeof list)[number], b: (typeof list)[number]) => b.points - a.points || b.best - a.best || b.gps - a.gps;
  list.sort((a, b) => cmp(a, b) || a.userId.localeCompare(b.userId));
  const out: F1Standing[] = [];
  list.forEach((s, i) => {
    const prev = out[i - 1];
    out.push({ ...s, rank: prev && cmp(prev, s) === 0 ? prev.rank : i + 1 });
  });
  return out;
}
