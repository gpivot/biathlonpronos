/** Départage à égalité de points (règlement, « Départage en cas d'égalité »). */
export interface StandingRow {
  userId: string;
  points: number;
  /** Vainqueurs de match trouvés sur tout le tournoi. */
  correctPicks: number;
  /** Bonus outsider obtenus. */
  outsiderBonuses: number;
  foundMenWinner: boolean;
  foundWomenWinner: boolean;
}

export function compareStandings(a: StandingRow, b: StandingRow): number {
  return (
    b.points - a.points ||
    b.correctPicks - a.correctPicks ||
    b.outsiderBonuses - a.outsiderBonuses ||
    Number(b.foundMenWinner) - Number(a.foundMenWinner) ||
    Number(b.foundWomenWinner) - Number(a.foundWomenWinner)
  );
}
