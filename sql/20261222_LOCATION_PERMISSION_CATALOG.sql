-- Register separate internal location permissions; make them delegable only in companies
-- already entitled to corresponding site permissions. No user or role grant is inserted.
insert into public.bf_acl_permissions(permission_key,module_code,description_ar,description_en,is_active)
values
 ('locations.view','shared','عرض المواقع الداخلية (المباني والطوابق والمناطق والغرف)','View internal locations (buildings, floors, zones and rooms)',true),
 ('locations.manage','shared','إدارة المواقع الداخلية (إضافة وتعديل وأرشفة)','Manage internal locations (add, edit and archive)',true)
on conflict(permission_key) do nothing;
insert into public.bf_acl_organization_permissions(organization_id,permission_key,is_allowed)
select organization_id,'locations.view',bool_or(is_allowed)
from public.bf_acl_organization_permissions where permission_key in ('sites.view','sites.manage') group by organization_id
on conflict(organization_id,permission_key) do nothing;
insert into public.bf_acl_organization_permissions(organization_id,permission_key,is_allowed)
select organization_id,'locations.manage',is_allowed
from public.bf_acl_organization_permissions where permission_key='sites.manage'
on conflict(organization_id,permission_key) do nothing;

CREATE OR REPLACE FUNCTION public.bf_acl_legacy_can(p_org uuid, p_legacy_permission text, p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k text := lower(coalesce(p_legacy_permission,''));
begin
  if public.bf_acl_is_super_user(p_user) then
    return true;
  end if;

  -- Shared administration.
  if k in ('users.view') then
    return public.bf_acl_has_permission(p_org,'users.view',p_user);
  elsif k in ('users.manage') then
    return public.bf_acl_has_permission(p_org,'users.manage',p_user);
  elsif k in ('roles.view') then
    return public.bf_acl_has_permission(p_org,'roles.view',p_user);
  elsif k in ('roles.manage') then
    return public.bf_acl_has_permission(p_org,'roles.manage',p_user);
  elsif k in ('projects.view','project.view') then
    return public.bf_acl_has_permission(p_org,'projects.view',p_user);
  elsif k in ('projects.manage','project.manage','enterprise-access.manage') then
    return public.bf_acl_has_permission(p_org,'projects.manage',p_user)
        or public.bf_acl_has_permission(p_org,'companies.manage',p_user);
  elsif k in ('organizations.manage') then
    return false; -- platform/super-user only
  elsif k in ('access.view','access-review.view') then
    return public.bf_acl_has_permission(p_org,'access.view',p_user)
        or public.bf_acl_has_permission(p_org,'roles.view',p_user);
  elsif k in ('access.manage','access-review.manage') then
    return public.bf_acl_has_permission(p_org,'access.manage',p_user)
        or public.bf_acl_has_permission(p_org,'roles.manage',p_user);

  -- Corrective / work orders.
  elsif k in ('corrective.view','work_orders.view') then
    return public.bf_acl_has_permission(p_org,'facilities.work_orders.view',p_user)
        or public.bf_acl_has_permission(p_org,'medical.work_orders.view',p_user);
  elsif k in ('corrective.request') then
    return public.bf_acl_has_permission(p_org,'corrective.request',p_user)
        or public.bf_acl_has_permission(p_org,'facilities.work_orders.manage',p_user)
        or public.bf_acl_has_permission(p_org,'medical.work_orders.manage',p_user);
  elsif k in ('corrective.approve','corrective.review') then
 -- corrective review compatibility 20261109
 return public.bf_acl_has_permission(p_org,'medical.work_orders.review',p_user)
 or public.bf_acl_has_permission(p_org,'facilities.work_orders.review',p_user);
 -- Execution permissions are separate from administration.
 elsif k = 'corrective.execute' then
  return public.bf_acl_has_permission(p_org,'facilities.work_orders.execute',p_user)
   or public.bf_acl_has_permission(p_org,'medical.work_orders.execute',p_user)
   or public.bf_acl_has_permission(p_org,'facilities.work_orders.manage',p_user)
   or public.bf_acl_has_permission(p_org,'medical.work_orders.manage',p_user);
 elsif k in ('corrective.manage','work_orders.manage') then
    return public.bf_acl_has_permission(p_org,'facilities.work_orders.manage',p_user)
        or public.bf_acl_has_permission(p_org,'medical.work_orders.manage',p_user);

  -- PPM.
  elsif k in ('ppm.view') then
    return public.bf_acl_has_permission(p_org,'facilities.ppm.view',p_user)
        or public.bf_acl_has_permission(p_org,'medical.ppm.view',p_user);
  elsif k = 'ppm.execute' then
  return public.bf_acl_has_permission(p_org,'facilities.ppm.execute',p_user)
   or public.bf_acl_has_permission(p_org,'medical.ppm.execute',p_user)
   or public.bf_acl_has_permission(p_org,'facilities.ppm.manage',p_user)
   or public.bf_acl_has_permission(p_org,'medical.ppm.manage',p_user);
 elsif k in ('ppm.manage','ppm.approve') then
    return public.bf_acl_has_permission(p_org,'facilities.ppm.manage',p_user)
        or public.bf_acl_has_permission(p_org,'medical.ppm.manage',p_user);

  -- Internal location hierarchy is a separate, explicit shared permission.
  elsif k = 'locations.view' then
    return public.bf_acl_has_permission(p_org,'locations.view',p_user)
        or public.bf_acl_has_permission(p_org,'locations.manage',p_user);
  elsif k = 'locations.manage' then
    return public.bf_acl_has_permission(p_org,'locations.manage',p_user);

  -- Assets.
  elsif k in ('assets.view','asset.view') then
    return public.bf_acl_has_permission(p_org,'facilities.assets.view',p_user)
        or public.bf_acl_has_permission(p_org,'medical.assets.view',p_user);
  elsif k in ('assets.manage','asset.manage') then
    return public.bf_acl_has_permission(p_org,'facilities.assets.manage',p_user)
        or public.bf_acl_has_permission(p_org,'medical.assets.manage',p_user);

  -- Inventory.
  elsif k in ('inventory.view') then
    return public.bf_acl_has_permission(p_org,'facilities.inventory.view',p_user)
        or public.bf_acl_has_permission(p_org,'medical.inventory.view',p_user);
  elsif k in ('inventory.manage') then
    return public.bf_acl_has_permission(p_org,'facilities.inventory.manage',p_user)
        or public.bf_acl_has_permission(p_org,'medical.inventory.manage',p_user);

  -- Documents / reports.
  elsif k in ('documents.view') then
    return public.bf_acl_has_permission(p_org,'documents.view',p_user)
        or public.bf_acl_has_permission(p_org,'reports.view',p_user);
  elsif k in ('documents.manage') then
    return public.bf_acl_has_permission(p_org,'documents.manage',p_user);
  elsif k in ('documents.generate') then
    return public.bf_acl_has_permission(p_org,'documents.generate',p_user)
        or public.bf_acl_has_permission(p_org,'reports.export',p_user);
  elsif k in ('reports.view','reports.export') then
    return public.bf_acl_has_permission(p_org,k,p_user);

  -- Procurement.
  elsif k in ('procurement.view') then
    return public.bf_acl_has_permission(p_org,'procurement.view',p_user);
  elsif k in ('procurement.request') then
    return public.bf_acl_has_permission(p_org,'procurement.request',p_user);
  elsif k in ('procurement.manage') then
    return public.bf_acl_has_permission(p_org,'procurement.manage',p_user);
  elsif k in ('procurement.approve') then
    return public.bf_acl_has_permission(p_org,'procurement.approve',p_user);

  elsif k in ('release.view') then
    return public.bf_acl_has_permission(p_org,'release.view',p_user);
  end if;

  -- Unknown permission = deny.
  return false;
end;
$function$;
CREATE OR REPLACE FUNCTION public.bf_acl_my_context()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with orgs as (
  select uo.organization_id,o.name,o.name_ar,o.name_en,o.code
  from public.bf_acl_user_organizations uo
  join public.bf_organizations o on o.id=uo.organization_id
  where uo.user_id=auth.uid() and uo.is_active=true
),
roles as (
  select distinct ur.organization_id,r.id role_id,r.role_code,r.role_name_ar,r.role_name_en,r.module_code
  from public.bf_acl_user_roles ur
  join public.bf_acl_roles r on r.id=ur.role_id and r.is_active=true
  where ur.user_id=auth.uid()
    and ur.is_active=true
    and (ur.valid_from is null or ur.valid_from<=current_date)
    and (ur.valid_until is null or ur.valid_until>=current_date)
),
projects as (
  select distinct up.organization_id,up.project_id,p.client_id,p.project_code,p.name,p.status,
         up.site_id,s.name site_name,up.discipline_code,up.module_code
  from public.bf_acl_user_projects up
  join public.bf35_projects p
    on p.id=up.project_id
   and p.organization_id=up.organization_id
  left join public.bf_sites s on s.id=up.site_id and s.organization_id=up.organization_id
  where up.user_id=auth.uid()
    and up.is_active=true
    and (up.valid_from is null or up.valid_from<=current_date)
    and (up.valid_until is null or up.valid_until>=current_date)
),
permissions as (
  select distinct ur.organization_id,rp.permission_key
  from public.bf_acl_user_roles ur
  join public.bf_acl_roles r on r.id=ur.role_id and r.is_active=true
  join public.bf_acl_role_permissions rp on rp.role_id=r.id and rp.is_allowed=true
  join public.bf_acl_permissions pm on pm.permission_key=rp.permission_key and pm.is_active=true
  join public.bf_acl_organization_permissions op
    on op.organization_id=ur.organization_id
   and op.permission_key=rp.permission_key
   and op.is_allowed=true
  where ur.user_id=auth.uid()
    and ur.is_active=true
    and (ur.valid_from is null or ur.valid_from<=current_date)
    and (ur.valid_until is null or ur.valid_until>=current_date)
)
select jsonb_build_object(
 'super_admin',public.bf_is_super_admin(),
 'organizations',coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from orgs x),'[]'::jsonb),
 'roles',coalesce((select jsonb_agg(to_jsonb(x) order by x.organization_id,x.role_name_ar) from roles x),'[]'::jsonb),
 'projects',coalesce((select jsonb_agg(to_jsonb(x) order by x.organization_id,x.name) from projects x),'[]'::jsonb),
 'permissions',coalesce((select jsonb_agg(to_jsonb(x) order by x.organization_id,x.permission_key) from permissions x),'[]'::jsonb)
);
$function$;
notify pgrst,'reload schema';

