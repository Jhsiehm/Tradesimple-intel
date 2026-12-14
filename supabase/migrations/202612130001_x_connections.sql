create table public.x_connections (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 x_user_id text not null,
 username text not null,
 encrypted_payload text not null,
 revision bigint not null default 0,
 lease_token uuid,
 lease_until timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.x_connections enable row level security;
revoke all on public.x_connections from anon,authenticated;
grant select,insert,update,delete on public.x_connections to authenticated;
create policy own_x_connection on public.x_connections for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create table public.x_daily_usage(user_id uuid not null references auth.users(id) on delete cascade,day date not null,requests integer not null default 0,primary key(user_id,day));
alter table public.x_daily_usage enable row level security;
revoke all on public.x_daily_usage from anon,authenticated;
grant select on public.x_daily_usage to authenticated;
create policy own_x_usage on public.x_daily_usage for select to authenticated using((select auth.uid())=user_id);
create function public.reserve_x_request() returns boolean language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'UTC')::date; used integer; total integer;
begin
 if auth.uid() is null then return false;end if;
 perform pg_advisory_xact_lock(74109124);
 select coalesce(sum(requests),0) into total from public.x_daily_usage where day=today;
 select requests into used from public.x_daily_usage where user_id=auth.uid() and day=today;
 if coalesce(used,0)>=20 or total>=200 then return false;end if;
 insert into public.x_daily_usage values(auth.uid(),today,1) on conflict(user_id,day) do update set requests=public.x_daily_usage.requests+1;
 return true;
end; $$;
create function public.claim_x_connection(token uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.x_connections set lease_token=token,lease_until=now()+interval '55 seconds'
 where user_id=auth.uid() and (lease_until is null or lease_until<now());
 return found;
end; $$;
create function public.release_x_connection(token uuid) returns void language sql security definer set search_path='' as $$
 update public.x_connections set lease_token=null,lease_until=null where user_id=auth.uid() and lease_token=token;
$$;
revoke all on function public.reserve_x_request(),public.claim_x_connection(uuid),public.release_x_connection(uuid) from public,anon;
grant execute on function public.reserve_x_request(),public.claim_x_connection(uuid),public.release_x_connection(uuid) to authenticated;
