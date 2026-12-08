<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Pravidla projektu Sklad dílů (pro AI nástroje: Cursor, Claude apod.)

Tato pravidla platí vždy. Když jim požadavek odporuje, zeptej se, neobcházej je.

## Architektura
- Next.js (App Router, TypeScript strict) + PostgreSQL (Supabase). Prohlížeč NIKDY nemluví s databází přímo,
  vše jde přes server Next.js (`src/lib/db.ts`).
- Data jsou ve schématu `sklad`. Přístup k databázi výhradně přes `asUser(userId, tx => …)`:
  nastaví identitu uživatele a roli `authenticated`, takže platí Row Level Security.
- Stav skladu (`stock.qty`) a pohyby (`movements`) se mění JEN přes databázové funkce
  `issue_part`, `receive_part`, `adjust_inventory`, `reverse_movement`. Nikdy přímým INSERT/UPDATE.
- Pohyby jsou nezměnitelný audit log. Opravy = storno (nový pohyb), nikdy UPDATE/DELETE.
- Role: `skladnik` (výdej), `nakup` (upozornění, přehledy), `zakaznik` (jen čtení), `admin` (vše).
  Přístup ke stránkám je v `src/lib/roles.ts`, skutečná kontrola v DB a v `requireUser`/`apiUser`.

## Změny databáze
- Každá změna schématu = NOVÝ soubor v `supabase/migrations/` (název `YYYYMMDDHHMMSS_popis.sql`).
  Existující migrace, které už běží na ostré databázi, se nemění.
- Po migraci: `npm run db:reset` (lokálně) a `npm run db:types` (přegeneruje `src/db/types.ts`).
  Soubor `src/db/types.ts` se ručně neupravuje.
- Nová tabulka: zapnout RLS, přidat politiky a granty (vzor je v první migraci).
- Chyby z DB: `raise exception 'SKLAD:kod_chyby'` a doplnit českou hlášku do `src/lib/errors.ts`.

## Kód
- Žádné `any`, žádné `@ts-ignore`. Kód EAN je vždy `string`, nikdy číslo.
- Vstupy z prohlížeče validovat (zod v `src/lib/issue-types.ts`, `form.*` v `src/lib/admin.ts`).
- Texty v UI česky. Komentáře česky, stručně a jen tam, kde vysvětlují proč.
- Offline výdej: logika v `src/lib/offline-queue.ts` (čistá, testovaná), úložiště IndexedDB.
  Každý výdej má UUID z telefonu kvůli idempotenci – tohle neměnit.

## Testy (povinné)
- Ke každé nové funkci přidej test: databázová pravidla → `tests/db`, čistá logika → `tests/unit`,
  uživatelský scénář → `tests/e2e` (Playwright).
- Před dokončením změny musí projít: `npm run typecheck && npm run lint && npm test && npm run test:e2e`.
- Existující testy neměň ani nemaž jen proto, aby prošly. Když se mění chování, vysvětli proč.
- Testy běží proti lokálním testovacím databázím `sklad_test` a `sklad_e2e`, nikdy proti ostré.

## Postup
- Malé kroky: jedna funkce = jedna větev = jeden pull request se zelenou CI.
