# Archived misnumbered migration copies

These two SQL files were present in the main branch under timestamps that did not match the already-applied production migration history:

- `20261203032100_xiav_customer_order_requests.sql` (archive copy)
- `20261203033500_xiav_harden_storefront_request_rpc.sql` (archive copy)

Their contents are byte-for-byte identical to the corresponding production migration files restored under the authoritative versions `20261203032300` and `20261203033102`.

They are retained here for audit/history only. Supabase CLI reads only `supabase/migrations/`.
