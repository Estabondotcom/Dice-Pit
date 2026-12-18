alter table pit.members
  add column campaign_wins integer not null default 0 check (campaign_wins between 0 and 12),
  add column campaign_losses integer not null default 0,
  add column golden boolean not null default false,
  add column celestial boolean not null default false,
  drop constraint members_avatar_check,
  add constraint members_avatar_check check (
    avatar in ('Red','Orange','Yellow','Green','Blue','Indigo','Violet','White','Grey','Teal')
    or (avatar='Golden' and golden) or (avatar='Celestial' and celestial));

-- Allow one random game alongside one campaign game.
drop index pit.pit_active_computer;
create unique index pit_active_computer on pit.tables(host, (board ? 'stage'))
  where guest is null and board#>>'{g,phase}' <> 'over';

-- Run after the ranked scoring trigger has settled any timeout.
create function pit.advance_campaign() returns trigger
language plpgsql set search_path='' as $$
begin
  update pit.members set
    campaign_wins=campaign_wins + case when new.board#>>'{g,winner}'='0' then 1 else 0 end,
    campaign_losses=campaign_losses + case when new.board#>>'{g,winner}'='1' then 1 else 0 end,
    golden=golden or (campaign_wins=11 and new.board#>>'{g,winner}'='0'),
    celestial=celestial or (campaign_wins=11 and campaign_losses=0 and new.board#>>'{g,winner}'='0')
    where id=new.host and campaign_wins+1=(new.board->>'stage')::int;
  if not found then raise exception 'Invalid campaign stage'; end if;
  return new;
end $$;
create trigger campaign_result after update of board on pit.tables
  for each row when (new.board ? 'stage' and old.board#>>'{g,phase}' <> 'over'
    and new.board#>>'{g,phase}'='over') execute function pit.advance_campaign();

create or replace function public.pit_lobby(actor uuid, op text, arg text default '',
  table_id uuid default null, expected integer default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  mine text;
  cloak text;
  peer uuid;
  selected_room uuid := table_id;
  room pit.tables%rowtype;
  result jsonb;
  deadline timestamptz := now()+interval '7 days';
begin
  if op='claim' then
    insert into pit.members(id,handle) values(actor,arg) on conflict(id) do nothing;
  end if;
  if op='avatar' then
    update pit.members set avatar=arg where id=actor;
  end if;
  update pit.members set seen = case when op='away' then '-infinity' else now() end
    where id=actor returning handle,avatar into mine,cloak;
  if mine is null then return jsonb_build_object('claim',true); end if;
  result=jsonb_build_object('me',mine,'avatar',cloak);

  -- Resolve expiry when either participant returns. Polling never extends a clock.
  delete from pit.tables where actor in(host,guest) and board is null and expires<=now();
  update pit.tables set changed=expires,revision=revision+1,
    board=jsonb_set(jsonb_set(board,'{g,phase}','"over"'),'{g,winner}',
      case when board#>>'{pending,0}' is not null then '0'::jsonb
           when board#>>'{pending,1}' is not null then '1'::jsonb
           else 'null'::jsonb end) || '{"timedOut":true}'::jsonb
    where actor in(host,guest) and expires<=now() and board#>>'{g,phase}'<>'over';

  if op='resetCampaign' then
    -- Surrender an open duel through the usual scoring path before restarting.
    update pit.tables set changed=now(),revision=revision+1,
      board=jsonb_set(jsonb_set(board,'{g,phase}','"over"'),'{g,winner}','1') || '{"resigned":0}'::jsonb
      where host=actor and board ? 'stage' and board#>>'{g,phase}' <> 'over';
    update pit.members set campaign_wins=0,campaign_losses=0 where id=actor;
  elsif op in ('computer','campaign') then
    -- The member update above serializes concurrent starts for this account.
    select id into selected_room from pit.tables where host=actor and guest is null
      and (board ? 'stage')=(op='campaign')
      and board#>>'{g,phase}' <> 'over';
    if not found then
      if op='campaign' and not exists (
        select 1 from pit.members where id=actor and campaign_wins<12
          and campaign_wins+1=(payload->>'stage')::int
      ) then raise exception 'Retry'; end if;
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

  result=result||jsonb_build_object('campaign',(
    select jsonb_build_object('wins',campaign_wins,'losses',campaign_losses,
      'golden',golden,'celestial',celestial) from pit.members where id=actor
  ),'record',coalesce(
    (select to_jsonb(r)-'player'-'draws' from pit.standings r where player=actor),
    '{"elo":1000,"wins":0,"losses":0,"place":null}'::jsonb));

  if selected_room is not null and op in('computer','campaign','accept','poll','save','history') then
    select * into room from pit.tables where id=selected_room and actor in(host,guest) and board is not null;
    if found then
      return result || jsonb_build_object('room',room.id,'seat',case when room.host=actor then 0 else 1 end,
        'opponentAvatar',(select avatar from pit.members where id in(room.host,room.guest) and id<>actor),
        'opponent',coalesce(room.board#>>'{bot,name}',(select handle from pit.members where id in(room.host,room.guest) and id<>actor)),
        'stage',room.board->'stage','bot',room.board->'bot','delta',case when room.host=actor then room.rating_change else -room.rating_change end,
        'timeoutRolls',room.board->'timeoutRolls','deadline',room.expires,'revision',room.revision,'board',room.board)
        || case when op='history' then jsonb_build_object('history',room.history) else '{}'::jsonb end;
    end if;
  end if;

  -- Send only summaries, never pending hands or amounts.
  return result || jsonb_build_object('games',coalesce((
    select jsonb_agg(jsonb_build_object(
      'room',t.id,'opponent',coalesce(t.board#>>'{bot,name}',m.handle),
      'stage',board->'stage','bot',board->'bot','delta',case when host=actor then rating_change else -rating_change end,'seat',case when host=actor then 0 else 1 end,
      'deadline',expires,'changed',changed,'phase',board#>>'{g,phase}',
      'round',board#>'{g,round}','winner',board#>'{g,winner}',
      'waiting',board->'pending'->>(case when host=actor then 0 else 1 end) is not null,
      'ready',board->'pending'->>(case when host=actor then 1 else 0 end) is not null
    ) order by changed desc,t.id)
    from pit.tables t left join pit.members m on m.id=case when host=actor then guest else host end
    where actor in(host,guest)
  ),'[]'::jsonb),'leaders',coalesce((
    select jsonb_agg((to_jsonb(r)-'player'-'draws')||jsonb_build_object('handle',m.handle) order by r.place,m.handle)
    from pit.standings r join pit.members m on r.player=m.id
  ),'[]'::jsonb),'directory',coalesce((
    select jsonb_agg(jsonb_build_object('handle',handle,'avatar',avatar,'online',online)
      order by online desc,lower(handle))
    from (select handle, avatar, seen>now()-interval '35 seconds' as online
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
