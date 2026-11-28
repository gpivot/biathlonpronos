-- Biathlonpronos — index pour encaisser l'afflux de joueurs après une notification de résultats
-- (panne du 28/11/2026). À coller dans l'éditeur SQL de Supabase AVANT de fusionner la PR.
-- Sans risque : n'ajoute que des index (aucune donnée modifiée), réexécutable.

-- Classement, pictos, séries : lignes de points d'une saison (lues à chaque recalcul du classement).
create index if not exists idx_score_ledger_season on score_ledger(season_id, counts_in_standings);
-- Résultats d'une course, notification de résultats, page course.
create index if not exists idx_score_ledger_race on score_ledger(race_id);
-- Pictos ⚡ : bonus ×2 joués (très peu de lignes).
create index if not exists idx_predictions_x2 on predictions(race_id) where bonus_x2_used;

-- Vérification : les trois index doivent apparaître.
select indexname from pg_indexes
 where indexname in ('idx_score_ledger_season', 'idx_score_ledger_race', 'idx_predictions_x2');
