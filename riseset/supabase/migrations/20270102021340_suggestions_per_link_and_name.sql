-- Some shops name the product only after "?", which isn't kept, so two products
-- can share a link. Keep one suggestion per link and name instead.
alter table public.product_suggestions drop constraint product_suggestions_pkey;
alter table public.product_suggestions add primary key (link, name);
