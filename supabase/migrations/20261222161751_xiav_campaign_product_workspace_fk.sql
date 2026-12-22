-- A campaign may reference only a product in its own workspace.
-- Keep the readable product name snapshot if the product is later removed.
alter table public.marketing_campaigns
  add constraint marketing_campaigns_product_same_workspace
  foreign key (organization_id, product_id)
  references public.products (organization_id, id)
  on delete set null (product_id);
