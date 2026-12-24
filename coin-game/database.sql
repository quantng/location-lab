create schema if not exists coin;
revoke all on schema coin from public;
create table coin.settings(id int primary key default 1 check(id=1), round int not null default 1, open boolean not null default true,
  start_cents int not null default 2500, p numeric not null default 0.6, flips int not null default 100, minutes int not null default 30,
  cap_cents int not null default 0, domain text not null default '', board boolean not null default false, admin_hash text not null);
create table coin.players(id bigint generated always as identity primary key, email text not null, round int not null, token uuid not null default gen_random_uuid(),
  balance bigint not null, n int not null default 0, share_sum numeric not null default 0, share_max numeric not null default 0, tails int not null default 0,
  done text not null default '', p_call text, p_bet bigint, p_coin text, started timestamptz not null default now(), last_at timestamptz not null default now(), unique(email,round));
create table coin.flips(player_id bigint not null references coin.players on delete cascade, n int not null, call text not null, bet bigint not null,
  coin text not null, gain bigint not null, balance bigint not null, at timestamptz not null default now(), primary key(player_id,n));
alter table coin.settings enable row level security; alter table coin.players enable row level security; alter table coin.flips enable row level security;

create function coin.view(pl coin.players, s coin.settings) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('ok',true,'email',pl.email,'balance',pl.balance,'n',pl.n,'done',pl.done,'tails',pl.tails,'max',pl.share_max,
  'avg',case when pl.n>0 then pl.share_sum/pl.n else 0 end,
  'left',greatest(0,round(extract(epoch from pl.started+make_interval(mins=>s.minutes)-clock_timestamp()))),
  'last',(select jsonb_build_object('n',f.n,'call',f.call,'bet',f.bet,'coin',f.coin,'gain',f.gain,'balance',f.balance) from coin.flips f where f.player_id=pl.id and f.n=pl.n),
  'coins',(select coalesce(jsonb_agg(f.coin order by f.n),'[]') from coin.flips f where f.player_id=pl.id),
  'hist',jsonb_build_array(jsonb_build_array(0,s.start_cents))||(select coalesce(jsonb_agg(jsonb_build_array(f.n,f.balance) order by f.n),'[]') from coin.flips f where f.player_id=pl.id)) $$;

create function coin.fail(code text, msg text) returns jsonb language sql immutable set search_path='' as $$ select jsonb_build_object('ok',false,'code',code,'message',msg) $$;

-- applies a bet that was already saved together with its coin
create function coin.settle(pid bigint) returns coin.players language plpgsql set search_path='' as $$
declare s coin.settings; pl coin.players; before bigint; share numeric;
begin
 select * into s from coin.settings; select * into pl from coin.players where id=pid for update;
 if pl.p_coin is null then return pl; end if;
 before:=pl.balance; share:=pl.p_bet::numeric/before; pl.balance:=before+case when pl.p_coin=pl.p_call then pl.p_bet else -pl.p_bet end; pl.n:=pl.n+1;
 if s.cap_cents>0 and pl.balance>=s.cap_cents then pl.balance:=s.cap_cents; pl.done:='Maximum reached'; end if;
 if pl.balance<1 then pl.done:='Bust'; elsif pl.done='' and pl.n>=s.flips then pl.done:='All flips used'; end if;
 insert into coin.flips values(pl.id,pl.n,pl.p_call,pl.p_bet,pl.p_coin,pl.balance-before,pl.balance);
 update coin.players set balance=pl.balance,n=pl.n,done=pl.done,share_sum=share_sum+share,share_max=greatest(share_max,share),
  tails=tails+(pl.p_call='Tails')::int,last_at=now(),p_call=null,p_bet=null,p_coin=null where id=pid returning * into pl;
 return pl;
end $$;

create function public.coin_game(q jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s coin.settings; pl coin.players; a text:=q->>'action'; em text:=lower(trim(coalesce(q->>'email',''))); tk text:=q->>'token';
 b bigint; late boolean;
begin
 select * into s from coin.settings;
 if a='info' then return jsonb_build_object('ok',true,'open',s.open,'start',s.start_cents,'p',s.p,'flips',s.flips,'minutes',s.minutes,'cap',s.cap_cents,'domain',s.domain); end if;
 if a='board' then
  if not s.board then return '{"ok":true,"show":false}'; end if;
  return jsonb_build_object('ok',true,'show',true,'top',(select coalesce(jsonb_agg(jsonb_build_object('who',left(x.email,2)||'•••','balance',x.balance) order by x.balance desc,x.id),'[]')
   from (select * from coin.players where round=s.round order by balance desc,id limit 10) x)); end if;
 if a='join' then
  if length(em)>100 or em !~ '^[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then return coin.fail('email','Please enter a valid email address.'); end if;
  if coalesce(tk,'') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return coin.fail('bad','Please reload the page and try again.'); end if;
  if s.domain<>'' and split_part(em,'@',2)<>s.domain then return coin.fail('email','Please use your @'||s.domain||' email.'); end if;
  if not exists(select 1 from coin.players where email=em and round=s.round) then
   if not s.open then return coin.fail('closed','The game is not open right now.'); end if;
   insert into coin.players(email,round,balance,token) values(em,s.round,s.start_cents,tk::uuid) on conflict do nothing returning * into pl;
   if found then return coin.view(pl,s)||jsonb_build_object('token',pl.token); end if;
  end if;
 end if;
 if a not in('join','bet','flip','finish') or a is null then return coin.fail('bad','Unknown request.'); end if;
 select * into pl from coin.players where email=em and round=s.round for update;
 if not found or tk is distinct from pl.token::text then
  if a='join' then return coin.fail('taken','This email has already played. Ask your instructor if you need to start again.'); end if;
  return coin.fail('gone','Your game was reset or a new round has begun. Please sign in again.'); end if;
 -- The coin is saved with the bet and shown only by a later request, so undoing the reveal cannot undo the flip.
 if pl.p_coin is not null then if a='bet' then return '{"ok":true}'; end if; pl:=coin.settle(pl.id); end if;
 late:=clock_timestamp()>pl.started+make_interval(mins=>s.minutes);
 if pl.done='' and late then update coin.players set done='Time up' where id=pl.id returning * into pl; end if;
 if a='join' then return coin.view(pl,s)||jsonb_build_object('token',pl.token); end if;
 if a='finish' then
  if pl.done='' then update coin.players set done=case when clock_timestamp()>pl.started+make_interval(mins=>s.minutes)-interval '2 seconds' then 'Time up' else 'Stopped' end where id=pl.id returning * into pl; end if;
  return coin.view(pl,s); end if;
 if a='flip' then return coin.view(pl,s); end if;
 -- a='bet': a repeated or out-of-step bet changes nothing
 if pl.done<>'' or (q->>'n') is distinct from (pl.n+1)::text then return '{"ok":true}'; end if;
 if not s.open then return coin.fail('closed','The game has been paused by your instructor.'); end if;
 if coalesce(q->>'call','') not in('Heads','Tails') then return coin.fail('bet','Choose Heads or Tails.'); end if;
 if coalesce(q->>'bet','') !~ '^[0-9]{1,15}$' then return coin.fail('bet','Bet at least $0.01 and no more than your balance.'); end if;
 b:=(q->>'bet')::bigint;
 if b<1 or b>pl.balance then return coin.fail('bet','Bet at least $0.01 and no more than your balance.'); end if;
 -- 48 random bits from the database's cryptographic generator
 update coin.players set p_call=q->>'call',p_bet=b,last_at=now(),
  p_coin=case when ('x'||right(gen_random_uuid()::text,12))::bit(48)::bigint/281474976710656.0 < s.p then 'Heads' else 'Tails' end where id=pl.id;
 return '{"ok":true}';
end $$;

create function public.coin_admin(k text, q jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s coin.settings; a text:=q->>'action'; r int;
begin
 select * into s from coin.settings;
 if encode(sha256(convert_to(coalesce(k,''),'UTF8')),'hex') is distinct from s.admin_hash then return coin.fail('key','This results link is not valid.'); end if;
 perform coin.settle(id) from coin.players where p_coin is not null and last_at<now()-interval '20 seconds';
 if a='open' then update coin.settings set open=(q->>'value')::boolean where id=1;
 elsif a='board' then update coin.settings set board=(q->>'value')::boolean where id=1;
 elsif a='round' then update coin.settings set round=round+1 where id=1;
 elsif a='reset' then delete from coin.players where id=(q->>'id')::bigint;
 elsif a='flips' then return jsonb_build_object('ok',true,'rows',(select coalesce(jsonb_agg(jsonb_build_array(p.email,p.round,f.n,f.call,f.bet/100.0,f.coin,f.gain/100.0,f.balance/100.0,f.at) order by p.id,f.n),'[]')
   from coin.flips f join coin.players p on p.id=f.player_id where p.round=coalesce((q->>'round')::int,s.round)));
 elsif a<>'list' then return coin.fail('bad','Unknown request.'); end if;
 select * into s from coin.settings; r:=coalesce((q->>'round')::int,s.round);
 return jsonb_build_object('ok',true,'round',s.round,'shown',r,'open',s.open,'board',s.board,'start',s.start_cents,'players',(select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'email',p.email,'balance',p.balance,'n',p.n,'avg',case when p.n>0 then p.share_sum/p.n else 0 end,'max',p.share_max,'tails',p.tails,
  'status',case when p.done<>'' then p.done when now()>p.started+make_interval(mins=>s.minutes) then 'Time up' else 'Playing' end) order by p.balance desc,p.id),'[]') from coin.players p where p.round=r));
end $$;
revoke all on function public.coin_game(jsonb), public.coin_admin(text,jsonb) from public;
revoke all on all functions in schema coin from public;
grant execute on function public.coin_game(jsonb), public.coin_admin(text,jsonb) to anon;
