-- Leaderboard holds, and one row per player on every public board.
--
-- WHY. From October 2026 the boards filled with perfect 25,000 games from a
-- handful of players: one account posting dozens a day, and one guest who typed
-- a new street name for almost every game, so each looked like a new player.
-- The answers leak through Google's Street View widget, not through this API
-- (the widget's own Google logo links to the panorama's coordinates), so they
-- cannot be kept out of the browser. What can be controlled is what the public
-- boards show, and that is what this adds:
--
-- 1. board_status on game_sessions: 'eligible' (the default), 'held' (kept off
--    every public board) or 'released' (held, then put back by an admin). A
--    held game still finishes and still shows to the player who played it; only
--    the public boards leave it out, so a farmer is not told to change tactics.
--    held_reason says why: 'repeat-top-score' from the rule below, 'admin' for
--    a hold set by hand, or the name of a backfill.
-- 2. ip_key and client_key: who started a game, as keyed hashes that change
--    every Toronto day (backend/src/player-key.ts). They let the backend notice
--    one player posting top score after top score without storing an IP address
--    or a browser id, and they cannot follow anybody from one day to the next.
-- 3. hold_repeat_top_score(): called by the backend when a game finishes with a
--    top score. Holds it when the same IP, browser or account already has
--    p_allowed top scores inside the window.
-- 4. leaderboard_page(): one page of a public board, each player once (their
--    best game in the period), held games left out. A player is the account
--    when the game has one, otherwise the name typed for it. An unnamed guest
--    game ("Guest 1234") is its own player, since that name is random per game.
--
-- Apply after add_game_modes_and_deadlines.sql and
-- link_game_sessions_to_accounts.sql, whose columns leaderboard_page reads.
-- Safe to run twice. The backend works without it: until it is applied, no game
-- is held and the boards list every game, as before.
--
-- To see what is held:
--   select id, username, total_score, completed_at, held_reason
--     from public.game_sessions
--    where board_status = 'held'
--    order by completed_at desc
--    limit 50;

alter table public.game_sessions
  add column if not exists board_status text not null default 'eligible';

alter table public.game_sessions
  add column if not exists held_reason text;

alter table public.game_sessions
  add column if not exists ip_key text;

alter table public.game_sessions
  add column if not exists client_key text;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'game_sessions_board_status_check'
       and conrelid = 'public.game_sessions'::regclass
  ) then
    alter table public.game_sessions
      add constraint game_sessions_board_status_check
      check (board_status in ('eligible', 'held', 'released'));
  end if;
end;
$$;

-- The hold rule looks a player up by each key. A key lasts one day, so few rows
-- share one and a plain partial index per key is enough.
create index if not exists game_sessions_ip_key_idx
  on public.game_sessions (ip_key)
  where ip_key is not null;

create index if not exists game_sessions_client_key_idx
  on public.game_sessions (client_key)
  where client_key is not null;

-- The admin list of held games, newest first.
create index if not exists game_sessions_held_idx
  on public.game_sessions (completed_at desc)
  where board_status = 'held';

-- Holds a just-finished top score when the same player already has p_allowed
-- top scores finished inside the previous p_window_hours. Returns the game's
-- board_status afterwards, or null when there is no such game.
--
-- "The same player" is any one of: the same IP key, the same browser key, the
-- same account. Matching on any of them is the point: a farmer who opens a fresh
-- browser for every game keeps the IP, and one who switches networks keeps the
-- browser. Held games count towards the total, so a farm stays held all day.
--
-- Only an 'eligible' game is ever changed. A game an admin released stays
-- released, and calling this twice for one game changes nothing the second time.
--
-- Shared challenge-link games are left alone and not counted. They never reach
-- a public board, and replaying a link whose answers you have already seen is
-- not evidence of anything.
create or replace function public.hold_repeat_top_score(
  p_session_id uuid,
  p_min_score integer,
  p_allowed integer,
  p_window_hours integer
)
returns text
language plpgsql
as $$
declare
  v_game record;
  v_prior integer;
begin
  select g.id, g.status, g.mode, g.total_score, g.completed_at, g.user_id,
         g.ip_key, g.client_key, g.board_status
    into v_game
    from public.game_sessions as g
   where g.id = p_session_id;

  if not found then
    return null;
  end if;

  if v_game.status <> 'finished'
     or v_game.mode = 'challenge'
     or v_game.completed_at is null
     or v_game.total_score < p_min_score
     or v_game.board_status <> 'eligible' then
    return v_game.board_status;
  end if;

  select count(*)
    into v_prior
    from public.game_sessions as g
   where g.id <> v_game.id
     and g.status = 'finished'
     and g.mode <> 'challenge'
     and g.total_score >= p_min_score
     and g.completed_at <= v_game.completed_at
     and g.completed_at > v_game.completed_at - make_interval(hours => p_window_hours)
     and (
       (v_game.ip_key is not null and g.ip_key = v_game.ip_key)
       or (v_game.client_key is not null and g.client_key = v_game.client_key)
       or (v_game.user_id is not null and g.user_id = v_game.user_id)
     );

  if v_prior < p_allowed then
    return 'eligible';
  end if;

  update public.game_sessions as g
     set board_status = 'held',
         held_reason = 'repeat-top-score'
   where g.id = v_game.id
     and g.board_status = 'eligible';

  return 'held';
end;
$$;

-- One page of a public board as { total, entries }. `total` counts players, not
-- games, so the page count is right. Each entry is the player's best game in the
-- period: highest score, then earliest finish, the board's existing order.
--
-- p_challenge_date set: that day's daily challenge only. Otherwise every mode but
-- shared challenge links (which can be replayed), finished at or after p_since,
-- or all time when p_since is null.
--
-- One query rather than a page plus a separate count, so the two can never
-- describe different sets of games, and a page past the end still reports the
-- real total instead of zero.
create or replace function public.leaderboard_page(
  p_since timestamptz,
  p_challenge_date date,
  p_limit integer,
  p_offset integer
)
returns jsonb
language sql
stable
as $$
  with candidates as (
    select g.id,
           g.username,
           g.total_score,
           g.rounds_played,
           g.completed_at,
           g.user_id,
           case
             when g.user_id is not null then 'account:' || g.user_id::text
             when g.username is null or g.username ~ '^Guest( [0-9]{4})?$'
               then 'game:' || g.id::text
             else 'name:' || lower(g.username)
           end as player
      from public.game_sessions as g
     where g.status = 'finished'
       and g.board_status <> 'held'
       and case
             when p_challenge_date is not null
               then g.mode = 'daily' and g.challenge_date = p_challenge_date
             else g.mode <> 'challenge'
                  and (p_since is null or g.completed_at >= p_since)
           end
  ),
  best as (
    select distinct on (c.player) c.*
      from candidates as c
     order by c.player, c.total_score desc, c.completed_at asc, c.id
  )
  select jsonb_build_object(
    'total', (select count(*) from best),
    'entries', coalesce(
      (
        select jsonb_agg(
                 to_jsonb(page) - 'player'
                 order by page.total_score desc, page.completed_at asc, page.id
               )
          from (
            select *
              from best
             order by total_score desc, completed_at asc, id
             limit p_limit
            offset p_offset
          ) as page
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function public.hold_repeat_top_score(uuid, integer, integer, integer)
  from public, anon, authenticated;
revoke all on function public.leaderboard_page(timestamptz, date, integer, integer)
  from public, anon, authenticated;
grant execute on function public.hold_repeat_top_score(uuid, integer, integer, integer)
  to service_role;
grant execute on function public.leaderboard_page(timestamptz, date, integer, integer)
  to service_role;
