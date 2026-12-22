-- Opt-in Smart Pay inbox. Personal balances and movement history remain local.
begin;
create table public.ledger_smart_pay_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 label text not null check(length(label) between 1 and 60),
 currency text not null check(currency in ('EUR','USD')),
 categories text[] not null check(cardinality(categories) between 1 and 100 and array_position(categories,null) is null and length(array_to_string(categories,''))<=8000),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '365 days'),
 revoked_at timestamptz
);
create index smart_pay_devices_owner on public.ledger_smart_pay_devices(user_id);
create table public.ledger_smart_pay_events (
 device_id uuid not null references public.ledger_smart_pay_devices(id) on delete cascade,
 event_id text not null check(event_id ~ '^[A-Za-z0-9._:-]{8,128}$'),
 merchant text not null check(length(merchant) between 1 and 160),
 merchant_key text not null check(length(merchant_key) between 1 and 160),
 amount_minor integer not null check(amount_minor between 1 and 100000000),
 currency text not null check(currency in ('EUR','USD')),
 paid_at timestamptz not null,
 local_date date not null,
 category text,
 received_at timestamptz not null default now(),
 imported_at timestamptz,
 primary key(device_id,event_id)
);
create index smart_pay_pending on public.ledger_smart_pay_events(device_id,received_at) where imported_at is null;
create table public.ledger_smart_pay_rules (
 device_id uuid not null references public.ledger_smart_pay_devices(id) on delete cascade,
 merchant_key text not null check(length(merchant_key) between 1 and 160),
 category text not null check(length(category) between 1 and 100),
 primary key(device_id,merchant_key)
);
alter table public.ledger_smart_pay_devices enable row level security;
alter table public.ledger_smart_pay_events enable row level security;
alter table public.ledger_smart_pay_rules enable row level security;
revoke all on public.ledger_smart_pay_devices,public.ledger_smart_pay_events,public.ledger_smart_pay_rules from public,anon,authenticated;
grant select(id,user_id,label,currency,categories,created_at,expires_at,revoked_at),
 insert(id,token_hash,label,currency,categories), update(categories,revoked_at),delete
 on public.ledger_smart_pay_devices to authenticated;
grant select,update(category,imported_at) on public.ledger_smart_pay_events to authenticated;
grant select,insert,update(category),delete on public.ledger_smart_pay_rules to authenticated;
grant all on public.ledger_smart_pay_devices,public.ledger_smart_pay_events,public.ledger_smart_pay_rules to service_role;
create policy smart_pay_device_select on public.ledger_smart_pay_devices for select to authenticated using(ledger_private.cycle_owner(user_id));
create policy smart_pay_device_insert on public.ledger_smart_pay_devices for insert to authenticated with check(ledger_private.cycle_owner(user_id));
create policy smart_pay_device_update on public.ledger_smart_pay_devices for update to authenticated using(ledger_private.cycle_owner(user_id)) with check(ledger_private.cycle_owner(user_id));
create policy smart_pay_device_delete on public.ledger_smart_pay_devices for delete to authenticated using(ledger_private.cycle_owner(user_id) and revoked_at is not null);
create policy smart_pay_event_select on public.ledger_smart_pay_events for select to authenticated using (exists(select 1 from public.ledger_smart_pay_devices d where d.id=device_id));
create policy smart_pay_event_update on public.ledger_smart_pay_events for update to authenticated using (exists(select 1 from public.ledger_smart_pay_devices d where d.id=device_id)) with check (exists(select 1 from public.ledger_smart_pay_devices d where d.id=device_id));
create policy smart_pay_rule_owner on public.ledger_smart_pay_rules for all to authenticated using (exists(select 1 from public.ledger_smart_pay_devices d where d.id=device_id)) with check (exists(select 1 from public.ledger_smart_pay_devices d where d.id=device_id));
create policy smart_pay_device_service on public.ledger_smart_pay_devices for all to service_role using(true) with check(true);
create policy smart_pay_event_service on public.ledger_smart_pay_events for all to service_role using(true) with check(true);
create policy smart_pay_rule_service on public.ledger_smart_pay_rules for all to service_role using(true) with check(true);
create function ledger_private.smart_pay_revocation_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
  raise exception 'DEVICE_REVOKED' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function ledger_private.smart_pay_revocation_guard() from public,anon,authenticated;
create trigger smart_pay_revocation_guard before update on public.ledger_smart_pay_devices for each row execute function ledger_private.smart_pay_revocation_guard();
-- Server-only function: token hash is never readable by an authenticated client.
-- Lock the device to serialize capture, native classification and revocation.
create function public.ledger_smart_pay_submit(p_hash text,p_body jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare d public.ledger_smart_pay_devices%rowtype;
 e public.ledger_smart_pay_events%rowtype;
 eid text; merchant_name text; key_name text; cat text; minor integer; paid timestamptz; day date;
begin
 select * into d from public.ledger_smart_pay_devices where token_hash=p_hash and revoked_at is null and expires_at>now() for update;
 if not found then return jsonb_build_object('error','invalid_token','status',401); end if;
 eid:=p_body->>'event_id';
 if eid is null or eid !~ '^[A-Za-z0-9._:-]{8,128}$' then return jsonb_build_object('error','invalid_event','status',400); end if;
 select * into e from public.ledger_smart_pay_events where device_id=d.id and event_id=eid for update;
 if p_body->>'action'='classify' then
  cat:=p_body->>'category';
  if e.event_id is null or cat is null or not(cat=any(d.categories)) or length(cat)>100 then
   return jsonb_build_object('error','invalid_category_or_event','status',400);
  end if;
  if e.imported_at is not null or (e.category is not null and e.category<>cat) then
   return jsonb_build_object('error','already_processed','status',409);
  end if;
  if e.category is null then
   update public.ledger_smart_pay_events set category=cat where device_id=d.id and event_id=eid;
   if p_body->>'learn'='true' then
    insert into public.ledger_smart_pay_rules(device_id,merchant_key,category) values(d.id,e.merchant_key,cat)
    on conflict(device_id,merchant_key) do update set category=excluded.category;
   end if;
  end if;
  return jsonb_build_object('status',200,'result','categorized','event_id',eid,'category',cat);
 end if;
 if p_body->>'action' is distinct from 'capture' then return jsonb_build_object('error','invalid_action','status',400); end if;
 if p_body->>'payment_status' in ('declined','cancelled','refunded') then return jsonb_build_object('status',200,'result','ignored'); end if;
 if p_body->>'payment_status' is not null and p_body->>'payment_status' not in ('unknown','authorized','completed') then return jsonb_build_object('error','invalid_payment_status','status',400); end if;
 merchant_name:=trim(p_body->>'merchant');
 if merchant_name is null or length(merchant_name) not between 1 and 160 or merchant_name ~ '[[:cntrl:]]'
 or coalesce(p_body->>'amount_minor','') !~ '^[0-9]{1,9}$' or p_body->>'currency' is distinct from d.currency
 or coalesce(p_body->>'paid_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
 or coalesce(p_body->>'local_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return jsonb_build_object('error','invalid_payment','status',400); end if;
 minor:=(p_body->>'amount_minor')::integer; paid:=(p_body->>'paid_at')::timestamptz; day:=(p_body->>'local_date')::date;
 if minor not between 1 and 100000000 or paid>now()+interval '10 minutes' or paid<now()-interval '30 days' or abs(day-(paid at time zone 'UTC')::date)>1 then
  return jsonb_build_object('error','invalid_payment','status',400);
 end if;
 key_name:=trim(regexp_replace(lower(translate(merchant_name,'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun')), '[^[:alnum:]]+', ' ', 'g'));
 if key_name='' then return jsonb_build_object('error','invalid_merchant','status',400); end if;
 if e.event_id is not null then
  if e.merchant<>merchant_name or e.amount_minor<>minor or e.currency<>d.currency or e.paid_at<>paid or e.local_date<>day then
   return jsonb_build_object('error','event_id_conflict','status',409);
  end if;
  cat:=e.category;
  if e.imported_at is not null then return jsonb_build_object('status',200,'result','already_imported','event_id',eid); end if;
 else
  if (select count(*) from public.ledger_smart_pay_events where device_id=d.id and received_at>now()-interval '1 hour')>=120
  or (select count(*) from public.ledger_smart_pay_events where device_id=d.id and imported_at is null)>=1000 then
   return jsonb_build_object('error','inbox_limit','status',429);
  end if;
  select category into cat from public.ledger_smart_pay_rules where device_id=d.id and merchant_key=key_name;
  if cat is null then
   cat:=case
    when key_name in ('mercadona','lidl','aldi','dia supermercado','carrefour market') then 'Comida'
    when key_name in ('renfe','metro de madrid','emt madrid') then 'Transporte'
    when key_name in ('basic fit','fitness park') then 'Deportes'
    when key_name in ('netflix','spotify') then 'Entretenimiento'
    else null end;
  end if;
  if cat is not null and not(cat=any(d.categories)) then cat:=null; end if;
  insert into public.ledger_smart_pay_events(device_id,event_id,merchant,merchant_key,amount_minor,currency,paid_at,local_date,category)
   values(d.id,eid,merchant_name,key_name,minor,d.currency,paid,day,cat);
 end if;
 return jsonb_build_object('status',200,'result',case when cat is null then 'pending' else 'categorized' end,'event_id',eid,'category',cat)
 || case when cat is null then jsonb_build_object('categories',d.categories) else '{}'::jsonb end;
exception when data_exception then return jsonb_build_object('error','invalid_payment','status',400);
end $$;
revoke all on function public.ledger_smart_pay_submit(text,jsonb) from public,anon,authenticated;
grant execute on function public.ledger_smart_pay_submit(text,jsonb) to service_role;
commit;
