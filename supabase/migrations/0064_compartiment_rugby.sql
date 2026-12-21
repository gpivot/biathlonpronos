-- LesBonsPronos — compartiment « rugby » (schéma Postgres rugby), 21/12/2026.
-- Jeu RugbyPronos (docs/rugby/reglement.md), premier sport d'équipe : prono d'écart par match
-- (9 issues cotées), joueur du match (cote × points marqués), score parfait sur certains matchs,
-- prono du tournoi (vainqueur et équipe favorite). Le moteur de points (src/teamsport) servira
-- aussi au basket : son schéma reprendra ces tables.
-- Comptes joueurs communs (public.profiles). À coller après 0059 (base de test d'abord).

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'player_sports') then
    raise exception 'Il manque la migration 0059 (joueurs par sport) : arrêt.';
  end if;
  if exists (select 1 from pg_namespace where nspname = 'rugby') then
    raise exception 'Le schéma rugby existe déjà : arrêt (rien n''a été modifié).';
  end if;
end $$;

create schema rugby;
grant usage on schema rugby to anon, authenticated, service_role;
alter default privileges for role postgres in schema rugby grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema rugby grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema rugby grant all on sequences to anon, authenticated, service_role;

set search_path = rugby, public;

-- Comptes communs vus depuis le schéma rugby (jointures de l'API, cf. velo.profiles).
create view rugby.profiles with (security_invoker = true) as select * from public.profiles;
grant select on rugby.profiles to anon, authenticated, service_role;

-- Issues d'un match : victoire à domicile par tranche d'écart (H1 serrée … H4 très large), nul (D),
-- victoire à l'extérieur (A1 … A4). Bornes des tranches : réglage du moteur (rugby 7 / 14 / 21).
create domain rugby.outcome as text check (value in ('H1', 'H2', 'H3', 'H4', 'D', 'A1', 'A2', 'A3', 'A4'));

create table rugby.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  -- Code pays ISO à 2 lettres pour le drapeau (GB-ENG, GB-SCT, GB-WLS : voir flagFor côté appli).
  country_code text,
  short_name text check (short_name is null or short_name ~ '^[A-Z]{3}$'),
  color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now()
);

create table rugby.players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references rugby.teams(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  position text,
  -- Cote par défaut (1 = buteur vedette, 20 = pilier), recopiée dans chaque match.
  odds smallint not null default 10 check (odds between 1 and 20),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index players_name_unique on rugby.players (team_id, lower(first_name), lower(last_name));

create table rugby.competitions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  season smallint not null,
  is_visible boolean not null default false,
  -- Vainqueur final (saisi par l'admin) : points du prono du tournoi.
  winner_team_id uuid references rugby.teams(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Équipes engagées avec leur cote de tournoi (1 = favori, 50 = outsider).
create table rugby.competition_teams (
  competition_id uuid not null references rugby.competitions(id) on delete cascade,
  team_id uuid not null references rugby.teams(id) on delete cascade,
  odds smallint not null default 10 check (odds between 1 and 50),
  primary key (competition_id, team_id)
);

create table rugby.matches (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references rugby.competitions(id) on delete cascade,
  -- Journée (VI Nations) ou tour (Coupe du Monde).
  round smallint not null check (round between 1 and 30),
  round_label text,
  home_team_id uuid not null references rugby.teams(id),
  away_team_id uuid not null references rugby.teams(id),
  kickoff_at timestamptz not null,
  venue text,
  -- Match « score parfait » : on devine aussi le total de l'équipe gagnante.
  perfect_score boolean not null default false,
  home_score smallint check (home_score between 0 and 200),
  away_score smallint check (away_score between 0 and 200),
  -- Cotes des 9 issues (1 à 50), saisies par l'admin : {"H1": 3, "H2": 5, …}.
  odds jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);
create index matches_competition on rugby.matches (competition_id, kickoff_at);

-- Joueurs proposés pour « joueur du match » : cote figée pour ce match et points marqués.
create table rugby.match_players (
  match_id uuid not null references rugby.matches(id) on delete cascade,
  player_id uuid not null references rugby.players(id) on delete cascade,
  team_id uuid not null references rugby.teams(id) on delete cascade,
  odds smallint not null check (odds between 1 and 20),
  points_scored smallint check (points_scored between 0 and 100),
  primary key (match_id, player_id)
);

create table rugby.predictions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid not null references rugby.matches(id) on delete cascade,
  outcome rugby.outcome not null,
  player_id uuid references rugby.players(id) on delete set null,
  -- Score parfait : total deviné de l'équipe gagnante (matchs marqués perfect_score).
  winner_score smallint check (winner_score between 0 and 200),
  submitted_at timestamptz not null default now(),
  primary key (user_id, match_id)
);
create index predictions_match on rugby.predictions (match_id);

-- Prono du tournoi : vainqueur et équipe favorite, fermé au premier coup d'envoi.
create table rugby.competition_predictions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  competition_id uuid not null references rugby.competitions(id) on delete cascade,
  winner_team_id uuid references rugby.teams(id),
  favorite_team_id uuid references rugby.teams(id),
  submitted_at timestamptz not null default now(),
  primary key (user_id, competition_id)
);

-- Grand livre des points (source de vérité du classement), recalculé par le serveur. Une ligne
-- « match » par match pronostiqué ; une ligne « competition » (match_id vide) pour le tournoi.
create table rugby.score_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  competition_id uuid not null references rugby.competitions(id) on delete cascade,
  match_id uuid references rugby.matches(id) on delete cascade,
  kind text not null check (kind in ('match', 'competition')),
  points integer not null,
  detail jsonb not null default '{}',
  computed_at timestamptz not null default now(),
  check ((kind = 'match') = (match_id is not null))
);
create unique index score_ledger_match_unique on rugby.score_ledger (user_id, match_id) where kind = 'match';
create unique index score_ledger_competition_unique on rugby.score_ledger (user_id, competition_id) where kind = 'competition';
create index score_ledger_competition on rugby.score_ledger (competition_id, user_id);

-- ---------------------------------------------------------------------
-- Règles d'accès (RLS). Écritures des matchs, résultats et points : serveur (clé service_role).
-- ---------------------------------------------------------------------
alter table rugby.teams enable row level security;
alter table rugby.players enable row level security;
alter table rugby.competitions enable row level security;
alter table rugby.competition_teams enable row level security;
alter table rugby.matches enable row level security;
alter table rugby.match_players enable row level security;
alter table rugby.predictions enable row level security;
alter table rugby.competition_predictions enable row level security;
alter table rugby.score_ledger enable row level security;

create policy "read all" on rugby.teams for select using (true);
create policy "read all" on rugby.players for select using (true);
create policy "read all" on rugby.competitions for select using (true);
create policy "read all" on rugby.competition_teams for select using (true);
create policy "read all" on rugby.matches for select using (true);
create policy "read all" on rugby.match_players for select using (true);
create policy "read all" on rugby.score_ledger for select using (true);

-- Prono d'un match fermé au coup d'envoi ; effective_now() : horloge simulée de l'admin (0017).
create or replace function rugby.match_locked(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = rugby, public
as $$
  select coalesce((select kickoff_at <= public.effective_now() from rugby.matches where id = p_match_id), true);
$$;

-- Prono du tournoi fermé au premier coup d'envoi (ouvert tant qu'aucun match n'est programmé).
create or replace function rugby.competition_locked(p_competition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = rugby, public
as $$
  select coalesce((select min(kickoff_at) <= public.effective_now() from rugby.matches where competition_id = p_competition_id), false);
$$;

create policy "read own or locked" on rugby.predictions for select
  using (auth.uid() = user_id or rugby.match_locked(match_id));
create policy "insert own before lock" on rugby.predictions for insert
  with check (auth.uid() = user_id and not rugby.match_locked(match_id));
create policy "update own before lock" on rugby.predictions for update
  using (auth.uid() = user_id and not rugby.match_locked(match_id))
  with check (auth.uid() = user_id and not rugby.match_locked(match_id));
create policy "delete own before lock" on rugby.predictions for delete
  using (auth.uid() = user_id and not rugby.match_locked(match_id));

create policy "read own or locked" on rugby.competition_predictions for select
  using (auth.uid() = user_id or rugby.competition_locked(competition_id));
create policy "insert own before lock" on rugby.competition_predictions for insert
  with check (auth.uid() = user_id and not rugby.competition_locked(competition_id));
create policy "update own before lock" on rugby.competition_predictions for update
  using (auth.uid() = user_id and not rugby.competition_locked(competition_id))
  with check (auth.uid() = user_id and not rugby.competition_locked(competition_id));

-- Invités sans compte : mêmes restrictions que pour les autres sports (public.is_guest).
create policy "no guest insert" on rugby.predictions as restrictive for insert to authenticated with check (not public.is_guest());
create policy "no guest insert" on rugby.competition_predictions as restrictive for insert to authenticated with check (not public.is_guest());

-- Premier prono rugby : le joueur rejoint le classement du rugby (cf. 0060).
create trigger player_sports_join after insert on rugby.predictions
  for each row execute function public.player_sports_join('rugby');
create trigger player_sports_join after insert on rugby.competition_predictions
  for each row execute function public.player_sports_join('rugby');

notify pgrst, 'reload schema';

-- Vérification : doit afficher 10 (9 tables et la vue profiles).
select count(*) as tables_rugby from information_schema.tables where table_schema = 'rugby';
