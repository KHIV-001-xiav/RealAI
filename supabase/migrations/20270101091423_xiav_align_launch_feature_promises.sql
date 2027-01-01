-- Keep public launch-plan feature claims aligned with what XiAV currently delivers.
update public.xiav_plan_catalog
set features = jsonb_set(
  jsonb_set(features, '{prioritySupport}', 'false'::jsonb, true),
  '{customIntegrations}', 'false'::jsonb, true
),
updated_at = now()
where plan_id in ('business','enterprise');
