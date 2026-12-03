-- Additive calendar settings only. No personal financial data is stored here.
begin;
create function ledger_private.cycle_owner(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_user=auth.uid() and ledger_private.session_valid()
$$;
revoke all on function ledger_private.cycle_owner(uuid) from public,anon;
grant execute on function ledger_private.cycle_owner(uuid) to authenticated;
create function ledger_private.valid_cycle_preferences(p_day integer,p_ex jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; v jsonb; d date; normal date; previous date;
begin
 if p_day is null or p_day<1 or p_day>28 or p_ex is null or jsonb_typeof(p_ex)<>'object' then return false; end if;
 if (select count(*) from jsonb_object_keys(p_ex))>120 then return false; end if;
 for k,v in select * from jsonb_each(p_ex) loop
  if k !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or substring(k,1,4)::int not between 1 and 9998 or jsonb_typeof(v)<>'string' or (v#>>'{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  d:=(v#>>'{}')::date;
  if to_char(d,'YYYY-MM-DD')<>(v#>>'{}') then return false; end if;
  normal:=(k||'-01')::date;
  if p_day>1 then normal:=(normal-interval '1 month')::date+p_day-1; end if;
  previous:=(normal-interval '1 month')::date;
  if d<=previous or d>=normal then return false; end if;
 end loop;
 return true;
exception when others then return false;
end $$;
revoke all on function ledger_private.valid_cycle_preferences(integer,jsonb) from public,anon;
grant execute on function ledger_private.valid_cycle_preferences(integer,jsonb) to authenticated;
create table public.ledger_cycle_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 cycle_start_day integer not null default 28, exceptions jsonb not null default '{}',
 revision integer not null default 1 check(revision>0), updated_at timestamptz not null default now(),
 check(ledger_private.valid_cycle_preferences(cycle_start_day,exceptions))
);
create table public.ledger_couple_cycle_preferences (
 space_id uuid primary key references public.ledger_couple_spaces(id) on delete cascade,
 cycle_start_day integer not null default 1, exceptions jsonb not null default '{}',
 revision integer not null default 1 check(revision>0), updated_at timestamptz not null default now(), updated_by uuid not null default auth.uid() references auth.users(id),
 check(ledger_private.valid_cycle_preferences(cycle_start_day,exceptions))
);
alter table public.ledger_cycle_preferences enable row level security;
alter table public.ledger_couple_cycle_preferences enable row level security;
revoke all on public.ledger_cycle_preferences,public.ledger_couple_cycle_preferences from public,anon,authenticated;
grant select,insert,update on public.ledger_cycle_preferences,public.ledger_couple_cycle_preferences to authenticated;
create policy cycle_personal_owner on public.ledger_cycle_preferences for all to authenticated using(ledger_private.cycle_owner(user_id)) with check(ledger_private.cycle_owner(user_id));
create policy cycle_shared_read on public.ledger_couple_cycle_preferences for select to authenticated using(ledger_private.member(space_id));
create policy cycle_shared_insert on public.ledger_couple_cycle_preferences for insert to authenticated with check(ledger_private.member(space_id) and exists(select 1 from public.ledger_couple_spaces s where s.id=space_id and s.status='active') and updated_by=auth.uid());
create policy cycle_shared_update on public.ledger_couple_cycle_preferences for update to authenticated using(ledger_private.member(space_id) and exists(select 1 from public.ledger_couple_spaces s where s.id=space_id and s.status='active')) with check(ledger_private.member(space_id) and exists(select 1 from public.ledger_couple_spaces s where s.id=space_id and s.status='active') and updated_by=auth.uid());
create function ledger_private.cycle_revision_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.revision<>1 then raise exception 'CYCLE_CONFLICT' using errcode='40001'; end if;
 else
  if new.revision<>old.revision+1 then raise exception 'CYCLE_CONFLICT' using errcode='40001'; end if;
  if tg_table_name='ledger_cycle_preferences' then
   if new.user_id<>old.user_id then raise exception 'OWNER_IMMUTABLE'; end if;
  else
   if new.space_id<>old.space_id then raise exception 'SPACE_IMMUTABLE'; end if;
  end if;
 end if;
 new.updated_at:=now();
 if tg_table_name='ledger_couple_cycle_preferences' then new.updated_by:=auth.uid(); end if;
 return new;
end $$;
revoke all on function ledger_private.cycle_revision_guard() from public,anon,authenticated;
create trigger cycle_personal_guard before insert or update on public.ledger_cycle_preferences for each row execute function ledger_private.cycle_revision_guard();
create trigger cycle_shared_guard before insert or update on public.ledger_couple_cycle_preferences for each row execute function ledger_private.cycle_revision_guard();
create function public.ledger_cycle_preferences_save(p_scope text,p_base_day integer,p_exceptions jsonb,p_revision integer,p_space uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if not ledger_private.cycle_owner(auth.uid()) then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if not ledger_private.valid_cycle_preferences(p_base_day,p_exceptions) or p_revision<0 or p_revision is null then raise exception 'INVALID_CYCLES' using errcode='22023'; end if;
 if p_scope='personal' and p_space is null then
  if p_revision=0 then
   insert into public.ledger_cycle_preferences(user_id,cycle_start_day,exceptions) values(auth.uid(),p_base_day,p_exceptions) on conflict do nothing returning to_jsonb(ledger_cycle_preferences.*) into result;
  else
   update public.ledger_cycle_preferences set cycle_start_day=p_base_day,exceptions=p_exceptions,revision=revision+1 where user_id=auth.uid() and revision=p_revision returning to_jsonb(ledger_cycle_preferences.*) into result;
  end if;
 elsif p_scope='couple' and p_space is not null then
  if p_revision=0 then
   insert into public.ledger_couple_cycle_preferences(space_id,cycle_start_day,exceptions,updated_by) values(p_space,p_base_day,p_exceptions,auth.uid()) on conflict do nothing returning to_jsonb(ledger_couple_cycle_preferences.*) into result;
  else
   update public.ledger_couple_cycle_preferences set cycle_start_day=p_base_day,exceptions=p_exceptions,revision=revision+1,updated_by=auth.uid() where space_id=p_space and revision=p_revision returning to_jsonb(ledger_couple_cycle_preferences.*) into result;
  end if;
 else raise exception 'INVALID_SCOPE' using errcode='22023'; end if;
 if result is null then raise exception 'CYCLE_CONFLICT' using errcode='40001'; end if;
 return result;
end $$;
revoke all on function public.ledger_cycle_preferences_save(text,integer,jsonb,integer,uuid) from public,anon;
grant execute on function public.ledger_cycle_preferences_save(text,integer,jsonb,integer,uuid) to authenticated;
-- Realtime is optional; the client also refreshes on focus and before every edit.
do $$begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ledger_couple_cycle_preferences') then alter publication supabase_realtime add table public.ledger_couple_cycle_preferences; end if;
 end if;
end$$;
commit;
