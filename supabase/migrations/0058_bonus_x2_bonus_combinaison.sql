-- 0058 — Bonus ×2 : les bonus Top 3 / Top 5 / Top 10 et le Prono parfait sont doublés aussi
-- (Guillaume, 10/12/2026). Le moteur les ajoutait au total sans les multiplier.
--
-- Rattrapage des courses déjà notées : pour chaque pronostic individuel joué avec le bonus ×2
-- (ou sur une étape Mondiaux/JO à coefficient ×2), on ajoute une seconde fois le bonus de
-- combinaison et le Prono parfait à ses points. Le repère « bonusesDoubled » posé dans le détail
-- empêche de compter deux fois : relancer ce script ne change plus rien.
-- La question bonus est dans une autre table : elle n'est pas touchée.

update score_ledger sl
set
  points = sl.points
    + coalesce((sl.breakdown->>'combinationBonus')::numeric, 0)
    + coalesce((sl.breakdown->>'pronoParfaitBonus')::numeric, 0),
  breakdown = sl.breakdown || '{"bonusesDoubled": true}'::jsonb
from predictions p, races r, stages s
where p.user_id = sl.user_id
  and p.race_id = sl.race_id
  and r.id = sl.race_id
  and s.id = r.stage_id
  and (s.coefficient = 2 or (p.bonus_x2_used and s.counts_in_standings is not false))
  and coalesce((sl.breakdown->>'bonusesDoubled')::boolean, false) = false
  and coalesce((sl.breakdown->>'combinationBonus')::numeric, 0)
    + coalesce((sl.breakdown->>'pronoParfaitBonus')::numeric, 0) > 0
returning (select pseudo from profiles where id = sl.user_id) as joueur, sl.race_id as course, sl.points as nouveaux_points;
