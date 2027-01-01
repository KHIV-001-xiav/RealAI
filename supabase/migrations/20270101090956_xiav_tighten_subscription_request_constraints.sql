-- Require a billing cycle for fixed-price plans; allow custom Enterprise terms.
alter table public.organization_subscription_requests
  drop constraint if exists xiav_trial_request_valid;
alter table public.organization_subscription_requests
  add constraint xiav_trial_request_valid check (
    (request_type = 'trial' and plan_id = 'pro' and billing_cycle is null)
    or
    (request_type = 'subscription' and plan_id <> 'free' and (
      (plan_id = 'enterprise' and billing_cycle is null)
      or
      (plan_id <> 'enterprise' and billing_cycle is not null and billing_cycle in ('monthly','annual'))
    ))
  );

-- Billing details are visible to the business owner/admin, not every team member.
drop policy if exists xiav_subscription_member_read on public.organization_subscriptions;
create policy xiav_subscription_owner_admin_read on public.organization_subscriptions
for select to authenticated
using (exists (
  select 1 from public.organization_members m
  where m.organization_id = organization_subscriptions.organization_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));
