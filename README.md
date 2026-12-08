# Sklad dílů – ukázková verze

Webová aplikace (PWA) pro evidenci konsignačního skladu dílů: výdej skenováním na mobilu, přehledy
spotřeby a nákladů pro zákazníka, hlídání minimálních stavů a administrace.

**Stav: ukázková verze s vymyšlenými daty, určená k představení.** Nepoužívat se skutečnými daty, dokud
neproběhne schválení (souhlas zákazníka se zpracovateli Supabase a Netlify, interní pravidla IT).

## Co aplikace umí

| Role | Přihlášení (ukázka) | Co vidí |
| --- | --- | --- |
| Skladník | `novak` / `1111`, `svoboda` / `2222` | Výdej: skenování kamerou nebo ruční kód → lokace → stroj → množství. Funguje i bez signálu. Storno vlastního výdeje do 15 minut. |
| Nákup | `dvorakova` / `3333` | Upozornění na díly pod minimem s podkladem pro objednávku, přehledy. |
| Zákazník | `zakaznik` / `4444` | Jen čtení: přehled spotřeby a nákladů po měsících a strojích, stav skladu, pohyby, export do Excelu. |
| Administrátor | `admin` / `Demo-admin-2026` (jen lokálně; na nasazené ukázce má admin vlastní PIN) | Vše výše + příjem, inventura, díly a ceny, stroje, lokace, uživatelé, tisk štítků, storno. |

Upozornění na minimální stav jsou v této fázi jen v aplikaci (e-mail až po dohodě s IT).

## Architektura v kostce

```
Telefon / prohlížeč ──HTTPS──▶ Next.js server (Netlify) ──SQL──▶ PostgreSQL (Supabase)
   offline fronta (IndexedDB)       přihlášení, kontrola rolí        RLS, funkce pro pohyby,
   service worker                   API pro výdej, přehledy          nezměnitelný audit log
```

- Prohlížeč nikdy nemluví s databází přímo, klíče k databázi zůstávají na serveru.
- Server v každé transakci nastaví identitu uživatele; co smí, rozhoduje databáze (Row Level Security).
- Stav skladu se mění jen databázovými funkcemi v jedné transakci; dva souběžné výdeje se nepřepíšou.
- Pohyby nelze upravit ani smazat; chyba se opravuje stornem.
- Každý výdej dostane ID už v telefonu, takže opakované odeslání po výpadku sítě se nezapíše dvakrát.

Podrobná pravidla pro vývoj (i pro AI nástroje): [AGENTS.md](AGENTS.md).

## Lokální spuštění

Potřeba: Node.js 22, PostgreSQL 16+.

```bash
npm ci
cp .env.example .env.local   # doplňte SESSION_SECRET (alespoň 32 znaků)
createdb sklad && createdb sklad_test && createdb sklad_e2e
npm run db:reset             # schéma + ukázková data
npm run dev                  # http://localhost:3000
```

Kamera v mobilu funguje jen přes HTTPS (nebo na `localhost`). Pro test na telefonu v místní síti použijte
nasazenou verzi nebo tunel s HTTPS.

## Testy

```bash
npm run typecheck      # TypeScript
npm run lint
npm test               # testy databáze (sklad_test) a jednotkové testy
npm run test:e2e       # Playwright v emulaci mobilu a desktopu (sklad_e2e, sestaví aplikaci)
```

Na GitHubu se vše spouští automaticky při každém pushi (`.github/workflows/ci.yml`).

## Změna databáze

1. Nový soubor `supabase/migrations/YYYYMMDDHHMMSS_popis.sql`.
2. `npm run db:reset` a `npm run db:types` (přegeneruje `src/db/types.ts`).
3. Testy, commit. Na ostrou databázi: `DATABASE_URL=… npm run db:migrate`.

## Nasazení (Supabase + Netlify, bezplatné tarify)

Podmínky bezplatných tarifů se mění, před nasazením je ověřte.

1. **Supabase:** založit projekt v EU regionu. V *Connect* zkopírovat připojovací řetězec
   **Transaction pooler** (port 6543). Spojení musí být šifrované a ověřené: stáhněte certifikát
   Supabase (Database settings → SSL) a jeho obsah vložte do proměnné `DATABASE_CA_CERT`
   (řetězec bez parametru `sslmode`). Postup ověřte při prvním nasazení.
2. **Migrace:** `DATABASE_URL="<řetězec>" npm run db:migrate`. Pro ukázku i ukázková data:
   `DATABASE_URL="<řetězec>" npm run db:seed` (jen na prázdnou ukázkovou databázi!).
3. **Netlify:** importovat repozitář z GitHubu. Proměnné prostředí: `DATABASE_URL`, `DATABASE_CA_CERT`,
   `SESSION_SECRET` (nový náhodný), `DATABASE_POOL_MAX=1`, pro ukázku `NEXT_PUBLIC_DEMO=1`.
4. **Zálohy:** v GitHubu nastavit tajné klíče `SUPABASE_DB_URL` (session pooler, port 5432) a
   `BACKUP_PASSPHRASE`. Workflow `zaloha.yml` každou noc uloží zašifrovanou zálohu (90 dní) a zároveň
   brání uspání databáze. GitHub plánované úlohy vypíná v repozitáři bez aktivity 60 dní.
5. **Ostrý provoz:** smazat ukázková data, založit skutečné uživatele s novými PINy, změnit PIN nebo heslo admina.

## Struktura

```
supabase/migrations/   schéma databáze, RLS, funkce (zdroj pravdy)
supabase/seed.sql      ukázková data
src/db/types.ts        typy generované z databáze (needitovat)
src/lib/               přístup k DB, přihlášení, offline fronta, přehledy
src/app/(app)/vydej/   mobilní výdej (skener, offline)
src/app/(app)/…        přehled, stav, pohyby, upozornění, admin
public/sw.js           service worker (offline režim)
tests/db|unit|e2e      testy
```
