-- Consume the general AI allowance and, for Marketing Agent requests,
-- the separate marketing allowance atomically in one authenticated call.
create or replace function private.consume_xiav_agent_usage(
  p_organization_id uuid,
  p_is_marketing boolean default false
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
  v_metric text;
  v_metrics text[] := case when p_is_marketing
    then array['ai_questions','marketing_drafts']::text[]
    else array['ai_questions']::text[]
  end;
  v_limit bigint;
  v_used integer;
  v_period_start date := timezone('Africa/Kampala', now())::date;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Sign in is required.' using errcode = '28000';
  end if;
  if p_organization_id is null then
    raise exception 'Choose a valid business workspace.' using errcode = '22023';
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

  -- Serialise usage consumption for this workspace so concurrent requests
  -- cannot exceed the daily allowance.
  perform 1 from public.organizations
  where id = p_organization_id
  for update;

  v_plan_id := public.xiav_effective_plan_id(p_organization_id);

  -- Check all applicable meters first. No meter is charged if any limit is hit.
  foreach v_metric in array v_metrics loop
    select nullif(pc.limits ->> case v_metric
      when 'ai_questions' then 'aiQuestionsPerDay'
      when 'marketing_drafts' then 'marketingDraftsPerDay'
      else ''
    end, 'null')::bigint
    into v_limit
    from public.xiav_plan_catalog pc
    where pc.plan_id = v_plan_id;

    select coalesce(u.used, 0) into v_used
    from public.organization_plan_usage u
    where u.organization_id = p_organization_id
      and u.period_start = v_period_start
      and u.metric = v_metric;

    v_used := coalesce(v_used, 0);
    if v_limit is not null and v_used + 1 > v_limit then
      return jsonb_build_object(
        'allowed', false,
        'metric', v_metric,
        'planId', v_plan_id,
        'limit', v_limit,
        'used', v_used,
        'remaining', greatest(v_limit - v_used, 0),
        'periodStart', v_period_start
      );
    end if;
  end loop;

  foreach v_metric in array v_metrics loop
    insert into public.organization_plan_usage
      (organization_id, period_start, metric, used)
    values
      (p_organization_id, v_period_start, v_metric, 1)
    on conflict (organization_id, period_start, metric)
    do update set
      used = public.organization_plan_usage.used + 1,
      updated_at = now();
  end loop;

  select jsonb_object_agg(metric, used) into v_result
  from public.organization_plan_usage
  where organization_id = p_organization_id
    and period_start = v_period_start
    and metric = any(v_metrics);

  return jsonb_build_object(
    'allowed', true,
    'planId', v_plan_id,
    'periodStart', v_period_start,
    'usage', coalesce(v_result, '{}'::jsonb)
  );
end;
$function$;

revoke all on function private.consume_xiav_agent_usage(uuid, boolean) from public, anon;
grant execute on function private.consume_xiav_agent_usage(uuid, boolean) to authenticated;

create or replace function public.consume_xiav_agent_usage(
  p_organization_id uuid,
  p_is_marketing boolean default false
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.consume_xiav_agent_usage(p_organization_id, p_is_marketing);
$function$;

revoke all on function public.consume_xiav_agent_usage(uuid, boolean) from public, anon;
grant execute on function public.consume_xiav_agent_usage(uuid, boolean) to authenticated;
