-- 0062 — Listes de départ et résultats IBU automatiques (demande de Guillaume du 21/12/2026).
--
-- Nouvelle tâche pg_cron « automatisation-ibu », toutes les 5 minutes, qui appelle
-- /api/race-automation/cron (src/lib/admin/raceAutomation.ts) seulement quand une course non
-- notée part dans les 36 h ou est partie depuis moins de 5 h. La route ne lit biathlonworld.com
-- que dans les créneaux de chaque course (veille 18 h et H-2 pour la liste, départ + 35 à 90 min selon le format pour
-- les résultats). Reprend le mot de passe de la tâche « notifications-joueurs » (docs/notifications.md).
-- Aucune table modifiée. Pour arrêter : select cron.unschedule('automatisation-ibu');

do $$
declare
  v_secret text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron ou pg_net absent : voir docs/notifications.md.';
    return;
  end if;

  select substring(command from 'Bearer ([^'']+)') into v_secret
    from cron.job where jobname = 'notifications-joueurs';
  if v_secret is null then
    raise notice 'Tâche notifications-joueurs introuvable : voir docs/notifications.md.';
    return;
  end if;

  perform cron.schedule(
    'automatisation-ibu',
    '*/5 * * * *',
    format(
      $cmd$select net.http_get(
        url := 'https://www.biathlonpronos.fr/api/race-automation/cron',
        headers := jsonb_build_object('Authorization', %L),
        timeout_milliseconds := 55000
      )
      where exists (
        select 1 from public.races
         where status <> 'finished'
           and locks_at between now() - interval '5 hours' and now() + interval '36 hours'
      )$cmd$,
      'Bearer ' || v_secret
    )
  );
end;
$$;

-- Vérification : une ligne « automatisation-ibu » doit apparaître.
select jobname, schedule, active from cron.job where jobname in ('notifications-joueurs', 'automatisation-ibu');
