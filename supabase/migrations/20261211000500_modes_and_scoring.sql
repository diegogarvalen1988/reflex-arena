-- Reflex Arena: modos de juego y puntuación (migración aditiva, no borra datos)
-- Las partidas existentes quedan como modo 'classic'.

alter table public.runs
  add column if not exists mode text not null default 'classic'
    check (mode in ('classic', 'speed', 'survival')),
  add column if not exists score integer check (score between -20000 and 2000000),
  add column if not exists max_combo smallint check (max_combo between 0 and 1000),
  add column if not exists errors smallint check (errors between 0 and 1000);

-- Speed y Survival pueden tener más de 5 aciertos; Classic sigue limitado a 5.
alter table public.runs drop constraint if exists runs_rounds_completed_check;
alter table public.runs add constraint runs_rounds_completed_check
  check (rounds_completed between 1 and 400 and (mode <> 'classic' or rounds_completed <= 5));

-- Plausibilidad: la puntuación máxima por acierto es acotada (base ≤ 1200, multiplicador ≤ 4, bonus ≤ 300)
alter table public.runs add constraint runs_score_plausible
  check (score is null or score <= rounds_completed * 5100);
alter table public.runs add constraint runs_combo_plausible
  check (max_combo is null or max_combo <= rounds_completed);

create index if not exists runs_mode_score_idx on public.runs (mode, score desc);

-- La vista original sigue existiendo (Classic, ordenada por promedio) para compatibilidad.
create or replace view public.leaderboard with (security_invoker = true) as
select distinct on (r.player_id)
  r.id, p.alias, r.avg_ms, r.best_ms, r.rounds_completed, r.created_at
from public.runs r
join public.players p on p.id = r.player_id
where r.mode = 'classic'
order by r.player_id, r.avg_ms asc, r.created_at asc;

-- Ranking por modo: mejor partida de cada jugador en cada modo.
-- Classic: menor promedio. Speed/Survival: mayor puntuación.
create or replace view public.leaderboard_modes with (security_invoker = true) as
select distinct on (r.player_id, r.mode)
  r.id, r.player_id, p.alias, r.mode, r.avg_ms, r.best_ms, r.rounds_completed,
  coalesce(r.score, 0) as score, coalesce(r.max_combo, 0) as max_combo,
  coalesce(r.errors, 0) as errors, r.created_at
from public.runs r
join public.players p on p.id = r.player_id
order by r.player_id, r.mode,
  case when r.mode = 'classic' then r.avg_ms else -coalesce(r.score, 0) end asc,
  r.created_at asc;

grant select on public.leaderboard_modes to anon, authenticated;
