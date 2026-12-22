-- Index the report creator foreign key to support efficient user-related joins.
create index if not exists market_intelligence_reports_created_by_idx
  on public.market_intelligence_reports (created_by);
