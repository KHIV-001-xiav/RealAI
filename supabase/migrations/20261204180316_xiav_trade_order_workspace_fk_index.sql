-- Cover the composite order-to-trade-agreement foreign key.
create index if not exists orders_trade_agreement_workspace_idx
  on public.orders (trade_agreement_id, organization_id)
  where trade_agreement_id is not null;
