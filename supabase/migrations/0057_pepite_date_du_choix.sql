-- Biathlonpronos — date du choix de la Pépite cachée (Guillaume, 08/12/2026).
-- À coller dans l'éditeur SQL de Supabase AVANT de fusionner la PR.
--
-- Problème : la table pepites ne gardait pas la date du choix. Le bonus Pépite est calculé à la
-- saisie des résultats d'une course, avec les Pépites qui existent à cet instant. Donc :
--   * si les résultats d'une course passée sont ressaisis (correction), une Pépite choisie APRÈS
--     cette course pouvait gagner ses points rétroactivement ;
--   * un joueur pouvait choisir sa Pépite pendant une course (après le départ, avant la saisie des
--     résultats) en voyant déjà le classement.
-- Règle : une Pépite ne compte que sur les courses parties après son choix (comme active_from pour
-- la carte Talent). Les Pépites déjà choisies avant cette migration n'ont pas de date (null) : rien
-- ne change pour elles.

alter table public.pepites add column if not exists picked_at timestamptz;

-- Fixée par la base à chaque nouveau choix (insertion ou changement d'athlète), jamais par le
-- joueur ; conservée sinon (révélation, carte Talent sans changement d'athlète…).
-- S'exécute après pepites_check (ordre alphabétique des triggers), quel que soit le rôle.
create or replace function public.pepites_picked_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id then
    new.picked_at := effective_now();
  else
    new.picked_at := old.picked_at;
  end if;
  return new;
end;
$$;

drop trigger if exists pepites_picked_at on pepites;
create trigger pepites_picked_at
  before insert or update on pepites
  for each row execute function public.pepites_picked_at();

-- Vérification : doit afficher une ligne « picked_at ».
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'pepites' and column_name = 'picked_at';
