# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint     # eslint . --max-warnings=0  (zero-warning policy)
npm run doctor   # scripts/doctor.mjs — verifies Supabase, Clerk and R2 connections
```

There is no test suite. Validation before deploying is `npm run lint && npm run build`.
`npm run doctor` reads `.env.local` itself and reports which env vars are missing per service; it never mutates anything. `/api/health` is the deployed equivalent.

## Language conventions

The product is Spanish-only and so is the code's vocabulary. Comments, JSDoc, user-facing strings, error messages, route segments (`/inicio`, `/pos`, `/comandas`, `/inventario`, `/preparados`, `/productos`, `/reportes`, `/clientes`, `/corte`, `/ajustes`, `/tarjeta`), and domain enum values (`admin` / `empleado`, `llevar` / `aqui`) are Spanish. Identifiers, types and function names are English. Match this when adding code — do not translate existing Spanish strings to English.

Comment style is a distinctive part of this codebase: each module opens with a boxed `/* ===== */` header explaining *why* the module exists and what decision it encodes, not what it does. Preserve that when editing.

## Architecture

Next.js 15 App Router + React 19, Supabase (Postgres), Clerk (auth), Cloudflare R2 (media). No ORM — the Supabase JS client plus hand-written SQL.

### The one data path

```
Browser → Server Action → lib/action-utils.run() → Supabase (service_role) → full fresh AppState back
```

Everything mutating flows through `run(guard, body)` in `lib/action-utils.ts`. It:
1. Runs the guard (`requireStaff` / `requireAdmin`) — authorization happens *before* any DB work.
2. Runs the body.
3. Re-reads the entire app state via `loadAppState(staff)` and returns it inside `ActionResult<T>`.
4. Translates every thrown error into a Spanish message; exceptions never reach the browser.

`ActionResult<T>` is `{ ok: true; state; data }` or `{ ok: false; error; kind }`. Any new server action must return this shape and go through `run` (or `readState` for pure reads) — do not write a bare server action.

The one exception is a *question* that doesn't change anything and doesn't need the app state back — a report filter, a history query. Those go through `query(guard, body)` and return `QueryResult<T>` (`{ ok: true; data }` / `{ ok: false; error; kind }`): same guard-first order, same Spanish error translation, but no `loadAppState` and no `revalidatePath`, because re-reading a dozen tables on every click of a date filter would return exactly what is already on screen. `salesHistory` is the one that uses it. Mutations still go through `run`, always.

### Security model — do not weaken these

- **RLS is enabled on every table with zero policies.** The Supabase anon key can read and write nothing. The only access path is the Next.js server using `service_role`, which bypasses RLS. `lib/supabase.ts` and `lib/auth.ts` are `import "server-only"` for this reason; keep that import on any module touching the DB.
- **Prices are never taken from the client.** The `create_order` Postgres function re-reads product price, milk surcharge and extra price from the DB. A checkout payload carries ids and quantities only.
- **Checkout is one transaction.** Ticket creation, recipe-based stock decrement, inventory movements and loyalty points all happen inside `create_order` — all or nothing. Never split this into separate client-orchestrated calls.
- **Clerk identity ≠ authorization.** Clerk says who you are; the `staff` table says what you may do. New users land as `empleado` with `active = false` and see a waiting screen until an admin activates them (the Clerk instance may be shared with other projects). First-ever user, and any email in `BOOTSTRAP_ADMIN_EMAILS`, is auto-promoted to an active admin.
- All input passes through the validators in `lib/action-utils.ts` (`reqId`, `reqNumber`, `oneOf`, `optUrl`, `reqTimezone`, …). Never trust a raw payload field.

### Database is the source of truth for business logic

Business rules live in Postgres functions, not TypeScript:

| Function | Migration | Role |
| --- | --- | --- |
| `create_order` | `…0002_rpc.sql`, redefined in `…0006_…`, `…0007_propina.sql`, then `…0012_inventario_exacto.sql` | Checkout: pricing, tip, stock, points, folio |
| `cancel_order` | `…0003_cancel_order.sql`, redefined in `…0012_…` | Reverses net stock and points; only before that day's cash close |
| `delete_order` | `…0008_delete_order.sql`, redefined in `…0012_…` | Reverses effects then **deletes** the sale; admin-only, for clearing test data |
| `delete_order_item` | `…0009_delete_order_item.sql`, redefined in `…0012_…` | Removes one line, returns its ingredients, recomputes the ticket |
| `close_cash` | `…0002_rpc.sql`, redefined in `…0007_propina.sql` | Cash close, now also totalling tips |
| `adjust_stock`, `adjust_points`, `business_day` | `…0002_rpc.sql` (`adjust_stock` redefined in `…0012_…`) | Manual stock/point moves, operating-day calc |
| `redeem_stamp_reward` | `…0030_sellos.sql` | Free-product ticket + stamp deduction in one transaction; wraps `create_order` |
| `order_net_usage` | `…0012_inventario_exacto.sql` | What a ticket consumed and hasn't been given back, per ingredient |
| `sales_history` | `…0011_historico_ventas.sql` | Full sales history, grouped by day/week/month/year |

`…0004_harden_function_grants.sql` revokes `EXECUTE` from `PUBLIC` on these.

**When editing a function, add a new migration that `create or replace`s it — `…0029` holds the current `create_order`, `delete_order_item` and `line_recipe_usage` (`…0029` adds `extras.swap_from_ingredient_id` / `swap_to_ingredient_id`: an extra can replace one product-recipe ingredient with another at the same quantity, via `swap_ingredient`; there is no screen for it yet; `…0028` lets the same extra repeat in `extraIds`, one id per unit, each deducting its recipe; `…0024` added per-row `services` for aquí / aquí en plástico / para llevar; `…0025` divides recipe ml/g by `ingredients.piece_size` for items counted by the piece); `…0012` the current `cancel_order`, `delete_order` and `adjust_stock`; `…0007` the current `close_cash`. `…0027` adds `products.default_milk_id` / `default_temperature` (what the POS preselects) and the `close_stale_orders` trigger on `cash_closes` and `shift_opens`, which marks leftover open tickets as delivered. Prefer `pg_get_functiondef` on the test DB as the base for a redefinition: several later migrations redefined these.** Migrations are the only schema source of truth and are applied via the Supabase SQL Editor in filename order (or `supabase db push`).

### Stock is the sum of its movements

`ingredients.stock` must always equal what it started at plus the sum of its `inventory_movements` — `…0012_inventario_exacto.sql` exists because it didn't. Rules that follow:

- **No floor at zero on sales.** `create_order` subtracts the full recipe even if stock goes negative; a sale is never blocked for lack of stock, and a negative is the signal "sold more than was registered — count". The old `greatest(0, …)` made sales look like they subtracted nothing while stock started at 0, and made later returns inflate stock.
- **Returns are against net consumption.** `cancel_order`, `delete_order` and `delete_order_item` give back at most `order_net_usage(order)` — the order's `venta` movements minus its `cancelacion` movements — never the original sale. That is what stops removing a line and then cancelling from returning the line twice.
- **Manual outflows are refused below zero** (`adjust_stock` with a negative delta), because that is a capture error; "Contar" (`setStock`) always lands on a counted, non-negative figure.
- Stock and `stock_after` are `numeric(12,3)`, same scale as recipe quantities and `delta`, so no consumption rounds away.

Tip (`orders.tip`) is the one amount that originates on the client. It is validated twice — `reqNumber(min: 0)` in the action, and capped at the discounted consumption inside `create_order`. It is stored in its own column, never dissolved into `total`, so the cash close can separate sale from tip. Discount applies to consumption only, never to the tip.

### Loyalty is a stamp card, and stamps are counted, not stored

`…0030_sellos.sql`. One stamp per sale with a total above zero; `cardDesign.goal` (6, 8 or 10;
`lib/card-design.ts`) buys a free product. The balance is the `customer_stamps` view:
non-cancelled sales of the customer plus `stamp_moves` (rewards −goal, courtesy ±1). So
`create_order`, `cancel_order`, `delete_order` and `delete_order_item` know nothing
about stamps and cancelling fixes the balance by itself — never add a stored counter.
`customers.points` still moves inside `create_order` but nothing reads it.

- **The customer's card exists before the customer.** The counter QR (`/tarjeta/nueva`)
  hands out a random token and writes nothing to the DB — it is public, and a row per
  scan would let anyone fill the table. The `customers` row is created by `claimCard`
  the first time staff scan that card. A valid token with no row is a card at 0.
- `lib/wallet-sync.ts` runs in `after()` from `run()` and pushes changed cards to Google
  Wallet and Apple Wallet. It must never throw or delay a sale.
- The look is one of three pre-drawn themes (`lib/card-design.ts`, `settings.card_design`);
  images in `public/wallet/<theme>/` come from `scripts/arte-tarjeta.mjs`. Google caches an
  image URL forever: a changed drawing needs a new file name. The pass, web card and preview
  all read `cardFace()`.
- Apple fetches cards from `app/tarjeta/apple/v1` (paths defined by Apple). Both wallets
  are off without their env vars; the web card always works.
- **One card for every branch** (`…0032_tarjeta_unica.sql`, `lib/stamps.ts`). Each branch has
  its own DB and counts its own sales (`customer_stamps.net`), then publishes that *absolute*
  count to `card_stamps` in the DB that hosts the registry (`loyaltyDb()`; Estilos hosts it,
  the others point there with `LOYALTY_SUPABASE_*`). Total = sum (`card_totals`). Never
  publish increments: absolute counts are what make retries and late sends safe.
  A sale never waits on the registry; only a reward does (`claim_reward` holds the stamps so
  two branches can't redeem them at once). `customers.updated_at <> synced_at` means "still to
  publish", so anything that changes stamps must touch the customer.
- `pullCards` copies the other branches' customers into the local `customers` table, so every
  list shows everyone. They are inserted already synced: publishing them would notify phones
  of a change that never happened.
- **The reward rule lives in `settings.card_design`** next to the theme (`…0033_ajustar_premio.sql`):
  `goal` and `rewardProducts`, product *names* because each branch has its own ids (`isReward`).
  `withReward` re-reads it on the server. Save it only through `save_card_design`: raising the
  goal adds the difference as branch `~ajuste` in `card_stamps`, so nobody ends up farther away.
  A goal needs its own drawings (`GOALS`).
- Public card, design, Apple devices and `GOOGLE_WALLET_CLASS` are shared by all branches.

### Categories are data, not an enum

`…0010_categorias.sql` replaced the `category_id` enum with a `categories` table
(`id` is a text slug, `products.category` is an FK with `on update cascade` /
`on delete restrict`). Admins create, rename, reorder and delete them from
Productos, so **never hardcode a category list in TypeScript** — read
`AppState.categories` and use `categoryLabel` / `categoryEmoji` from
`lib/types.ts`. A category's slug is derived from its name once (`slugifyCategory`)
and never changes afterwards, because sold rows point at it. An *inactive*
category stops being offered (POS filter, product form) but its products keep
selling. `deleteCategory` refuses a non-empty category unless it is told which
category the products move to.

`lib/database.types.ts` is a hand-maintained mirror of the schema. **Changing a migration without updating it silently removes type safety.**

`num()` in `lib/supabase.ts` exists because Postgres returns `numeric` as a string — every monetary value must pass through it.

### Client state

`lib/store.tsx` (`StoreProvider`, `useStore`) holds the whole `AppState` client-side, but as a pure mirror: every mutation replaces it wholesale with the state the server just returned, and it polls every 15s while the tab is visible. There are no local optimistic copies — deliberate, because two registers may be selling simultaneously. Use `submit(action, options)` from the store rather than calling server actions directly from components; it handles busy state, state sync and toasts.

`app/(app)/layout.tsx` is the gate: config check → session → activation → `loadAppState` → `StoreProvider` + `AppShell`. It is `force-dynamic` (the POS must never serve cached data). Route pages under `app/(app)/` are one-line wrappers around a `components/modules/*` component.

### Deletion chain (clearing test data)

Test records must be removable in a fixed order, because each link holds the next: **sale → product → ingredient**. A sale's `inventory_movements` pin the ingredient; a product's recipe pins it too. So `delete_order` removes the sale and its movements, `deleteProduct` cascades the recipe away, and only then is the ingredient unreferenced and deletable.

`delete_order` reverses stock and points **before** deleting the row, and that order is mandatory: `inventory_movements.order_id` is `on delete set null`, so deleting first would erase the only record of how much to give back and silently corrupt stock. It returns the order's net consumption (`order_net_usage`), which is zero for an already-cancelled ticket — reversing twice would inflate stock. It refuses once that day's cash close exists.

`delete_order_item` (surfaced in `/pedidos`, `components/modules/order-admin.tsx`) removes a single line. It cannot subtract that line's `inventory_movements` — those are aggregated per ingredient per order, not per line — so it recomputes the line's consumption from the recipe exactly as `create_order` did, honouring `service_mode` for packaging and the milk stored in the line's modifiers, then caps each ingredient at the order's net consumption (covers a recipe edited after the sale, a sale made with inventory off, and cancelled tickets). It then recomputes subtotal/total/points and refuses to empty a ticket (use `delete_order`). Tip is preserved, only capped if consumption drops below it. This is why `OrderItem` carries `id`.

`cancelOrder` and `deleteOrder` are not interchangeable: cancelling keeps the sale (it happened, and history must explain it) and is the right daily-operation tool; deleting destroys history and exists only for test cleanup. Both are `requireAdmin`.

### History survives deletion

`order_items` stores a snapshot of each line at sale time (name, emoji, price, image) and its `product_id` FK is `on delete set null`. That is what makes deleting a product safe at any time, sales or not — `deleteProduct` always deletes. `useDerived().topProducts` in `lib/store.tsx` therefore groups by live product when one exists and falls back to the line's stored name, flagging the entry `deleted: true` so reports show it as "fuera del menú" instead of silently dropping those sales. If you add a report that joins order lines back to `products`, apply the same fallback or the totals will stop matching.

### Loading windows

`loadAppState` in `lib/data.ts` intentionally bounds what it reads: `ORDER_WINDOW_DAYS = 9`, `CUSTOMER_LIMIT = 1000`, `CASH_CLOSE_LIMIT = 60`, `PREPARED_LIMIT = 200`. Full history lives in the DB and is queried separately. Keep new fields inside a bounded window rather than loading everything.

`loadSalesHistory` is what "queried separately" means in practice. It calls the `sales_history` Postgres function, which does the grouping (day / week / month / year) **in the database**, in the business timezone read from `settings` — not passed in from the client, so two people can't see different operating days. The browser gets totalled periods, top products for the range and one page of tickets (`HISTORY_PAGE_SIZE = 50`, hard cap `HISTORY_EXPORT_MAX = 5000` enforced in both TS and SQL). Never widen `loadAppState` to serve a report: add the query here instead. Its result is a single `jsonb`, so `lib/data.ts` validates it field by field the same way `parseModifiers` does — there are no row types backing it.

Cancelled tickets are counted in every summary but never add money, in SQL. `includeCancelled` only decides whether they appear in the ticket list.

### The help assistant

A floating chat (`components/assistant.tsx`, mounted in `app/(app)/layout.tsx`) answers "how do I…" questions for admins and employees. Path: browser → `app/api/chat/route.ts` → `lib/assistant.ts` → OpenRouter, streamed back as plain text. It is a route handler, not a server action, because the answer arrives in pieces; it still obeys the same order — `requireStaff()` first (an inactive Clerk account gets nothing: every question costs money and the Clerk instance may be shared), then validation, then work.

- **It knows only two things**: `lib/assistant/manual.md` and a "CONTEXTO EN VIVO" block the *server* builds per question (role from `staff`, current screen from a whitelist, flags, active categories, whether today's cash is closed). It has no access to sales, stock, customers or prices, and that is deliberate — do not add it; a how-to guide with data access is a bigger thing to protect and to hallucinate about. The role and flags come from the DB, never from the request body.
- **`lib/assistant/manual.md` is a source of truth, not documentation.** When you change behaviour a user can see — a button label, a permission, a refusal message, a feature flag, a new module, a rule in a Postgres function — update the manual in the same change. A stale manual makes the bot confidently wrong, which is worse than no bot. The manual has a "Lo que el sistema NO hace" section: if you ship one of those capabilities (e.g. backdated sales), remove it there or the bot will keep telling people it is impossible.
- Order of the system message is fixed: rules → manual → live context. The stable part goes first so the provider's prefix cache hits; putting the clock earlier would invalidate it on every question.
- `lib/assistant-stream.ts` holds the pure parts (conversation validation, rate limiter, SSE→text) with no `server-only`, so they can be tested in isolation. Keep secrets out of it.
- The rate limiter is per serverless instance — it stops a runaway session, it is not a spend cap. The real cap is the credit limit on the OpenRouter key; `npm run doctor` warns if it is missing.
- Same copy rule as the rest of the UI: the assistant never names providers (it says "la base de datos", "el inicio de sesión"), and neither do its error messages. Provider detail goes to `console.error`.
- The model and reasoning effort are env vars (`OPENROUTER_MODEL`, `OPENROUTER_REASONING`); no key means no button, not an error.

### Layered config

- `lib/env.ts` — no missing env var crashes the app at boot. Each service reports `{ ok, missing }` and the UI renders a notice naming the missing *service* in plain Spanish, so the app can be deployed in stages. The raw variable names are deliberately **not** rendered — that screen can be seen by anyone who opens the app, and `NEXT_PUBLIC_…` means nothing to whoever is behind the counter. They go to `console.error` instead, and `npm run doctor` / `/api/health` still list them exactly. For the same reason no user-facing string names a provider (Supabase, Clerk, R2): the UI says "la base de datos", "el inicio de sesión". Keep it that way when adding copy — the provider names belong in the code, the docs and the logs.
- **Feature flags** (`settings` table, toggled in Ajustes) change real behavior, not just UI: inventory off stops stock decrementing, loyalty off stops points accruing. Gate with `FlagGate` in `components/ui.tsx`.
- **`lib/feature-visibility.ts`** is a separate, purely cosmetic kill switch (`SHOW_LEALTAD_UI`) that hides UI without touching the DB or business flags. Don't conflate it with feature flags.
- **Timezone** comes from settings, never the browser — the operating day and cash close depend on it. Use `dayKey`/helpers from `lib/format.ts` with the store's `tz`.

### Files by role

- `lib/actions.ts` — daily operation: checkout, orders, stock, customers, points, cash close, prepared items.
- `lib/actions-admin.ts` — menu, settings, staff, media. Guards with `requireAdmin`.
- `lib/data.ts` — `loadAppState` plus row→domain translators.
- `lib/catalog.ts` — optional suggested starting catalog (the DB ships empty by design; stock starts at zero because real inventory is counted, not guessed).
- `lib/r2.ts` + `app/api/media/[...key]` — signed uploads; the API route serves R2 files when no public domain is configured.
- `lib/assistant.ts` (server-only) / `lib/assistant-stream.ts` (pure) / `lib/assistant/manual.md` / `components/assistant.tsx` — the help assistant, see above.
- `components/ui.tsx` — the design system. Reuse `Button`, `Card`, `Modal`, `Field`, `AccessGate`, `FlagGate`, `ConfirmButton`, `MediaImage`, `ImageUpload` rather than adding new primitives.

## Scope boundaries

Card and Mercado Pago payments are **recorded, not processed** — no terminal or MP API integration. Google ratings are entered by hand (only the review QR is real). The app assumes a single branch; the schema would support more but the UI does not.

## Reference docs

`README.md` (architecture, modules, operational details) and `INSTRUCCIONES.md` (step-by-step service setup) are both current and detailed — read them before asking the user about setup.
