-- Keep parent order and actor lookups efficient for cash-book foreign keys.
-- The order ledger's composite index is optimized for workspace/order/date
-- reads, but PostgreSQL also needs a leading order_id index for FK checks.
create index if not exists cash_book_entries_order_id_idx
  on public.cash_book_entries (order_id)
  where order_id is not null;

create index if not exists cash_book_entries_recorded_by_idx
  on public.cash_book_entries (recorded_by);
