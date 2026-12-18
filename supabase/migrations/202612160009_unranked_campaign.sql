-- Serialize the scoring cutover with live match finishes.
lock table pit.tables in share row exclusive mode;
create or replace function pit.finish_match() returns trigger
language plpgsql set search_path='' as $$
declare
  winner integer := (new.board#>>'{g,winner}')::integer;
  home integer;
  away integer;
  score numeric;
  a integer;
  b integer;
  rolls jsonb := '[]';
begin
  -- Only a timeout without either submission reaches scoring without a winner.
  if winner is null and new.board->>'timedOut' = 'true' then
    a := (new.board#>>'{g,players,0,gold}')::integer;
    b := (new.board#>>'{g,players,1,gold}')::integer;
    if a is null or b is null then raise exception 'Missing balances'; end if;
    while a = b loop
      a := floor(random()*20)::integer + 1;
      b := floor(random()*20)::integer + 1;
      rolls := rolls || jsonb_build_array(jsonb_build_array(a,b));
    end loop;
    winner := case when a > b then 0 else 1 end;
    new.board := jsonb_set(new.board,'{g,winner}',to_jsonb(winner))
      || jsonb_build_object('timeoutRolls',rolls);
  end if;
  if winner is null or winner not in (0,1) then raise exception 'Missing match winner'; end if;
  -- Campaigns still need a decisive timeout and the progression trigger.
  if new.board ? 'stage' then
    new.rating_change := null;
    return new;
  end if;
  score := 1 - winner;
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
    losses=losses+case when player=(array[new.host,new.guest])[2-winner] then 1 else 0 end
    where player in(new.host,new.guest);
  return new;
end $$;

-- Reverse only the actual changes posted by previously ranked campaign duels.
-- Clearing the stored delta also makes this correction safe to repeat.
with deductions as (
  select host, sum(rating_change) as points,
    count(*) filter (where board#>>'{g,winner}'='0') as wins,
    count(*) filter (where board#>>'{g,winner}'='1') as losses
  from pit.tables
  where guest is null and board ? 'stage' and rating_change is not null
  group by host
)
update pit.records r set elo=r.elo-d.points, wins=r.wins-d.wins, losses=r.losses-d.losses
from deductions d where r.player=d.host;

delete from pit.records r where wins=0 and losses=0 and draws=0 and elo=1000
  and exists (select 1 from pit.tables t where t.host=r.player and t.guest is null
    and t.board ? 'stage' and t.rating_change is not null);

update pit.tables set rating_change=null
  where guest is null and board ? 'stage' and rating_change is not null;
