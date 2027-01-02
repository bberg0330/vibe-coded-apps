# Running Riseset

## Local

```sh
cd riseset
npm install
npm run dev     # http://localhost:5173 (this machine only)
npm run dev:lan # also reachable from other devices on the same network
npm test
npm run build
```

Use `dev:lan` only on a trusted network: a dev server open to the network
lets anyone on it reach the machine (CVE-2026-140097, fixed in Vite 8.3.7+).

`npm run dev` serves the app only. To try the API locally, run `vercel dev` from `riseset/` (after `vercel link` to the `riseset` project and `vercel env pull`), which serves `api/` with the same handlers as production. Riseset has no Vite API plugin yet; the handlers are covered by tests against `api/_lib/fakeStore.ts`.

## Hosting

- **Vercel:** project `riseset` (team daisy-grove-products), root directory `riseset/`, framework Vite. `riseset/vercel.json` limits deployments to `production/riseset` and branches named `<type>/riseset-…`. A merge to `main` deploys it only if it changed Riseset; see *Deploying* in the repo-root `docs/RUNNING.md`.
- **Supabase:** project `Riseset` (ref `afgmchvzmktguuqwllau`, us-east-1). Separate from Movie Night's project.

## Database

Every table has RLS on and **no policies**: only the server (service role) reads and writes, and each API route scopes queries to the signed-in user. Apply migrations in order:

1. `supabase/migrations/20261203023403_create_core_tables.sql`: profiles, products, shelf_items, schedule_nights, step_checks, skin_checkins, feedback, push_subscriptions.
2. `supabase/migrations/20261203023413_index_foreign_keys.sql`: foreign-key indexes.

3. `supabase/migrations/20261203023953_tighten_constraints.sql`: keep check history, same-user foreign keys, required check-in answers.
4. `supabase/migrations/20261203024544_product_default_usage.sql`: `products.default_usage`.
5. `supabase/migrations/20261203041812_seed_products.sql`: the 307-product catalogue, generated from `supabase/seed/products.csv`.
6. `supabase/migrations/20261231192501_feedback_topic_context.sql`: `feedback.topic` and `feedback.context` for Send feedback.
7. `supabase/migrations/20270101154940_shelf_item_dates.sql`: start and retire dates and earlier use on shelf items, `not_scheduled`, and the `riseset_save_shelf_item` function (server only).
8. `supabase/migrations/20270102020905_product_suggestions.sql`: `product_suggestions`, products added by link that wait for review.
9. `supabase/migrations/20270102021340_suggestions_per_link_and_name.sql`: one suggestion per link and name.

All are applied to the Riseset project.

### Reviewing suggested products

Every product added by link from the check screen is kept once in `product_suggestions`, with no user id. Its link leaves out everything after "?", so for some shops it won't open the product; search for the name instead. Ask Claude to "review new products", or do it in the Supabase SQL editor:

1. List what's waiting. Names, lists and links come from shops and testers, so check each against the brand's page.

   ```sql
   select link, brand, name, step, active_class, ingredients, suggested_on
   from product_suggestions where status = 'pending' order by suggested_on;
   ```

2. Approve one, with the corrected details. It joins the library and leaves the list in one statement. Nothing is added if the link and name don't match the list exactly, or the library already has that brand and name.

   ```sql
   with approved as (
     update product_suggestions set status = 'approved'
     where link = 'https://…' and name = 'Name as listed' returning link
   )
   insert into products (brand, name, step, active_class, key_ingredients, default_usage)
   select 'Brand', 'Product name', 'treat', 'bha', array['salicylic acid']::text[], 'auto' from approved
   on conflict (brand, name) do nothing;
   ```

   For no strong active, write `null` in place of `'bha'`.

3. Or turn it down: `update product_suggestions set status = 'rejected' where link = 'https://…' and name = 'Name as listed';`

Products already on people's shelves stay as they are.

## Sign-in

Email and password, for invited testers only. An emailed link can't sign in the iPhone Home Screen app, because links open in the browser and the two don't share a sign-in.

- **Add a tester:** Supabase → Authentication → Users → *Add user*, with *Auto Confirm User* on. New sign-ups stay turned off under Authentication → Sign In / Providers.
- **Change a password:** in the Supabase SQL editor, then delete the query, since the editor can save it. Never put a password in chat, a commit or an issue.

  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('a long password', extensions.gen_salt('bf', 10))
  where email = 'the address in lowercase';
  ```

  It should change one row. None means the address didn't match, and the old password still works.

- **Before inviting more people:** add a way to reset a password or sign in with an emailed code. Both need a custom email sender: Supabase's built-in one only reaches members of the Supabase team.

## Environment variables

Set on the `riseset` Vercel project (all environments):

| Variable | Read by | Notes |
|---|---|---|
| `SUPABASE_URL` | `api/_lib/supabaseStore.ts` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/_lib/supabaseStore.ts` | **Sensitive.** Add it in Vercel → Settings → Environment Variables. Without it every API route answers 503. |
| `VITE_SUPABASE_URL` | browser sign-in (`src/lib/supabase.ts`) | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | browser sign-in (`src/lib/supabase.ts`) | Publishable key; safe in the browser because RLS blocks direct table access |

## API

Every route needs `Authorization: Bearer <Supabase access token>` and answers JSON. Logic lives in `api/_lib/handlers.ts`, tested against `api/_lib/fakeStore.ts`.

| Route | Does |
|---|---|
| `GET /api/me` / `PUT /api/me` | Profile (quiz answers, reminders, theme, time zone), shelf, and the week 1 / week 4 check-ins (start day, which are answered) |
| `GET /api/products?q=` | Search the catalogue |
| `POST /api/link` | Read a shop's product page from `{ url }` and suggest its name, brand, step and strong actives. Saves nothing. Only opens public https addresses |
| `POST /api/shelf` / `PATCH /api/shelf?id=` | Add a product (catalogue or by name; one read from a `link` is also kept for review); change usage, retire or restore it. `retire: [ids]` swaps out products of the same kind in the same step. Changes to night actives start tonight, or tomorrow if tonight's active is ticked |
| `GET /api/week` | This week's plan from Monday in the user's time zone, plus today's ticks |
| `POST /api/checks` | Tick or untick a routine step |
| `POST /api/skin` | "How does your skin feel?"; red or tight pauses actives |
| `POST /api/feedback` | Tester notes and the week 1 / week 4 check-ins |
