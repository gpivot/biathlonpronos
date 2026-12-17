-- LesBonsPronos — compartiment « tennis » (schéma Postgres tennis), 17/12/2026.
-- Jeu de pronos Roland-Garros (docs/tennis/reglement-roland-garros.md) : un prono par match des
-- deux tableaux de simple, tour par tour, cartes bonus, pronos tournoi et pronos cachés.
-- Comptes joueurs communs (public.profiles). À coller après 0060 (base de test d'abord).

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'player_sports') then
    raise exception 'Il manque la migration 0059 (joueurs par sport) : arrêt.';
  end if;
  if exists (select 1 from pg_namespace where nspname = 'tennis') then
    raise exception 'Le schéma tennis existe déjà : arrêt (rien n''a été modifié).';
  end if;
end $$;

create schema tennis;
grant usage on schema tennis to anon, authenticated, service_role;
alter default privileges for role postgres in schema tennis grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema tennis grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema tennis grant all on sequences to anon, authenticated, service_role;

set search_path = tennis, public;

-- Comptes communs vus depuis le schéma tennis (jointures de l'API, cf. velo.profiles).
create view tennis.profiles with (security_invoker = true) as select * from public.profiles;
grant select on tennis.profiles to anon, authenticated, service_role;

-- Tableau : M = messieurs (3 sets gagnants), W = dames (2 sets gagnants).
create type tennis.draw as enum ('M', 'W');
-- Fin d'un match : joué, abandon en cours de match, forfait avant le match (match annulé).
create type tennis.match_outcome as enum ('completed', 'retired', 'walkover');
create type tennis.entry_type as enum ('direct', 'qualifier', 'wildcard', 'lucky_loser');
create type tennis.card_type as enum ('triple', 'double', 'assurance', 'sabotage');
create type tennis.tournament_pick as enum ('winner', 'odds', 'pepite', 'geant');

create table tennis.nations (
  code text primary key,
  name text not null
);

create table tennis.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  -- Pronos tournoi, pronos cachés et nation favorite : jusqu'au premier match du tournoi.
  picks_lock_at timestamptz,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

-- Base générale des joueurs et joueuses (comme les biathlètes et les coureurs).
create table tennis.players (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  nation_code text references tennis.nations(code),
  draw tennis.draw not null,
  created_at timestamptz not null default now()
);
create unique index players_name_unique on tennis.players (draw, lower(first_name), lower(last_name));

-- Engagés d'un tournoi : tête de série (catégorie A 1-8, B 9-32, C sinon), type d'entrée et cote
-- des « 3 joueurs à cotes » (10 à 50, fixée par l'organisateur).
create table tennis.entries (
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  player_id uuid not null references tennis.players(id) on delete cascade,
  draw tennis.draw not null,
  seed smallint check (seed between 1 and 32),
  entry_type tennis.entry_type not null default 'direct',
  odds smallint check (odds between 2 and 100),
  withdrawn boolean not null default false,
  primary key (tournament_id, player_id)
);
create unique index entries_seed_unique on tennis.entries (tournament_id, draw, seed) where seed is not null;

-- Pronos d'un tour : ouverts jusqu'au début du premier match du tour, tableau par tableau.
create table tennis.rounds (
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  draw tennis.draw not null,
  round smallint not null check (round between 1 and 7),
  locks_at timestamptz not null,
  primary key (tournament_id, draw, round)
);

-- Matchs du tableau : position 1 à 64 au 1er tour, 1 à 32 au 2e… 1 en finale.
create table tennis.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  draw tennis.draw not null,
  round smallint not null check (round between 1 and 7),
  position smallint not null check (position >= 1),
  player1_id uuid references tennis.players(id),
  player2_id uuid references tennis.players(id),
  starts_at timestamptz,
  winner_id uuid references tennis.players(id),
  sets1 smallint check (sets1 between 0 and 3),
  sets2 smallint check (sets2 between 0 and 3),
  outcome tennis.match_outcome,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tournament_id, draw, round, position),
  check (position <= power(2, 7 - round)),
  check (winner_id is null or winner_id in (player1_id, player2_id))
);
create index matches_tournament_round on tennis.matches (tournament_id, draw, round);

-- Prono match par match.
create table tennis.match_predictions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid not null references tennis.matches(id) on delete cascade,
  picked_id uuid not null references tennis.players(id),
  submitted_at timestamptz not null default now(),
  primary key (user_id, match_id)
);
create index match_predictions_match on tennis.match_predictions (match_id);

-- Cartes bonus : gagnées à la fin d'un tour (classement sur ce tour), jouées au tour suivant.
create table tennis.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  earned_round smallint not null check (earned_round between 1 and 6),
  card_type tennis.card_type not null,
  played_match_id uuid references tennis.matches(id) on delete set null,
  -- Sabotage : joueur de LesBonsPronos visé.
  target_user_id uuid references public.profiles(id) on delete set null,
  played_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, tournament_id, earned_round),
  check ((card_type = 'sabotage') = (target_user_id is not null) or played_match_id is null)
);

-- Pronos tournoi et pronos cachés, par tableau : vainqueur (1), 3 joueurs à cotes (slots 1-3),
-- pépite cachée (1, non tête de série), géant aux pieds d'argile (1, top 8).
create table tennis.tournament_predictions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  draw tennis.draw not null,
  kind tennis.tournament_pick not null,
  slot smallint not null default 1 check (slot between 1 and 3),
  player_id uuid not null references tennis.players(id),
  submitted_at timestamptz not null default now(),
  primary key (user_id, tournament_id, draw, kind, slot),
  check (kind = 'odds' or slot = 1)
);

-- Nation favorite (les deux tableaux réunis).
create table tennis.nation_picks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  nation_code text not null references tennis.nations(code),
  submitted_at timestamptz not null default now(),
  primary key (user_id, tournament_id)
);

-- Grand livre des points (source de vérité du classement), recalculé par le serveur.
create table tennis.score_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid not null references tennis.tournaments(id) on delete cascade,
  -- match, odds, winner, pepite, geant, nation
  source text not null check (source in ('match', 'odds', 'winner', 'pepite', 'geant', 'nation')),
  match_id uuid references tennis.matches(id) on delete cascade,
  draw tennis.draw,
  round smallint,
  points integer not null,
  detail jsonb not null default '{}',
  computed_at timestamptz not null default now()
);
create unique index score_ledger_match_unique on tennis.score_ledger (user_id, match_id) where match_id is not null;
create unique index score_ledger_other_unique on tennis.score_ledger (user_id, tournament_id, source, draw) nulls not distinct
  where match_id is null;
create index score_ledger_tournament on tennis.score_ledger (tournament_id, user_id);

-- ---------------------------------------------------------------------
-- Règles d'accès (RLS). Écritures du classement et des résultats : serveur (clé service_role).
-- ---------------------------------------------------------------------
alter table tennis.nations enable row level security;
alter table tennis.tournaments enable row level security;
alter table tennis.players enable row level security;
alter table tennis.entries enable row level security;
alter table tennis.rounds enable row level security;
alter table tennis.matches enable row level security;
alter table tennis.match_predictions enable row level security;
alter table tennis.cards enable row level security;
alter table tennis.tournament_predictions enable row level security;
alter table tennis.nation_picks enable row level security;
alter table tennis.score_ledger enable row level security;

create policy "read all" on tennis.nations for select using (true);
create policy "read all" on tennis.tournaments for select using (true);
create policy "read all" on tennis.players for select using (true);
create policy "read all" on tennis.entries for select using (true);
create policy "read all" on tennis.rounds for select using (true);
create policy "read all" on tennis.matches for select using (true);
create policy "read all" on tennis.score_ledger for select using (true);

-- Tour verrouillé (premier match du tour commencé) ? effective_now() : horloge simulée de l'admin (0017).
create or replace function tennis.round_locked(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tennis, public
as $$
  select coalesce((
    select r.locks_at <= public.effective_now()
      from tennis.matches m
      join tennis.rounds r on r.tournament_id = m.tournament_id and r.draw = m.draw and r.round = m.round
     where m.id = p_match_id
  ), true);
$$;

create or replace function tennis.picks_locked(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tennis, public
as $$
  select coalesce((select picks_lock_at <= public.effective_now() from tennis.tournaments where id = p_tournament_id), true);
$$;

-- Pronos de match : les siens toujours, ceux des autres une fois le tour verrouillé.
create policy "read own or locked" on tennis.match_predictions for select
  using (auth.uid() = user_id or tennis.round_locked(match_id));
create policy "insert own before lock" on tennis.match_predictions for insert
  with check (auth.uid() = user_id and not tennis.round_locked(match_id));
create policy "update own before lock" on tennis.match_predictions for update
  using (auth.uid() = user_id and not tennis.round_locked(match_id))
  with check (auth.uid() = user_id and not tennis.round_locked(match_id));
create policy "delete own before lock" on tennis.match_predictions for delete
  using (auth.uid() = user_id and not tennis.round_locked(match_id));

-- Cartes : les siennes ; celles des autres une fois jouées et le match terminé (révélation).
create policy "read own or revealed" on tennis.cards for select
  using (
    auth.uid() = user_id
    or exists (select 1 from tennis.matches m where m.id = played_match_id and m.winner_id is not null)
  );

-- Pronos tournoi : vainqueur et 3 joueurs à cotes visibles par tous après la fermeture ; pronos
-- cachés (pépite, géant) seulement par leur auteur (révélation faite par le serveur).
create policy "read own or public after lock" on tennis.tournament_predictions for select
  using (auth.uid() = user_id or (kind in ('winner', 'odds') and tennis.picks_locked(tournament_id)));
create policy "insert own before lock" on tennis.tournament_predictions for insert
  with check (auth.uid() = user_id and not tennis.picks_locked(tournament_id));
create policy "update own before lock" on tennis.tournament_predictions for update
  using (auth.uid() = user_id and not tennis.picks_locked(tournament_id))
  with check (auth.uid() = user_id and not tennis.picks_locked(tournament_id));
create policy "delete own before lock" on tennis.tournament_predictions for delete
  using (auth.uid() = user_id and not tennis.picks_locked(tournament_id));

create policy "read own or after lock" on tennis.nation_picks for select
  using (auth.uid() = user_id or tennis.picks_locked(tournament_id));
create policy "insert own before lock" on tennis.nation_picks for insert
  with check (auth.uid() = user_id and not tennis.picks_locked(tournament_id));
create policy "update own before lock" on tennis.nation_picks for update
  using (auth.uid() = user_id and not tennis.picks_locked(tournament_id))
  with check (auth.uid() = user_id and not tennis.picks_locked(tournament_id));

-- Invités sans compte : mêmes restrictions que pour les autres sports (public.is_guest).
create policy "no guest insert" on tennis.match_predictions as restrictive for insert to authenticated with check (not public.is_guest());
create policy "no guest insert" on tennis.tournament_predictions as restrictive for insert to authenticated with check (not public.is_guest());
create policy "no guest insert" on tennis.nation_picks as restrictive for insert to authenticated with check (not public.is_guest());

-- Premier prono tennis : le joueur rejoint le classement du tennis (cf. 0060).
create trigger player_sports_join after insert on tennis.match_predictions
  for each row execute function public.player_sports_join('tennis');
create trigger player_sports_join after insert on tennis.tournament_predictions
  for each row execute function public.player_sports_join('tennis');
create trigger player_sports_join after insert on tennis.nation_picks
  for each row execute function public.player_sports_join('tennis');

notify pgrst, 'reload schema';

-- Vérification : doit afficher 12 (11 tables et la vue profiles).
select count(*) as tables_tennis from information_schema.tables where table_schema = 'tennis';
