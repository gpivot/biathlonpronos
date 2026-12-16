-- LesBonsPronos — compartiment « velo » (schéma Postgres velo).
-- Crée toutes les tables du jeu VéloPronos dans le schéma velo, à côté du biathlon (schéma public).
-- Les comptes joueurs restent communs : velo.* pointe vers public.profiles.
-- Construit à partir de BiathlonPronos 0001-0041 + VéloPronos 0042-0060 (état du 15/12/2026).
-- À coller en une fois dans l'éditeur SQL, sur une base qui a déjà les migrations BiathlonPronos
-- jusqu'à 0059. Ne touche à aucune table du biathlon.

do $$
begin
  if not exists (select 1 from information_schema.tables
                  where table_schema = 'public' and table_name = 'player_sports') then
    raise exception 'Il manque la migration BiathlonPronos 0059 (joueurs par sport) : arrêt.';
  end if;
  if exists (select 1 from pg_namespace where nspname = 'velo') then
    raise exception 'Le schéma velo existe déjà : arrêt (rien n''a été modifié).';
  end if;
end $$;

set check_function_bodies = false;

create schema velo;
grant usage on schema velo to anon, authenticated, service_role;
alter default privileges for role postgres in schema velo grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema velo grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema velo grant all on sequences to anon, authenticated, service_role;

--

CREATE TYPE velo.bonus_card_status AS ENUM (
    'available',
    'used'
);


--

CREATE TYPE velo.bonus_card_type AS ENUM (
    'balle_de_pioche',
    'ca_farte',
    'fondue',
    'chat_noir',
    'aspiration',
    'equipe',
    'fusee',
    'gachette',
    'talent'
);


--

CREATE TYPE velo.course_category AS ENUM (
    'grand_tour',
    'stage_race',
    'monument',
    'world_tour',
    'world_champs',
    'national_championships'
);


--

CREATE TYPE velo.course_kind AS ENUM (
    'one_day',
    'stage_race',
    'grand_tour',
    'bonus_event'
);


--

CREATE TYPE velo.jersey_type AS ENUM (
    'general',
    'points',
    'montagne',
    'jeune',
    'combatif',
    'equipe'
);


--

CREATE TYPE velo.odds_format AS ENUM (
    'sprint',
    'poursuite',
    'individuel',
    'mass_start',
    'gros_globe',
    'meilleur_jeune',
    'meilleure_nation',
    'relais_h',
    'relais_f',
    'relais_mixte',
    'relais_mixte_simple',
    'montagne',
    'clm',
    'baroudeurs',
    'clm_equipes',
    'maillot_general',
    'maillot_points',
    'maillot_montagne',
    'maillot_jeune',
    'super_combatif',
    'meilleure_equipe',
    'classique'
);


--

CREATE TYPE velo.race_format AS ENUM (
    'sprint',
    'poursuite',
    'individuel',
    'mass_start',
    'relais_h',
    'relais_f',
    'relais_mixte',
    'relais_mixte_simple',
    'montagne',
    'clm',
    'baroudeurs',
    'clm_equipes',
    'classique'
);


--

CREATE TYPE velo.race_status AS ENUM (
    'upcoming',
    'locked',
    'finished'
);


--

CREATE TYPE velo.season_prediction_category AS ENUM (
    'gros_globe_h',
    'gros_globe_f',
    'meilleur_jeune_h',
    'meilleur_jeune_f',
    'meilleure_nation_h',
    'meilleure_nation_f'
);


--

CREATE TYPE velo.season_status AS ENUM (
    'preparation',
    'active',
    'archived'
);


--

CREATE TYPE velo.sex AS ENUM (
    'H',
    'F'
);


--

CREATE TYPE velo.special_rule AS ENUM (
    'tour_de_pena',
    'brouillard',
    'tes_colle',
    'fete_nationale'
);


--

CREATE FUNCTION velo.answer_bonus_question(p_question_id uuid, p_option integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_user uuid := auth.uid();
  v_question bonus_questions%rowtype;
  v_locks_at timestamptz;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  -- Invité (compte pas encore confirmé, migration 0031) : ne peut rien écrire, comme pour les pronos.
  if is_guest() then raise exception 'not_authenticated'; end if;

  select * into v_question from bonus_questions where id = p_question_id;
  if not found then raise exception 'question_not_found'; end if;
  if p_option is null or p_option < 0 or p_option >= array_length(v_question.options, 1) then
    raise exception 'invalid_option';
  end if;

  select r.locks_at into v_locks_at from races r where r.id = v_question.race_id;

  if v_question.kind = 'pre_race' then
    -- Même horloge que les pronostics (horloge simulée de l'admin comprise).
    if v_locks_at <= effective_now() then raise exception 'question_closed'; end if;
  else
    -- Question live : heure réelle, elle se joue pendant la vraie course.
    if v_question.opens_at is null or now() < v_question.opens_at or now() >= v_question.closes_at then
      raise exception 'question_closed';
    end if;
  end if;

  insert into bonus_answers (question_id, user_id, option_index)
  values (p_question_id, v_user, p_option)
  on conflict (question_id, user_id) do update set option_index = excluded.option_index, answered_at = now();
end;
$$;


--

CREATE FUNCTION velo.bonus_card_offered(p_season_id uuid, p_card_type text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select coalesce((
    select enabled
       and (available_from is null or available_from <= effective_now())
       and (available_until is null or available_until >= effective_now())
      from bonus_card_settings
     where season_id = p_season_id and card_type = p_card_type
  ), true);
$$;


--

CREATE FUNCTION velo.bonus_card_unlocked(p_season_id uuid, p_card_type text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_index integer;
  v_championships integer;
  v_first_lock timestamptz;
begin
  if p_card_type = 'aspiration' then
    v_index := 4;
  elsif p_card_type = 'equipe' then
    select n into v_championships
      from (select coefficient, row_number() over (order by starts_on) as n
              from stages where season_id = p_season_id and counts_in_standings) st
     where coefficient = 2
     order by n limit 1;
    v_index := coalesce(v_championships + 1, 7);
  else
    return true;
  end if;

  select min(r.locks_at) into v_first_lock
    from (select id, row_number() over (order by starts_on) as n
            from stages where season_id = p_season_id and counts_in_standings) st
    join races r on r.stage_id = st.id
   where st.n = v_index;
  return v_first_lock is not null and v_first_lock <= effective_now();
end;
$$;


--

CREATE FUNCTION velo.champion_championship_open(p_championship_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select exists (
    select 1 from champion_championships c join stages s on s.id = c.stage_id
     where c.id = p_championship_id and c.locks_at > effective_now() and s.champions_closed_at is null
  );
$$;


--

CREATE FUNCTION velo.chat_noir_deadline(p_stage_id uuid) RETURNS timestamp with time zone
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  with ordered as (
    select stage_number, locks_at,
           lag(locks_at) over (order by locks_at) as previous_lock
      from races
     where stage_id = p_stage_id and stage_number is not null
  )
  select coalesce(
    (select min(locks_at) from ordered
      where stage_number > 8
        and previous_lock is not null
        and (locks_at at time zone 'Europe/Paris')::date - (previous_lock at time zone 'Europe/Paris')::date >= 2),
    (select min(locks_at) from ordered where stage_number >= 10)
  );
$$;


--

CREATE FUNCTION velo.claim_course_card(p_stage_id uuid, p_card_type text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_user uuid := auth.uid();
  v_stage stages%rowtype;
  v_earned integer;
  v_held integer;
  v_previous text;
  v_race uuid;
  v_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if p_card_type not in ('fondue', 'ca_farte', 'balle_de_pioche', 'aspiration', 'equipe', 'chat_noir') then raise exception 'card_not_offered'; end if;

  select * into v_stage from stages where id = p_stage_id;
  if not found or v_stage.kind::text not in ('stage_race', 'grand_tour') then raise exception 'course_without_cards'; end if;
  if not bonus_card_offered(v_stage.season_id, p_card_type) then raise exception 'card_not_offered'; end if;
  if not exists (select 1 from races where stage_id = p_stage_id and locks_at > effective_now()) then
    raise exception 'course_finished';
  end if;
  if p_card_type = 'equipe' then
    if v_stage.kind::text <> 'grand_tour' then raise exception 'card_locked'; end if;
    if not exists (select 1 from favorite_teams where user_id = v_user and season_id = v_stage.season_id and team_id is not null)
       and not exists (select 1 from course_heart_teams where user_id = v_user and stage_id = p_stage_id) then
      raise exception 'no_favorite_team';
    end if;
  end if;

  select coalesce(max(cards_earned), 0) into v_earned
    from streak_counters where user_id = v_user and stage_id = p_stage_id;
  select count(*) into v_held
    from bonus_cards where user_id = v_user and course_id = p_stage_id;
  if v_held >= v_earned then raise exception 'no_card_to_claim'; end if;

  select card_type::text into v_previous
    from bonus_cards where user_id = v_user and course_id = p_stage_id
   order by earned_at desc, id desc limit 1;
  if v_previous = p_card_type then raise exception 'same_card_twice_in_a_row'; end if;

  if p_card_type in ('balle_de_pioche', 'equipe') then
    v_race := next_course_race(p_stage_id);
    if v_race is null then raise exception 'course_finished'; end if;
  end if;

  insert into bonus_cards (user_id, season_id, course_id, card_type, status, used_at, used_on_race_id)
  values (
    v_user, v_stage.season_id, p_stage_id, p_card_type::bonus_card_type,
    case when v_race is null then 'available' else 'used' end::bonus_card_status,
    case when v_race is null then null else now() end,
    v_race
  )
  returning id into v_id;
  return v_id;
end;
$$;


--

CREATE FUNCTION velo.course_heart_team_open(p_stage_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select exists (select 1 from stages where id = p_stage_id and kind::text = 'grand_tour')
     and not exists (select 1 from races where stage_id = p_stage_id and locks_at <= effective_now());
$$;


--

CREATE FUNCTION velo.effective_now() RETURNS timestamp with time zone
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select now() + coalesce(
    (select simulated_clock_offset_ms * interval '1 millisecond'
       from profiles
      where id = auth.uid() and is_admin),
    interval '0'
  );
$$;


--

CREATE FUNCTION velo.favorite_teams_fill_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if new.season_id is distinct from old.season_id
     or (old.nation_code is not null and new.nation_code is distinct from old.nation_code)
     or (old.team_id is not null and new.team_id is distinct from old.team_id) then
    raise exception 'favorite_definitive' using errcode = '23514';
  end if;
  return new;
end;
$$;


--

CREATE FUNCTION velo.late_joker_used_elsewhere(p_user_id uuid, p_race_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select exists (
    select 1
      from predictions p
      join races r on r.id = p.race_id
      join races target on target.id = p_race_id
     where p.user_id = p_user_id
       and p.late_joker
       and r.stage_id = target.stage_id
       and p.race_id <> p_race_id
  );
$$;


--

CREATE FUNCTION velo.late_joker_window_open(p_race_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select exists (
    select 1 from races
     where id = p_race_id
       and locks_at <= effective_now()
       and effective_now() < locks_at + interval '1 hour'
       and status <> 'finished'
  );
$$;


--

CREATE FUNCTION velo.next_course_race(p_stage_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select id from races
   where stage_id = p_stage_id
     and format::text <> 'clm_equipes'
     and locks_at > effective_now()
   order by locks_at, id
   limit 1;
$$;


--

CREATE FUNCTION velo.next_individual_race(p_season_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select r.id
    from races r join stages s on s.id = r.stage_id
   where s.season_id = p_season_id
     and s.coefficient <> 2
     and s.counts_in_standings
     and r.format::text not like 'relais%'
     and r.locks_at > effective_now()
   order by r.locks_at, r.id
   limit 1;
$$;


--

CREATE FUNCTION velo.next_race(p_season_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select r.id
    from races r join stages s on s.id = r.stage_id
   where s.season_id = p_season_id
     and r.locks_at > effective_now()
   order by r.locks_at, r.id
   limit 1;
$$;


--

CREATE FUNCTION velo.pepite_is_eligible(p_athlete_id uuid, p_season_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select count(*) > 0 and coalesce(bool_and(value >= 30), false)
  from odds
  where athlete_id = p_athlete_id
    and season_id = p_season_id
    and valid_until is null;
$$;


--

CREATE FUNCTION velo.pepites_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_stage stages%rowtype;
  v_first_lock timestamptz;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if coalesce(current_setting('velopronos.chat_noir', true), '') = 'on' then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.stage_id is distinct from old.stage_id then
    raise exception 'porteur_wrong_course' using errcode = '23514';
  end if;

  select * into v_stage from stages where id = new.stage_id;
  if not found or v_stage.kind::text <> 'grand_tour' then
    raise exception 'porteur_grand_tour_only' using errcode = '23514';
  end if;

  select min(locks_at) into v_first_lock from races where stage_id = new.stage_id;
  if v_first_lock is not null and v_first_lock <= effective_now() then
    raise exception 'porteur_locked' using errcode = '23514';
  end if;

  new.season_id := v_stage.season_id;
  new.bonus_claimed := false;
  new.revealed_race_id := null;
  new.active_from := null;

  if tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id then
    if not velo.porteur_is_eligible(new.athlete_id, new.stage_id) then
      raise exception 'pepite_not_eligible' using errcode = '23514';
    end if;
    select sex into new.sex from athletes where id = new.athlete_id;
    select min(value) into new.odds_at_pick
      from odds
     where athlete_id = new.athlete_id and stage_id = new.stage_id and valid_until is null;
  else
    new.sex := old.sex;
    new.odds_at_pick := old.odds_at_pick;
  end if;

  return new;
end;
$$;


--

CREATE FUNCTION velo.pepites_no_late_delete() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  if coalesce(auth.role(), '') = 'authenticated'
     and exists (select 1 from races where stage_id = old.stage_id and locks_at <= effective_now()) then
    raise exception 'porteur_locked' using errcode = '23514';
  end if;
  return old;
end;
$$;


--

CREATE FUNCTION velo.play_bonus_card(p_card_id uuid, p_race_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_user uuid := auth.uid();
  v_card bonus_cards%rowtype;
  v_race races%rowtype;
  v_type text;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;

  select * into v_card from bonus_cards where id = p_card_id and user_id = v_user for update;
  if not found then raise exception 'card_not_found'; end if;
  if v_card.status <> 'available' then raise exception 'card_already_used'; end if;
  v_type := v_card.card_type::text;
  if v_type not in ('ca_farte', 'fondue', 'aspiration') then raise exception 'card_not_for_a_race'; end if;

  select r.* into v_race from races r where r.id = p_race_id;
  if not found then raise exception 'race_not_found'; end if;
  if v_card.course_id is null or v_card.course_id <> v_race.stage_id then raise exception 'wrong_course'; end if;
  if v_race.locks_at <= effective_now() then raise exception 'race_locked'; end if;
  if v_race.format::text = 'clm_equipes' then raise exception 'individual_races_only'; end if;

  if exists (
    select 1 from bonus_cards c
     where c.user_id = v_user and c.status = 'used' and c.used_on_race_id = p_race_id
       and c.card_type::text = v_type
  ) then raise exception 'one_card_at_a_time'; end if;

  -- Boost et Aspiration ne se cumulent pas sur une même étape.
  if v_type in ('ca_farte', 'aspiration') and exists (
    select 1 from bonus_cards c
     where c.user_id = v_user and c.status = 'used' and c.used_on_race_id = p_race_id
       and c.card_type::text in ('ca_farte', 'aspiration')
  ) then raise exception 'one_card_at_a_time'; end if;

  -- Pas d'Aspiration pendant une Oreillette.
  if v_type = 'aspiration' and exists (
    select 1 from bonus_cards c
     where c.user_id = v_user and c.status = 'used' and c.card_type::text = 'balle_de_pioche'
       and c.used_on_race_id is not null
       and p_race_id in (select quatrieme_choix_window(c.used_on_race_id))
  ) then raise exception 'one_card_at_a_time'; end if;

  update bonus_cards
     set status = 'used', used_at = now(), used_on_race_id = p_race_id
   where id = p_card_id;
end;
$$;


--

CREATE FUNCTION velo.play_chat_noir(p_card_id uuid, p_target text, p_athlete_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_user uuid := auth.uid();
  v_card bonus_cards%rowtype;
  v_course uuid;
  v_old uuid;
  v_deadline timestamptz;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;

  select * into v_card from bonus_cards where id = p_card_id and user_id = v_user for update;
  if not found then raise exception 'card_not_found'; end if;
  if v_card.status <> 'available' then raise exception 'card_already_used'; end if;
  if v_card.card_type::text <> 'chat_noir' then raise exception 'not_a_chat_noir_card'; end if;
  v_course := v_card.course_id;
  if v_course is null then raise exception 'wrong_course'; end if;

  v_deadline := chat_noir_deadline(v_course);
  if v_deadline is not null and v_deadline <= effective_now() then raise exception 'chat_noir_too_late'; end if;

  -- Nouveau coureur : engagé dans la course et pas abandonné.
  if not exists (
    select 1 from stage_riders where stage_id = v_course and athlete_id = p_athlete_id and abandoned_race_id is null
  ) then raise exception 'rider_not_available'; end if;

  if p_target = 'porteur' then
    select athlete_id into v_old from pepites where user_id = v_user and stage_id = v_course and not bonus_claimed for update;
    if v_old is null then raise exception 'nothing_to_replace'; end if;
    if not velo.porteur_is_eligible(p_athlete_id, v_course) then raise exception 'pepite_not_eligible'; end if;
  elsif p_target = 'equipe' then
    raise exception 'nothing_to_replace';
  else
    select athlete_id into v_old from course_predictions where user_id = v_user and stage_id = v_course and jersey::text = p_target for update;
    if v_old is null then raise exception 'nothing_to_replace'; end if;
  end if;

  -- Seulement un coureur qui a abandonné.
  if not exists (
    select 1 from stage_riders where stage_id = v_course and athlete_id = v_old and abandoned_race_id is not null
  ) then raise exception 'rider_not_abandoned'; end if;

  if p_target = 'porteur' then
    perform set_config('velopronos.chat_noir', 'on', true);
    update pepites
       set athlete_id = p_athlete_id,
           odds_at_pick = (select min(value) from odds where athlete_id = p_athlete_id and stage_id = v_course and valid_until is null)
     where user_id = v_user and stage_id = v_course;
    perform set_config('velopronos.chat_noir', '', true);
  else
    update course_predictions set athlete_id = p_athlete_id, submitted_at = now()
     where user_id = v_user and stage_id = v_course and jersey::text = p_target;
  end if;

  update bonus_cards set status = 'used', used_at = now(), used_on_stage_id = v_course where id = p_card_id;
end;
$$;


--

CREATE FUNCTION velo.play_stage_card(p_card_id uuid, p_stage_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
declare
  v_user uuid := auth.uid();
  v_card bonus_cards%rowtype;
  v_season uuid;
  v_first_lock timestamptz;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;

  select * into v_card from bonus_cards where id = p_card_id and user_id = v_user for update;
  if not found then raise exception 'card_not_found'; end if;
  if v_card.status <> 'available' then raise exception 'card_already_used'; end if;
  if v_card.card_type::text not in ('fusee', 'gachette') then raise exception 'not_a_stage_card'; end if;

  select season_id into v_season from stages where id = p_stage_id;
  if not found then raise exception 'stage_not_found'; end if;
  if v_season <> v_card.season_id then raise exception 'wrong_season'; end if;
  if not exists (select 1 from races where stage_id = p_stage_id and format::text not like 'relais%') then
    raise exception 'no_individual_race';
  end if;
  select min(locks_at) into v_first_lock from races where stage_id = p_stage_id;
  if v_first_lock <= effective_now() then raise exception 'stage_started'; end if;
  if exists (select 1 from stages where id = p_stage_id and (coefficient = 2 or not counts_in_standings)) then
    raise exception 'no_card_at_championships';
  end if;
  -- Pas de cumul avec un Ça farte déjà posé sur une course de l'étape.
  if exists (
    select 1 from bonus_cards c join races r on r.id = c.used_on_race_id
     where c.user_id = v_user and c.status = 'used' and c.card_type::text = 'ca_farte'
       and r.stage_id = p_stage_id
  ) then raise exception 'not_with_ca_farte'; end if;

  if exists (
    select 1 from bonus_cards c
     where c.user_id = v_user and c.status = 'used' and c.used_on_stage_id = p_stage_id
       and c.card_type = v_card.card_type
  ) then raise exception 'already_on_stage'; end if;

  update bonus_cards
     set status = 'used', used_at = now(), used_on_stage_id = p_stage_id
   where id = p_card_id;
end;
$$;


--

CREATE FUNCTION velo.play_talent_card(p_card_id uuid, p_sex velo.sex, p_athlete_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  raise exception 'card_not_offered';
end;
$$;


--

CREATE FUNCTION velo.porteur_is_eligible(p_athlete_id uuid, p_stage_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select exists (select 1 from stage_riders where stage_id = p_stage_id and athlete_id = p_athlete_id)
     and (select count(*) > 0 and coalesce(bool_and(value >= 30), false)
            from odds
           where athlete_id = p_athlete_id
             and stage_id = p_stage_id
             and valid_until is null);
$$;


--

CREATE FUNCTION velo.predictions_late_joker_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.late_joker is distinct from old.late_joker then
    raise exception 'late_joker_immutable' using errcode = '23514';
  end if;
  if new.late_joker and not velo.late_joker_window_open(new.race_id) then
    raise exception 'late_joker_window_closed' using errcode = '23514';
  end if;
  return new;
end;
$$;


--

CREATE FUNCTION velo.predictions_no_hidden_pepite() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' or new.athlete_ids is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.athlete_ids is not distinct from old.athlete_ids then
    return new;
  end if;

  if exists (
    select 1
      from pepites p
      join races r on r.id = new.race_id
     where p.user_id = new.user_id
       and p.stage_id = r.stage_id
       and not p.bonus_claimed
       and p.athlete_id = any (new.athlete_ids)
  ) then
    raise exception 'hidden_pepite_in_prediction' using errcode = '23514';
  end if;

  return new;
end;
$$;


--

CREATE FUNCTION velo.quatrieme_choix_window(p_race_id uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  with activation as (
    select r.id, r.locks_at, r.stage_id
      from races r join stages s on s.id = r.stage_id
     where r.id = p_race_id and r.format::text <> 'clm_equipes' and s.counts_in_standings
  ),
  candidates as (
    select r.id, row_number() over (order by r.locks_at, (r.id <> a.id)) as n
      from activation a
      join races r on r.stage_id = a.stage_id
     where r.format::text <> 'clm_equipes'
       and r.locks_at >= a.locks_at
  )
  select id from candidates where n <= 3;
$$;


--

CREATE FUNCTION velo.race_is_championship(p_race_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
  select coalesce((
    select s.coefficient = 2 or not s.counts_in_standings
      from races r join stages s on s.id = r.stage_id where r.id = p_race_id
  ), false);
$$;


--

CREATE FUNCTION velo.score_ledger_set_counts_in_standings() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  new.counts_in_standings := coalesce(
    (
      select s.counts_in_standings
        from races r join stages s on s.id = r.stage_id
       where r.id = coalesce(new.race_id, (select q.race_id from bonus_questions q where q.id = new.bonus_question_id))
    ),
    (select s.counts_in_standings from stages s where s.id = new.stage_id),
    true
  );
  return new;
end;
$$;


--

CREATE FUNCTION velo.stages_sync_counts_in_standings() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'velo', 'public'
    AS $$
begin
  if new.counts_in_standings is distinct from old.counts_in_standings then
    update score_ledger l
       set counts_in_standings = new.counts_in_standings
     where l.race_id in (select id from races where stage_id = new.id)
        or l.bonus_question_id in (
             select q.id from bonus_questions q join races r on r.id = q.race_id where r.stage_id = new.id
           )
        or (l.stage_id = new.id and (l.jersey is not null or l.bonus_kind is not null));
  end if;
  return new;
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--

CREATE TABLE velo.athletes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    season_id uuid NOT NULL,
    first_name text NOT NULL,
    last_name text NOT NULL,
    nation_code text NOT NULL,
    sex velo.sex DEFAULT 'H'::velo.sex NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    team_id uuid
);


--

CREATE TABLE velo.bonus_answers (
    question_id uuid NOT NULL,
    user_id uuid NOT NULL,
    option_index smallint NOT NULL,
    answered_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bonus_answers_option_index_check CHECK ((option_index >= 0))
);


--

CREATE TABLE velo.bonus_card_settings (
    season_id uuid NOT NULL,
    card_type text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    available_from timestamp with time zone,
    available_until timestamp with time zone,
    force_unlock boolean DEFAULT false NOT NULL
);


--

CREATE TABLE velo.bonus_cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    season_id uuid NOT NULL,
    card_type velo.bonus_card_type NOT NULL,
    status velo.bonus_card_status DEFAULT 'available'::velo.bonus_card_status NOT NULL,
    earned_at timestamp with time zone DEFAULT now() NOT NULL,
    used_at timestamp with time zone,
    used_on_race_id uuid,
    used_on_stage_id uuid,
    course_id uuid
);


--

CREATE TABLE velo.bonus_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    race_id uuid NOT NULL,
    kind text NOT NULL,
    question text NOT NULL,
    options text[] NOT NULL,
    opens_at timestamp with time zone,
    closes_at timestamp with time zone,
    correct_option smallint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bonus_questions_correct_option_check CHECK ((correct_option >= 0)),
    CONSTRAINT bonus_questions_kind_check CHECK ((kind = ANY (ARRAY['pre_race'::text, 'live'::text]))),
    CONSTRAINT bonus_questions_live_two_options CHECK (((kind = 'pre_race'::text) OR (array_length(options, 1) = 2))),
    CONSTRAINT bonus_questions_options_check CHECK (((array_length(options, 1) >= 2) AND (array_length(options, 1) <= 4))),
    CONSTRAINT bonus_questions_question_check CHECK (((char_length(question) >= 1) AND (char_length(question) <= 300)))
);


--

CREATE TABLE velo.champion_championships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    stage_id uuid NOT NULL,
    nation_code text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    locks_at timestamp with time zone NOT NULL,
    winner_athlete_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

CREATE TABLE velo.champion_predictions (
    user_id uuid NOT NULL,
    championship_id uuid NOT NULL,
    athlete_id uuid NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--

CREATE TABLE velo.course_heart_teams (
    user_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    team_id uuid NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--

CREATE TABLE velo.course_jersey_results (
    stage_id uuid NOT NULL,
    jersey velo.jersey_type NOT NULL,
    rank smallint NOT NULL,
    athlete_id uuid,
    team_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT course_jersey_results_rank_check CHECK (((rank >= 1) AND (rank <= 3))),
    CONSTRAINT course_jersey_results_target_check CHECK ((num_nonnulls(athlete_id, team_id) = 1))
);


--

CREATE TABLE velo.course_predictions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    jersey velo.jersey_type NOT NULL,
    athlete_id uuid,
    team_id uuid,
    corrected_via_chat_noir boolean DEFAULT false NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT course_predictions_target_check CHECK ((((jersey = 'equipe'::velo.jersey_type) AND (team_id IS NOT NULL) AND (athlete_id IS NULL)) OR ((jersey <> 'equipe'::velo.jersey_type) AND (athlete_id IS NOT NULL) AND (team_id IS NULL))))
);


--

CREATE TABLE velo.favorite_teams (
    user_id uuid NOT NULL,
    season_id uuid NOT NULL,
    nation_code text,
    sex velo.sex DEFAULT 'H'::velo.sex NOT NULL,
    team_id uuid
);


--

CREATE TABLE velo.grilled_states (
    user_id uuid NOT NULL,
    athlete_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    grilled boolean DEFAULT true NOT NULL
);


--

CREATE TABLE velo.league_memberships (
    league_id uuid NOT NULL,
    user_id uuid NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL
);


--

CREATE TABLE velo.leagues (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    season_id uuid NOT NULL,
    name text NOT NULL,
    owner_id uuid NOT NULL,
    invite_code text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

CREATE TABLE velo.nations (
    code text NOT NULL,
    name text NOT NULL
);


--

CREATE TABLE velo.notification_sends (
    kind text NOT NULL,
    ref text NOT NULL,
    user_id uuid NOT NULL,
    channel text NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_sends_channel_check CHECK ((channel = ANY (ARRAY['push'::text, 'email'::text]))),
    CONSTRAINT notification_sends_kind_check CHECK ((kind = ANY (ARRAY['reminder'::text, 'results'::text, 'weekly'::text, 'guest_results'::text])))
);


--

CREATE TABLE velo.odds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    season_id uuid NOT NULL,
    format velo.odds_format NOT NULL,
    athlete_id uuid,
    nation_code text,
    nation_sex velo.sex,
    value integer NOT NULL,
    valid_from timestamp with time zone DEFAULT now() NOT NULL,
    valid_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    stage_id uuid,
    team_id uuid,
    CONSTRAINT odds_target_check CHECK (((num_nonnulls(athlete_id, nation_code, team_id) = 1) AND (((athlete_id IS NOT NULL) AND (nation_sex IS NULL)) OR ((nation_code IS NOT NULL) AND (format = ANY (ARRAY['meilleure_nation'::velo.odds_format, 'relais_h'::velo.odds_format, 'relais_f'::velo.odds_format, 'relais_mixte'::velo.odds_format, 'relais_mixte_simple'::velo.odds_format])) AND (((format = ANY (ARRAY['meilleure_nation'::velo.odds_format, 'relais_h'::velo.odds_format, 'relais_f'::velo.odds_format])) AND (nation_sex IS NOT NULL)) OR ((format = ANY (ARRAY['relais_mixte'::velo.odds_format, 'relais_mixte_simple'::velo.odds_format])) AND (nation_sex IS NULL)))) OR ((team_id IS NOT NULL) AND (nation_sex IS NULL) AND (format = ANY (ARRAY['clm_equipes'::velo.odds_format, 'meilleure_equipe'::velo.odds_format])))))),
    CONSTRAINT odds_value_check CHECK ((value > 0))
);


--

CREATE TABLE velo.pepites (
    user_id uuid NOT NULL,
    season_id uuid NOT NULL,
    athlete_id uuid NOT NULL,
    odds_at_pick integer NOT NULL,
    bonus_claimed boolean DEFAULT false NOT NULL,
    sex velo.sex NOT NULL,
    revealed_race_id uuid,
    active_from timestamp with time zone,
    stage_id uuid NOT NULL
);


--

CREATE TABLE velo.predictions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    race_id uuid NOT NULL,
    athlete_ids uuid[],
    nation_code text,
    bonus_x2_used boolean DEFAULT false NOT NULL,
    bonus_card_used text,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    bonus_card_target_athlete_id uuid,
    team_ids uuid[],
    late_joker boolean DEFAULT false NOT NULL
);


--

CREATE TABLE velo.race_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    race_id uuid NOT NULL,
    athlete_id uuid,
    nation_code text,
    rank smallint NOT NULL,
    time_gap_seconds numeric,
    penalty_laps smallint DEFAULT 0,
    is_fusee boolean DEFAULT false NOT NULL,
    is_gachette boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    shootings smallint[],
    ski_rank smallint,
    team_id uuid,
    CONSTRAINT race_results_rank_check CHECK ((rank > 0)),
    CONSTRAINT race_results_target_check CHECK ((num_nonnulls(athlete_id, nation_code, team_id) = 1))
);


--

CREATE TABLE velo.race_start_lists (
    race_id uuid NOT NULL,
    athlete_id uuid NOT NULL,
    start_position smallint NOT NULL,
    bib smallint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT race_start_lists_start_position_check CHECK ((start_position > 0))
);


--

CREATE TABLE velo.races (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    stage_id uuid NOT NULL,
    sex velo.sex,
    format velo.race_format NOT NULL,
    locks_at timestamp with time zone NOT NULL,
    special_rule velo.special_rule,
    status velo.race_status DEFAULT 'upcoming'::velo.race_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    opinion text,
    stage_number smallint,
    start_city text,
    end_city text,
    distance_km numeric,
    elevation_m integer,
    combatif_athlete_id uuid,
    country_code text,
    profile_image_url text
);


--

CREATE TABLE velo.score_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    season_id uuid NOT NULL,
    race_id uuid,
    season_prediction_category velo.season_prediction_category,
    points numeric NOT NULL,
    breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    bonus_question_id uuid,
    counts_in_standings boolean DEFAULT true NOT NULL,
    stage_id uuid,
    jersey velo.jersey_type,
    bonus_kind text,
    CONSTRAINT score_ledger_bonus_kind_check CHECK (((bonus_kind IS NULL) OR (bonus_kind = 'champions'::text))),
    CONSTRAINT score_ledger_source_check CHECK (((num_nonnulls(race_id, season_prediction_category, bonus_question_id, jersey, bonus_kind) = 1) AND ((jersey IS NULL) OR (stage_id IS NOT NULL)) AND ((bonus_kind IS NULL) OR (stage_id IS NOT NULL))))
);


--

CREATE TABLE velo.season_predictions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    season_id uuid NOT NULL,
    category velo.season_prediction_category NOT NULL,
    athlete_id uuid,
    nation_code text,
    corrected_via_chat_noir boolean DEFAULT false NOT NULL,
    locked_at timestamp with time zone
);


--

CREATE TABLE velo.seasons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    label text NOT NULL,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    status velo.season_status DEFAULT 'preparation'::velo.season_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    jokers_applied boolean DEFAULT false NOT NULL,
    startlist_priority_site text
);


--

CREATE TABLE velo.stage_riders (
    stage_id uuid NOT NULL,
    athlete_id uuid NOT NULL,
    bib smallint,
    abandoned_race_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

CREATE TABLE velo.stages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    season_id uuid NOT NULL,
    location text NOT NULL,
    country_code text NOT NULL,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    coefficient smallint DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    counts_in_standings boolean DEFAULT true NOT NULL,
    label text,
    name text,
    kind velo.course_kind DEFAULT 'one_day'::velo.course_kind NOT NULL,
    category velo.course_category,
    jersey_color text,
    jerseys velo.jersey_type[] DEFAULT '{}'::velo.jersey_type[] NOT NULL,
    rest_days date[] DEFAULT '{}'::date[] NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    champions_scale integer[] DEFAULT '{0,50,120,220,350,500,700,950,1250,1600,2000}'::integer[] NOT NULL,
    champions_closed_at timestamp with time zone,
    startlist_url text,
    startlist_auto boolean DEFAULT true NOT NULL,
    startlist_synced_at timestamp with time zone,
    startlist_report text,
    points_jersey_color text,
    mountain_jersey_color text,
    CONSTRAINT stages_coefficient_check CHECK ((coefficient = ANY (ARRAY[1, 2]))),
    CONSTRAINT stages_mountain_jersey_color_check CHECK (((mountain_jersey_color IS NULL) OR (mountain_jersey_color = ANY (ARRAY['pois_rouges'::text, 'pois_bleus'::text, 'bleu'::text])))),
    CONSTRAINT stages_points_jersey_color_check CHECK (((points_jersey_color IS NULL) OR (points_jersey_color = ANY (ARRAY['vert'::text, 'cyclamen'::text]))))
);


--

CREATE TABLE velo.streak_counters (
    user_id uuid NOT NULL,
    season_id uuid NOT NULL,
    current_streak integer DEFAULT 0 NOT NULL,
    cards_earned integer DEFAULT 0 NOT NULL,
    stage_id uuid NOT NULL
);


--

CREATE TABLE velo.teams (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    season_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    nation_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--

ALTER TABLE ONLY velo.athletes
    ADD CONSTRAINT athletes_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.bonus_answers
    ADD CONSTRAINT bonus_answers_pkey PRIMARY KEY (question_id, user_id);


--

ALTER TABLE ONLY velo.bonus_card_settings
    ADD CONSTRAINT bonus_card_settings_pkey PRIMARY KEY (season_id, card_type);


--

ALTER TABLE ONLY velo.bonus_cards
    ADD CONSTRAINT bonus_cards_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.bonus_questions
    ADD CONSTRAINT bonus_questions_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.champion_championships
    ADD CONSTRAINT champion_championships_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.champion_championships
    ADD CONSTRAINT champion_championships_stage_id_nation_code_key UNIQUE (stage_id, nation_code);


--

ALTER TABLE ONLY velo.champion_predictions
    ADD CONSTRAINT champion_predictions_pkey PRIMARY KEY (user_id, championship_id);


--

ALTER TABLE ONLY velo.course_heart_teams
    ADD CONSTRAINT course_heart_teams_pkey PRIMARY KEY (user_id, stage_id);


--

ALTER TABLE ONLY velo.course_jersey_results
    ADD CONSTRAINT course_jersey_results_pkey PRIMARY KEY (stage_id, jersey, rank);


--

ALTER TABLE ONLY velo.course_predictions
    ADD CONSTRAINT course_predictions_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.course_predictions
    ADD CONSTRAINT course_predictions_user_id_stage_id_jersey_key UNIQUE (user_id, stage_id, jersey);


--

ALTER TABLE ONLY velo.favorite_teams
    ADD CONSTRAINT favorite_teams_pkey PRIMARY KEY (user_id, season_id);


--

ALTER TABLE ONLY velo.grilled_states
    ADD CONSTRAINT grilled_states_pkey PRIMARY KEY (user_id, athlete_id, stage_id);


--

ALTER TABLE ONLY velo.league_memberships
    ADD CONSTRAINT league_memberships_pkey PRIMARY KEY (league_id, user_id);


--

ALTER TABLE ONLY velo.leagues
    ADD CONSTRAINT leagues_invite_code_key UNIQUE (invite_code);


--

ALTER TABLE ONLY velo.leagues
    ADD CONSTRAINT leagues_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.nations
    ADD CONSTRAINT nations_pkey PRIMARY KEY (code);


--

ALTER TABLE ONLY velo.notification_sends
    ADD CONSTRAINT notification_sends_pkey PRIMARY KEY (kind, ref, user_id, channel);


--

ALTER TABLE ONLY velo.odds
    ADD CONSTRAINT odds_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.pepites
    ADD CONSTRAINT pepites_pkey PRIMARY KEY (user_id, stage_id);


--

ALTER TABLE ONLY velo.predictions
    ADD CONSTRAINT predictions_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.predictions
    ADD CONSTRAINT predictions_user_id_race_id_key UNIQUE (user_id, race_id);


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_race_id_athlete_id_key UNIQUE (race_id, athlete_id);


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_race_id_nation_code_key UNIQUE (race_id, nation_code);


--

ALTER TABLE ONLY velo.race_start_lists
    ADD CONSTRAINT race_start_lists_pkey PRIMARY KEY (race_id, athlete_id);


--

ALTER TABLE ONLY velo.races
    ADD CONSTRAINT races_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_user_bonus_question_unique UNIQUE (user_id, bonus_question_id);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_user_race_unique UNIQUE (user_id, race_id);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_user_season_category_unique UNIQUE (user_id, season_id, season_prediction_category);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_user_stage_bonus_unique UNIQUE (user_id, stage_id, bonus_kind);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_user_stage_jersey_unique UNIQUE (user_id, stage_id, jersey);


--

ALTER TABLE ONLY velo.season_predictions
    ADD CONSTRAINT season_predictions_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.season_predictions
    ADD CONSTRAINT season_predictions_user_id_season_id_category_key UNIQUE (user_id, season_id, category);


--

ALTER TABLE ONLY velo.seasons
    ADD CONSTRAINT seasons_label_key UNIQUE (label);


--

ALTER TABLE ONLY velo.seasons
    ADD CONSTRAINT seasons_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.stage_riders
    ADD CONSTRAINT stage_riders_pkey PRIMARY KEY (stage_id, athlete_id);


--

ALTER TABLE ONLY velo.stages
    ADD CONSTRAINT stages_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.streak_counters
    ADD CONSTRAINT streak_counters_pkey PRIMARY KEY (user_id, stage_id);


--

ALTER TABLE ONLY velo.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);


--

ALTER TABLE ONLY velo.teams
    ADD CONSTRAINT teams_season_id_code_key UNIQUE (season_id, code);


--

CREATE INDEX idx_athletes_season ON velo.athletes USING btree (season_id);


--

CREATE INDEX idx_bonus_cards_course ON velo.bonus_cards USING btree (user_id, course_id);


--

CREATE INDEX idx_bonus_questions_live_open ON velo.bonus_questions USING btree (closes_at) WHERE (kind = 'live'::text);


--

CREATE INDEX idx_bonus_questions_race ON velo.bonus_questions USING btree (race_id);


--

CREATE INDEX idx_champion_championships_stage ON velo.champion_championships USING btree (stage_id);


--

CREATE INDEX idx_odds_athlete_current ON velo.odds USING btree (athlete_id, format) WHERE (valid_until IS NULL);


--

CREATE INDEX idx_odds_nation_current ON velo.odds USING btree (nation_code, nation_sex) WHERE ((valid_until IS NULL) AND (format = 'meilleure_nation'::velo.odds_format));


--

CREATE INDEX idx_odds_stage_current ON velo.odds USING btree (stage_id, format) WHERE (valid_until IS NULL);


--

CREATE INDEX idx_predictions_race ON velo.predictions USING btree (race_id);


--

CREATE INDEX idx_predictions_user ON velo.predictions USING btree (user_id);


--

CREATE INDEX idx_race_results_race ON velo.race_results USING btree (race_id);


--

CREATE INDEX idx_races_locks_at ON velo.races USING btree (locks_at);


--

CREATE INDEX idx_races_stage ON velo.races USING btree (stage_id);


--

CREATE INDEX idx_score_ledger_user_season ON velo.score_ledger USING btree (user_id, season_id);


--

CREATE INDEX idx_stage_riders_athlete ON velo.stage_riders USING btree (athlete_id);


--

CREATE INDEX idx_stages_season ON velo.stages USING btree (season_id);


--

CREATE UNIQUE INDEX odds_athlete_current_unique ON velo.odds USING btree (season_id, stage_id, format, athlete_id) NULLS NOT DISTINCT WHERE ((valid_until IS NULL) AND (athlete_id IS NOT NULL));


--

CREATE UNIQUE INDEX odds_nation_current_unique ON velo.odds USING btree (season_id, format, nation_code, nation_sex) WHERE ((valid_until IS NULL) AND (nation_code IS NOT NULL));


--

CREATE UNIQUE INDEX odds_team_current_unique ON velo.odds USING btree (season_id, stage_id, format, team_id) NULLS NOT DISTINCT WHERE ((valid_until IS NULL) AND (team_id IS NOT NULL));


--

CREATE UNIQUE INDEX race_results_race_team_key ON velo.race_results USING btree (race_id, team_id);


--

CREATE UNIQUE INDEX races_stage_number_unique ON velo.races USING btree (stage_id, stage_number) WHERE (stage_number IS NOT NULL);


--

CREATE UNIQUE INDEX stages_season_name_unique ON velo.stages USING btree (season_id, lower(name)) WHERE (name IS NOT NULL);


--

CREATE TRIGGER favorite_teams_fill_only BEFORE UPDATE ON velo.favorite_teams FOR EACH ROW EXECUTE FUNCTION velo.favorite_teams_fill_only();


--

CREATE TRIGGER pepites_check BEFORE INSERT OR UPDATE ON velo.pepites FOR EACH ROW EXECUTE FUNCTION velo.pepites_check();


--

CREATE TRIGGER pepites_no_late_delete BEFORE DELETE ON velo.pepites FOR EACH ROW EXECUTE FUNCTION velo.pepites_no_late_delete();


--

CREATE TRIGGER predictions_late_joker_check BEFORE INSERT OR UPDATE ON velo.predictions FOR EACH ROW EXECUTE FUNCTION velo.predictions_late_joker_check();


--

CREATE TRIGGER predictions_no_hidden_pepite BEFORE INSERT OR UPDATE ON velo.predictions FOR EACH ROW EXECUTE FUNCTION velo.predictions_no_hidden_pepite();


--

CREATE TRIGGER score_ledger_counts_in_standings BEFORE INSERT OR UPDATE ON velo.score_ledger FOR EACH ROW EXECUTE FUNCTION velo.score_ledger_set_counts_in_standings();


--

CREATE TRIGGER stages_counts_in_standings AFTER UPDATE OF counts_in_standings ON velo.stages FOR EACH ROW EXECUTE FUNCTION velo.stages_sync_counts_in_standings();


--

ALTER TABLE ONLY velo.athletes
    ADD CONSTRAINT athletes_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.athletes
    ADD CONSTRAINT athletes_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.athletes
    ADD CONSTRAINT athletes_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.bonus_answers
    ADD CONSTRAINT bonus_answers_question_id_fkey FOREIGN KEY (question_id) REFERENCES velo.bonus_questions(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.bonus_answers
    ADD CONSTRAINT bonus_answers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.bonus_card_settings
    ADD CONSTRAINT bonus_card_settings_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.bonus_cards
    ADD CONSTRAINT bonus_cards_course_id_fkey FOREIGN KEY (course_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.bonus_cards
    ADD CONSTRAINT bonus_cards_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.bonus_cards
    ADD CONSTRAINT bonus_cards_used_on_race_id_fkey FOREIGN KEY (used_on_race_id) REFERENCES velo.races(id);


--

ALTER TABLE ONLY velo.bonus_cards
    ADD CONSTRAINT bonus_cards_used_on_stage_id_fkey FOREIGN KEY (used_on_stage_id) REFERENCES velo.stages(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.bonus_cards
    ADD CONSTRAINT bonus_cards_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.bonus_questions
    ADD CONSTRAINT bonus_questions_race_id_fkey FOREIGN KEY (race_id) REFERENCES velo.races(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.champion_championships
    ADD CONSTRAINT champion_championships_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.champion_championships
    ADD CONSTRAINT champion_championships_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.champion_championships
    ADD CONSTRAINT champion_championships_winner_athlete_id_fkey FOREIGN KEY (winner_athlete_id) REFERENCES velo.athletes(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.champion_predictions
    ADD CONSTRAINT champion_predictions_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.champion_predictions
    ADD CONSTRAINT champion_predictions_championship_id_fkey FOREIGN KEY (championship_id) REFERENCES velo.champion_championships(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.champion_predictions
    ADD CONSTRAINT champion_predictions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.course_heart_teams
    ADD CONSTRAINT course_heart_teams_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.course_heart_teams
    ADD CONSTRAINT course_heart_teams_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.course_heart_teams
    ADD CONSTRAINT course_heart_teams_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.course_jersey_results
    ADD CONSTRAINT course_jersey_results_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id);


--

ALTER TABLE ONLY velo.course_jersey_results
    ADD CONSTRAINT course_jersey_results_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.course_jersey_results
    ADD CONSTRAINT course_jersey_results_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id);


--

ALTER TABLE ONLY velo.course_predictions
    ADD CONSTRAINT course_predictions_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id);


--

ALTER TABLE ONLY velo.course_predictions
    ADD CONSTRAINT course_predictions_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.course_predictions
    ADD CONSTRAINT course_predictions_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id);


--

ALTER TABLE ONLY velo.course_predictions
    ADD CONSTRAINT course_predictions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.favorite_teams
    ADD CONSTRAINT favorite_teams_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.favorite_teams
    ADD CONSTRAINT favorite_teams_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.favorite_teams
    ADD CONSTRAINT favorite_teams_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.favorite_teams
    ADD CONSTRAINT favorite_teams_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.grilled_states
    ADD CONSTRAINT grilled_states_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.grilled_states
    ADD CONSTRAINT grilled_states_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.grilled_states
    ADD CONSTRAINT grilled_states_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.league_memberships
    ADD CONSTRAINT league_memberships_league_id_fkey FOREIGN KEY (league_id) REFERENCES velo.leagues(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.league_memberships
    ADD CONSTRAINT league_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.leagues
    ADD CONSTRAINT leagues_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id);


--

ALTER TABLE ONLY velo.leagues
    ADD CONSTRAINT leagues_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.notification_sends
    ADD CONSTRAINT notification_sends_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.odds
    ADD CONSTRAINT odds_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.odds
    ADD CONSTRAINT odds_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.odds
    ADD CONSTRAINT odds_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.odds
    ADD CONSTRAINT odds_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.odds
    ADD CONSTRAINT odds_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.pepites
    ADD CONSTRAINT pepites_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id);


--

ALTER TABLE ONLY velo.pepites
    ADD CONSTRAINT pepites_revealed_race_id_fkey FOREIGN KEY (revealed_race_id) REFERENCES velo.races(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.pepites
    ADD CONSTRAINT pepites_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.pepites
    ADD CONSTRAINT pepites_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.pepites
    ADD CONSTRAINT pepites_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.predictions
    ADD CONSTRAINT predictions_bonus_card_target_athlete_id_fkey FOREIGN KEY (bonus_card_target_athlete_id) REFERENCES velo.athletes(id);


--

ALTER TABLE ONLY velo.predictions
    ADD CONSTRAINT predictions_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.predictions
    ADD CONSTRAINT predictions_race_id_fkey FOREIGN KEY (race_id) REFERENCES velo.races(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.predictions
    ADD CONSTRAINT predictions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id);


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_race_id_fkey FOREIGN KEY (race_id) REFERENCES velo.races(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.race_results
    ADD CONSTRAINT race_results_team_id_fkey FOREIGN KEY (team_id) REFERENCES velo.teams(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.race_start_lists
    ADD CONSTRAINT race_start_lists_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.race_start_lists
    ADD CONSTRAINT race_start_lists_race_id_fkey FOREIGN KEY (race_id) REFERENCES velo.races(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.races
    ADD CONSTRAINT races_combatif_athlete_id_fkey FOREIGN KEY (combatif_athlete_id) REFERENCES velo.athletes(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.races
    ADD CONSTRAINT races_country_code_fkey FOREIGN KEY (country_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.races
    ADD CONSTRAINT races_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_bonus_question_id_fkey FOREIGN KEY (bonus_question_id) REFERENCES velo.bonus_questions(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_race_id_fkey FOREIGN KEY (race_id) REFERENCES velo.races(id);


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.score_ledger
    ADD CONSTRAINT score_ledger_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.season_predictions
    ADD CONSTRAINT season_predictions_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id);


--

ALTER TABLE ONLY velo.season_predictions
    ADD CONSTRAINT season_predictions_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.season_predictions
    ADD CONSTRAINT season_predictions_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.season_predictions
    ADD CONSTRAINT season_predictions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.stage_riders
    ADD CONSTRAINT stage_riders_abandoned_race_id_fkey FOREIGN KEY (abandoned_race_id) REFERENCES velo.races(id) ON DELETE SET NULL;


--

ALTER TABLE ONLY velo.stage_riders
    ADD CONSTRAINT stage_riders_athlete_id_fkey FOREIGN KEY (athlete_id) REFERENCES velo.athletes(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.stage_riders
    ADD CONSTRAINT stage_riders_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.stages
    ADD CONSTRAINT stages_country_code_fkey FOREIGN KEY (country_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.stages
    ADD CONSTRAINT stages_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.streak_counters
    ADD CONSTRAINT streak_counters_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.streak_counters
    ADD CONSTRAINT streak_counters_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES velo.stages(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.streak_counters
    ADD CONSTRAINT streak_counters_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--

ALTER TABLE ONLY velo.teams
    ADD CONSTRAINT teams_nation_code_fkey FOREIGN KEY (nation_code) REFERENCES velo.nations(code);


--

ALTER TABLE ONLY velo.teams
    ADD CONSTRAINT teams_season_id_fkey FOREIGN KEY (season_id) REFERENCES velo.seasons(id) ON DELETE CASCADE;


--

ALTER TABLE velo.athletes ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "athletes: read all" ON velo.athletes FOR SELECT USING (true);


--

ALTER TABLE velo.bonus_answers ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "bonus_answers: read own" ON velo.bonus_answers FOR SELECT USING ((auth.uid() = user_id));


--

ALTER TABLE velo.bonus_card_settings ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "bonus_card_settings: read all" ON velo.bonus_card_settings FOR SELECT USING (true);


--

ALTER TABLE velo.bonus_cards ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "bonus_cards: read all" ON velo.bonus_cards FOR SELECT USING (true);


--

ALTER TABLE velo.bonus_questions ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "bonus_questions: read published" ON velo.bonus_questions FOR SELECT USING (((kind = 'pre_race'::text) OR (opens_at IS NOT NULL)));


--

ALTER TABLE velo.champion_championships ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "champion_championships: read all" ON velo.champion_championships FOR SELECT USING (true);


--

ALTER TABLE velo.champion_predictions ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "champion_predictions: delete own" ON velo.champion_predictions FOR DELETE USING (((auth.uid() = user_id) AND velo.champion_championship_open(championship_id)));


--

CREATE POLICY "champion_predictions: insert own" ON velo.champion_predictions FOR INSERT WITH CHECK (((auth.uid() = user_id) AND velo.champion_championship_open(championship_id)));


--

CREATE POLICY "champion_predictions: no guest delete" ON velo.champion_predictions AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "champion_predictions: no guest insert" ON velo.champion_predictions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "champion_predictions: no guest update" ON velo.champion_predictions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "champion_predictions: read" ON velo.champion_predictions FOR SELECT USING (((auth.uid() = user_id) OR (NOT velo.champion_championship_open(championship_id))));


--

CREATE POLICY "champion_predictions: update own" ON velo.champion_predictions FOR UPDATE USING (((auth.uid() = user_id) AND velo.champion_championship_open(championship_id))) WITH CHECK (((auth.uid() = user_id) AND velo.champion_championship_open(championship_id)));


--

ALTER TABLE velo.course_heart_teams ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "course_heart_teams: delete own" ON velo.course_heart_teams FOR DELETE USING (((auth.uid() = user_id) AND velo.course_heart_team_open(stage_id)));


--

CREATE POLICY "course_heart_teams: insert own" ON velo.course_heart_teams FOR INSERT WITH CHECK (((auth.uid() = user_id) AND velo.course_heart_team_open(stage_id)));


--

CREATE POLICY "course_heart_teams: no guest delete" ON velo.course_heart_teams AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "course_heart_teams: no guest insert" ON velo.course_heart_teams AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "course_heart_teams: no guest update" ON velo.course_heart_teams AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "course_heart_teams: read all" ON velo.course_heart_teams FOR SELECT USING (true);


--

CREATE POLICY "course_heart_teams: update own" ON velo.course_heart_teams FOR UPDATE USING (((auth.uid() = user_id) AND velo.course_heart_team_open(stage_id))) WITH CHECK (((auth.uid() = user_id) AND velo.course_heart_team_open(stage_id)));


--

ALTER TABLE velo.course_jersey_results ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "course_jersey_results: read all" ON velo.course_jersey_results FOR SELECT USING (true);


--

ALTER TABLE velo.course_predictions ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "course_predictions: delete own before start" ON velo.course_predictions FOR DELETE USING (((auth.uid() = user_id) AND (NOT (EXISTS ( SELECT 1
   FROM velo.races r
  WHERE ((r.stage_id = course_predictions.stage_id) AND (r.locks_at <= velo.effective_now())))))));


--

CREATE POLICY "course_predictions: insert own before start" ON velo.course_predictions FOR INSERT WITH CHECK (((auth.uid() = user_id) AND (NOT (EXISTS ( SELECT 1
   FROM velo.races r
  WHERE ((r.stage_id = course_predictions.stage_id) AND (r.locks_at <= velo.effective_now())))))));


--

CREATE POLICY "course_predictions: no guest delete" ON velo.course_predictions AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "course_predictions: no guest insert" ON velo.course_predictions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "course_predictions: no guest update" ON velo.course_predictions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "course_predictions: read own or started" ON velo.course_predictions FOR SELECT USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM velo.races r
  WHERE ((r.stage_id = course_predictions.stage_id) AND (r.locks_at <= now()))))));


--

CREATE POLICY "course_predictions: update own before start" ON velo.course_predictions FOR UPDATE USING (((auth.uid() = user_id) AND (NOT (EXISTS ( SELECT 1
   FROM velo.races r
  WHERE ((r.stage_id = course_predictions.stage_id) AND (r.locks_at <= velo.effective_now()))))))) WITH CHECK ((auth.uid() = user_id));


--

ALTER TABLE velo.favorite_teams ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "favorite_teams: fill own" ON velo.favorite_teams FOR UPDATE USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--

CREATE POLICY "favorite_teams: insert own" ON velo.favorite_teams FOR INSERT WITH CHECK ((auth.uid() = user_id));


--

CREATE POLICY "favorite_teams: no guest delete" ON velo.favorite_teams AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "favorite_teams: no guest insert" ON velo.favorite_teams AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "favorite_teams: no guest update" ON velo.favorite_teams AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "favorite_teams: read all" ON velo.favorite_teams FOR SELECT USING (true);


--

CREATE POLICY "favorite_teams: read own" ON velo.favorite_teams FOR SELECT USING ((auth.uid() = user_id));


--

ALTER TABLE velo.grilled_states ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "grilled_states: read own" ON velo.grilled_states FOR SELECT USING ((auth.uid() = user_id));


--

CREATE POLICY "grilled_states: write own" ON velo.grilled_states USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--

ALTER TABLE velo.league_memberships ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "league_memberships: join self" ON velo.league_memberships FOR INSERT WITH CHECK ((auth.uid() = user_id));


--

CREATE POLICY "league_memberships: no guest delete" ON velo.league_memberships AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "league_memberships: no guest insert" ON velo.league_memberships AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "league_memberships: no guest update" ON velo.league_memberships AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "league_memberships: read all" ON velo.league_memberships FOR SELECT USING (true);


--

ALTER TABLE velo.leagues ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "leagues: insert own" ON velo.leagues FOR INSERT WITH CHECK ((auth.uid() = owner_id));


--

CREATE POLICY "leagues: no guest delete" ON velo.leagues AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "leagues: no guest insert" ON velo.leagues AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "leagues: no guest update" ON velo.leagues AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "leagues: read all" ON velo.leagues FOR SELECT USING (true);


--

ALTER TABLE velo.nations ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "nations: read all" ON velo.nations FOR SELECT USING (true);


--

ALTER TABLE velo.notification_sends ENABLE ROW LEVEL SECURITY;

--

ALTER TABLE velo.odds ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "odds: read all" ON velo.odds FOR SELECT USING (true);


--

ALTER TABLE velo.pepites ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "pepites: no guest delete" ON velo.pepites AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "pepites: no guest insert" ON velo.pepites AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "pepites: no guest update" ON velo.pepites AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "pepites: read all once revealed" ON velo.pepites FOR SELECT USING (bonus_claimed);


--

CREATE POLICY "pepites: read own" ON velo.pepites FOR SELECT USING ((auth.uid() = user_id));


--

CREATE POLICY "pepites: write own" ON velo.pepites USING ((auth.uid() = user_id));


--

ALTER TABLE velo.predictions ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "predictions: insert own before lock" ON velo.predictions FOR INSERT WITH CHECK (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM velo.races
  WHERE ((races.id = predictions.race_id) AND (races.locks_at > velo.effective_now()))))));


--

CREATE POLICY "predictions: insert own late joker" ON velo.predictions FOR INSERT WITH CHECK (((auth.uid() = user_id) AND late_joker AND (NOT bonus_x2_used) AND velo.late_joker_window_open(race_id) AND (NOT velo.late_joker_used_elsewhere(user_id, race_id))));


--

CREATE POLICY "predictions: no guest delete" ON velo.predictions AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "predictions: no guest insert" ON velo.predictions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "predictions: no guest update" ON velo.predictions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "predictions: read all after lock" ON velo.predictions FOR SELECT USING ((EXISTS ( SELECT 1
   FROM velo.races
  WHERE ((races.id = predictions.race_id) AND (races.locks_at <= velo.effective_now())))));


--

CREATE POLICY "predictions: read own" ON velo.predictions FOR SELECT USING ((auth.uid() = user_id));


--

CREATE POLICY "predictions: update own before lock" ON velo.predictions FOR UPDATE USING (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM velo.races
  WHERE ((races.id = predictions.race_id) AND (races.locks_at > velo.effective_now()))))));


--

CREATE POLICY "predictions: update own late joker" ON velo.predictions FOR UPDATE USING (((auth.uid() = user_id) AND late_joker AND velo.late_joker_window_open(race_id))) WITH CHECK (((auth.uid() = user_id) AND late_joker AND (NOT bonus_x2_used)));


--

ALTER TABLE velo.race_results ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "race_results: read all" ON velo.race_results FOR SELECT USING (true);


--

ALTER TABLE velo.race_start_lists ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "race_start_lists: read all" ON velo.race_start_lists FOR SELECT USING (true);


--

ALTER TABLE velo.races ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "races: read all" ON velo.races FOR SELECT USING (true);


--

ALTER TABLE velo.score_ledger ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "score_ledger: read all" ON velo.score_ledger FOR SELECT USING (true);


--

ALTER TABLE velo.season_predictions ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "season_predictions: no guest delete" ON velo.season_predictions AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "season_predictions: no guest insert" ON velo.season_predictions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT public.is_guest()));


--

CREATE POLICY "season_predictions: no guest update" ON velo.season_predictions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT public.is_guest()));


--

CREATE POLICY "season_predictions: read all after season start" ON velo.season_predictions FOR SELECT USING ((EXISTS ( SELECT 1
   FROM velo.seasons
  WHERE ((seasons.id = season_predictions.season_id) AND (seasons.starts_on <= (velo.effective_now())::date)))));


--

CREATE POLICY "season_predictions: read own" ON velo.season_predictions FOR SELECT USING ((auth.uid() = user_id));


--

CREATE POLICY "season_predictions: write own" ON velo.season_predictions USING ((auth.uid() = user_id));


--

ALTER TABLE velo.seasons ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "seasons: read all" ON velo.seasons FOR SELECT USING (true);


--

ALTER TABLE velo.stage_riders ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "stage_riders: read all" ON velo.stage_riders FOR SELECT USING (true);


--

ALTER TABLE velo.stages ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "stages: read all" ON velo.stages FOR SELECT USING (true);


--

ALTER TABLE velo.streak_counters ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "streak_counters: read all" ON velo.streak_counters FOR SELECT USING (true);


--

ALTER TABLE velo.teams ENABLE ROW LEVEL SECURITY;

--

CREATE POLICY "teams: read all" ON velo.teams FOR SELECT USING (true);


--

REVOKE ALL ON FUNCTION velo.answer_bonus_question(p_question_id uuid, p_option integer) FROM PUBLIC;
GRANT ALL ON FUNCTION velo.answer_bonus_question(p_question_id uuid, p_option integer) TO anon;
GRANT ALL ON FUNCTION velo.answer_bonus_question(p_question_id uuid, p_option integer) TO authenticated;
GRANT ALL ON FUNCTION velo.answer_bonus_question(p_question_id uuid, p_option integer) TO service_role;


--

GRANT ALL ON FUNCTION velo.bonus_card_offered(p_season_id uuid, p_card_type text) TO anon;
GRANT ALL ON FUNCTION velo.bonus_card_offered(p_season_id uuid, p_card_type text) TO authenticated;
GRANT ALL ON FUNCTION velo.bonus_card_offered(p_season_id uuid, p_card_type text) TO service_role;


--

GRANT ALL ON FUNCTION velo.bonus_card_unlocked(p_season_id uuid, p_card_type text) TO anon;
GRANT ALL ON FUNCTION velo.bonus_card_unlocked(p_season_id uuid, p_card_type text) TO authenticated;
GRANT ALL ON FUNCTION velo.bonus_card_unlocked(p_season_id uuid, p_card_type text) TO service_role;


--

GRANT ALL ON FUNCTION velo.champion_championship_open(p_championship_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.champion_championship_open(p_championship_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.champion_championship_open(p_championship_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.chat_noir_deadline(p_stage_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.chat_noir_deadline(p_stage_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.chat_noir_deadline(p_stage_id uuid) TO service_role;


--

REVOKE ALL ON FUNCTION velo.claim_course_card(p_stage_id uuid, p_card_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION velo.claim_course_card(p_stage_id uuid, p_card_type text) TO anon;
GRANT ALL ON FUNCTION velo.claim_course_card(p_stage_id uuid, p_card_type text) TO authenticated;
GRANT ALL ON FUNCTION velo.claim_course_card(p_stage_id uuid, p_card_type text) TO service_role;


--

GRANT ALL ON FUNCTION velo.course_heart_team_open(p_stage_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.course_heart_team_open(p_stage_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.course_heart_team_open(p_stage_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.effective_now() TO anon;
GRANT ALL ON FUNCTION velo.effective_now() TO authenticated;
GRANT ALL ON FUNCTION velo.effective_now() TO service_role;


--

GRANT ALL ON FUNCTION velo.favorite_teams_fill_only() TO anon;
GRANT ALL ON FUNCTION velo.favorite_teams_fill_only() TO authenticated;
GRANT ALL ON FUNCTION velo.favorite_teams_fill_only() TO service_role;


--

GRANT ALL ON FUNCTION velo.late_joker_used_elsewhere(p_user_id uuid, p_race_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.late_joker_used_elsewhere(p_user_id uuid, p_race_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.late_joker_used_elsewhere(p_user_id uuid, p_race_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.late_joker_window_open(p_race_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.late_joker_window_open(p_race_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.late_joker_window_open(p_race_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.next_course_race(p_stage_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.next_course_race(p_stage_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.next_course_race(p_stage_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.next_individual_race(p_season_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.next_individual_race(p_season_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.next_individual_race(p_season_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.next_race(p_season_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.next_race(p_season_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.next_race(p_season_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.pepite_is_eligible(p_athlete_id uuid, p_season_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.pepite_is_eligible(p_athlete_id uuid, p_season_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.pepite_is_eligible(p_athlete_id uuid, p_season_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.pepites_check() TO anon;
GRANT ALL ON FUNCTION velo.pepites_check() TO authenticated;
GRANT ALL ON FUNCTION velo.pepites_check() TO service_role;


--

GRANT ALL ON FUNCTION velo.pepites_no_late_delete() TO anon;
GRANT ALL ON FUNCTION velo.pepites_no_late_delete() TO authenticated;
GRANT ALL ON FUNCTION velo.pepites_no_late_delete() TO service_role;


--

REVOKE ALL ON FUNCTION velo.play_bonus_card(p_card_id uuid, p_race_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION velo.play_bonus_card(p_card_id uuid, p_race_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.play_bonus_card(p_card_id uuid, p_race_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.play_bonus_card(p_card_id uuid, p_race_id uuid) TO service_role;


--

REVOKE ALL ON FUNCTION velo.play_chat_noir(p_card_id uuid, p_target text, p_athlete_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION velo.play_chat_noir(p_card_id uuid, p_target text, p_athlete_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.play_chat_noir(p_card_id uuid, p_target text, p_athlete_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.play_chat_noir(p_card_id uuid, p_target text, p_athlete_id uuid) TO service_role;


--

REVOKE ALL ON FUNCTION velo.play_stage_card(p_card_id uuid, p_stage_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION velo.play_stage_card(p_card_id uuid, p_stage_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.play_stage_card(p_card_id uuid, p_stage_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.play_stage_card(p_card_id uuid, p_stage_id uuid) TO service_role;


--

REVOKE ALL ON FUNCTION velo.play_talent_card(p_card_id uuid, p_sex velo.sex, p_athlete_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION velo.play_talent_card(p_card_id uuid, p_sex velo.sex, p_athlete_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.play_talent_card(p_card_id uuid, p_sex velo.sex, p_athlete_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.play_talent_card(p_card_id uuid, p_sex velo.sex, p_athlete_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.porteur_is_eligible(p_athlete_id uuid, p_stage_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.porteur_is_eligible(p_athlete_id uuid, p_stage_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.porteur_is_eligible(p_athlete_id uuid, p_stage_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.predictions_late_joker_check() TO anon;
GRANT ALL ON FUNCTION velo.predictions_late_joker_check() TO authenticated;
GRANT ALL ON FUNCTION velo.predictions_late_joker_check() TO service_role;


--

GRANT ALL ON FUNCTION velo.predictions_no_hidden_pepite() TO anon;
GRANT ALL ON FUNCTION velo.predictions_no_hidden_pepite() TO authenticated;
GRANT ALL ON FUNCTION velo.predictions_no_hidden_pepite() TO service_role;


--

GRANT ALL ON FUNCTION velo.quatrieme_choix_window(p_race_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.quatrieme_choix_window(p_race_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.quatrieme_choix_window(p_race_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.race_is_championship(p_race_id uuid) TO anon;
GRANT ALL ON FUNCTION velo.race_is_championship(p_race_id uuid) TO authenticated;
GRANT ALL ON FUNCTION velo.race_is_championship(p_race_id uuid) TO service_role;


--

GRANT ALL ON FUNCTION velo.score_ledger_set_counts_in_standings() TO anon;
GRANT ALL ON FUNCTION velo.score_ledger_set_counts_in_standings() TO authenticated;
GRANT ALL ON FUNCTION velo.score_ledger_set_counts_in_standings() TO service_role;


--

GRANT ALL ON FUNCTION velo.stages_sync_counts_in_standings() TO anon;
GRANT ALL ON FUNCTION velo.stages_sync_counts_in_standings() TO authenticated;
GRANT ALL ON FUNCTION velo.stages_sync_counts_in_standings() TO service_role;


--

GRANT ALL ON TABLE velo.athletes TO anon;
GRANT ALL ON TABLE velo.athletes TO authenticated;
GRANT ALL ON TABLE velo.athletes TO service_role;


--

GRANT ALL ON TABLE velo.bonus_answers TO anon;
GRANT ALL ON TABLE velo.bonus_answers TO authenticated;
GRANT ALL ON TABLE velo.bonus_answers TO service_role;


--

GRANT ALL ON TABLE velo.bonus_card_settings TO anon;
GRANT ALL ON TABLE velo.bonus_card_settings TO authenticated;
GRANT ALL ON TABLE velo.bonus_card_settings TO service_role;


--

GRANT ALL ON TABLE velo.bonus_cards TO anon;
GRANT ALL ON TABLE velo.bonus_cards TO authenticated;
GRANT ALL ON TABLE velo.bonus_cards TO service_role;


--

GRANT ALL ON TABLE velo.bonus_questions TO anon;
GRANT ALL ON TABLE velo.bonus_questions TO authenticated;
GRANT ALL ON TABLE velo.bonus_questions TO service_role;


--

GRANT ALL ON TABLE velo.champion_championships TO anon;
GRANT ALL ON TABLE velo.champion_championships TO authenticated;
GRANT ALL ON TABLE velo.champion_championships TO service_role;


--

GRANT ALL ON TABLE velo.champion_predictions TO anon;
GRANT ALL ON TABLE velo.champion_predictions TO authenticated;
GRANT ALL ON TABLE velo.champion_predictions TO service_role;


--

GRANT ALL ON TABLE velo.course_heart_teams TO anon;
GRANT ALL ON TABLE velo.course_heart_teams TO authenticated;
GRANT ALL ON TABLE velo.course_heart_teams TO service_role;


--

GRANT ALL ON TABLE velo.course_jersey_results TO anon;
GRANT ALL ON TABLE velo.course_jersey_results TO authenticated;
GRANT ALL ON TABLE velo.course_jersey_results TO service_role;


--

GRANT ALL ON TABLE velo.course_predictions TO anon;
GRANT ALL ON TABLE velo.course_predictions TO authenticated;
GRANT ALL ON TABLE velo.course_predictions TO service_role;


--

GRANT ALL ON TABLE velo.favorite_teams TO anon;
GRANT ALL ON TABLE velo.favorite_teams TO authenticated;
GRANT ALL ON TABLE velo.favorite_teams TO service_role;


--

GRANT ALL ON TABLE velo.grilled_states TO anon;
GRANT ALL ON TABLE velo.grilled_states TO authenticated;
GRANT ALL ON TABLE velo.grilled_states TO service_role;


--

GRANT ALL ON TABLE velo.league_memberships TO anon;
GRANT ALL ON TABLE velo.league_memberships TO authenticated;
GRANT ALL ON TABLE velo.league_memberships TO service_role;


--

GRANT ALL ON TABLE velo.leagues TO anon;
GRANT ALL ON TABLE velo.leagues TO authenticated;
GRANT ALL ON TABLE velo.leagues TO service_role;


--

GRANT ALL ON TABLE velo.nations TO anon;
GRANT ALL ON TABLE velo.nations TO authenticated;
GRANT ALL ON TABLE velo.nations TO service_role;


--

GRANT ALL ON TABLE velo.notification_sends TO anon;
GRANT ALL ON TABLE velo.notification_sends TO authenticated;
GRANT ALL ON TABLE velo.notification_sends TO service_role;


--

GRANT ALL ON TABLE velo.odds TO anon;
GRANT ALL ON TABLE velo.odds TO authenticated;
GRANT ALL ON TABLE velo.odds TO service_role;


--

GRANT ALL ON TABLE velo.pepites TO anon;
GRANT ALL ON TABLE velo.pepites TO authenticated;
GRANT ALL ON TABLE velo.pepites TO service_role;


--

GRANT ALL ON TABLE velo.predictions TO anon;
GRANT ALL ON TABLE velo.predictions TO authenticated;
GRANT ALL ON TABLE velo.predictions TO service_role;


--

GRANT UPDATE(pseudo) ON TABLE public.profiles TO authenticated;


--

GRANT ALL ON TABLE velo.race_results TO anon;
GRANT ALL ON TABLE velo.race_results TO authenticated;
GRANT ALL ON TABLE velo.race_results TO service_role;


--

GRANT ALL ON TABLE velo.race_start_lists TO anon;
GRANT ALL ON TABLE velo.race_start_lists TO authenticated;
GRANT ALL ON TABLE velo.race_start_lists TO service_role;


--

GRANT ALL ON TABLE velo.races TO anon;
GRANT ALL ON TABLE velo.races TO authenticated;
GRANT ALL ON TABLE velo.races TO service_role;


--

GRANT ALL ON TABLE velo.score_ledger TO anon;
GRANT ALL ON TABLE velo.score_ledger TO authenticated;
GRANT ALL ON TABLE velo.score_ledger TO service_role;


--

GRANT ALL ON TABLE velo.season_predictions TO anon;
GRANT ALL ON TABLE velo.season_predictions TO authenticated;
GRANT ALL ON TABLE velo.season_predictions TO service_role;


--

GRANT ALL ON TABLE velo.seasons TO anon;
GRANT ALL ON TABLE velo.seasons TO authenticated;
GRANT ALL ON TABLE velo.seasons TO service_role;


--

GRANT ALL ON TABLE velo.stage_riders TO anon;
GRANT ALL ON TABLE velo.stage_riders TO authenticated;
GRANT ALL ON TABLE velo.stage_riders TO service_role;


--

GRANT ALL ON TABLE velo.stages TO anon;
GRANT ALL ON TABLE velo.stages TO authenticated;
GRANT ALL ON TABLE velo.stages TO service_role;


--

GRANT ALL ON TABLE velo.streak_counters TO anon;
GRANT ALL ON TABLE velo.streak_counters TO authenticated;
GRANT ALL ON TABLE velo.streak_counters TO service_role;


--

GRANT ALL ON TABLE velo.teams TO anon;
GRANT ALL ON TABLE velo.teams TO authenticated;
GRANT ALL ON TABLE velo.teams TO service_role;


-- Comptes communs vus depuis le schéma velo : l'API de Supabase ne suit pas les liens entre deux
-- schémas (ex. velo.score_ledger -> public.profiles). Cette vue, soumise aux mêmes règles d'accès
-- que public.profiles (security_invoker), permet aux requêtes vélo d'y joindre le pseudo du joueur.
create or replace view velo.profiles with (security_invoker = true) as select * from public.profiles;
grant select on velo.profiles to anon, authenticated, service_role;

-- Un joueur entre dans le classement d'un sport à son premier pronostic dans ce sport (décision du
-- 16/12/2026) : ligne ajoutée dans public.player_sports (migration 0059), une seule fois.
create or replace function public.player_sports_join()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.player_sports (user_id, sport) values (new.user_id, tg_argv[0])
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.player_sports_join() from public, anon, authenticated;

do $$
declare
  t text[];
begin
  foreach t slice 1 in array array[
    ['public', 'predictions', 'biathlon'], ['public', 'season_predictions', 'biathlon'],
    ['velo', 'predictions', 'velo'], ['velo', 'season_predictions', 'velo'],
    ['velo', 'course_predictions', 'velo'], ['velo', 'champion_predictions', 'velo']
  ] loop
    execute format('drop trigger if exists player_sports_join on %I.%I', t[1], t[2]);
    execute format(
      'create trigger player_sports_join after insert on %I.%I for each row execute function public.player_sports_join(%L)',
      t[1], t[2], t[3]
    );
  end loop;
end $$;

-- Rattrapage : joueurs ayant déjà des pronostics vélo (aucun en base de test, mais sans risque).
insert into public.player_sports (user_id, sport)
select distinct user_id, 'velo' from (
  select user_id from velo.predictions union select user_id from velo.season_predictions
  union select user_id from velo.course_predictions union select user_id from velo.champion_predictions
) p
on conflict do nothing;

-- Images des profils d'étape (stockage Supabase).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stage-profiles', 'stage-profiles', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Vérification : doit afficher 30 (29 tables et la vue profiles).
select count(*) as tables_velo from information_schema.tables where table_schema = 'velo';
