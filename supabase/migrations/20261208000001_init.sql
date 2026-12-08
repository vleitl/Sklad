-- =============================================================================
-- Skladový systém – výchozí schéma
--
-- Zásady:
--   * Všechny tabulky jsou ve schématu "sklad", které Supabase NEvystavuje přes
--     veřejné REST API. Přístup jde výhradně přes server aplikace (Next.js).
--   * Server nastaví v každé transakci identitu uživatele:
--       set_config('request.jwt.claims', '{"uid":"..."}', true)
--       SET LOCAL ROLE authenticated   (nebo anon před přihlášením)
--     a Row Level Security pak rozhoduje, co uživatel smí.
--   * Stav skladu a pohyby se mění POUZE přes funkce (issue_part, receive_part,
--     adjust_inventory, reverse_movement). Pohyby nelze upravit ani smazat.
-- =============================================================================

-- Role existují v Supabase; lokálně (testy, CI) je vytvoříme.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  begin
    execute format('grant anon, authenticated to %I', current_user);
  exception when others then
    raise notice 'Role anon/authenticated už jsou přidělené: %', sqlerrm;
  end;
end
$$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema sklad;

-- -----------------------------------------------------------------------------
-- Typy
-- -----------------------------------------------------------------------------
create type sklad.user_role as enum ('admin', 'skladnik', 'nakup', 'zakaznik');
create type sklad.movement_type as enum ('vydej', 'prijem', 'storno', 'inventura');

-- -----------------------------------------------------------------------------
-- Tabulky
-- -----------------------------------------------------------------------------
create table sklad.customers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  ico        text,
  created_at timestamptz not null default now()
);

-- Pobočka = projekt. Nyní 1 pobočka : 1 zákazník; tabulka je připravená na rozšíření.
create table sklad.branches (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references sklad.customers (id),
  name        text not null check (length(trim(name)) > 0),
  created_at  timestamptz not null default now()
);

create table sklad.locations (
  id         uuid primary key default gen_random_uuid(),
  branch_id  uuid not null references sklad.branches (id),
  code       text not null check (code ~ '^[A-Z0-9-]{1,20}$'),
  name       text not null check (length(trim(name)) > 0),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_id, code)
);

create table sklad.users (
  id              uuid primary key default gen_random_uuid(),
  branch_id       uuid not null references sklad.branches (id),
  login           text not null unique check (login ~ '^[a-z0-9._-]{2,40}$'),
  full_name       text not null check (length(trim(full_name)) > 0),
  role            sklad.user_role not null,
  secret_hash     text not null,
  failed_attempts integer not null default 0,
  locked_until    timestamptz,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table sklad.parts (
  id         uuid primary key default gen_random_uuid(),
  -- Kód je text: EAN může začínat nulou a nikdy se s ním nepočítá.
  code       text not null unique check (code ~ '^[A-Za-z0-9._-]{1,40}$'),
  name       text not null check (length(trim(name)) > 0),
  unit       text not null default 'ks' check (unit in ('ks', 'l', 'm', 'kg', 'bal')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Další čárové kódy dílu (různí dodavatelé). Hlavní kód je parts.code.
create table sklad.part_barcodes (
  barcode text primary key check (barcode ~ '^[A-Za-z0-9._-]{1,40}$'),
  part_id uuid not null references sklad.parts (id) on delete cascade
);

-- Ceník s historií: platí poslední cena s valid_from <= okamžik pohybu.
create table sklad.part_prices (
  id         uuid primary key default gen_random_uuid(),
  part_id    uuid not null references sklad.parts (id),
  branch_id  uuid not null references sklad.branches (id),
  price      numeric(12, 2) not null check (price >= 0),
  valid_from timestamptz not null default now(),
  unique (part_id, branch_id, valid_from)
);

create table sklad.machines (
  id         uuid primary key default gen_random_uuid(),
  branch_id  uuid not null references sklad.branches (id),
  code       text not null check (length(trim(code)) > 0),
  name       text not null check (length(trim(name)) > 0),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_id, code)
);

create table sklad.stock (
  part_id     uuid not null references sklad.parts (id),
  location_id uuid not null references sklad.locations (id),
  qty         numeric(12, 3) not null default 0,
  min_qty     numeric(12, 3) not null default 0 check (min_qty >= 0),
  primary key (part_id, location_id)
);

-- Audit log. Každý řádek je nezměnitelný.
create table sklad.movements (
  id          uuid primary key,           -- UUID vytvořené v telefonu = ochrana proti dvojímu zápisu
  type        sklad.movement_type not null,
  branch_id   uuid not null references sklad.branches (id),
  part_id     uuid not null references sklad.parts (id),
  location_id uuid not null references sklad.locations (id),
  machine_id  uuid references sklad.machines (id),
  user_id     uuid not null references sklad.users (id),
  qty_change  numeric(12, 3) not null check (qty_change <> 0),
  unit_price  numeric(12, 2),
  client_time timestamptz,                -- čas v telefonu (u offline výdeje se liší)
  server_time timestamptz not null default now(),
  reverses_id uuid unique references sklad.movements (id),
  note        text,
  constraint vydej_ma_stroj_nebo_poznamku
    check (type <> 'vydej' or machine_id is not null or length(trim(coalesce(note, ''))) > 0),
  constraint storno_odkazuje
    check ((type = 'storno') = (reverses_id is not null))
);

create index movements_server_time_idx on sklad.movements (server_time desc);
create index movements_part_idx on sklad.movements (part_id);
create index movements_machine_idx on sklad.movements (machine_id);
create index movements_user_idx on sklad.movements (user_id);

create table sklad.alerts (
  id          uuid primary key default gen_random_uuid(),
  part_id     uuid not null,
  location_id uuid not null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (part_id, location_id) references sklad.stock (part_id, location_id)
);

-- Nejvýše jedno otevřené upozornění na díl a lokaci.
create unique index alerts_one_open_idx on sklad.alerts (part_id, location_id) where resolved_at is null;

-- -----------------------------------------------------------------------------
-- Nezměnitelnost pohybů
-- -----------------------------------------------------------------------------
create function sklad.movements_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'SKLAD:pohyby_nelze_menit' using hint = 'Opravu proveďte stornem.';
end;
$$;

create trigger movements_no_update before update or delete on sklad.movements
  for each row execute function sklad.movements_immutable();
create trigger movements_no_truncate before truncate on sklad.movements
  for each statement execute function sklad.movements_immutable();

-- -----------------------------------------------------------------------------
-- Identita uživatele v transakci
-- -----------------------------------------------------------------------------
create function sklad.current_user_id() returns uuid
language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'uid', '')::uuid
$$;

-- Role se čte z tabulky, ne z tokenu: deaktivace uživatele platí okamžitě.
create function sklad.app_role() returns sklad.user_role
language sql stable security definer set search_path = sklad, pg_temp as $$
  select u.role from sklad.users u where u.id = sklad.current_user_id() and u.active
$$;

create function sklad.require_role(variadic allowed sklad.user_role[]) returns sklad.users
language plpgsql stable security definer set search_path = sklad, pg_temp as $$
declare
  u sklad.users;
begin
  select * into u from sklad.users where id = sklad.current_user_id() and active;
  if not found then
    raise exception 'SKLAD:neprihlasen';
  end if;
  if not (u.role = any (allowed)) then
    raise exception 'SKLAD:nedostatecna_opravneni';
  end if;
  return u;
end;
$$;

-- -----------------------------------------------------------------------------
-- Přihlášení a správa PIN/hesla
-- -----------------------------------------------------------------------------
create function sklad.secret_is_valid(p_role sklad.user_role, p_secret text) returns boolean
language sql immutable as $$
  select case
    when p_role = 'admin' then length(coalesce(p_secret, '')) >= 10
    else coalesce(p_secret, '') ~ '^[0-9]{4,8}$'
  end
$$;

-- Vrací uživatele při správném PINu/heslu, jinak nic. Po 5 chybách zablokuje účet na 15 minut.
create function sklad.login(p_login text, p_secret text)
returns table (id uuid, full_name text, role sklad.user_role, branch_id uuid)
language plpgsql volatile security definer set search_path = sklad, extensions, pg_temp as $$
declare
  u sklad.users;
begin
  select * into u from sklad.users where login = lower(trim(p_login)) and active for update;
  if not found then
    return;
  end if;
  if u.locked_until is not null and u.locked_until > now() then
    raise exception 'SKLAD:ucet_zablokovan';
  end if;
  if extensions.crypt(p_secret, u.secret_hash) = u.secret_hash then
    update sklad.users set failed_attempts = 0, locked_until = null where users.id = u.id;
    return query select u.id, u.full_name, u.role, u.branch_id;
  else
    update sklad.users
       set failed_attempts = case when u.failed_attempts + 1 >= 5 then 0 else u.failed_attempts + 1 end,
           locked_until    = case when u.failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where users.id = u.id;
  end if;
end;
$$;

create function sklad.create_user(p_login text, p_full_name text, p_role sklad.user_role, p_secret text)
returns uuid
language plpgsql volatile security definer set search_path = sklad, extensions, pg_temp as $$
declare
  admin sklad.users := sklad.require_role('admin');
  new_id uuid;
begin
  if not sklad.secret_is_valid(p_role, p_secret) then
    raise exception 'SKLAD:neplatny_pin';
  end if;
  insert into sklad.users (branch_id, login, full_name, role, secret_hash)
  values (admin.branch_id, lower(trim(p_login)), trim(p_full_name), p_role,
          extensions.crypt(p_secret, extensions.gen_salt('bf', 10)))
  returning id into new_id;
  return new_id;
end;
$$;

-- Admin může nastavit PIN komukoli, ostatní jen sobě. Nastavení zároveň odblokuje účet.
create function sklad.set_secret(p_user_id uuid, p_secret text) returns void
language plpgsql volatile security definer set search_path = sklad, extensions, pg_temp as $$
declare
  me sklad.users := sklad.require_role('admin', 'skladnik', 'nakup', 'zakaznik');
  target sklad.users;
begin
  if me.role <> 'admin' and me.id <> p_user_id then
    raise exception 'SKLAD:nedostatecna_opravneni';
  end if;
  select * into target from sklad.users where id = p_user_id;
  if not found then
    raise exception 'SKLAD:nenalezeno';
  end if;
  if not sklad.secret_is_valid(target.role, p_secret) then
    raise exception 'SKLAD:neplatny_pin';
  end if;
  update sklad.users
     set secret_hash = extensions.crypt(p_secret, extensions.gen_salt('bf', 10)),
         failed_attempts = 0, locked_until = null
   where id = p_user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Ceny a stav
-- -----------------------------------------------------------------------------
create function sklad.current_price(p_part uuid, p_branch uuid, p_at timestamptz default now())
returns numeric
language sql stable security definer set search_path = sklad, pg_temp as $$
  select price from sklad.part_prices
   where part_id = p_part and branch_id = p_branch and valid_from <= p_at
   order by valid_from desc limit 1
$$;

-- Atomicky změní stav a obslouží upozornění na minimum. Interní, nevolá se zvenku.
create function sklad._apply_stock(p_part uuid, p_location uuid, p_delta numeric)
returns numeric
language plpgsql volatile security definer set search_path = sklad, pg_temp as $$
declare
  v_qty numeric;
  v_min numeric;
begin
  insert into sklad.stock as s (part_id, location_id, qty)
  values (p_part, p_location, p_delta)
  on conflict (part_id, location_id) do update set qty = s.qty + excluded.qty
  returning s.qty, s.min_qty into v_qty, v_min;

  if v_qty < v_min or v_qty < 0 then
    insert into sklad.alerts (part_id, location_id) values (p_part, p_location)
    on conflict (part_id, location_id) where resolved_at is null do nothing;
  else
    update sklad.alerts set resolved_at = now()
     where part_id = p_part and location_id = p_location and resolved_at is null;
  end if;
  return v_qty;
end;
$$;

-- Po změně minima přepočítá upozornění.
create function sklad.stock_min_changed() returns trigger
language plpgsql security definer set search_path = sklad, pg_temp as $$
begin
  perform sklad._apply_stock(new.part_id, new.location_id, 0);
  return new;
end;
$$;

create trigger stock_min_changed after update of min_qty on sklad.stock
  for each row when (old.min_qty is distinct from new.min_qty)
  execute function sklad.stock_min_changed();
create trigger stock_created after insert on sklad.stock
  for each row execute function sklad.stock_min_changed();

-- -----------------------------------------------------------------------------
-- Pohyby
-- -----------------------------------------------------------------------------
create function sklad._check_location(p_location uuid, p_branch uuid) returns void
language plpgsql stable security definer set search_path = sklad, pg_temp as $$
begin
  if not exists (select 1 from sklad.locations where id = p_location and branch_id = p_branch and active) then
    raise exception 'SKLAD:neplatna_lokace';
  end if;
end;
$$;

create function sklad._check_part(p_part uuid) returns void
language plpgsql stable security definer set search_path = sklad, pg_temp as $$
begin
  if not exists (select 1 from sklad.parts where id = p_part and active) then
    raise exception 'SKLAD:neplatny_dil';
  end if;
end;
$$;

-- Výdej. Idempotentní: druhé volání se stejným p_id nic nezmění a vrátí duplicate = true.
create function sklad.issue_part(
  p_id uuid, p_part uuid, p_location uuid, p_machine uuid, p_qty numeric,
  p_client_time timestamptz default null, p_note text default null
) returns jsonb
language plpgsql volatile security definer set search_path = sklad, pg_temp as $$
declare
  me sklad.users := sklad.require_role('skladnik', 'admin');
  v_inserted uuid;
  v_qty numeric;
  v_min numeric;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'SKLAD:neplatne_mnozstvi';
  end if;
  if exists (select 1 from sklad.movements where id = p_id) then
    return jsonb_build_object('id', p_id, 'duplicate', true);
  end if;
  perform sklad._check_part(p_part);
  perform sklad._check_location(p_location, me.branch_id);
  if p_machine is not null and not exists (
    select 1 from sklad.machines where id = p_machine and branch_id = me.branch_id and active
  ) then
    raise exception 'SKLAD:neplatny_stroj';
  end if;
  if p_machine is null and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'SKLAD:chybi_stroj';
  end if;

  insert into sklad.movements (id, type, branch_id, part_id, location_id, machine_id, user_id,
                               qty_change, unit_price, client_time, note)
  values (p_id, 'vydej', me.branch_id, p_part, p_location, p_machine, me.id,
          -p_qty, sklad.current_price(p_part, me.branch_id), p_client_time, nullif(trim(p_note), ''))
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('id', p_id, 'duplicate', true);
  end if;

  v_qty := sklad._apply_stock(p_part, p_location, -p_qty);
  select min_qty into v_min from sklad.stock where part_id = p_part and location_id = p_location;
  return jsonb_build_object('id', p_id, 'duplicate', false, 'qty', v_qty, 'below_min', v_qty < v_min or v_qty < 0);
end;
$$;

create function sklad.receive_part(p_id uuid, p_part uuid, p_location uuid, p_qty numeric, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = sklad, pg_temp as $$
declare
  me sklad.users := sklad.require_role('admin');
  v_inserted uuid;
  v_qty numeric;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'SKLAD:neplatne_mnozstvi';
  end if;
  perform sklad._check_part(p_part);
  perform sklad._check_location(p_location, me.branch_id);
  insert into sklad.movements (id, type, branch_id, part_id, location_id, user_id, qty_change, unit_price, note)
  values (p_id, 'prijem', me.branch_id, p_part, p_location, me.id, p_qty,
          sklad.current_price(p_part, me.branch_id), nullif(trim(p_note), ''))
  on conflict (id) do nothing
  returning id into v_inserted;
  if v_inserted is null then
    return jsonb_build_object('id', p_id, 'duplicate', true);
  end if;
  v_qty := sklad._apply_stock(p_part, p_location, p_qty);
  return jsonb_build_object('id', p_id, 'duplicate', false, 'qty', v_qty);
end;
$$;

-- Inventura: zapíše rozdíl mezi spočítaným a evidovaným stavem.
create function sklad.adjust_inventory(p_id uuid, p_part uuid, p_location uuid, p_counted numeric, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = sklad, pg_temp as $$
declare
  me sklad.users := sklad.require_role('admin');
  v_current numeric;
  v_delta numeric;
  v_qty numeric;
begin
  if p_counted is null or p_counted < 0 then
    raise exception 'SKLAD:neplatne_mnozstvi';
  end if;
  perform sklad._check_part(p_part);
  perform sklad._check_location(p_location, me.branch_id);
  if exists (select 1 from sklad.movements where id = p_id) then
    return jsonb_build_object('id', p_id, 'duplicate', true);
  end if;
  select qty into v_current from sklad.stock where part_id = p_part and location_id = p_location for update;
  v_delta := p_counted - coalesce(v_current, 0);
  if v_delta = 0 then
    return jsonb_build_object('id', null, 'duplicate', false, 'qty', p_counted, 'delta', 0);
  end if;
  insert into sklad.movements (id, type, branch_id, part_id, location_id, user_id, qty_change, unit_price, note)
  values (p_id, 'inventura', me.branch_id, p_part, p_location, me.id, v_delta,
          sklad.current_price(p_part, me.branch_id), nullif(trim(p_note), ''));
  v_qty := sklad._apply_stock(p_part, p_location, v_delta);
  return jsonb_build_object('id', p_id, 'duplicate', false, 'qty', v_qty, 'delta', v_delta);
end;
$$;

-- Storno: skladník jen vlastní výdej do 15 minut, admin kterýkoli výdej, příjem nebo inventuru.
create function sklad.reverse_movement(p_id uuid, p_original uuid, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = sklad, pg_temp as $$
declare
  me sklad.users := sklad.require_role('skladnik', 'admin');
  orig sklad.movements;
  v_qty numeric;
begin
  if exists (select 1 from sklad.movements where id = p_id) then
    return jsonb_build_object('id', p_id, 'duplicate', true);
  end if;
  select * into orig from sklad.movements where id = p_original for update;
  if not found then
    raise exception 'SKLAD:nenalezeno';
  end if;
  if orig.type = 'storno' then
    raise exception 'SKLAD:storno_nelze_stornovat';
  end if;
  if exists (select 1 from sklad.movements where reverses_id = p_original) then
    raise exception 'SKLAD:jiz_stornovano';
  end if;
  if me.role = 'skladnik' and (
       orig.type <> 'vydej' or orig.user_id <> me.id or orig.server_time < now() - interval '15 minutes'
     ) then
    raise exception 'SKLAD:storno_nepovoleno';
  end if;
  insert into sklad.movements (id, type, branch_id, part_id, location_id, machine_id, user_id,
                               qty_change, unit_price, reverses_id, note)
  values (p_id, 'storno', orig.branch_id, orig.part_id, orig.location_id, orig.machine_id, me.id,
          -orig.qty_change, orig.unit_price, orig.id, nullif(trim(p_note), ''));
  v_qty := sklad._apply_stock(orig.part_id, orig.location_id, -orig.qty_change);
  return jsonb_build_object('id', p_id, 'duplicate', false, 'qty', v_qty);
end;
$$;

-- Jména uživatelů pro přehledy (bez loginu a hashe). Pohled běží s právy vlastníka.
create view sklad.user_names as
  select id, full_name from sklad.users;

-- Pohyby s názvy pro přehledy a export.
create view sklad.movement_report with (security_invoker = true) as
  select m.id, m.type, m.server_time, m.client_time,
         p.code as part_code, p.name as part_name, p.unit,
         l.code as location_code,
         ma.code as machine_code, ma.name as machine_name,
         un.full_name as user_name,
         m.qty_change, m.unit_price,
         round(-m.qty_change * coalesce(m.unit_price, 0), 2) as cost,
         m.reverses_id, m.note, m.part_id, m.machine_id, m.user_id, m.location_id,
         -- Spotřeba = výdeje a jejich storna (storno příjmu nebo inventury spotřebou není).
         (m.type = 'vydej' or o.type = 'vydej') as is_consumption,
         exists (select 1 from sklad.movements r where r.reverses_id = m.id) as is_reversed
    from sklad.movements m
    left join sklad.movements o on o.id = m.reverses_id
    join sklad.parts p on p.id = m.part_id
    join sklad.locations l on l.id = m.location_id
    left join sklad.machines ma on ma.id = m.machine_id
    join sklad.user_names un on un.id = m.user_id;

-- -----------------------------------------------------------------------------
-- Práva
-- -----------------------------------------------------------------------------
revoke all on schema sklad from public;
grant usage on schema sklad to anon, authenticated;
grant usage on schema extensions to anon, authenticated;

revoke execute on all functions in schema sklad from public;
grant execute on function sklad.login(text, text) to anon, authenticated;
grant execute on function
  sklad.current_user_id(), sklad.app_role(),
  sklad.create_user(text, text, sklad.user_role, text), sklad.set_secret(uuid, text),
  sklad.current_price(uuid, uuid, timestamptz),
  sklad.issue_part(uuid, uuid, uuid, uuid, numeric, timestamptz, text),
  sklad.receive_part(uuid, uuid, uuid, numeric, text),
  sklad.adjust_inventory(uuid, uuid, uuid, numeric, text),
  sklad.reverse_movement(uuid, uuid, text)
  to authenticated;

grant select on sklad.customers, sklad.branches, sklad.locations, sklad.parts, sklad.part_barcodes,
               sklad.part_prices, sklad.machines, sklad.stock, sklad.movements, sklad.alerts,
               sklad.user_names, sklad.movement_report
  to authenticated;
grant select (id, branch_id, login, full_name, role, failed_attempts, locked_until, active, created_at)
  on sklad.users to authenticated;

-- Zápisy pro správu (RLS je omezí na admina).
grant insert, update on sklad.locations, sklad.parts, sklad.machines to authenticated;
grant insert, delete on sklad.part_barcodes to authenticated;
grant insert on sklad.part_prices to authenticated;
grant insert (part_id, location_id, min_qty), update (min_qty) on sklad.stock to authenticated;
grant update (full_name, role, active, locked_until, failed_attempts) on sklad.users to authenticated;
grant update (resolved_at) on sklad.alerts to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table sklad.customers     enable row level security;
alter table sklad.branches      enable row level security;
alter table sklad.locations     enable row level security;
alter table sklad.users         enable row level security;
alter table sklad.parts         enable row level security;
alter table sklad.part_barcodes enable row level security;
alter table sklad.part_prices   enable row level security;
alter table sklad.machines      enable row level security;
alter table sklad.stock         enable row level security;
alter table sklad.movements     enable row level security;
alter table sklad.alerts        enable row level security;

-- Čtení: každý přihlášený a aktivní uživatel. (Jedna pobočka; při rozšíření přidat filtr branch_id.)
create policy read_logged_in on sklad.customers     for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.branches      for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.locations     for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.parts         for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.part_barcodes for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.part_prices   for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.machines      for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.stock         for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.movements     for select to authenticated using (sklad.app_role() is not null);
create policy read_logged_in on sklad.alerts        for select to authenticated using (sklad.app_role() is not null);

-- Uživatelé: admin vidí všechny, ostatní jen sebe (jména ostatních přes pohled user_names).
create policy read_users on sklad.users for select to authenticated
  using (sklad.app_role() = 'admin' or id = sklad.current_user_id());

-- Zápisy: jen admin.
create policy admin_insert on sklad.locations     for insert to authenticated with check (sklad.app_role() = 'admin');
create policy admin_update on sklad.locations     for update to authenticated using (sklad.app_role() = 'admin');
create policy admin_insert on sklad.parts         for insert to authenticated with check (sklad.app_role() = 'admin');
create policy admin_update on sklad.parts         for update to authenticated using (sklad.app_role() = 'admin');
create policy admin_insert on sklad.machines      for insert to authenticated with check (sklad.app_role() = 'admin');
create policy admin_update on sklad.machines      for update to authenticated using (sklad.app_role() = 'admin');
create policy admin_insert on sklad.part_barcodes for insert to authenticated with check (sklad.app_role() = 'admin');
create policy admin_delete on sklad.part_barcodes for delete to authenticated using (sklad.app_role() = 'admin');
create policy admin_insert on sklad.part_prices   for insert to authenticated with check (sklad.app_role() = 'admin');
create policy admin_insert on sklad.stock         for insert to authenticated with check (sklad.app_role() = 'admin');
create policy admin_update on sklad.stock         for update to authenticated using (sklad.app_role() = 'admin');
create policy admin_update on sklad.users         for update to authenticated using (sklad.app_role() = 'admin');
create policy manage_alerts on sklad.alerts       for update to authenticated using (sklad.app_role() in ('admin', 'nakup'));
