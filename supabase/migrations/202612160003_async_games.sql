-- Store only settled rounds in the public-to-participants replay.
alter table pit.tables
  alter column expires set default now()+interval '7 days',
  add column history jsonb not null default '[]',
  add column changed timestamptz not null default now();

update pit.tables set expires=now()+interval '7 days',
  history=case when board->>'result' is not null then jsonb_build_array(board->'result') else '[]'::jsonb end;

create or replace function public.pit_lobby(actor uuid, op text, arg text default '',
  table_id uuid default null, expected integer default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  mine text;
  peer uuid;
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

  if op='challenge' then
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

  if table_id is not null and op in('accept','poll','save','history') then
    select * into room from pit.tables where id=table_id and actor in(host,guest) and board is not null;
    if found then
      return result || jsonb_build_object('room',room.id,'seat',case when room.host=actor then 0 else 1 end,
        'opponent',(select handle from pit.members where id in(room.host,room.guest) and id<>actor),
        'deadline',room.expires,'revision',room.revision,'board',room.board)
        || case when op='history' then jsonb_build_object('history',room.history) else '{}'::jsonb end;
    end if;
  end if;

  -- Send only summaries, never pending hands or amounts.
  return result || jsonb_build_object('games',coalesce((
    select jsonb_agg(jsonb_build_object(
      'room',t.id,'opponent',m.handle,'seat',case when host=actor then 0 else 1 end,
      'deadline',expires,'changed',changed,'phase',board#>>'{g,phase}',
      'round',board#>'{g,round}','winner',board#>'{g,winner}',
      'waiting',board->'pending'->>(case when host=actor then 0 else 1 end) is not null,
      'ready',board->'pending'->>(case when host=actor then 1 else 0 end) is not null
    ) order by changed desc,t.id)
    from pit.tables t join pit.members m on m.id=case when host=actor then guest else host end
    where actor in(host,guest)
  ),'[]'::jsonb),'players',coalesce((
    select jsonb_agg(handle order by handle) from pit.members m
    where id<>actor and seen>now()-interval '35 seconds' and not exists(
      select 1 from pit.tables where host in(actor,m.id) and guest in(actor,m.id)
        and (board is null or board#>>'{g,phase}'<>'over'))
  ),'[]'::jsonb));
end $$;
revoke all on function public.pit_lobby(uuid,text,text,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.pit_lobby(uuid,text,text,uuid,integer,jsonb) to service_role;
