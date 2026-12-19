-- LiveMini: creator opt-in gift-value leaderboard; raw events are private.
begin;
create table if not exists public.livemini_gift_events (
  event_id text primary key check (length(event_id) between 1 and 128),
  creator text not null check (creator ~ '^[a-z0-9._]{2,24}$' and right(creator,1) <> '.'),
  session_id text not null check (length(session_id) between 1 and 128),
  gift_id text not null check (length(gift_id) between 1 and 128),
  gift_name text not null check (length(gift_name) between 1 and 40),
  gift_units integer not null check (gift_units between 1 and 99999),
  unit_coin_value integer not null check (unit_coin_value between 0 and 10000000),
  gift_coins bigint generated always as (gift_units::bigint * unit_coin_value::bigint) stored,
  received_at timestamptz not null default now()
);
create index if not exists livemini_gift_events_creator_received_idx on public.livemini_gift_events(creator,received_at desc);
create table if not exists public.livemini_creator_leaderboard (
  creator text primary key check (creator ~ '^[a-z0-9._]{2,24}$' and right(creator,1) <> '.'),
  gift_units bigint not null default 0 check(gift_units>=0),
  gift_events bigint not null default 0 check(gift_events>=0),
  gift_coins bigint not null default 0 check(gift_coins>=0),
  platform_coin_equivalent numeric generated always as (gift_coins::numeric * 0.10) stored,
  updated_at timestamptz not null default now()
);
create index if not exists livemini_creator_leaderboard_coins_idx on public.livemini_creator_leaderboard(gift_coins desc, creator);
alter table public.livemini_gift_events enable row level security;
alter table public.livemini_creator_leaderboard enable row level security;
revoke all on public.livemini_gift_events from public,anon,authenticated;
revoke all on public.livemini_creator_leaderboard from public,anon,authenticated;
grant select on public.livemini_creator_leaderboard to anon,authenticated;
drop policy if exists livemini_public_creator_rankings on public.livemini_creator_leaderboard;
create policy livemini_public_creator_rankings on public.livemini_creator_leaderboard
  for select to anon,authenticated using (true);
-- One transaction: a retry of an existing provider event cannot increment creator totals.
-- Security invoker: only service_role may execute, with explicit table privileges.
grant select,insert on public.livemini_gift_events to service_role;
grant select,insert,update on public.livemini_creator_leaderboard to service_role;
create or replace function public.livemini_record_gift(
  p_event_id text,p_creator text,p_session_id text,p_gift_id text,p_gift_name text,
  p_gift_units integer,p_unit_coin_value integer,p_received_at timestamptz
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare inserted_coins bigint;
begin
  insert into public.livemini_gift_events(event_id,creator,session_id,gift_id,gift_name,gift_units,unit_coin_value,received_at)
  values(p_event_id,p_creator,p_session_id,p_gift_id,p_gift_name,p_gift_units,p_unit_coin_value,p_received_at)
  on conflict (event_id) do nothing returning gift_coins into inserted_coins;
  if not found then return false; end if;
  insert into public.livemini_creator_leaderboard(creator,gift_units,gift_events,gift_coins,updated_at)
  values(p_creator,p_gift_units,1,inserted_coins,now())
  on conflict (creator) do update set
    gift_units = public.livemini_creator_leaderboard.gift_units + excluded.gift_units,
    gift_events = public.livemini_creator_leaderboard.gift_events + 1,
    gift_coins = public.livemini_creator_leaderboard.gift_coins + excluded.gift_coins,
    updated_at = now();
  return true;
end;
$$;
revoke all on function public.livemini_record_gift(text,text,text,text,text,integer,integer,timestamptz) from public,anon,authenticated;
grant execute on function public.livemini_record_gift(text,text,text,text,text,integer,integer,timestamptz) to service_role;
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(
  select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='livemini_creator_leaderboard'
 ) then
  alter publication supabase_realtime add table public.livemini_creator_leaderboard;
 end if;
end $$;
commit;
