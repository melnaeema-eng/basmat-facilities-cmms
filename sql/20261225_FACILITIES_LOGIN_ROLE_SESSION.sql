-- Additive BAFM session role selection. No role assignments, company grants or business records are changed.
-- Other applications / old sessions which have not opted into BAFM selection retain existing ACL behaviour.
begin;
create schema if not exists private;
create table if not exists private.bf_fac_login_roles (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 selection text not null,
 selected_at timestamptz not null default now()
);
alter table private.bf_fac_login_roles enable row level security;
revoke all on private.bf_fac_login_roles from public,anon,authenticated;

create or replace function private.bf_fac_role_options(p_user uuid)
returns table(selection text,organization_id uuid,role_id uuid,role_code text,role_name_ar text,role_name_en text,module_code text)
language sql stable security definer set search_path='' as $$
 select distinct (ur.organization_id::text||':'||r.id::text),ur.organization_id,r.id,r.role_code,r.role_name_ar,r.role_name_en,r.module_code
 from public.bf_acl_user_roles ur
 join public.bf_acl_roles r on r.id=ur.role_id and r.is_active and (r.organization_id is null or r.organization_id=ur.organization_id)
 join public.bf_acl_user_organizations uo on uo.user_id=ur.user_id and uo.organization_id=ur.organization_id and uo.is_active
 join public.bf_profiles p on p.id=ur.user_id and p.status='active'
 where ur.user_id=p_user and ur.is_active and ur.organization_id=public.bf_acl_home_org(p_user)
 and (ur.valid_from is null or ur.valid_from<=current_date)
 and (ur.valid_until is null or ur.valid_until>=current_date)
 and r.module_code in ('all','shared','facilities') and r.role_code<>'super_admin'
 union all
 select 'platform',null::uuid,null::uuid,'super_admin','مدير المنصة','Platform administrator','all'
 where exists(select 1 from public.bf_profiles p where p.id=p_user and p.status='active' and (
 p.is_super_admin or exists(select 1 from public.bf_acl_super_users s where s.user_id=p_user and s.is_active)
 or exists(select 1 from public.bf_acl_user_roles ur join public.bf_acl_roles r on r.id=ur.role_id and r.is_active
 where ur.user_id=p_user and ur.is_active and r.role_code='super_admin' and (r.organization_id is null or r.organization_id=ur.organization_id)
 and (ur.valid_from is null or ur.valid_from<=current_date) and (ur.valid_until is null or ur.valid_until>=current_date))))
$$;
revoke all on function private.bf_fac_role_options(uuid) from public,anon,authenticated;

create or replace function private.bf_fac_role_choice()
returns text language sql stable security definer set search_path='' as $$
 select selection from private.bf_fac_login_roles
 where user_id=auth.uid() and session_id=nullif(auth.jwt()->>'session_id','')::uuid
$$;
revoke all on function private.bf_fac_role_choice() from public,anon,authenticated;

-- Restrict the deployed central ACL to the active role for sessions selected by BAFM.
-- Checks of another staff member's eligibility retain their existing behaviour.
create or replace function public.bf_acl_is_super_user(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select case when p_user=auth.uid() and private.bf_fac_role_choice() is not null then
  private.bf_fac_role_choice()='platform' and exists(select 1 from private.bf_fac_role_options(p_user) where selection='platform')
 else
 exists(select 1 from public.bf_profiles p where p.id=p_user and p.is_super_admin=true and p.status='active')
 or exists(select 1 from public.bf_acl_super_users s where s.user_id=p_user and s.is_active)
 or exists(select 1 from public.bf_acl_user_roles ur join public.bf_acl_roles r on r.id=ur.role_id where ur.user_id=p_user and coalesce(ur.is_active,true) and r.role_code='super_admin')
 end
$$;
create or replace function public.bf_is_super_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select case when private.bf_fac_role_choice() is not null then
 private.bf_fac_role_choice()='platform' and exists(select 1 from private.bf_fac_role_options(auth.uid()) where selection='platform')
 else exists(select 1 from public.bf_profiles p where p.id=auth.uid() and p.is_super_admin=true and p.status='active')
 or exists(select 1 from public.bf_acl_user_roles ur join public.bf_acl_roles r on r.id=ur.role_id where ur.user_id=auth.uid() and coalesce(ur.is_active,true) and r.role_code='super_admin')
 end
$$;
create or replace function public.bf_acl_has_permission(p_org uuid,p_permission text,p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select public.bf_acl_is_super_user(p_user) or (
 public.bf_acl_home_org(p_user)=p_org
 and exists(select 1 from public.bf_acl_organization_permissions op
 join public.bf_acl_permissions p on p.permission_key=op.permission_key
 where op.organization_id=p_org and op.permission_key=p_permission and op.is_allowed and p.is_active
 and public.bf_acl_org_module_enabled(p_org,p.module_code))
 and exists(select 1 from public.bf_acl_user_roles ur
 join public.bf_acl_roles r on r.id=ur.role_id and r.is_active
 join public.bf_acl_role_permissions rp on rp.role_id=r.id
 where ur.user_id=p_user and ur.organization_id=p_org and ur.is_active and rp.permission_key=p_permission and rp.is_allowed
 and (ur.valid_from is null or ur.valid_from<=current_date) and (ur.valid_until is null or ur.valid_until>=current_date)
 and (p_user is distinct from auth.uid() or private.bf_fac_role_choice() is null
 or exists(select 1 from private.bf_fac_role_options(p_user) o where o.selection=private.bf_fac_role_choice() and o.organization_id=ur.organization_id and o.role_id=ur.role_id))
 ))
$$;

-- Returns role choices after authentication. Locks first valid choice for the JWT session.
-- On refresh, revalidate against current assignments (no cached or inherited grants).
create or replace function public.bf_fac_login_role_context(p_selection text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
 choices jsonb; chosen text; selected record; original jsonb; grants jsonb; scoped jsonb; projects jsonb; orgs jsonb;
begin
 if u is null or sid is null or not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=u) then
 raise exception 'BAFM_ROLE_SESSION_REQUIRED' using errcode='42501';
 end if;
 select coalesce(jsonb_agg(to_jsonb(o) order by o.role_name_ar,o.selection),'[]'::jsonb) into choices from private.bf_fac_role_options(u) o;
 if p_selection is not null then
  if not exists(select 1 from private.bf_fac_role_options(u) o where o.selection=p_selection) then
   raise exception 'BAFM_ROLE_NOT_ASSIGNED' using errcode='42501';
  end if;
  insert into private.bf_fac_login_roles(session_id,user_id,selection) values(sid,u,p_selection) on conflict(session_id) do nothing;
 end if;
 select r.selection into chosen from private.bf_fac_login_roles r where r.session_id=sid and r.user_id=u;
 if p_selection is not null and chosen is distinct from p_selection then
  raise exception 'BAFM_ROLE_SESSION_LOCKED' using errcode='42501';
 end if;
 select * into selected from private.bf_fac_role_options(u) where selection=chosen;
 if not found then return jsonb_build_object('options',choices,'selected_role',null,'locked',chosen is not null,'access',null); end if;
 original:=public.bf_acl_my_context();
 if chosen='platform' then
  return jsonb_build_object('options',choices,'selected_role',to_jsonb(selected),'locked',true,'access',
    original||jsonb_build_object('super_admin',true,'home_organization_id',public.bf_acl_home_org(u),'roles',jsonb_build_array(to_jsonb(selected)),'project_permissions','[]'::jsonb));
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('organization_id',selected.organization_id,'permission_key',rp.permission_key)),'[]'::jsonb)
 into grants from public.bf_acl_role_permissions rp
 join public.bf_acl_permissions pm on pm.permission_key=rp.permission_key and pm.is_active
 where rp.role_id=selected.role_id and rp.is_allowed and pm.module_code in ('shared','facilities')
 and public.bf_acl_has_permission(selected.organization_id,rp.permission_key,u);
 select coalesce(jsonb_agg(x),'[]'::jsonb) into orgs from jsonb_array_elements(original->'organizations') x
 where x->>'organization_id'=selected.organization_id::text;
 select coalesce(jsonb_agg(x),'[]'::jsonb) into projects from jsonb_array_elements(original->'projects') x
 where x->>'organization_id'=selected.organization_id::text and x->>'module_code' in ('all','shared','facilities');
 -- Exceptional cycle grants must be present on the selected role AND the approved test grant.
 select coalesce(jsonb_agg(x),'[]'::jsonb) into scoped from jsonb_array_elements(public.bf44_my_project_access()) x
 where x->>'organization_id'=selected.organization_id::text and exists(
 select 1 from private.bf48_test_cycle_access g
 join public.bf_acl_role_permissions rp on rp.role_id=selected.role_id and rp.is_allowed and rp.permission_key=any(g.permission_keys)
 join public.bf_acl_permissions pm on pm.permission_key=rp.permission_key and pm.is_active and pm.module_code in('shared','facilities')
 left join public.bf_acl_organization_permissions op on op.organization_id=g.organization_id and op.permission_key=rp.permission_key
 where g.project_id=(x->>'project_id')::uuid and g.organization_id=selected.organization_id and g.expires_at>now()
 and (op.permission_key is null or op.is_allowed)
 and rp.permission_key=any(case x->>'permission_key'
 when 'costing.manage' then array['finance.manage']
 when 'corrective.view' then array['corrective.view','facilities.work_orders.view']
 when 'corrective.request' then array['corrective.request','facilities.work_orders.manage']
 when 'corrective.manage' then array['corrective.manage','facilities.work_orders.manage']
 when 'corrective.execute' then array['corrective.execute','facilities.work_orders.execute']
 when 'corrective.approve' then array['corrective.approve','facilities.work_orders.review']
 when 'ppm.view' then array['ppm.view','facilities.ppm.view']
 when 'ppm.manage' then array['ppm.manage','facilities.ppm.manage']
 when 'ppm.execute' then array['ppm.execute','facilities.ppm.execute']
 when 'ppm.approve' then array['ppm.approve','facilities.ppm.review']
 when 'contracts.manage' then array['contracts.manage','projects.manage']
 when 'documents.generate' then array['documents.generate','reports.export']
 when 'approvals.request' then array['approvals.request','facilities.work_orders.manage']
 else array[]::text[] end));
 return jsonb_build_object('options',choices,'selected_role',to_jsonb(selected),'locked',true,'access',
 jsonb_build_object('super_admin',false,'home_organization_id',selected.organization_id,'organizations',orgs,'roles',jsonb_build_array(to_jsonb(selected)),'projects',projects,'permissions',grants,'project_permissions',scoped));
end
$$;
revoke all on function public.bf_fac_login_role_context(text) from public,anon;
grant execute on function public.bf_fac_login_role_context(text) to authenticated;
-- Also scope the direct role checks used by maintenance, ownership, stock and company administration.
create or replace function private.bf_fac_role_matches(p_user uuid,p_org uuid,p_role uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_user is distinct from auth.uid() or private.bf_fac_role_choice() is null or exists(
  select 1 from private.bf_fac_role_options(p_user) o where o.selection=private.bf_fac_role_choice() and o.organization_id=p_org and o.role_id=p_role)
$$;
revoke all on function private.bf_fac_role_matches(uuid,uuid,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.bf48_original_user_can(p_user uuid, p_project uuid, p_permission text, p_site uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.bf35_projects pr
 join public.bf_acl_user_organizations uo on uo.organization_id=pr.organization_id and uo.user_id=p_user and uo.is_active
 join public.bf_profiles u on u.id=uo.user_id and u.status='active'
 join public.bf_acl_user_roles ur on ur.user_id=u.id and ur.organization_id=uo.organization_id and ur.is_active
 join public.bf_acl_roles r on r.id=ur.role_id and r.is_active and (r.organization_id is null or r.organization_id=ur.organization_id)
 join public.bf_acl_role_permissions rp on rp.role_id=r.id and rp.is_allowed
 join public.bf_acl_permissions pe on pe.permission_key=rp.permission_key and pe.is_active
 join public.bf_acl_organization_permissions op on op.organization_id=ur.organization_id and op.permission_key=pe.permission_key and op.is_allowed
 where private.bf_fac_role_matches(p_user,ur.organization_id,ur.role_id) and pr.id=p_project and pe.permission_key=any(public.bf44_permission_keys(p_permission))
 and pe.module_code in('shared','facilities')
 and (ur.valid_from is null or ur.valid_from<=current_date) and (ur.valid_until is null or ur.valid_until>=current_date)
 and public.bf44_project_member(p_user,pr.id,p_site,pr.organization_id)
 and exists(select 1 from public.bf_acl_organization_modules om where om.organization_id=pr.organization_id
  and om.module_code in('shared',pe.module_code) and om.is_enabled
  and (om.valid_from is null or om.valid_from<=current_date) and (om.valid_until is null or om.valid_until>=current_date)))
$function$;
CREATE OR REPLACE FUNCTION private.bf48_test_can(p_user uuid, p_project uuid, p_permission text, p_site uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare org uuid; keys text[];
begin
 select organization_id into org from private.bf48_test_cycle_access where project_id=p_project and expires_at>now();
 if org is null or not private.bf48_test_member(p_user,p_project,p_site,org) then return false;end if;
 keys:=case p_permission
 when 'costing.manage' then array['finance.manage']
 when 'corrective.view' then array['corrective.view','facilities.work_orders.view']
 when 'corrective.request' then array['corrective.request','facilities.work_orders.manage']
 when 'corrective.manage' then array['corrective.manage','facilities.work_orders.manage']
 when 'corrective.execute' then array['corrective.execute','facilities.work_orders.execute']
 when 'corrective.approve' then array['corrective.approve','facilities.work_orders.review']
 when 'ppm.view' then array['ppm.view','facilities.ppm.view']
 when 'ppm.manage' then array['ppm.manage','facilities.ppm.manage']
 when 'ppm.execute' then array['ppm.execute','facilities.ppm.execute']
 when 'ppm.approve' then array['ppm.approve','facilities.ppm.review']
 when 'contracts.manage' then array['contracts.manage','projects.manage']
 when 'documents.generate' then array['documents.generate','reports.export']
 when 'approvals.request' then array['approvals.request','facilities.work_orders.manage']
 else array[]::text[] end;
 return exists(select 1 from public.bf_acl_user_roles ur
 join public.bf_acl_roles r on r.id=ur.role_id and r.is_active and (r.organization_id is null or r.organization_id=ur.organization_id)
 join public.bf_acl_role_permissions rp on rp.role_id=r.id and rp.is_allowed
 join public.bf_acl_permissions pe on pe.permission_key=rp.permission_key and pe.is_active and pe.module_code in('shared','facilities')
 join private.bf48_test_cycle_access g on g.project_id=p_project and g.organization_id=ur.organization_id and g.expires_at>now() and pe.permission_key=any(g.permission_keys)
 left join public.bf_acl_organization_permissions op on op.organization_id=ur.organization_id and op.permission_key=pe.permission_key
 where private.bf_fac_role_matches(p_user,ur.organization_id,ur.role_id) and ur.user_id=p_user and ur.organization_id=org and ur.is_active and pe.permission_key=any(keys)
 and (ur.valid_from is null or ur.valid_from<=current_date) and (ur.valid_until is null or ur.valid_until>=current_date)
 and (op.permission_key is null or op.is_allowed));
end $function$;
CREATE OR REPLACE FUNCTION public.bf_acl_can_manage_org(p_org uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select public.bf_is_super_admin()
or exists(
 select 1
 from public.bf_acl_user_roles ur
 join public.bf_acl_roles r on r.id=ur.role_id and r.is_active=true
 join public.bf_acl_role_permissions rp on rp.role_id=r.id and rp.is_allowed=true
 join public.bf_acl_organization_permissions op
   on op.organization_id=ur.organization_id
  and op.permission_key=rp.permission_key
  and op.is_allowed=true
 where private.bf_fac_role_matches(auth.uid(),ur.organization_id,ur.role_id) and ur.user_id=auth.uid()
   and ur.organization_id=p_org
   and ur.is_active=true
   and rp.permission_key in('roles.manage','users.manage','access.manage')
);
$function$;
CREATE OR REPLACE FUNCTION public.bf_acl_user_is_owner(p_user uuid, p_org uuid, p_client uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    public.bf_acl_user_can_client(p_user,p_org,p_client)
    and exists (
      select 1
      from public.bf_acl_user_roles ur
      join public.bf_acl_roles r
        on r.id=ur.role_id
      where private.bf_fac_role_matches(p_user,ur.organization_id,ur.role_id) and ur.user_id=p_user
        and ur.organization_id=p_org
        and ur.is_active=true
        and (ur.valid_from is null or ur.valid_from<=current_date)
        and (ur.valid_until is null or ur.valid_until>=current_date)
        and r.is_active=true
        and r.role_code='owner_rep'
    );
$function$;
CREATE OR REPLACE FUNCTION public.bf_company_is_admin(p_org uuid, p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p_user is not null and exists(select 1 from public.bf_profiles where id=p_user and status='active')
 and exists(select 1 from public.bf_organizations where id=p_org and status='active')
 and exists(select 1 from public.bf_acl_user_organizations where user_id=p_user and organization_id=p_org and is_active)
 and exists(select 1 from public.bf_acl_user_roles ur join public.bf_acl_roles r on r.id=ur.role_id
 where private.bf_fac_role_matches(p_user,ur.organization_id,ur.role_id) and ur.user_id=p_user and ur.organization_id=p_org and ur.is_active and r.is_active and r.role_code='org_admin'
 and (r.organization_id is null or r.organization_id=p_org)
 and (ur.valid_from is null or ur.valid_from<=current_date) and (ur.valid_until is null or ur.valid_until>=current_date))
 and exists(select 1 from public.bf_acl_organization_permissions where organization_id=p_org and permission_key='users.manage' and is_allowed);
$function$;
CREATE OR REPLACE FUNCTION private.bf_spare_supervisor(p_org uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(
    select 1 from public.bf_acl_user_organizations membership
    join public.bf_acl_user_roles assignment on assignment.user_id=membership.user_id
      and assignment.organization_id=membership.organization_id
    join public.bf_acl_roles role on role.id=assignment.role_id
      and (role.organization_id is null or role.organization_id=p_org)
    where private.bf_fac_role_matches(auth.uid(),assignment.organization_id,assignment.role_id) and membership.user_id=auth.uid() and membership.organization_id=p_org and membership.is_active
      and assignment.is_active and role.is_active
      and (assignment.valid_from is null or assignment.valid_from<=current_date)
      and (assignment.valid_until is null or assignment.valid_until>=current_date)
      and role.role_code in ('maintenance_supervisor','maintenance_manager','supervisor')
  );
$function$;
commit;
