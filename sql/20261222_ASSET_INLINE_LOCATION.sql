-- Add-only capability for existing Facilities asset managers within the asset's persisted site.
-- Existing roles, direct location table policies and asset transfer rules are not changed.
create function public.bf_asset_inline_location(p_asset uuid,p_level text default 'check',
 p_parent uuid default null,p_name_ar text default null,p_name_en text default null,p_floor_no integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.bf_assets; actor uuid:=auth.uid(); ar text:=btrim(coalesce(p_name_ar,'')); en text:=btrim(coalesce(p_name_en,''));
 v_table text; v_parent_col text; v_parent_ok boolean; result jsonb;
begin
 if actor is null or not exists(select 1 from public.bf_profiles p where p.id=actor and p.status='active') then
  raise exception 'Authentication required' using errcode='42501'; end if;
 if p_level='check' then select * into a from public.bf_assets where id=p_asset;
 else select * into a from public.bf_assets where id=p_asset for share;end if;
 if a.id is null or not exists(select 1 from public.bf_acl_user_organizations h where h.user_id=actor and h.organization_id=a.organization_id and h.is_active)
  or not coalesce(public.bf_can(a.organization_id,'assets.manage'),false)
  or not coalesce(public.bf_acl_has_permission(a.organization_id,'facilities.assets.manage',actor),false)
 then raise exception 'Asset location creation permission required' using errcode='42501'; end if;
 if a.status='archived' or not exists(select 1 from public.bf_sites s where s.id=a.site_id and s.organization_id=a.organization_id and s.client_id=a.client_id and s.status='active')
 then raise exception 'Asset must belong to an active site'; end if;
 if p_level='check' then return jsonb_build_object('allowed',true); end if;
 if p_level is null or p_level not in ('buildings','floors','zones','rooms') or p_parent is null or (ar='' and en='') or length(ar)>200 or length(en)>200
  or (p_level<>'floors' and p_floor_no is not null) then raise exception 'Invalid internal location details';end if;
 if ar='' then ar:=en;end if;if en='' then en:=ar;end if;
 case p_level
 when 'buildings' then
  v_table:='bf_buildings';v_parent_col:='site_id';v_parent_ok:=p_parent=a.site_id;
 when 'floors' then
  v_table:='bf_floors';v_parent_col:='building_id';
  select exists(select 1 from public.bf_buildings b where b.id=p_parent and b.organization_id=a.organization_id and b.site_id=a.site_id and b.status='active') into v_parent_ok;
 when 'zones' then
  v_table:='bf_zones';v_parent_col:='floor_id';
  select exists(select 1 from public.bf_floors f join public.bf_buildings b on b.id=f.building_id and b.organization_id=f.organization_id and b.site_id=f.site_id
   where f.id=p_parent and f.organization_id=a.organization_id and f.site_id=a.site_id and f.status='active' and b.status='active') into v_parent_ok;
 when 'rooms' then
  v_table:='bf_rooms';v_parent_col:='zone_id';
  select exists(select 1 from public.bf_zones z join public.bf_floors f on f.id=z.floor_id and f.organization_id=z.organization_id and f.site_id=z.site_id
   join public.bf_buildings b on b.id=f.building_id and b.organization_id=f.organization_id and b.site_id=f.site_id
   where z.id=p_parent and z.organization_id=a.organization_id and z.site_id=a.site_id and z.status='active' and f.status='active' and b.status='active') into v_parent_ok;
 end case;
 if not coalesce(v_parent_ok,false) then raise exception 'Internal location parent is outside the asset site or inactive';end if;
 -- Serialize sibling additions, including requests with alternate Arabic/English names.
 perform pg_advisory_xact_lock(hashtextextended(a.site_id::text||':'||p_level||':'||p_parent::text,22));
 execute format('select to_jsonb(t) from public.%I t where organization_id=$1 and site_id=$2 and %I=$3 and (lower(btrim(name_ar)) in (lower($4),lower($5)) or lower(btrim(name_en)) in (lower($4),lower($5)) or lower(btrim(name)) in (lower($4),lower($5))) order by (status=''active'') desc,created_at,id limit 1',v_table,v_parent_col)
 into result using a.organization_id,a.site_id,p_parent,ar,en;
 if result is not null then
  if result->>'status'<>'active' then raise exception 'Matching internal location is inactive; ask the location administrator to restore it';end if;
  return result;
 end if;
 -- Only the child node is created. The asset is linked by the existing asset-save RPC.
 if p_level='buildings' then
  insert into public.bf_buildings(organization_id,site_id,name,name_ar,name_en,status)
  values(a.organization_id,a.site_id,en,ar,en,'active') returning to_jsonb(bf_buildings.*) into result;
 elsif p_level='floors' then
  insert into public.bf_floors(organization_id,site_id,building_id,name,name_ar,name_en,level_no,status)
  values(a.organization_id,a.site_id,p_parent,en,ar,en,p_floor_no,'active') returning to_jsonb(bf_floors.*) into result;
 elsif p_level='zones' then
  insert into public.bf_zones(organization_id,site_id,floor_id,name,name_ar,name_en,status)
  values(a.organization_id,a.site_id,p_parent,en,ar,en,'active') returning to_jsonb(bf_zones.*) into result;
 else
  insert into public.bf_rooms(organization_id,site_id,zone_id,name,name_ar,name_en,status)
  values(a.organization_id,a.site_id,p_parent,en,ar,en,'active') returning to_jsonb(bf_rooms.*) into result;
 end if;
 return result;
end;
$$;
revoke all on function public.bf_asset_inline_location(uuid,text,uuid,text,text,integer) from public,anon;
grant execute on function public.bf_asset_inline_location(uuid,text,uuid,text,text,integer) to authenticated;
notify pgrst,'reload schema';
