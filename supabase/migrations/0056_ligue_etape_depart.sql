-- Ligue avec une étape de départ (Grand Bornand 2K26, 08/12/2026).
--
-- Une ligue peut ne compter que les étapes à partir d'une étape donnée : tous ses membres y partent
-- de zéro, même ceux qui jouaient déjà. Le classement général et les autres ligues ne changent pas.
-- Comptent dans une telle ligue : les points des courses (et de leurs questions bonus) des étapes
-- qui commencent le même jour que l'étape de départ ou après, plus les lignes « globes » de fin de
-- saison. Étapes « Autre (×0) » : jamais comptées, comme partout.

alter table leagues add column if not exists start_stage_id uuid references stages(id) on delete set null;

-- Total de chaque membre (inscrit, hors invités « e-mail seulement ») dans la ligue.
create or replace function league_points(p_league_id uuid)
returns table (user_id uuid, points numeric)
language sql stable security definer set search_path = public as $$
  with lg as (
    select l.season_id, st.starts_on as from_date
      from leagues l left join stages st on st.id = l.start_stage_id
     where l.id = p_league_id
  )
  select sl.user_id, sum(sl.points) as points
    from score_ledger sl
    join league_memberships lm on lm.user_id = sl.user_id and lm.league_id = p_league_id
    join profiles p on p.id = sl.user_id and p.signup_pending = false
    cross join lg
    left join bonus_questions q on q.id = sl.bonus_question_id
    left join races r on r.id = coalesce(sl.race_id, q.race_id)
    left join stages s on s.id = r.stage_id
   where sl.season_id = lg.season_id
     and sl.counts_in_standings
     and (r.id is null or lg.from_date is null or s.starts_on >= lg.from_date)
   group by sl.user_id
$$;

grant execute on function league_points(uuid) to anon, authenticated;

-- Réglage de la ligue « Grand Bornand 2K26 » : départ à l'étape du Grand-Bornand de la saison active.
update leagues l
   set start_stage_id = (
         select s.id from stages s
          where s.season_id = l.season_id and s.location ilike '%bornand%'
          order by s.starts_on limit 1
       )
 where l.name ilike '%grand%born%2k26%'
   and l.season_id = (select id from seasons where status = 'active' limit 1);

-- Contrôle : doit afficher la ligue et « Le Grand-Bornand » (ou équivalent) dans la 2e colonne.
select l.name, s.location as etape_de_depart, s.starts_on
  from leagues l left join stages s on s.id = l.start_stage_id
 where l.start_stage_id is not null;
