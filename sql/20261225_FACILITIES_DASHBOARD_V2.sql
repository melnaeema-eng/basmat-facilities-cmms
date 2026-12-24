-- Read-only Facilities dashboard. Existing project/site grants remain authoritative.
-- Resolve the selected role and allowed permissions once, not once per record/site/permission.
create or replace function public.bf_fac_dashboard_projects_v2(p_org uuid,p_filter text default 'all',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); chosen uuid; result jsonb; today date:=(now() at time zone 'Asia/Riyadh')::date;
begin
 if actor is null or p_org is null or p_filter not in ('all','open','execution','overdue','completed') then return '{}'::jsonb; end if;
 select o.role_id into chosen from private.bf_fac_role_options(actor) o
 where o.selection=private.bf_fac_role_choice() and o.organization_id=p_org;
 if chosen is null or not exists(select 1 from public.bf_organizations o where o.id=p_org and o.status='active') then return '{}'::jsonb; end if;
 with permissions as materialized (
  select rp.permission_key from public.bf_acl_role_permissions rp
  join public.bf_acl_permissions pe on pe.permission_key=rp.permission_key and pe.is_active
  join public.bf_acl_organization_permissions op on op.organization_id=p_org and op.permission_key=pe.permission_key and op.is_allowed
  where rp.role_id=chosen and rp.is_allowed and pe.module_code in('shared','facilities')
  and exists(select 1 from public.bf_acl_organization_modules om where om.organization_id=p_org and om.module_code in('shared',pe.module_code) and om.is_enabled
   and (om.valid_from is null or om.valid_from<=current_date) and (om.valid_until is null or om.valid_until>=current_date))
 ), flags as materialized (
  select exists(select 1 from permissions where permission_key=any(public.bf44_permission_keys('corrective.view'))) corrective,
    exists(select 1 from permissions where permission_key=any(public.bf44_permission_keys('ppm.view'))) ppm,
    exists(select 1 from permissions where permission_key=any(public.bf44_permission_keys('facilities.assets.view'))) assets
 ), bindings as materialized (
  select distinct p.id project_id,p.client_id,ps.site_id,
    exists(select 1 from private.bf48_test_cycle_access g where g.project_id=p.id) exceptional
  from public.bf_acl_user_projects m
  join public.bf35_projects p on p.id=m.project_id and p.organization_id=m.organization_id
  join public.bf35_project_sites ps on ps.project_id=p.id and ps.organization_id=p.organization_id and ps.client_id=p.client_id
  where m.user_id=actor and m.organization_id=p_org and m.is_active and m.module_code in('shared','facilities')
    and (m.site_id is null or m.site_id=ps.site_id)
    and (m.valid_from is null or m.valid_from<=current_date) and (m.valid_until is null or m.valid_until>=current_date)
 ), eligible as materialized (
  select b.* from bindings b where public.bf44_project_member(actor,b.project_id,b.site_id,p_org)
 ), scope as materialized (
  select e.project_id,e.client_id,e.site_id,
   case when e.exceptional then public.bf44_staff(e.project_id,'corrective.view',e.site_id) else f.corrective end corrective,
   case when e.exceptional then public.bf44_staff(e.project_id,'ppm.view',e.site_id) else f.ppm end ppm,
   case when e.exceptional then public.bf44_staff(e.project_id,'facilities.assets.view',e.site_id) else f.assets end assets
  from eligible e cross join flags f
 ), work as materialized (
  select w.id,w.work_order_number,w.title,w.priority,w.status,w.asset_id,w.completion_due_at,w.created_at,w.sla_status,
   (w.status not in('completed','approved','closed','cancelled') and (w.sla_status='breached' or w.completion_due_at<now())) is true as is_overdue
  from public.bf_work_orders w left join public.bf44_workflows f on f.work_order_id=w.id
  where w.organization_id=p_org and w.status<>'cancelled' and exists(
    select 1 from scope sc where sc.corrective and sc.project_id=coalesce(w.project_id,f.project_id) and sc.site_id=w.site_id and sc.client_id=w.client_id)
 ), recent as (
  select * from work where case p_filter
  when 'open' then status not in('completed','approved','closed')
  when 'execution' then status='in_progress'
  when 'overdue' then is_overdue
  when 'completed' then status in('completed','approved','closed')
  else true end order by created_at desc,id limit 10 offset greatest(coalesce(p_offset,0),0)
 ), visits as materialized (
  select j.status,j.due_date from public.bf_ppm_jobs j join public.bf_ppm_plans plan on plan.id=j.plan_id and plan.organization_id=p_org
  left join public.bf_work_orders w on w.id=j.work_order_id and w.organization_id=p_org
  where j.organization_id=p_org and j.status<>'cancelled' and exists(
    select 1 from scope sc where sc.ppm and sc.project_id=coalesce(w.project_id,plan.project_id) and sc.site_id=j.site_id and sc.client_id=j.client_id)
 ), scoped_assets as materialized (
  select a.id,a.asset_tag,a.name_ar,a.name_en,a.serial_number,a.status from public.bf_assets a
  where a.organization_id=p_org and exists(select 1 from scope sc where sc.assets and sc.site_id=a.site_id and sc.client_id=a.client_id)
 )
 select jsonb_build_object(
 'counts',coalesce((select jsonb_build_object('total',count(*),'open',count(*) filter(where status not in('completed','approved','closed')),
  'execution',count(*) filter(where status='in_progress'),'completed',count(*) filter(where status in('completed','approved','closed')),
  'overdue',count(*) filter(where is_overdue)) from work having exists(select 1 from scope where corrective)),'{}'::jsonb)
 ||coalesce((select jsonb_build_object('ppmTotal',count(*),'ppmDone',count(*) filter(where status in('completed','approved','closed')),
 'ppmOverdue',count(*) filter(where status not in('completed','approved','closed') and due_date<today)) from visits having exists(select 1 from scope where ppm)),'{}'::jsonb)
 ||coalesce((select jsonb_build_object('assets',count(*) filter(where status<>'archived')) from scoped_assets having exists(select 1 from scope where assets)),'{}'::jsonb),
 'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from recent r),'[]'::jsonb),
 'assets',coalesce((select jsonb_object_agg(a.id,to_jsonb(a)-'status') from scoped_assets a where exists(select 1 from recent r where r.asset_id=a.id)),'{}'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.bf_fac_dashboard_projects_v2(uuid,text,integer) from public,anon;
grant execute on function public.bf_fac_dashboard_projects_v2(uuid,text,integer) to authenticated;
