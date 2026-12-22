-- Respect existing Facilities execution ACL keys in the legacy assignment check.
-- All old grants/checks remain in place; no membership, role or business data is changed.
CREATE OR REPLACE FUNCTION public.bf4_user_can(p_user uuid, p_org uuid, p_permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.bf_profiles p
    WHERE p.id=p_user AND p.status='active'
      AND (
        EXISTS (
          SELECT 1 FROM public.bf_user_roles ur
          JOIN public.bf_roles r ON r.id=ur.role_id
          JOIN public.bf_role_permissions rp ON rp.role_id=r.id
          JOIN public.bf_permissions pm ON pm.id=rp.permission_id
          WHERE ur.user_id=p.id AND ur.organization_id=p_org
            AND (r.organization_id IS NULL OR r.organization_id=p_org)
            AND r.code NOT IN ('client_admin','client_user')
            AND (
 pm.code=p_permission
 OR (
 -- medical execution compatibility 20261109
 r.is_active IS TRUE
 AND ((p_permission='corrective.execute' AND pm.code='medical.work_orders.execute')
 OR (p_permission='ppm.execute' AND pm.code='medical.ppm.execute'))
 AND public.bf_acl_has_permission(p_org,pm.code,p_user)
 )
 )
        )
        -- Existing explicit Facilities execution grant, not a management or super-admin shortcut.
        OR (
          p_permission IN ('corrective.execute','ppm.execute')
          AND NOT public.bf_acl_is_super_user(p_user)
          AND EXISTS (
            SELECT 1 FROM public.bf_acl_user_organizations h
            WHERE h.user_id=p_user AND h.organization_id=p_org AND h.is_active
          )
          AND public.bf_acl_has_permission(p_org,
            CASE p_permission WHEN 'ppm.execute' THEN 'facilities.ppm.execute'
              ELSE 'facilities.work_orders.execute' END,p_user)
        )
        OR (
          p_permission IN ('corrective.execute','ppm.execute')
          AND EXISTS (
            SELECT 1 FROM public.bf62_project_assignments pa
            JOIN public.bf_roles pr ON pr.id=pa.role_id
            JOIN public.bf35_projects pj ON pj.id=pa.project_id
            WHERE pa.user_id=p.id
              AND pa.organization_id=p_org
              AND pj.organization_id=p_org
              AND pj.status <> 'closed'
              AND pa.is_active IS TRUE
              AND (pa.valid_from IS NULL OR pa.valid_from<=CURRENT_DATE)
              AND (pa.valid_until IS NULL OR pa.valid_until>=CURRENT_DATE)
              AND pr.code='technician'
              AND (pr.organization_id IS NULL OR pr.organization_id=p_org)
          )
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.bf5_staff_directory()
 RETURNS TABLE(id uuid, full_name text, email text, organization_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct
    p.id,
    p.full_name::text,
    p.email::text,
    h.organization_id
  from public.bf_acl_user_organizations h
  join public.bf_profiles p on p.id=h.user_id
  where h.is_active
    and p.status='active'
    and (
      public.bf_acl_is_super_user()
      or h.organization_id=public.bf_acl_home_org()
    )
    and (
      public.bf_acl_legacy_can(h.organization_id,'ppm.execute',p.id)
      or public.bf_acl_legacy_can(h.organization_id,'ppm.manage',p.id)
    )
    and public.bf4_user_can(p.id,h.organization_id,'ppm.execute')
  order by p.full_name,p.email;
$function$;

CREATE OR REPLACE FUNCTION public.bf4_staff_directory()
 RETURNS TABLE(id uuid, full_name text, email text, status text, organization_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct
    p.id,
    p.full_name::text,
    p.email::text,
    p.status::text,
    h.organization_id
  from public.bf_acl_user_organizations h
  join public.bf_profiles p on p.id=h.user_id
  where h.is_active
    and p.status='active'
    and (
      public.bf_acl_is_super_user()
      or h.organization_id=public.bf_acl_home_org()
    )
    and (
      public.bf_acl_legacy_can(h.organization_id,'corrective.execute',p.id)
      or public.bf_acl_legacy_can(h.organization_id,'corrective.manage',p.id)
    )
    and public.bf4_user_can(p.id,h.organization_id,'corrective.execute')
  order by p.full_name,p.email;
$function$;

-- Read-only diagnostic. The assignment RPC and all project/site guards remain authoritative.
create or replace function public.bf_maintenance_assignment_status(
 p_kind text, p_record uuid, p_user uuid, p_project uuid default null
) returns jsonb language plpgsql stable security definer set search_path='' as $check$
declare
 j public.bf_ppm_jobs; pl public.bf_ppm_plans; w public.bf_work_orders;
 v_org uuid; v_owner_id uuid; v_site uuid; v_asset_id uuid; v_contract_id uuid;
 v_project_id uuid; v_linked_project uuid; v_matches uuid[]; v_permission_key text;
begin
 if auth.uid() is null or not exists(select 1 from public.bf_profiles where id=auth.uid() and status='active') then
  return jsonb_build_object('status','assignment_access');
 end if;
 if p_kind='ppm' then
  select * into j from public.bf_ppm_jobs where id=p_record;
  if j.id is null or not coalesce(public.bf5_can(j.organization_id,'ppm.manage'),false) then
   return jsonb_build_object('status','assignment_access');
  end if;
  if j.status not in('scheduled','assigned') then return jsonb_build_object('status','invalid_stage'); end if;
  select * into pl from public.bf_ppm_plans where id=j.plan_id;
  if pl.id is null then return jsonb_build_object('status','plan_missing'); end if;
  v_org:=j.organization_id; v_owner_id:=j.client_id; v_site:=j.site_id; v_asset_id:=j.asset_id; v_contract_id:=pl.contract_id;
  v_permission_key:='ppm.execute';
  select wo.project_id into v_linked_project from public.bf_work_orders wo where wo.id=j.work_order_id;
  v_project_id:=coalesce(v_linked_project,pl.project_id,p_project);
  if p_project is not null and v_project_id is distinct from p_project then
   return jsonb_build_object('status','project_mismatch');
  end if;
 elsif p_kind='corrective' then
  select * into w from public.bf_work_orders where id=p_record;
  if w.id is null or not coalesce(public.bf4_staff(w.organization_id,'corrective.manage'),false) then
   return jsonb_build_object('status','assignment_access');
  end if;
  if w.status not in('draft','assigned') then return jsonb_build_object('status','invalid_stage'); end if;
  v_org:=w.organization_id; v_owner_id:=w.client_id; v_site:=w.site_id; v_asset_id:=w.asset_id; v_contract_id:=w.contract_id;
  v_permission_key:='corrective.execute';
  select f.project_id into v_linked_project from public.bf44_workflows f where f.work_order_id=w.id;
  v_project_id:=coalesce(v_linked_project,w.project_id);
 else
  return jsonb_build_object('status','assignment_access');
 end if;
 if not exists(select 1 from public.bf_sites s where s.id=v_site and s.organization_id=v_org and s.client_id=v_owner_id and s.status='active') then
  return jsonb_build_object('status','site_unavailable');
 end if;
 if (p_kind='ppm' or v_asset_id is not null) and not exists(
  select 1 from public.bf_assets a where a.id=v_asset_id and a.organization_id=v_org and a.client_id=v_owner_id and a.site_id=v_site and a.status='active'
 ) then return jsonb_build_object('status','asset_unavailable'); end if;
 if v_contract_id is not null and not exists(select 1 from public.bf_contracts c where c.id=v_contract_id and c.organization_id=v_org and c.client_id=v_owner_id) then
  return jsonb_build_object('status','contract_mismatch');
 end if;
 select array_agg(distinct pr.id) into v_matches
 from public.bf35_projects pr
 join public.bf44_policies po on po.project_id=pr.id and po.status='active' and po.contract_id=v_contract_id
 join public.bf35_project_sites ps on ps.project_id=pr.id and ps.site_id=v_site and ps.organization_id=v_org and ps.client_id=v_owner_id
 where pr.organization_id=v_org and pr.client_id=v_owner_id and pr.contract_id=v_contract_id;
 if p_kind='ppm' then
  if v_project_id is null and coalesce(cardinality(v_matches),0)>1 then return jsonb_build_object('status','project_required'); end if;
  if v_project_id is null and cardinality(v_matches)=1 then v_project_id:=v_matches[1]; end if;
  if v_project_id is not null and not coalesce(v_project_id=any(v_matches),false) then
   return jsonb_build_object('status','project_mismatch');
  end if;
 elsif v_linked_project is null and (v_project_id is not null or coalesce(cardinality(v_matches),0)>0) then
  return jsonb_build_object('status','project_enrollment_required');
 end if;
 if v_project_id is not null and not coalesce(public.bf44_staff(v_project_id,
  case p_kind when 'ppm' then 'ppm.manage' else 'corrective.manage' end,v_site),false) then
  return jsonb_build_object('status','project_manager_access');
 end if;
 -- Never disclose candidate data to a caller outside the authorized company/job.
 if p_user is null then return jsonb_build_object('status','select_technician','project_id',v_project_id); end if;
 if not exists(select 1 from public.bf_acl_user_organizations h join public.bf_profiles p on p.id=h.user_id
   where h.user_id=p_user and h.organization_id=v_org and h.is_active and p.status='active') then
  return jsonb_build_object('status','technician_membership');
 end if;
 if not coalesce(public.bf4_user_can(p_user,v_org,v_permission_key),false) then
  return jsonb_build_object('status','technician_execution');
 end if;
 if v_project_id is not null and not coalesce(public.bf44_user_can(p_user,v_project_id,v_permission_key,v_site),false) then
  return jsonb_build_object('status','technician_project_access');
 end if;
 return jsonb_build_object('status','ready','project_id',v_project_id);
end;
$check$;
revoke all on function public.bf_maintenance_assignment_status(text,uuid,uuid,uuid) from public,anon;
grant execute on function public.bf_maintenance_assignment_status(text,uuid,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
