-- One private, versioned compute checkpoint per account. No owner/local database is imported.
create table public.terminal_state (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0,
 object_path text,
 lease_token uuid,
 lease_until timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.terminal_state enable row level security;
revoke all on public.terminal_state from anon,authenticated;
grant select on public.terminal_state to authenticated;
create policy own_terminal_state on public.terminal_state for select to authenticated using ((select auth.uid())=user_id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('terminal-state','terminal-state',false,67108864,array['application/gzip']) on conflict(id) do nothing;
create policy terminal_checkpoint_read on storage.objects for select to authenticated using(bucket_id='terminal-state' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy terminal_checkpoint_create on storage.objects for insert to authenticated with check(bucket_id='terminal-state' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy terminal_checkpoint_delete on storage.objects for delete to authenticated using(bucket_id='terminal-state' and (storage.foldername(name))[1]=(select auth.uid())::text);
create function public.claim_terminal_write(token uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then return false; end if;
 insert into public.terminal_state(user_id) values(auth.uid()) on conflict do nothing;
 update public.terminal_state set lease_token=token,lease_until=now()+interval '290 seconds'
 where user_id=auth.uid() and (lease_until is null or lease_until < now());
 return found;
end; $$;
create function public.commit_terminal_state(expected_revision bigint,new_path text,token uuid default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or split_part(new_path,'/',1)<>auth.uid()::text then return false;end if;
 insert into public.terminal_state(user_id) values(auth.uid()) on conflict do nothing;
 update public.terminal_state set object_path=new_path,revision=revision+1,updated_at=now(),lease_token=null,lease_until=null
 where user_id=auth.uid() and revision=expected_revision and
 ((token is not null and lease_token=token and lease_until>now()) or (token is null and (lease_until is null or lease_until<now())));
 return found;
end; $$;
create function public.release_terminal_write(token uuid) returns void language sql security definer set search_path='' as $$
 update public.terminal_state set lease_token=null,lease_until=null where user_id=auth.uid() and lease_token=token;
$$;
revoke all on function public.claim_terminal_write(uuid),public.commit_terminal_state(bigint,text,uuid),public.release_terminal_write(uuid) from public,anon;
grant execute on function public.claim_terminal_write(uuid),public.commit_terminal_state(bigint,text,uuid),public.release_terminal_write(uuid) to authenticated;
create table public.terminal_browser_state (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 key text not null check(char_length(key) between 1 and 200),
 value text not null check(octet_length(value)<=4194304),
 updated_at timestamptz not null default now(),
 primary key(user_id,key)
);
alter table public.terminal_browser_state enable row level security;
revoke all on public.terminal_browser_state from anon;
grant select,insert,update,delete on public.terminal_browser_state to authenticated;
create policy own_browser_state on public.terminal_browser_state for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
