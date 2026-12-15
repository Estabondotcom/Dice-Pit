-- All game data stays outside the exposed public schema.
create schema if not exists pit;
revoke all on schema pit from public, anon, authenticated;
create table pit.members (
  id uuid primary key references auth.users on delete cascade,
  handle text not null check (handle ~ '^[A-Za-z0-9_]{3,20}$'),
  seen timestamptz not null default now()
);
create unique index pit_handles on pit.members(lower(handle));
create table pit.tables (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references pit.members on delete cascade,
  guest uuid not null references pit.members on delete cascade,
  check(host <> guest),
  expires timestamptz not null default now()+interval '30 seconds',
  board jsonb,
  revision integer not null default 0,
  departed uuid
);
create index pit_host on pit.tables(host);
create index pit_guest on pit.tables(guest);
alter table pit.members enable row level security;
alter table pit.tables enable row level security;

-- Only the Edge Function can translate handles for password verification.
create or replace function public.pit_email(handle_in text) returns text
language sql security definer set search_path='' as $$
  select u.email::text from pit.members m join auth.users u on u.id=m.id
  where lower(m.handle)=lower(handle_in) and u.email_confirmed_at is not null;
$$;
revoke all on function public.pit_email(text) from public,anon,authenticated;
grant execute on function public.pit_email(text) to service_role;

-- A private server call. Never expose the returned board directly to browsers.
create or replace function public.pit_lobby(actor uuid, op text, arg text default '',
  table_id uuid default null, expected integer default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  mine text;
  peer uuid;
  room pit.tables%rowtype;
  result jsonb;
begin
  if op='claim' then
    insert into pit.members(id,handle) values(actor,arg) on conflict(id) do nothing;
  end if;
  update pit.members set seen = case when op='away' then '-infinity' else now() end
    where id=actor returning handle into mine;
  if mine is null then return jsonb_build_object('claim',true); end if;
  if op='challenge' then
    -- Serialize competing invitations so a player can occupy only one table.
    perform pg_advisory_xact_lock(726443);
    select id into peer from pit.members where lower(handle)=lower(arg)
      and id<>actor and seen>now()-interval '35 seconds';
    if peer is null or exists(select 1 from pit.tables where expires>now()
      and (host in (actor,peer) and departed is distinct from host or guest in (actor,peer) and departed is distinct from guest)) then
      raise exception 'Player unavailable';
    end if;
    delete from pit.tables where expires<=now();
    insert into pit.tables(host,guest) values(actor,peer);
  elsif op='accept' then
    update pit.tables set board=payload, expires=now()+interval '1 day'
      where id=table_id and guest=actor and board is null and expires>now();
  elsif op='decline' then
    delete from pit.tables where id=table_id and actor in (host,guest) and board is null;
  elsif op='save' then
    update pit.tables set board=payload,revision=revision+1,expires=now()+interval '1 day'
      where id=table_id and actor in (host,guest) and revision=expected
        and board is not null and expires>now() and departed is null;
    if not found then raise exception 'Retry'; end if;
  elsif op='leave' then
    delete from pit.tables where id=table_id and actor in (host,guest) and departed is not null;
    update pit.tables set departed=actor, expires=now()+interval '5 minutes'
      where id=table_id and actor in(host,guest) and board->'g'->>'phase'='over';
  end if;
  select * into room from pit.tables where actor in(host,guest) and expires>now()
    and departed is distinct from actor;
  result=jsonb_build_object('me',mine);
  if room.id is not null then
    return result || jsonb_build_object('room',room.id,'seat',case when room.host=actor then 0 else 1 end,
      'opponent',(select handle from pit.members where id in(room.host,room.guest) and id<>actor),
      'revision',room.revision,'board',room.board);
  end if;
  return result || jsonb_build_object('players',coalesce((
    select jsonb_agg(handle order by handle) from pit.members m
    where id<>actor and seen>now()-interval '35 seconds' and not exists(
      select 1 from pit.tables t where m.id in(t.host,t.guest) and t.expires>now()
        and t.departed is distinct from m.id)
  ),'[]'::jsonb));
end $$;
revoke all on function public.pit_lobby(uuid,text,text,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.pit_lobby(uuid,text,text,uuid,integer,jsonb) to service_role;
