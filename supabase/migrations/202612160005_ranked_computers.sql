-- An AI seat has no auth account. The Edge Function creates the profile and
-- persists its private choices inside the board, just like a submitted hand.
alter table pit.tables alter column guest drop not null;
alter table pit.tables add constraint pit_guest_or_bot check (
  (guest is not null and board->>'bot' is null)
  or (guest is null and board->'bot'->>'name' is not null)
);
create unique index pit_active_computer on pit.tables(host)
  where guest is null and board#>>'{g,phase}' <> 'over';
alter table pit.tables add column rating_change integer;

create table pit.records (
  player uuid primary key references pit.members(id) on delete cascade,
  elo integer not null default 1000,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0
);
alter table pit.records enable row level security;
revoke all on pit.records from public,anon,authenticated;

-- The compare-and-swap board update and the score changes commit together.
create function pit.finish_match() returns trigger
language plpgsql set search_path='' as $$
declare
  winner integer := (new.board#>>'{g,winner}')::integer;
  home integer;
  away integer;
  score numeric := case winner when 0 then 1 when 1 then 0 else 0.5 end;
begin
  insert into pit.records(player)
    select id from unnest(array[new.host,new.guest]) as id where id is not null order by id
    on conflict do nothing;
  perform 1 from pit.records where player in(new.host,new.guest) order by player for update;
  select elo into home from pit.records where player=new.host;
  if new.guest is null then
    away := (new.board#>>'{bot,rating}')::integer;
  else
    select elo into away from pit.records where player=new.guest;
  end if;
  new.rating_change := round(32 * (score - 1/(1+power(10::numeric,(away-home)/400.0))));
  update pit.records set
    elo=elo+case when player=new.host then new.rating_change else -new.rating_change end,
    wins=wins+case when player=(array[new.host,new.guest])[winner+1] then 1 else 0 end,
    losses=losses+case when player=(array[new.host,new.guest])[2-winner] then 1 else 0 end,
    draws=draws+case when winner is null then 1 else 0 end
    where player in(new.host,new.guest);
  return new;
end $$;
create trigger pit_score_finished before update of board on pit.tables
  for each row when (old.board#>>'{g,phase}' <> 'over' and new.board#>>'{g,phase}' = 'over')
  execute function pit.finish_match();

create view pit.standings as
  select player,elo,wins,losses,draws,rank() over(order by elo desc) as place
  from pit.records;

create or replace function public.pit_lobby(actor uuid, op text, arg text default '',
  table_id uuid default null, expected integer default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  mine text;
  peer uuid;
  selected_room uuid := table_id;
  room pit.tables%rowtype;
  result jsonb;
  deadline timestamptz := now()+interval '7 days';
begin
  if op='claim' then
    insert into pit.members(id,handle) values(actor,arg) on conflict(id) do nothing;
  end if;
  update pit.members set seen = case when op='away' then '-infinity' else now() end
    where id=actor returning handle into mine;
  if mine is null then return jsonb_build_object('claim',true); end if;
  result=jsonb_build_object('me',mine);

  -- Resolve expiry when either participant returns. Polling never extends a clock.
  delete from pit.tables where actor in(host,guest) and board is null and expires<=now();
  update pit.tables set changed=expires,revision=revision+1,
    board=jsonb_set(jsonb_set(board,'{g,phase}','"over"'),'{g,winner}',
      case when board#>>'{pending,0}' is not null then '0'::jsonb
           when board#>>'{pending,1}' is not null then '1'::jsonb
           else 'null'::jsonb end) || '{"timedOut":true}'::jsonb
    where actor in(host,guest) and expires<=now() and board#>>'{g,phase}'<>'over';

  if op='computer' then
    -- The member update above serializes concurrent starts for this account.
    select id into selected_room from pit.tables where host=actor and guest is null
      and board#>>'{g,phase}' <> 'over';
    if not found then
      insert into pit.tables(host,board,expires) values(actor,payload,deadline)
        returning id into selected_room;
    end if;
  elsif op='challenge' then
    select id into peer from pit.members where lower(handle)=lower(arg) and id<>actor;
    if peer is null then raise exception 'Player unavailable'; end if;
    perform pg_advisory_xact_lock(hashtextextended(least(actor,peer)::text||greatest(actor,peer)::text,0));
    if exists(select 1 from pit.tables where host in(actor,peer) and guest in(actor,peer)
        and (board is null or board#>>'{g,phase}'<>'over')) then
      raise exception 'Already playing';
    end if;
    insert into pit.tables(host,guest) values(actor,peer);
  elsif op='accept' then
    update pit.tables set board=payload, expires=deadline,changed=now()
      where id=table_id and guest=actor and board is null and expires>now();
  elsif op='decline' then
    delete from pit.tables where id=table_id and actor in(host,guest) and board is null;
  elsif op='save' then
    update pit.tables set board=payload,revision=revision+1,expires=deadline,changed=now(),
      history=case when payload->>'result' is not null
        and (payload#>>'{result,round}')::int > coalesce((history#>>'{-1,round}')::int,0)
        then history||jsonb_build_array(payload->'result') else history end
      where id=table_id and actor in(host,guest) and revision=expected
        and expires>now() and board#>>'{g,phase}'<>'over';
    if not found then raise exception 'Retry'; end if;
  end if;

  result=result||jsonb_build_object('record',coalesce(
    (select to_jsonb(r)-'player' from pit.standings r where player=actor),
    '{"elo":1000,"wins":0,"losses":0,"draws":0,"place":null}'::jsonb));

  if selected_room is not null and op in('computer','accept','poll','save','history') then
    select * into room from pit.tables where id=selected_room and actor in(host,guest) and board is not null;
    if found then
      return result || jsonb_build_object('room',room.id,'seat',case when room.host=actor then 0 else 1 end,
        'opponent',coalesce(room.board#>>'{bot,name}',(select handle from pit.members where id in(room.host,room.guest) and id<>actor)),
        'bot',room.board->'bot','delta',case when room.host=actor then room.rating_change else -room.rating_change end,
        'deadline',room.expires,'revision',room.revision,'board',room.board)
        || case when op='history' then jsonb_build_object('history',room.history) else '{}'::jsonb end;
    end if;
  end if;

  -- Send only summaries, never pending hands or amounts.
  return result || jsonb_build_object('games',coalesce((
    select jsonb_agg(jsonb_build_object(
      'room',t.id,'opponent',coalesce(t.board#>>'{bot,name}',m.handle),
      'bot',board->'bot','delta',case when host=actor then rating_change else -rating_change end,'seat',case when host=actor then 0 else 1 end,
      'deadline',expires,'changed',changed,'phase',board#>>'{g,phase}',
      'round',board#>'{g,round}','winner',board#>'{g,winner}',
      'waiting',board->'pending'->>(case when host=actor then 0 else 1 end) is not null,
      'ready',board->'pending'->>(case when host=actor then 1 else 0 end) is not null
    ) order by changed desc,t.id)
    from pit.tables t left join pit.members m on m.id=case when host=actor then guest else host end
    where actor in(host,guest)
  ),'[]'::jsonb),'leaders',coalesce((
    select jsonb_agg((to_jsonb(r)-'player')||jsonb_build_object('handle',m.handle) order by r.place,m.handle)
    from pit.standings r join pit.members m on r.player=m.id
  ),'[]'::jsonb),'directory',coalesce((
    select jsonb_agg(jsonb_build_object('handle',handle,'online',online)
      order by online desc,lower(handle))
    from (select handle, seen>now()-interval '35 seconds' as online
      from pit.members where id<>actor) as roster
  ),'[]'::jsonb),
  -- Older Tavern clients still expect available online handles here.
  'players',coalesce((
    select jsonb_agg(handle order by handle) from pit.members m
    where id<>actor and seen>now()-interval '35 seconds' and not exists(
      select 1 from pit.tables where host in(actor,m.id) and guest in(actor,m.id)
        and (board is null or board#>>'{g,phase}'<>'over'))
  ),'[]'::jsonb));
end $$;
revoke all on function public.pit_lobby(uuid,text,text,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.pit_lobby(uuid,text,text,uuid,integer,jsonb) to service_role;
