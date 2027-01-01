
create or replace function public.activate_xiav_trial(
  p_request_id uuid,
  p_verified_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.organization_subscription_requests%rowtype;
  v_subscription public.organization_subscriptions%rowtype;
begin
  if not exists (
    select 1 from public.xiav_platform_admins a where a.user_id = p_verified_by
  ) then
    raise exception 'XiAV platform administrator verification failed.' using errcode = '42501';
  end if;

  select * into v_request
  from public.organization_subscription_requests
  where id = p_request_id
  for update;

  if not found or v_request.request_type <> 'trial'
     or v_request.plan_id <> 'pro'
     or v_request.status not in ('pending','in_review') then
    raise exception 'This Pro trial request is not eligible for activation.' using errcode = '22023';
  end if;

  select * into v_subscription
  from public.organization_subscriptions
  where organization_id = v_request.organization_id
  for update;

  if not found then
    raise exception 'The business subscription record is missing.' using errcode = '23503';
  end if;
  if v_subscription.trial_started_at is not null then
    raise exception 'This business has already used its Pro trial.' using errcode = '23505';
  end if;
  if v_subscription.plan_id <> 'free' or v_subscription.status <> 'active' then
    raise exception 'The Pro trial is available only to a workspace currently on Free.' using errcode = '42501';
  end if;

  update public.organization_subscriptions
  set plan_id = 'pro',
      status = 'trialing',
      billing_cycle = null,
      current_period_start = null,
      current_period_end = null,
      grace_period_ends_at = null,
      trial_started_at = now(),
      trial_ends_at = now() + interval '30 days',
      cancel_at_period_end = false,
      activated_at = now(),
      activated_by = p_verified_by,
      updated_at = now()
  where organization_id = v_request.organization_id;

  update public.organization_subscription_requests
  set status = 'approved',
      reviewed_by = p_verified_by,
      reviewed_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'ok', true,
    'organizationId', v_request.organization_id,
    'planId', 'pro',
    'trialEndsAt', now() + interval '30 days'
  );
end;
$function$;

revoke all on function public.activate_xiav_trial(uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_xiav_trial(uuid, uuid) to service_role;
