-- A missing item is a proposal, never stock, until existing catalog and approval rules are satisfied.
create table private.bf_missing_spare_requests (
 id uuid primary key,
 organization_id uuid not null references public.bf_organizations(id),
 work_order_id uuid not null references public.bf_work_orders(id),
 requested_by uuid not null,
 item_name text not null,
 manufacturer text,
 part_number text,
 quantity numeric not null check(quantity>0 and quantity<1000000000000000 and scale(quantity)<=3),
 reason text not null,
 status text not null default 'submitted' check(status in ('submitted','approved','rejected','resolved','converted')),
 reviewed_by uuid, reviewed_at timestamptz, resolution_note text,
 resolved_by uuid, resolved_at timestamptz,
 part_id uuid references public.bf_inv_parts(id),
 material_request_id uuid references public.bf8_material_requests(id),
 created_at timestamptz not null default now()
);
create index bf_missing_spare_work_order on private.bf_missing_spare_requests(work_order_id,created_at desc);
create index bf_missing_spare_queue on private.bf_missing_spare_requests(organization_id,status,created_at desc);
alter table private.bf_missing_spare_requests enable row level security;
revoke all on private.bf_missing_spare_requests from public,anon,authenticated;

-- Existing order authorization, supervisor independence and catalog permissions are reused.
create function public.bf_missing_spares(p_action text default 'read',p_work_order uuid default null,
 p_id uuid default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); w public.bf_work_orders; r private.bf_missing_spare_requests;
 access jsonb; part uuid; material uuid; v_name text; v_maker text; v_number text; v_reason text; v_qty numeric;
begin
 if actor is null or not exists(select 1 from public.bf_profiles where id=actor and status='active')
 then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or pg_column_size(p_data)>8192 then raise exception 'Invalid request details'; end if;
 if p_action='queue' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',r0.id,'organization_id',r0.organization_id,
   'work_order_id',r0.work_order_id,'work_order_number',w0.work_order_number,'item_name',r0.item_name,
   'manufacturer',r0.manufacturer,'part_number',r0.part_number,'quantity',r0.quantity,'reason',r0.reason,
   'status',r0.status,'created_at',r0.created_at) order by r0.created_at)
   from private.bf_missing_spare_requests r0 join public.bf_work_orders w0 on w0.id=r0.work_order_id
   where r0.status='approved' and w0.status in ('accepted','in_progress','on_hold')
    and not exists(select 1 from public.bf44_workflows f where f.work_order_id=w0.id and f.report_id is not null)
    and public.bf7_can(r0.organization_id,'procurement.manage')), '[]'::jsonb);
 end if;

 if p_action in ('resolve','return') then
  select * into r from private.bf_missing_spare_requests where id=p_id;
  if r.id is null or not coalesce(public.bf7_can(r.organization_id,'procurement.manage'),false) then raise exception 'Procurement permission required' using errcode='42501'; end if;
  select * into w from public.bf_work_orders where id=r.work_order_id for update;
  select * into r from private.bf_missing_spare_requests where id=p_id for update;
  if r.status in ('resolved','converted') and p_action='resolve' then return jsonb_build_object('id',r.id,'part_id',r.part_id); end if;
  if r.status<>'approved' or w.status not in ('accepted','in_progress','on_hold') or exists(select 1 from public.bf44_workflows f where f.work_order_id=w.id and f.report_id is not null)
  then raise exception 'Active approved missing part request required'; end if;
  if p_action='return' then
   v_reason:=btrim(coalesce(p_data->>'reason',''));
   if length(v_reason) not between 5 and 1000 then raise exception 'Rejection reason required'; end if;
   update private.bf_missing_spare_requests set status='rejected',resolution_note=v_reason,resolved_by=actor,resolved_at=now() where id=r.id;
   return jsonb_build_object('id',r.id);
  end if;
  if nullif(p_data->>'part_id','') is not null then part:=(p_data->>'part_id')::uuid;
  else part:=public.bf_procurement_catalog_part(r.organization_id,p_data->'catalog'); end if;
  if not exists(select 1 from public.bf_inv_parts p where p.id=part and p.organization_id=r.organization_id and p.status='active')
  then raise exception 'Select an active catalog part'; end if;
  update private.bf_missing_spare_requests set status='resolved',part_id=part,resolved_by=actor,resolved_at=now() where id=r.id;
  return jsonb_build_object('id',r.id,'part_id',part);
 end if;

 -- Serialize mutation against the same work order as the existing spare-parts RPC.
 if p_action='read' then select * into w from public.bf_work_orders where id=p_work_order;
 else select * into w from public.bf_work_orders where id=p_work_order for update; end if;
 if w.id is null then raise exception 'Work order access required' using errcode='42501'; end if;
 access:=public.bf_work_order_spares(w.id);
 if p_action='read' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',r0.id,'item_name',r0.item_name,'manufacturer',r0.manufacturer,
   'part_number',r0.part_number,'quantity',r0.quantity,'reason',r0.reason,'status',r0.status,'own',r0.requested_by=actor,
   'part_id',r0.part_id,'catalog_label',concat_ws(' · ',p.sku,p.name_ar,p.name_en),
   'resolution_note',r0.resolution_note,'material_request_id',r0.material_request_id) order by r0.created_at desc)
   from private.bf_missing_spare_requests r0 left join public.bf_inv_parts p on p.id=r0.part_id
   where r0.work_order_id=w.id and (r0.requested_by=actor or coalesce((access->>'can_approve')::boolean,false))), '[]'::jsonb);
 end if;
 if p_action='submit' then
  if not coalesce((access->>'can_request')::boolean,false) then raise exception 'Assigned technician required' using errcode='42501'; end if;
  v_name:=btrim(coalesce(p_data->>'item_name',''));v_maker:=btrim(coalesce(p_data->>'manufacturer',''));
  v_number:=btrim(coalesce(p_data->>'part_number',''));v_reason:=btrim(coalesce(p_data->>'reason',''));
  v_qty:=(p_data->>'quantity')::numeric;
  if p_id is null or length(v_name) not between 1 and 200 or length(v_maker)>150 or length(v_number)>150 or length(v_reason) not between 5 and 1000
    or v_qty is null or v_qty::text in ('NaN','Infinity','-Infinity') or v_qty<=0 or v_qty>=1000000000000000 or scale(v_qty)>3 then raise exception 'Invalid request details'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,18));
  select * into r from private.bf_missing_spare_requests where id=p_id;
  if found then
   if r.work_order_id<>w.id or r.requested_by<>actor or r.item_name<>v_name or coalesce(r.manufacturer,'')<>v_maker or coalesce(r.part_number,'')<>v_number or r.quantity<>v_qty or r.reason<>v_reason
   then raise exception 'Idempotency key conflict' using errcode='42501'; end if;
   return jsonb_build_object('id',r.id);
  end if;
  insert into private.bf_missing_spare_requests(id,organization_id,work_order_id,requested_by,item_name,manufacturer,part_number,quantity,reason)
  values(p_id,w.organization_id,w.id,actor,v_name,nullif(v_maker,''),nullif(v_number,''),v_qty,v_reason);
  return jsonb_build_object('id',p_id);
 end if;
 select * into r from private.bf_missing_spare_requests where id=p_id and work_order_id=w.id for update;
 if r.id is null then raise exception 'Work order access required' using errcode='42501'; end if;
 if p_action in ('approve','reject') then
  if not coalesce((access->>'can_approve')::boolean,false) or r.requested_by=actor
   then raise exception 'Independent maintenance approval required' using errcode='42501'; end if;
  if r.status<>'submitted' then raise exception 'Invalid request details'; end if;
  v_reason:=btrim(coalesce(p_data->>'reason',''));
  if p_action='reject' and length(v_reason) not between 5 and 1000 then raise exception 'Rejection reason required'; end if;
  update private.bf_missing_spare_requests set status=case when p_action='approve' then 'approved' else 'rejected' end,
   reviewed_by=actor,reviewed_at=now(),resolution_note=nullif(v_reason,'') where id=r.id;
  return jsonb_build_object('id',r.id);
 end if;
 if p_action='convert' then
  if r.requested_by<>actor or not coalesce((access->>'can_request')::boolean,false)
   then raise exception 'Assigned technician required' using errcode='42501'; end if;
  if r.status='converted' then return jsonb_build_object('id',r.material_request_id); end if;
  if r.status<>'resolved' or r.part_id is null then raise exception 'Invalid request details'; end if;
  -- The original technician submits the resolved item using the existing independent approval,
  -- stock reservation and purchase-shortage workflow. The proposal id is the idempotency key.
  material:=(public.bf_work_order_spares(w.id,'request',null,r.part_id,r.quantity,r.reason,r.id)->>'id')::uuid;
  update private.bf_missing_spare_requests set status='converted',material_request_id=material where id=r.id;
  return jsonb_build_object('id',material);
 end if;
 raise exception 'Invalid action';
end;
$$;
revoke all on function public.bf_missing_spares(text,uuid,uuid,jsonb) from public,anon;
grant execute on function public.bf_missing_spares(text,uuid,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
