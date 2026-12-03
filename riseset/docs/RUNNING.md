# Running Riseset

## Local

```sh
cd riseset
npm install
npm run dev     # http://localhost:5173
npm test
npm run build
```

## Hosting

- **Vercel:** project `riseset` (team daisy-grove-products), root directory `riseset/`, framework Vite. It only builds when files under `riseset/` change.
- **Supabase:** project `Riseset` (ref `afgmchvzmktguuqwllau`, us-east-1). Separate from Movie Night's project.

## Database

Every table has RLS on and **no policies**: only the server (service role) reads and writes, and each API route scopes queries to the signed-in user. Apply migrations in order:

1. `supabase/migrations/20261203000000_create_core_tables.sql`: profiles, products, shelf_items, schedule_nights, step_checks, skin_checkins, feedback, push_subscriptions.
2. `supabase/migrations/20261203010000_index_foreign_keys.sql`: foreign-key indexes.

3. `supabase/migrations/20261203020000_tighten_constraints.sql`: keep check history, same-user foreign keys, required check-in answers.
4. `supabase/migrations/20261203025000_product_default_usage.sql`: `products.default_usage`.
5. `supabase/migrations/20261203030000_seed_products.sql`: the 307-product catalogue, generated from `supabase/seed/products.csv`.

All are applied to the Riseset project.

## Environment variables

None are read yet. The API PR will add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (sensitive) to the `riseset` Vercel project.
