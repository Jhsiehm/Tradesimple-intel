create schema if not exists intel_private;
revoke all on schema intel_private from public,anon,authenticated;
create table intel_private.ais_writer(singleton integer primary key check(singleton=1),key_hash text not null);
revoke all on intel_private.ais_writer from public,anon,authenticated;
create table public.ais_snapshot(
 singleton integer primary key check(singleton=1),
 items jsonb not null default '[]'::jsonb,
 collected_at timestamptz,
 last_error text not null default '',
 attempted_at timestamptz,
 lease_token uuid,
 lease_owner uuid,
 lease_until timestamptz
);
insert into public.ais_snapshot(singleton) values(1);
alter table public.ais_snapshot enable row level security;
revoke all on public.ais_snapshot from public,anon,authenticated;
grant select on public.ais_snapshot to authenticated;
create policy signed_in_ais_read on public.ais_snapshot for select to authenticated using((select auth.uid()) is not null);
create function public.claim_ais_collection(secret text,token uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or token is null or not exists(
   select from intel_private.ais_writer where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')
 ) then return false; end if;
 update public.ais_snapshot set lease_token=token,lease_owner=auth.uid(),lease_until=now()+interval '45 seconds',attempted_at=now()
 where singleton=1 and (lease_until is null or lease_until<now())
 and (attempted_at is null or attempted_at<now()-interval '10 seconds');
 return found;
end; $$;
create function public.commit_ais_collection(secret text,token uuid,positions jsonb,collected timestamptz,problem text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(
   select from intel_private.ais_writer where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')
 ) then return false; end if;
 if positions is not null and (jsonb_typeof(positions)<>'array' or jsonb_array_length(positions)>40000 or octet_length(positions::text)>16777216) then
   raise exception 'Invalid AIS collection';
 end if;
 update public.ais_snapshot set items=coalesce(positions,items),collected_at=coalesce(collected,collected_at),
 last_error=left(coalesce(problem,''),300),lease_token=null,lease_owner=null,lease_until=null
 where singleton=1 and lease_token=token and lease_owner=auth.uid() and lease_until>now();
 return found;
end; $$;
revoke all on function public.claim_ais_collection(text,uuid),public.commit_ais_collection(text,uuid,jsonb,timestamptz,text) from public,anon;
grant execute on function public.claim_ais_collection(text,uuid),public.commit_ais_collection(text,uuid,jsonb,timestamptz,text) to authenticated;
