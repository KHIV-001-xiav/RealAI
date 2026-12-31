-- A normal cash-book insert is a standalone business entry only.
-- Order-linked receipts/refunds and provider-verified receipts must be written
-- through their checked SECURITY DEFINER RPC or server-side trigger.
drop policy if exists cash_book_entries_insert_staff on public.cash_book_entries;

create policy cash_book_entries_insert_staff
on public.cash_book_entries
for insert
to authenticated
with check (
  recorded_by = (select auth.uid())
  and order_id is null
  and payment_attempt_id is null
  and request_key is null
  and receipt_status = 'recorded'
  and recorded_source = 'business_recorded'
  and payment_method is null
  and payment_reference is null
  and exists (
    select 1
    from public.organization_members om
    join public.organizations org on org.id = om.organization_id
    where om.organization_id = cash_book_entries.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff')
      and org.is_archived = false
  )
);
