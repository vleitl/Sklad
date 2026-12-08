-- =============================================================================
-- Ukázková data pro předvedení a testy. VŠECHNA DATA JSOU SMYŠLENÁ.
-- Spouští se jako vlastník schématu (obchází RLS), nikdy ne na ostré databázi.
--
-- Přihlášení:
--   admin      / Demo-admin-2026   (administrátor)
--   novak      / 1111              (skladník)
--   svoboda    / 2222              (skladník)
--   dvorakova  / 3333              (nákup)
--   zakaznik   / 4444              (zákazník, jen čtení)
-- =============================================================================

do $$
declare
  v_customer uuid;
  v_branch   uuid;
  v_start    timestamptz := date_trunc('day', now()) - interval '180 days';
  v_users    uuid[];
  v_machines uuid[];
  v_admin    uuid;
  r          record;
  v_loc      uuid;
  v_machine  uuid;
  v_when     timestamptz;
  v_qty      numeric;
  i          integer;
begin
  perform setseed(0.42);

  insert into sklad.customers (name, ico) values ('Ukázkový zákazník s.r.o.', '00000000') returning id into v_customer;
  insert into sklad.branches (customer_id, name) values (v_customer, 'Pobočka Demo') returning id into v_branch;

  insert into sklad.locations (branch_id, code, name) values
    (v_branch, 'A', 'Hlavní sklad'),
    (v_branch, 'B', 'Dílna údržby'),
    (v_branch, 'C', 'Kontejner u haly 2');

  insert into sklad.users (branch_id, login, full_name, role, secret_hash) values
    (v_branch, 'admin',     'Administrátor',          'admin',    extensions.crypt('Demo-admin-2026', extensions.gen_salt('bf', 8))),
    (v_branch, 'novak',     'Jan Novák',              'skladnik', extensions.crypt('1111', extensions.gen_salt('bf', 8))),
    (v_branch, 'svoboda',   'Petr Svoboda',           'skladnik', extensions.crypt('2222', extensions.gen_salt('bf', 8))),
    (v_branch, 'dvorakova', 'Eva Dvořáková',          'nakup',    extensions.crypt('3333', extensions.gen_salt('bf', 8))),
    (v_branch, 'zakaznik',  'Zákazník (ukázka)',      'zakaznik', extensions.crypt('4444', extensions.gen_salt('bf', 8)));

  select id into v_admin from sklad.users where login = 'admin';
  select array_agg(id order by login) into v_users from sklad.users where role = 'skladnik';

  insert into sklad.machines (branch_id, code, name) values
    (v_branch, 'VS-01', 'Vstřikovací lis 1'),
    (v_branch, 'VS-02', 'Vstřikovací lis 2'),
    (v_branch, 'VS-03', 'Vstřikovací lis 3'),
    (v_branch, 'FL-01', 'Linka foukání'),
    (v_branch, 'KO-01', 'Kompresorová stanice'),
    (v_branch, 'BA-01', 'Balicí linka');
  insert into sklad.machines (branch_id, code, name, active) values
    (v_branch, 'VS-00', 'Vstřikovací lis 0 (vyřazen)', false);
  select array_agg(id order by code) into v_machines from sklad.machines where active;

  -- Díly: kód, název, jednotka, cena, minimum, počáteční stav, lokace, relativní četnost výdeje
  create temp table demo_parts (code text, name text, unit text, price numeric, min_qty numeric,
                                start_qty numeric, loc text, weight integer) on commit drop;
  insert into demo_parts values
    ('D-1001', 'Ložisko 6204-2RS',                 'ks',  185,  6, 40, 'A', 9),
    ('D-1002', 'Ložisko 6305-ZZ',                  'ks',  320,  4, 24, 'A', 5),
    ('D-1003', 'Klínový řemen SPZ 1250',           'ks',  410,  3, 14, 'A', 4),
    ('D-1004', 'Hydraulický filtr HF-35',          'ks',  890,  2, 10, 'A', 3),
    ('D-1005', 'Těsnicí kroužek O-ring 40x3',      'ks',   12, 20, 150, 'A', 10),
    ('D-1006', 'Topný pás 230 V / 400 W',          'ks', 1650,  2,  8, 'B', 2),
    ('D-1007', 'Termočlánek typ J',                'ks',  540,  4, 16, 'B', 6),
    ('D-1008', 'Pojistka 10 A gG',                 'ks',   28, 15, 80, 'B', 8),
    ('D-1009', 'Stykač 3P 25 A',                   'ks', 1290,  2,  6, 'B', 2),
    ('D-1010', 'Hydraulický olej HLP 46',          'l',    98, 40, 200, 'C', 7),
    ('D-1011', 'Mazací tuk EP2 (kartuše)',         'ks',  145,  6, 30, 'C', 5),
    ('D-1012', 'Pneumatická hadice 8 mm',          'm',    36, 20, 100, 'C', 4),
    ('D-1013', 'Šroub M8x30 DIN 912 (bal. 50 ks)', 'bal', 210,  3, 12, 'B', 3),
    ('D-1014', 'Senzor indukční M12',              'ks',  760,  3,  9, 'A', 3),
    ('D-1015', 'Tryska vstřikovací Ø 3 mm',        'ks', 2350,  1,  4, 'A', 1);

  insert into sklad.parts (code, name, unit) select code, name, unit from demo_parts;

  -- Ceny platí od začátku historie; dvěma dílům cena před 60 dny vzrostla.
  insert into sklad.part_prices (part_id, branch_id, price, valid_from)
    select p.id, v_branch, d.price, v_start - interval '1 day'
      from demo_parts d join sklad.parts p on p.code = d.code;
  insert into sklad.part_prices (part_id, branch_id, price, valid_from)
    select p.id, v_branch, round(d.price * 1.12, 2), now() - interval '60 days'
      from demo_parts d join sklad.parts p on p.code = d.code
     where d.code in ('D-1001', 'D-1010');

  -- Alternativní čárové kódy (rozsah 2xxxxxxxxxxxx je vyhrazen pro interní použití).
  insert into sklad.part_barcodes (barcode, part_id)
    select '20000000' || substr(d.code, 3) || '0', p.id from demo_parts d join sklad.parts p on p.code = d.code;

  -- Počáteční příjem
  for r in select d.*, p.id as part_id, l.id as location_id
             from demo_parts d join sklad.parts p on p.code = d.code
             join sklad.locations l on l.code = d.loc
  loop
    insert into sklad.movements (id, type, branch_id, part_id, location_id, user_id, qty_change, unit_price, server_time, note)
    values (gen_random_uuid(), 'prijem', v_branch, r.part_id, r.location_id, v_admin, r.start_qty,
            r.price, v_start, 'Počáteční stav');
  end loop;

  -- Historie výdejů za 180 dní (vážený náhodný výběr dílů)
  for i in 1..520 loop
    select d.*, p.id as part_id, l.id as location_id into r
      from demo_parts d join sklad.parts p on p.code = d.code
      join sklad.locations l on l.code = d.loc
      cross join generate_series(1, d.weight)
     order by random() limit 1;

    v_when := v_start + interval '1 day' + random() * (now() - v_start - interval '1 day');
    v_qty := case r.unit when 'l' then (1 + floor(random() * 5)) * 2
                         when 'm' then 1 + floor(random() * 6)
                         else 1 end;
    v_machine := v_machines[1 + floor(random() * array_length(v_machines, 1))::int];

    insert into sklad.movements (id, type, branch_id, part_id, location_id, machine_id, user_id,
                                 qty_change, unit_price, client_time, server_time)
    values (gen_random_uuid(), 'vydej', v_branch, r.part_id, r.location_id, v_machine,
            v_users[1 + floor(random() * array_length(v_users, 1))::int],
            -v_qty, sklad.current_price(r.part_id, v_branch, v_when), v_when, v_when);
  end loop;

  -- Doplnění zásob v polovině období (aby stav nebyl záporný)
  for r in select m.part_id, m.location_id, d.start_qty - m.qty + d.min_qty as start_qty, d.price
             from (select part_id, location_id, sum(qty_change) as qty from sklad.movements group by 1, 2) m
             join sklad.parts p on p.id = m.part_id
             join demo_parts d on d.code = p.code
            where m.qty < d.min_qty * 2
  loop
    insert into sklad.movements (id, type, branch_id, part_id, location_id, user_id, qty_change, unit_price, server_time, note)
    values (gen_random_uuid(), 'prijem', v_branch, r.part_id, r.location_id, v_admin, r.start_qty,
            sklad.current_price(r.part_id, v_branch, v_start + interval '90 days'),
            v_start + interval '90 days', 'Doplnění dle objednávky');
  end loop;

  -- Stav = součet pohybů. Minimum nastavíme tak, aby dva díly byly pod limitem (ukázka upozornění).
  insert into sklad.stock (part_id, location_id, qty, min_qty)
    select m.part_id, m.location_id, sum(m.qty_change),
           case when p.code in ('D-1006', 'D-1015') then greatest(d.min_qty, sum(m.qty_change) + 1) else d.min_qty end
      from sklad.movements m
      join sklad.parts p on p.id = m.part_id
      join demo_parts d on d.code = p.code
     group by m.part_id, m.location_id, p.code, d.min_qty;
end
$$;
