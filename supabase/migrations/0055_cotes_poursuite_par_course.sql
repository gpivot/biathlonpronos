-- Biathlonpronos — cote poursuite recalculée rangée à part, course par course (06/12/2026).
--
-- Avant : après chaque sprint, la cote poursuite recalculée (§4 : cote de base + 5 par tranche de
-- 20 s de retard) était écrite À LA PLACE de la cote poursuite de base dans la table odds. L'admin
-- et l'export montraient donc la cote de la dernière poursuite, et le calcul partait de la cote
-- sprint. Désormais :
--   1. la cote recalculée va dans race_odds (une ligne par poursuite et par biathlète) ;
--   2. la cote poursuite de base (CSV ou admin) reste dans odds et n'est plus jamais modifiée ;
--   3. le recalcul part de cette cote poursuite de base.
--
-- Ce script, à exécuter en une fois dans l'éditeur SQL de Supabase :
--   A. crée race_odds ;
--   B. y recopie les cotes recalculées des poursuites déjà concernées (Kontiolahti, Hochfilzen…),
--      telles qu'elles étaient au départ de la course : leurs points et leur détail restent
--      identiques ;
--   C. remet dans odds la cote poursuite de base de chaque biathlète (la dernière saisie par
--      import CSV ou par l'admin, avant le recalcul). Les cotes recalculées restent dans
--      l'historique (valid_until renseigné), rien n'est supprimé.

-- A. Table ---------------------------------------------------------------------------------------
create table if not exists race_odds (
  race_id uuid not null references races(id) on delete cascade,
  athlete_id uuid not null references athletes(id) on delete cascade,
  value integer not null check (value > 0),
  created_at timestamptz not null default now(),
  primary key (race_id, athlete_id)
);

-- Écriture réservée à l'admin (clé service, sans policy), lecture ouverte à tous comme odds.
alter table race_odds enable row level security;
drop policy if exists "race_odds: read all" on race_odds;
create policy "race_odds: read all" on race_odds for select using (true);

-- B. Cotes recalculées des poursuites déjà concernées ---------------------------------------------
-- Pour chaque poursuite dont le sprint de l'étape (même sexe) a des écarts saisis : cote poursuite
-- en vigueur au départ de la poursuite (ou maintenant, si elle n'est pas encore partie).
insert into race_odds (race_id, athlete_id, value)
select distinct on (p.id, rr.athlete_id) p.id, rr.athlete_id, o.value
from races p
join stages st on st.id = p.stage_id
join races s on s.stage_id = p.stage_id and s.format = 'sprint' and s.sex is not distinct from p.sex
join race_results rr on rr.race_id = s.id and rr.athlete_id is not null and rr.time_gap_seconds is not null
join odds o on o.season_id = st.season_id and o.format = 'poursuite' and o.athlete_id = rr.athlete_id
  and o.valid_from <= least(p.locks_at, now())
  and (o.valid_until is null or o.valid_until > least(p.locks_at, now()))
where p.format = 'poursuite'
order by p.id, rr.athlete_id, o.valid_from desc
on conflict (race_id, athlete_id) do nothing;

-- C. Remise des cotes poursuite de base -----------------------------------------------------------
-- Repérage des cotes recalculées : un import CSV écrit toutes ses cotes d'un coup (même horodatage
-- pour des centaines de lignes) ; la saisie d'une cote dans l'admin écrit une ligne isolée ; la
-- saisie des résultats d'un sprint écrit une ligne par biathlète, chacune à son heure, des dizaines
-- en moins de 2 minutes. Une cote recalculée (ou remise lors d'une correction de sprint) est donc
-- une ligne qui ne partage son horodatage avec presque aucune autre, entourée d'au moins 10 cotes
-- poursuite écrites dans les 2 minutes. La cote de base est la dernière ligne qui n'en est pas une.
-- Bloc unique (une seule transaction), pour que la remise passe en entier ou pas du tout.
do $$
begin
  create temporary table _poursuite_base as
  with flagged as (
    select o.*,
      (select count(*) from odds x where x.created_at = o.created_at) < 5
      and (
        select count(*) from odds y
        where y.format = 'poursuite' and y.athlete_id is not null
          and y.created_at between o.created_at - interval '2 minutes' and o.created_at + interval '2 minutes'
      ) >= 10 as recalculee
    from odds o
    where o.format = 'poursuite' and o.athlete_id is not null
  ),
  base as (
    select distinct on (f.season_id, f.athlete_id) f.season_id, f.athlete_id, f.value
    from flagged f
    where not f.recalculee
    order by f.season_id, f.athlete_id, f.created_at desc
  )
  select c.id as courante_id, c.season_id, c.athlete_id, c.value as cote_recalculee, b.value as cote_base
  from flagged c
  left join base b on b.season_id = c.season_id and b.athlete_id = c.athlete_id
  where c.valid_until is null and c.recalculee;

  update odds set valid_until = now()
  where id in (select courante_id from _poursuite_base);

  insert into odds (season_id, format, athlete_id, value)
  select season_id, 'poursuite', athlete_id, cote_base
  from _poursuite_base
  where cote_base is not null;

  drop table _poursuite_base;
end
$$;
