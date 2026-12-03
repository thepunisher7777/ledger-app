-- Domain revision conflicts use HTTP 409, avoiding server-error transport retries.
begin;
create or replace function ledger_private.cycle_revision_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.revision<>1 then raise exception 'CYCLE_CONFLICT' using errcode='PT409'; end if;
 else
  if new.revision<>old.revision+1 then raise exception 'CYCLE_CONFLICT' using errcode='PT409'; end if;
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
create or replace function public.ledger_cycle_preferences_save(p_scope text,p_base_day integer,p_exceptions jsonb,p_revision integer,p_space uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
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
 if result is null then raise exception 'CYCLE_CONFLICT' using errcode='PT409'; end if;
 return result;
end $$;
commit;
