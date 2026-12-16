-- 0059 — Qui joue à quel sport (préparation de l'appli multi-sport, 16/12/2026).
--
-- Aujourd'hui, « inscrit » veut dire « joueur de biathlon » : le classement, les rappels et les
-- annonces listent tous les comptes. Quand le vélo arrivera dans la même base (compartiment
-- « velo »), ses joueurs ne doivent pas apparaître dans le classement du biathlon ni recevoir
-- ses rappels. Cette table dit à quels sports joue chaque compte.
--
-- - Tous les comptes existants sont enregistrés comme joueurs de biathlon.
-- - Chaque nouveau compte est enregistré dans le sport indiqué à l'inscription
--   (métadonnée « sport »), et à défaut dans le biathlon : rien ne change pour le biathlon.
-- - Lecture pour tous (le classement en a besoin), écriture par le serveur seulement.
--
-- À coller dans l'éditeur SQL de Supabase AVANT la fusion de la PR. Sans risque : n'efface rien,
-- ne modifie aucune table existante, peut être relancé.

create table if not exists public.player_sports (
  user_id uuid not null references public.profiles(id) on delete cascade,
  sport text not null check (sport ~ '^[a-z][a-z0-9_]*$'),
  joined_at timestamptz not null default now(),
  primary key (user_id, sport)
);

create index if not exists player_sports_sport_idx on public.player_sports (sport, user_id);

alter table public.player_sports enable row level security;

drop policy if exists "player_sports: read all" on public.player_sports;
create policy "player_sports: read all" on public.player_sports for select using (true);

-- Tous les comptes actuels jouent au biathlon.
insert into public.player_sports (user_id, sport, joined_at)
select id, 'biathlon', created_at from public.profiles
on conflict do nothing;

-- Chaque nouveau profil (créé à l'inscription par handle_new_user) est rattaché à un sport.
create or replace function public.profiles_add_sport()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  chosen text;
begin
  select nullif(u.raw_user_meta_data->>'sport', '') into chosen from auth.users u where u.id = new.id;
  if chosen is null or chosen !~ '^[a-z][a-z0-9_]*$' then
    chosen := 'biathlon';
  end if;
  insert into public.player_sports (user_id, sport) values (new.id, chosen) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists profiles_add_sport on public.profiles;
create trigger profiles_add_sport
  after insert on public.profiles
  for each row execute function public.profiles_add_sport();
