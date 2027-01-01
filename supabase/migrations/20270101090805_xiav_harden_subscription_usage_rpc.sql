-- Move the SECURITY DEFINER usage meter into a non-exposed schema.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.consume_xiav_plan_usage(
  p_organization_id uuid,
  p_metric text,
  p_amount integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_plan_id text;
  v_limit bigint;
  v_used integer;
  v_period_start date := timezone('Africa/Kampala', now())::date;
begin
  if v_user_id is null then
    raise exception 'Sign in is required.' using errcode = '28000';
  end if;
  if p_organization_id is null
     or p_metric not in ('ai_questions','marketing_drafts')
     or p_amount is null or p_amount < 1 or p_amount > 20 then
    raise exception 'Invalid XiAV usage request.' using errcode = '22023';
  end if;

  select m.role into v_role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.organization_id = p_organization_id
    and m.user_id = v_user_id
    and o.is_archived = false;

  if not found then
    raise exception 'You do not have access to this XiAV business.' using errcode = '42501';
  end if;

  v_plan_id := public.xiav_effective_plan_id(p_organization_id);

  select nullif(pc.limits ->> case p_metric
    when 'ai_questions' then 'aiQuestionsPerDay'
    when 'marketing_drafts' then 'marketingDraftsPerDay'
    else ''
  end, 'null')::bigint
  into v_limit
  from public.xiav_plan_catalog pc
  where pc.plan_id = v_plan_id;

  insert into public.organization_plan_usage (organization_id, period_start, metric, used)
  values (p_organization_id, v_period_start, p_metric, p_amount)
  on conflict (organization_id, period_start, metric)
  do update set
    used = public.organization_plan_usage.used + excluded.used,
    updated_at = now()
  where v_limit is null
     or public.organization_plan_usage.used + excluded.used <= v_limit
  returning used into v_used;

  if v_used is null then
    select u.used into v_used
    from public.organization_plan_usage u
    where u.organization_id = p_organization_id
      and u.period_start = v_period_start
      and u.metric = p_metric;

    return jsonb_build_object(
      'allowed', false,
      'metric', p_metric,
      'planId', v_plan_id,
      'limit', v_limit,
      'used', coalesce(v_used, 0),
      'remaining', greatest(coalesce(v_limit, 0) - coalesce(v_used, 0), 0),
      'periodStart', v_period_start
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'metric', p_metric,
    'planId', v_plan_id,
    'limit', v_limit,
    'used', v_used,
    'remaining', case when v_limit is null then null else greatest(v_limit - v_used, 0) end,
    'periodStart', v_period_start
  );
end;
$function$;

revoke all on function private.consume_xiav_plan_usage(uuid, text, integer) from public, anon;
grant execute on function private.consume_xiav_plan_usage(uuid, text, integer) to authenticated;

create or replace function public.consume_xiav_plan_usage(
  p_organization_id uuid,
  p_metric text,
  p_amount integer default 1
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.consume_xiav_plan_usage(p_organization_id, p_metric, p_amount);
$function$;

revoke all on function public.consume_xiav_plan_usage(uuid, text, integer) from public, anon;
grant execute on function public.consume_xiav_plan_usage(uuid, text, integer) to authenticated;
