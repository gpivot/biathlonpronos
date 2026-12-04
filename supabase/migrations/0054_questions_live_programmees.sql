-- Biathlonpronos — questions live programmées (demande de Guillaume, 04/12/2026).
-- À coller dans l'éditeur SQL de Supabase AVANT de fusionner la PR. Réexécutable.
--
-- Dans /admin/races/[id], une question live en brouillon peut maintenant être programmée à une
-- heure donnée (heure de Paris), pour une durée limitée comme aujourd'hui : opens_at est alors dans
-- le futur. Il faut :
--   1. ne pas montrer la question aux joueurs avant son heure (règle de lecture ci-dessous) ;
--   2. envoyer la notification push à l'heure dite : push_sent_at retient qu'elle est partie, et une
--      tâche pg_cron regarde chaque minute s'il y a une question à notifier. Elle n'appelle le site
--      que dans ce cas (aucun coût Vercel le reste du temps).

alter table bonus_questions add column if not exists push_sent_at timestamptz;

-- Questions déjà lancées : leur notification est partie au lancement.
update bonus_questions set push_sent_at = opens_at
 where kind = 'live' and opens_at is not null and push_sent_at is null;

create index if not exists idx_bonus_questions_push_due on bonus_questions(opens_at)
  where kind = 'live' and push_sent_at is null and opens_at is not null;

-- 1. Une question live programmée reste invisible des joueurs jusqu'à son ouverture.
drop policy if exists "bonus_questions: read published" on bonus_questions;
create policy "bonus_questions: read published" on bonus_questions for select
  using (kind = 'pre_race' or opens_at <= now());

-- 2. Tâche pg_cron « questions-live-programmees », chaque minute. Elle réutilise le mot de passe
-- (CRON_SECRET) de la tâche « notifications-joueurs » déjà en place (docs/notifications.md) : rien
-- à recopier à la main.
do $$
declare
  v_secret text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron ou pg_net absent : notifications des questions programmées au prochain passage du quart d''heure seulement.';
    return;
  end if;

  select substring(command from 'Bearer ([^'']+)') into v_secret
    from cron.job where jobname = 'notifications-joueurs';
  if v_secret is null then
    raise notice 'Tâche notifications-joueurs introuvable : voir docs/notifications.md.';
    return;
  end if;

  perform cron.schedule(
    'questions-live-programmees',
    '* * * * *',
    format(
      $cmd$select net.http_get(
        url := 'https://www.biathlonpronos.fr/api/live-questions/cron',
        headers := jsonb_build_object('Authorization', %L),
        timeout_milliseconds := 55000
      )
      where exists (
        select 1 from public.bonus_questions
         where kind = 'live' and push_sent_at is null and opens_at <= now() and closes_at > now()
      )$cmd$,
      'Bearer ' || v_secret
    )
  );
end;
$$;

-- Vérification : une ligne « questions-live-programmees » doit apparaître.
select jobname, schedule, active from cron.job where jobname in ('notifications-joueurs', 'questions-live-programmees');
