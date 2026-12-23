-- LesBonsPronos — compartiment « f1 » (schéma Postgres f1), 21/12/2026.
-- Jeu F1Pronos, sur le modèle du biathlon (docs/f1/reglement.md) : 3 pilotes par Grand Prix
-- (cote × barème 25/18/13/10/7/5/4/3/2/1), pole position (1 pilote), sprint (1 pilote, barème du
-- relais biathlon). Cote de course réajustée selon la place sur la grille.
-- Comptes joueurs communs (public.profiles). À coller après 0059 (base de test d'abord).

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'player_sports') then
    raise exception 'Il manque la migration 0059 (joueurs par sport) : arrêt.';
  end if;
  if exists (select 1 from pg_namespace where nspname = 'f1') then
    raise exception 'Le schéma f1 existe déjà : arrêt (rien n''a été modifié).';
  end if;
end $$;

create schema f1;
grant usage on schema f1 to anon, authenticated, service_role;
alter default privileges for role postgres in schema f1 grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema f1 grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema f1 grant all on sequences to anon, authenticated, service_role;

set search_path = f1, public;

-- Comptes communs vus depuis le schéma f1 (jointures de l'API, cf. velo.profiles).
create view f1.profiles with (security_invoker = true) as select * from public.profiles;
grant select on f1.profiles to anon, authenticated, service_role;

-- Pronos d'un Grand Prix : course (3 pilotes), sprint (1 pilote), pole position (1 pilote).
create type f1.pick_kind as enum ('race', 'sprint', 'pole');
-- Fin de course d'un pilote : classé, abandon, disqualifié, non partant.
create type f1.race_status as enum ('classified', 'dnf', 'dsq', 'dns');

create table f1.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  -- Couleur de l'écurie (#RRGGBB), pour les pastilles.
  color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now()
);

-- Pilotes : cote de base (1 = grand favori, 50 = fond de grille), revue par l'admin après chaque
-- Grand Prix, comme les cotes biathlon après chaque étape.
create table f1.drivers (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  code text check (code is null or code ~ '^[A-Z]{3}$'),
  number smallint check (number between 0 and 99),
  nation_code text,
  team_id uuid references f1.teams(id) on delete set null,
  odds smallint not null default 30 check (odds between 1 and 50),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index drivers_name_unique on f1.drivers (lower(first_name), lower(last_name));

create table f1.grands_prix (
  id uuid primary key default gen_random_uuid(),
  season smallint not null,
  round smallint not null check (round between 1 and 30),
  name text not null,
  country_code text,
  circuit text,
  -- Départ des qualifications : fermeture du prono pole.
  quali_at timestamptz,
  -- Départ du sprint (week-end sprint) : fermeture du prono sprint.
  sprint_at timestamptz,
  -- Départ de la course : fermeture du prono course.
  race_at timestamptz not null,
  is_visible boolean not null default false,
  created_at timestamptz not null default now(),
  unique (season, round)
);

-- Pilotes au départ d'un Grand Prix : cote de base figée pour ce GP, qualifications, grilles et
-- résultats. Place 99 sur la grille = départ des stands (cote comme le dernier de la grille).
create table f1.gp_drivers (
  gp_id uuid not null references f1.grands_prix(id) on delete cascade,
  driver_id uuid not null references f1.drivers(id) on delete cascade,
  team_id uuid references f1.teams(id) on delete set null,
  odds smallint not null check (odds between 1 and 50),
  quali_pos smallint check (quali_pos between 1 and 30),
  grid_pos smallint check (grid_pos between 1 and 99),
  sprint_grid_pos smallint check (sprint_grid_pos between 1 and 99),
  sprint_pos smallint check (sprint_pos between 1 and 30),
  race_pos smallint check (race_pos between 1 and 30),
  race_status f1.race_status,
  primary key (gp_id, driver_id)
);
create index gp_drivers_driver on f1.gp_drivers (driver_id);

create table f1.predictions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  gp_id uuid not null references f1.grands_prix(id) on delete cascade,
  kind f1.pick_kind not null,
  slot smallint not null default 1 check (slot between 1 and 3),
  driver_id uuid not null references f1.drivers(id),
  submitted_at timestamptz not null default now(),
  primary key (user_id, gp_id, kind, slot),
  check (kind = 'race' or slot = 1)
);
create index predictions_gp on f1.predictions (gp_id, kind);
-- Pas deux fois le même pilote dans le prono course.
create unique index predictions_driver_unique on f1.predictions (user_id, gp_id, kind, driver_id);

-- Grand livre des points (source de vérité du classement), recalculé par le serveur.
create table f1.score_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  gp_id uuid not null references f1.grands_prix(id) on delete cascade,
  kind f1.pick_kind not null,
  points integer not null,
  detail jsonb not null default '{}',
  computed_at timestamptz not null default now(),
  unique (user_id, gp_id, kind)
);
create index score_ledger_gp on f1.score_ledger (gp_id, user_id);

-- ---------------------------------------------------------------------
-- Règles d'accès (RLS). Écritures des résultats et du classement : serveur (clé service_role).
-- ---------------------------------------------------------------------
alter table f1.teams enable row level security;
alter table f1.drivers enable row level security;
alter table f1.grands_prix enable row level security;
alter table f1.gp_drivers enable row level security;
alter table f1.predictions enable row level security;
alter table f1.score_ledger enable row level security;

create policy "read all" on f1.teams for select using (true);
create policy "read all" on f1.drivers for select using (true);
create policy "read all" on f1.grands_prix for select using (true);
create policy "read all" on f1.gp_drivers for select using (true);
create policy "read all" on f1.score_ledger for select using (true);

-- Prono fermé ? Pole : départ des qualifications ; sprint : départ du sprint ; course : départ de
-- la course. effective_now() : horloge simulée de l'admin (0017).
create or replace function f1.pick_locked(p_gp_id uuid, p_kind f1.pick_kind)
returns boolean
language sql
stable
security definer
set search_path = f1, public
as $$
  select coalesce((
    select case p_kind
             when 'pole' then quali_at
             when 'sprint' then sprint_at
             else race_at
           end <= public.effective_now()
      from f1.grands_prix where id = p_gp_id
  ), true);
$$;

-- Pronos : les siens toujours, ceux des autres une fois fermés.
create policy "read own or locked" on f1.predictions for select
  using (auth.uid() = user_id or f1.pick_locked(gp_id, kind));
create policy "insert own before lock" on f1.predictions for insert
  with check (auth.uid() = user_id and not f1.pick_locked(gp_id, kind));
create policy "update own before lock" on f1.predictions for update
  using (auth.uid() = user_id and not f1.pick_locked(gp_id, kind))
  with check (auth.uid() = user_id and not f1.pick_locked(gp_id, kind));
create policy "delete own before lock" on f1.predictions for delete
  using (auth.uid() = user_id and not f1.pick_locked(gp_id, kind));

-- Invités sans compte : mêmes restrictions que pour les autres sports (public.is_guest).
create policy "no guest insert" on f1.predictions as restrictive for insert to authenticated with check (not public.is_guest());

-- Premier prono F1 : le joueur rejoint le classement de la F1 (cf. 0060).
create trigger player_sports_join after insert on f1.predictions
  for each row execute function public.player_sports_join('f1');

notify pgrst, 'reload schema';

-- Vérification : doit afficher 7 (6 tables et la vue profiles).
select count(*) as tables_f1 from information_schema.tables where table_schema = 'f1';
