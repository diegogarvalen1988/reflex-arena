-- Reflex Arena: esquema inicial
-- players: un perfil por identidad anónima de Supabase Auth (id = auth.uid())
-- runs: una fila por partida guardada

create table if not exists public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  alias text not null check (char_length(btrim(alias)) between 2 and 16
                              and alias ~ '^[A-Za-z0-9_ÁÉÍÓÚÑáéíóúñ -]+$'),
  created_at timestamptz not null default now()
);

create table if not exists public.runs (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  avg_ms integer not null check (avg_ms between 80 and 3000),
  best_ms integer not null check (best_ms between 50 and 3000),
  rounds_completed smallint not null check (rounds_completed between 1 and 5),
  created_at timestamptz not null default now(),
  check (best_ms <= avg_ms)
);

create index if not exists runs_avg_idx on public.runs (avg_ms asc, created_at asc);
create index if not exists runs_player_idx on public.runs (player_id);

alter table public.players enable row level security;
alter table public.runs enable row level security;

-- Lectura pública (la tabla de posiciones es pública; solo contiene alias y tiempos)
create policy "players readable by everyone" on public.players
  for select to anon, authenticated using (true);
create policy "runs readable by everyone" on public.runs
  for select to anon, authenticated using (true);

-- Escritura: solo la identidad autenticada (anónima) sobre su propio perfil/partidas
create policy "insert own player" on public.players
  for insert to authenticated with check (id = (select auth.uid()));
create policy "update own player" on public.players
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "insert own runs" on public.runs
  for insert to authenticated with check (player_id = (select auth.uid()));
-- Sin políticas de update/delete en runs: las partidas no se editan desde el cliente.

-- Límite simple anti-spam: máximo 1 partida cada 5 segundos por jugador
create or replace function public.runs_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.runs
             where player_id = new.player_id and created_at > now() - interval '5 seconds') then
    raise exception 'Demasiadas partidas seguidas, espera unos segundos';
  end if;
  return new;
end $$;
revoke execute on function public.runs_rate_limit() from public, anon, authenticated;

create trigger runs_rate_limit before insert on public.runs
  for each row execute function public.runs_rate_limit();

-- Vista de la tabla de posiciones: mejor partida (menor promedio) por jugador
create or replace view public.leaderboard with (security_invoker = true) as
select distinct on (r.player_id)
  r.id, p.alias, r.avg_ms, r.best_ms, r.rounds_completed, r.created_at
from public.runs r
join public.players p on p.id = r.player_id
order by r.player_id, r.avg_ms asc, r.created_at asc;

grant select on public.leaderboard to anon, authenticated;

-- Realtime: notificar nuevas partidas
alter publication supabase_realtime add table public.runs;
