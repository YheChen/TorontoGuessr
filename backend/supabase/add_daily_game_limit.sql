-- The daily game limit.
--
-- One row per Pacific calendar day, counting the games started that day: one
-- per single-player game, and one per player when a lobby starts or rematches.
-- The backend refuses a new game once the day's count would pass its limit
-- (backend/src/play-limit.ts, 155 by default), which keeps Google Street View
-- inside its 5,000 free panoramas a month.
--
-- Pacific rather than Toronto because Google's daily quota resets at midnight
-- Pacific. The backend works out the day and passes it in.
--
-- Service role only. Row level security is enabled with no policies, matching
-- the other tables, and the functions are not executable with the public anon
-- key, so nobody outside the backend can read or move the counter.
--
-- APPLY THIS BEFORE TURNING PLAY BACK ON. The backend fails closed: until these
-- functions exist, every new game and every lobby start is refused with a 503.
--
-- To see how many games each day used:
--   select day, games from public.daily_game_counts order by day desc limit 31;

create table if not exists public.daily_game_counts (
  day date primary key,
  games integer not null default 0 check (games >= 0),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.daily_game_counts enable row level security;

-- Counts p_count more games for p_day if that keeps the day at or under
-- p_limit, all or nothing, and reports the day's count either way.
--
-- Safe under concurrency. The conditional UPDATE locks the day's row; a
-- concurrent claim waits for that lock, then re-checks its WHERE against the
-- committed count (READ COMMITTED re-evaluates the condition on the updated
-- row). Two requests can never both take the last game.
create or replace function public.claim_daily_games(
  p_day date,
  p_count integer,
  p_limit integer
)
returns table (allowed boolean, used integer)
language plpgsql
as $$
declare
  v_used integer;
begin
  if p_count is null or p_count < 1 then
    raise exception 'claim_daily_games: p_count must be at least 1, got %', p_count;
  end if;

  insert into public.daily_game_counts (day)
  values (p_day)
  on conflict (day) do nothing;

  update public.daily_game_counts as d
     set games = d.games + p_count,
         updated_at = timezone('utc', now())
   where d.day = p_day
     and d.games + p_count <= p_limit
  returning d.games into v_used;

  if found then
    return query select true, v_used;
    return;
  end if;

  select d.games into v_used
    from public.daily_game_counts as d
   where d.day = p_day;

  return query select false, coalesce(v_used, 0);
end;
$$;

-- Gives back games claimed for a start that then failed. Never below zero.
create or replace function public.release_daily_games(
  p_day date,
  p_count integer
)
returns void
language sql
as $$
  update public.daily_game_counts as d
     set games = greatest(d.games - p_count, 0),
         updated_at = timezone('utc', now())
   where d.day = p_day
     and p_count > 0;
$$;

revoke all on function public.claim_daily_games(date, integer, integer)
  from public, anon, authenticated;
revoke all on function public.release_daily_games(date, integer)
  from public, anon, authenticated;
grant execute on function public.claim_daily_games(date, integer, integer)
  to service_role;
grant execute on function public.release_daily_games(date, integer)
  to service_role;
