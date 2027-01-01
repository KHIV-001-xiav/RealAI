-- Tier-specific advanced insights are not part of the first paid release.
update public.xiav_plan_catalog
set features = jsonb_set(features, '{advancedInsights}', 'false'::jsonb, true),
    updated_at = now()
where plan_id in ('pro','business','enterprise');
