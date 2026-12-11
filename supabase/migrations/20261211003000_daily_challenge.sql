-- Reflex Arena: desafío diario (migración aditiva; no borra datos)

-- Permitir el modo 'daily' (8 rondas)
alter table public.runs drop constraint if exists runs_mode_check;
alter table public.runs add constraint runs_mode_check
  check (mode in ('classic', 'speed', 'survival', 'daily'));
alter table public.runs drop constraint if exists runs_rounds_completed_check;
alter table public.runs add constraint runs_rounds_completed_check
  check (rounds_completed between 1 and 400
         and (mode <> 'classic' or rounds_completed <= 5)
         and (mode <> 'daily' or rounds_completed <= 8));

-- Día del desafío: lo fija SIEMPRE el servidor (hora de Santiago), nunca el cliente
alter table public.runs add column if not exists challenge_day date;

create or replace function public.runs_set_challenge_day() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.mode = 'daily' then
    new.challenge_day := (now() at time zone 'America/Santiago')::date;
  else
    new.challenge_day := null;
  end if;
  return new;
end $$;
revoke execute on function public.runs_set_challenge_day() from public, anon, authenticated;

drop trigger if exists runs_set_challenge_day on public.runs;
create trigger runs_set_challenge_day before insert on public.runs
  for each row execute function public.runs_set_challenge_day();

create index if not exists runs_daily_idx on public.runs (challenge_day, score desc) where mode = 'daily';

-- Referencia temporal del servidor para la semilla del día
create or replace function public.daily_info() returns json
language sql stable set search_path = public as $$
  select json_build_object(
    'day', (now() at time zone 'America/Santiago')::date,
    'server_time', now()
  )
$$;
grant execute on function public.daily_info() to anon, authenticated;

-- Ranking diario: mejor partida de cada jugador por día, con posición
create or replace view public.leaderboard_daily with (security_invoker = true) as
select b.*, rank() over (partition by b.challenge_day order by b.score desc, b.created_at asc) as position
from (
  select distinct on (r.player_id, r.challenge_day)
    r.id, r.player_id, p.alias, r.challenge_day, r.avg_ms, r.best_ms, r.rounds_completed,
    coalesce(r.score, 0) as score, coalesce(r.max_combo, 0) as max_combo, r.created_at
  from public.runs r
  join public.players p on p.id = r.player_id
  where r.mode = 'daily' and r.challenge_day is not null
  order by r.player_id, r.challenge_day, coalesce(r.score, 0) desc, r.created_at asc
) b;
grant select on public.leaderboard_daily to anon, authenticated;
