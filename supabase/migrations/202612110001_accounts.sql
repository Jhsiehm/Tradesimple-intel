create table public.account_records (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('conversation','watchlist','note','preferences','research')),
 title text not null check (char_length(title) between 1 and 200),
 body jsonb not null default '{}'::jsonb check (octet_length(body::text) <= 250000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index account_records_owner on public.account_records(user_id, kind, updated_at desc);
alter table public.account_records enable row level security;
revoke all on public.account_records from anon;
grant select, insert, update, delete on public.account_records to authenticated;
create policy own_records_select on public.account_records for select to authenticated using ((select auth.uid()) = user_id);
create policy own_records_insert on public.account_records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy own_records_update on public.account_records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_records_delete on public.account_records for delete to authenticated using ((select auth.uid()) = user_id);
create function public.stamp_account_record() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end; $$;
create trigger account_record_timestamp before update on public.account_records for each row execute function public.stamp_account_record();

create table public.ai_daily_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 requests integer not null default 0 check (requests >= 0),
 primary key (user_id, day)
);
alter table public.ai_daily_usage enable row level security;
revoke all on public.ai_daily_usage from anon, authenticated;
grant select on public.ai_daily_usage to authenticated;
create policy own_ai_usage on public.ai_daily_usage for select to authenticated using ((select auth.uid()) = user_id);
-- Count attempts before calling the provider. One advisory lock makes both caps atomic.
create function public.reserve_ai_request() returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); used integer; total integer; today date := (now() at time zone 'UTC')::date;
begin
 if uid is null then return false; end if;
 perform pg_advisory_xact_lock(74109123);
 select coalesce(sum(requests),0) into total from public.ai_daily_usage where day = today;
 select requests into used from public.ai_daily_usage where user_id = uid and day = today;
 if coalesce(used,0) >= 20 or total >= 200 then return false; end if;
 insert into public.ai_daily_usage(user_id,day,requests) values(uid,today,1)
 on conflict(user_id,day) do update set requests=public.ai_daily_usage.requests+1;
 return true;
end; $$;
revoke all on function public.reserve_ai_request() from public, anon;
grant execute on function public.reserve_ai_request() to authenticated;
