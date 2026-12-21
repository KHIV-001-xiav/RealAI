-- Cover the buyer/supplier match foreign key for trade-agreement lookups.
create index if not exists trade_agreements_demand_match
  on public.trade_agreements (demand_match_id);
