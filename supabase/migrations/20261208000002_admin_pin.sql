-- Administrátor může mít PIN (4–8 číslic) stejně jako ostatní, nebo heslo (10+ znaků).
create or replace function sklad.secret_is_valid(p_role sklad.user_role, p_secret text) returns boolean
language sql immutable as $$
  select coalesce(p_secret, '') ~ '^[0-9]{4,8}$'
      or (p_role = 'admin' and length(coalesce(p_secret, '')) >= 10)
$$;
