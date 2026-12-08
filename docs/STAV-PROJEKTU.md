# Stav projektu a předání

Shrnutí pro navázání v nové konverzaci (pro člověka i pro AI). Hesla, PINy admina a tokeny sem nepatří.

## Stav k 8. 12. 2026

- Ukázková verze běží veřejně: https://sklad-nahradni-dily.netlify.app (Netlify, web `sklad-nahradni-dily`,
  automatické nasazení z větve `main`).
- Databáze: Supabase projekt „Sklad“, region eu-west-1, ref `ovaazevyzrwyrqbrugdj`, bezplatný tarif.
  Migrace evidované v `sklad_meta.migrations` i `supabase_migrations.schema_migrations`.
- Data jsou pouze smyšlená (`supabase/seed.sql`). Skutečná data až po schválení.
- Vzhled podle webu Gerresheimer (petrolejová `#003e52`, tyrkysová `#00c4ba`, logo v `public/brand/`,
  písmo Lexend místo licencovaného GT America Extended). Použití loga ověřit u marketingu.
- Probíhá několikatýdenní testování uživateli.

## Rozhodnutí ze zadání

- 1 pobočka = 1 zákazník (tabulky jsou připravené na rozšíření).
- Přihlášení osobním PINem (4–8 číslic); admin může mít PIN nebo heslo (10+ znaků).
- Zákazník vidí ceny i spotřebu. Upozornění na minimum jen v aplikaci (bez e-mailu).
- AI analytik mimo rozsah (náklad AI striktně 0). Pohyby se uchovávají neomezeně.
- Zpracovatelé dat: Supabase a Netlify (musí odsouhlasit zákazník). IT zatím neschválilo.

## Provoz

- Heslo k databázi zná jen Netlify (proměnná `DATABASE_URL`). Pro přímý přístup ho resetovat v Supabase
  a nový řetězec vložit i do Netlify.
- Netlify bezplatný tarif počítá kredity; každé nasazení je spotřebovává.
- Supabase bezplatný projekt se po 7 dnech bez aktivity uspí; obnoví se v dashboardu.
- Noční zálohy (`.github/workflows/zaloha.yml`) čekají na tajné klíče `SUPABASE_DB_URL` a `BACKUP_PASSPHRASE`.
- Cloudové prostředí Claude „sklad“ má povolené api.supabase.com, Netlify a gerresheimer.com a uložené
  přístupové tokeny Supabase a Netlify (pokud nebyly zrušeny).

## Otevřené body

- Sběr připomínek z testování → úpravy.
- Ověřit skenování skutečnou kamerou a offline režim v terénu.
- Před ostrým provozem: smazat ukázková data, skuteční uživatelé a PINy, delší PIN/heslo admina,
  vypnout `NEXT_PUBLIC_DEMO`, nastavit zálohy, zvážit soukromý repozitář.
