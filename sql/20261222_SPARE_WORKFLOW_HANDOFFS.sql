CREATE OR REPLACE FUNCTION public.bf_work_order_spares(p_work_order uuid, p_action text DEFAULT 'read'::text, p_request uuid DEFAULT NULL::uuid, p_part uuid DEFAULT NULL::uuid, p_quantity numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text, p_key uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  w public.bf_work_orders;
  material public.bf8_material_requests;
  prior public.bf8_idempotency;
  project uuid;
  technician boolean;
  supervisor boolean;
  stock_access boolean;
  can_buy boolean;
  active_order boolean;
  pr uuid;
  line uuid;
  shortage jsonb;
  input_record jsonb;
begin
  if actor is null or not exists(select 1 from public.bf_profiles where id=actor and status='active')
  then raise exception 'Authentication required' using errcode='42501'; end if;

  -- Serialize mutations with report preparation and other actions on this order.
  if p_action='read' then
    select * into w from public.bf_work_orders where id=p_work_order;
  else
    select * into w from public.bf_work_orders where id=p_work_order for update;
  end if;
  if w.id is null then raise exception 'Work order access required' using errcode='42501'; end if;
  select f.project_id into project from public.bf44_workflows f where f.work_order_id=w.id;
  technician := public.bf4_assigned(w.id) and public.bf4_staff(w.organization_id,'corrective.execute');
  supervisor := private.bf_spare_can_review(w,project);
  stock_access := technician and (project is null or public.bf44_staff(project,'corrective.execute',w.site_id));
  if not (stock_access or supervisor) then raise exception 'Work order spare parts access required' using errcode='42501'; end if;
  can_buy := supervisor;
  active_order := w.status in ('accepted','in_progress','on_hold')
    and not exists(select 1 from public.bf44_workflows f where f.work_order_id=w.id and f.report_id is not null);

  if p_action='read' then
    return jsonb_build_object(
      'can_request',active_order and stock_access,
      'can_approve',active_order and supervisor,
      'can_purchase',active_order and can_buy,
      'parts',case when active_order and stock_access then coalesce((
        select jsonb_agg(jsonb_build_object('id',p.id,'sku',p.sku,'name_ar',p.name_ar,'name_en',p.name_en,
          'manufacturer',p.manufacturer,'manufacturer_part_number',p.manufacturer_part_number,
          'available',coalesce((
            select sum(st.quantity-st.reserved) from public.bf7_stock_lots st
            join public.bf_inv_warehouses wh on wh.id=st.warehouse_id and wh.status='active'
            where st.organization_id=p.organization_id and st.part_id=p.id and st.owner_client_id is null
              and (st.expires_on is null or st.expires_on>=current_date)
          ),0)) order by p.sku)
        from public.bf_inv_parts p where p.organization_id=w.organization_id and p.status='active'
      ),'[]'::jsonb) else '[]'::jsonb end,
      'requests',coalesce((
        select jsonb_agg(jsonb_build_object(
          'id',r.id,'number',r.number,'status',r.status,'reason',r.reason,'closing_reason',r.closing_reason,
          'own',r.created_by=actor,'lines',coalesce((
            select jsonb_agg(jsonb_build_object('id',l.id,'quantity',l.quantity,'sku',p.sku,
              'name_ar',p.name_ar,'name_en',p.name_en,
              'reserved_qty',l.reserved_qty,'issued_qty',l.issued_qty,'received_qty',l.received_qty,
              'consumed_qty',l.consumed_qty,'returned_received_qty',l.returned_received_qty,
              'returned_unreceived_qty',l.returned_unreceived_qty,
              'available',coalesce((select sum(st.quantity-st.reserved)
                from public.bf7_stock_lots st join public.bf_inv_warehouses wh on wh.id=st.warehouse_id and wh.status='active'
                where st.organization_id=w.organization_id and st.part_id=l.part_id
                  and st.owner_client_id is not distinct from l.owner_client_id
                  and (st.expires_on is null or st.expires_on>=current_date)),0)) order by p.sku)
            from public.bf8_material_lines l join public.bf_inv_parts p on p.id=l.part_id where l.request_id=r.id
          ),'[]'::jsonb),
          'purchase', (select jsonb_build_object('id',q.id,'number',q.number,'status',q.status)
            from public.bf_spare_purchase_links link join public.bf7_requisitions q on q.id=link.requisition_id
            where link.material_request_id=r.id order by q.created_at desc,q.id desc limit 1)
        ) order by r.created_at desc)
        from public.bf8_material_requests r where r.work_order_id=w.id and (supervisor or r.created_by=actor)
      ),'[]'::jsonb)
    );
  end if;

  if not active_order then raise exception 'Active work order required'; end if;
  if p_action='request' then
    if not stock_access then raise exception 'Assigned technician required' using errcode='42501'; end if;
    if p_key is null or length(btrim(coalesce(p_reason,''))) not between 5 and 1000
      or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity')
      or p_quantity<=0 or p_quantity>=1000000000000000 or scale(p_quantity)>3 then raise exception 'Invalid request details'; end if;
    input_record := jsonb_build_object('work_order_id',w.id,'part_id',p_part,'quantity',p_quantity,'reason',btrim(p_reason));
    perform pg_advisory_xact_lock(hashtextextended(p_key::text,0));
    select * into prior from public.bf8_idempotency where key=p_key;
    if found then
      if prior.actor_id<>actor or prior.action<>'work_order_spares' or prior.payload is distinct from input_record
      then raise exception 'Idempotency key conflict' using errcode='42501'; end if;
      return jsonb_build_object('id',prior.request_id);
    end if;
    if not exists(select 1 from public.bf_inv_parts p where p.id=p_part and p.organization_id=w.organization_id and p.status='active')
    then raise exception 'Select an active catalog part'; end if;
    insert into public.bf8_material_requests(organization_id,work_order_id,number,reason,created_by)
    values(w.organization_id,w.id,'AMR-'||to_char(now(),'YYYY')||'-'||lpad(nextval('public.bf8_request_seq')::text,6,'0'),btrim(p_reason),actor)
    returning * into material;
    insert into public.bf8_material_lines(organization_id,request_id,part_id,quantity)
    values(w.organization_id,material.id,p_part,p_quantity) returning id into line;
    insert into public.bf8_material_events(organization_id,request_id,line_id,actor_id,action,quantity,details)
    values(w.organization_id,material.id,line,actor,'submit',p_quantity,input_record);
    insert into public.bf8_idempotency(key,organization_id,actor_id,request_id,action,payload)
    values(p_key,w.organization_id,actor,material.id,'work_order_spares',input_record);
    return jsonb_build_object('id',material.id);
  end if;

  if not supervisor then raise exception 'Maintenance approval permission required' using errcode='42501'; end if;
  -- The order is already locked. Avoid waiting on legacy stock actions locking a request first.
  select * into material from public.bf8_material_requests where id=p_request and work_order_id=w.id for update nowait;
  if material.id is null then raise exception 'Material request not found'; end if;
  if p_action in ('approve','reject') then
    if material.status<>'submitted' or material.created_by=actor
    then raise exception 'Independent maintenance approval required' using errcode='42501'; end if;
    if not exists(select 1 from public.bf8_material_lines where request_id=material.id)
    then raise exception 'Add material lines first'; end if;
    if p_action='reject' and length(btrim(coalesce(p_reason,''))) not between 5 and 1000
    then raise exception 'Rejection reason required'; end if;
    update public.bf8_material_requests set status=case when p_action='approve' then 'approved' else 'rejected' end,
      approved_by=actor,approved_at=now(),closing_reason=case when p_action='reject' then btrim(p_reason) end where id=material.id;
    insert into public.bf8_material_events(organization_id,request_id,actor_id,action,details)
    values(w.organization_id,material.id,actor,p_action,jsonb_build_object('reason',p_reason));
    return jsonb_build_object('id',material.id);
  end if;

  if p_action is distinct from 'purchase' then raise exception 'Invalid action'; end if;
  if not can_buy then raise exception 'Purchase request permission required' using errcode='42501'; end if;
  if material.status<>'approved' then raise exception 'Approved material request required'; end if;
  select q.id into pr from public.bf_spare_purchase_links link
  join public.bf7_requisitions q on q.id=link.requisition_id
  where link.material_request_id=material.id and q.status not in ('rejected','cancelled');
  if pr is not null then return jsonb_build_object('id',pr); end if;

  select jsonb_agg(jsonb_build_object('part_id',s.part_id,'quantity',s.quantity)) into shortage
  from (
    select l.part_id,sum(greatest(0,l.quantity-l.reserved_qty-l.issued_qty-coalesce((
      select sum(st.quantity-st.reserved) from public.bf7_stock_lots st
      where st.organization_id=w.organization_id and st.part_id=l.part_id
        and st.owner_client_id is not distinct from l.owner_client_id
        and exists(select 1 from public.bf_inv_warehouses wh where wh.id=st.warehouse_id and wh.status='active')
        and (st.expires_on is null or st.expires_on>=current_date)
    ),0))) as quantity
    from public.bf8_material_lines l where l.request_id=material.id group by l.part_id
  ) s where s.quantity>0;
  if shortage is null then raise exception 'Requested parts are available in stock'; end if;

  if exists(
    select 1 from jsonb_array_elements(shortage) item
    where not exists(select 1 from public.bf_inv_parts p
      where p.id=(item->>'part_id')::uuid and p.organization_id=w.organization_id and p.status='active')
  ) then raise exception 'Requested parts are no longer active'; end if;
  insert into public.bf7_requisitions(organization_id,number,work_order_id,reason,created_by,status)
  values(w.organization_id,'PR-'||to_char(now(),'YYYY')||'-'||lpad(nextval('public.bf7_pr_seq')::text,6,'0'),
    w.id,material.number||' — '||material.reason,actor,'submitted')
  returning id into pr;
  insert into public.bf7_requisition_lines(requisition_id,part_id,quantity)
  select pr,(item->>'part_id')::uuid,(item->>'quantity')::numeric from jsonb_array_elements(shortage) item;
  insert into public.bf7_events(organization_id,entity,entity_id,actor_id,action,details)
  values(w.organization_id,'requisition',pr,actor,'submit',jsonb_build_object('material_request_id',material.id));
  insert into public.bf_spare_purchase_links values(material.id,pr);
  insert into public.bf8_material_events(organization_id,request_id,actor_id,action,details)
  values(w.organization_id,material.id,actor,'purchase',jsonb_build_object('requisition_id',pr));
  return jsonb_build_object('id',pr);
exception when lock_not_available then raise exception 'Material request is busy; retry shortly' using errcode='55P03';
end;
$function$
;

CREATE OR REPLACE FUNCTION private.bf12_next_action_items()
 RETURNS TABLE(notification_key text, organization_id uuid, client_id uuid, kind text, severity text, title text, body text, occurred_at timestamp with time zone, action_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select * from private.bf12_next_action_before_spare_parts()
  union all
  select 'spare-review:'||r.id,w.organization_id,w.client_id,'spare_review','high',
    w.work_order_number||' — '||r.number,'',r.created_at,'/corrective/work_order/'||w.id
  from public.bf8_material_requests r
  join public.bf_work_orders w on w.id=r.work_order_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='submitted' and r.created_by<>auth.uid()
    and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and exists(select 1 from public.bf8_material_lines l where l.request_id=r.id)
    and private.bf_spare_can_review(w,f.project_id)
  union all
  select 'spare-purchase:'||q.id,q.organization_id,w.client_id,'spare_purchase','high',
    q.number||' — '||w.work_order_number,'',q.created_at,'/procurement/requisition/'||q.id
  from public.bf_spare_purchase_links link
  join public.bf7_requisitions q on q.id=link.requisition_id
  join public.bf_work_orders w on w.id=q.work_order_id
  where q.status='submitted' and q.created_by<>auth.uid()
    and public.bf7_can(q.organization_id,'procurement.view')
    and (public.bf7_can(q.organization_id,'procurement.manage') or public.bf7_can(q.organization_id,'procurement.approve'))
  union all
  select 'missing-spare-review:'||r.id,w.organization_id,w.client_id,'spare_review','high',
    w.work_order_number||' — '||r.item_name||' × '||r.quantity::text,'',r.created_at,'/corrective/work_order/'||w.id
  from private.bf_missing_spare_requests r
  join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='submitted' and r.requested_by<>auth.uid()
    and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and private.bf_spare_can_review(w,f.project_id)
  union all
  select 'missing-spare-waiting:'||r.id,w.organization_id,w.client_id,'workflow_action','high',
    w.work_order_number||' — '||r.item_name||' × '||r.quantity::text,
    jsonb_build_object('action_ar','طلب قطعة غيار ينتظر مراجعة مشرف مستقل','action_en','Spare part request awaiting independent supervisor review')::text,
    r.created_at,'/corrective/work_order/'||w.id
  from private.bf_missing_spare_requests r
  join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='submitted' and r.requested_by=auth.uid()
    and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and public.bf4_assigned(w.id) and public.bf4_staff(w.organization_id,'corrective.execute')
    and (f.project_id is null or public.bf44_staff(f.project_id,'corrective.execute',w.site_id))
  union all
  select 'spare-waiting-review:'||r.id,w.organization_id,w.client_id,'workflow_action','high',
    w.work_order_number||' — '||r.number,
    jsonb_build_object('action_ar','طلب المواد ينتظر اعتماد مشرف مستقل','action_en','Material request awaiting independent supervisor approval')::text,
    r.created_at,'/corrective/work_order/'||w.id
  from public.bf8_material_requests r join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='submitted' and r.created_by=auth.uid() and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and public.bf4_assigned(w.id) and public.bf4_staff(w.organization_id,'corrective.execute')
    and (f.project_id is null or public.bf44_staff(f.project_id,'corrective.execute',w.site_id))
  union all
  select 'spare-shortage:'||r.id,w.organization_id,w.client_id,'workflow_action','high',
    w.work_order_number||' — '||r.number,
    jsonb_build_object('action_ar','عجز في قطع الغيار — أرسل الكمية الناقصة للمشتريات','action_en','Spare parts shortage — send the missing quantity to Procurement')::text,
    coalesce(r.approved_at,r.created_at),'/corrective/work_order/'||w.id
  from public.bf8_material_requests r join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='approved' and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and private.bf_spare_can_review(w,f.project_id)
    and not exists(select 1 from public.bf_spare_purchase_links lk join public.bf7_requisitions rq on rq.id=lk.requisition_id where lk.material_request_id=r.id and rq.status not in ('rejected','cancelled'))
    and exists(select 1 from public.bf8_material_lines l where l.request_id=r.id and l.quantity-l.reserved_qty-l.issued_qty>coalesce((
       select sum(st.quantity-st.reserved) from public.bf7_stock_lots st
       join public.bf_inv_warehouses wh on wh.id=st.warehouse_id and wh.status='active'
       where st.organization_id=w.organization_id and st.part_id=l.part_id and st.owner_client_id is not distinct from l.owner_client_id
        and (st.expires_on is null or st.expires_on>=current_date)),0))
  union all
  select 'spare-stock-ready:'||r.id,w.organization_id,w.client_id,'workflow_action','high',
    w.work_order_number||' — '||r.number,
    jsonb_build_object('action_ar','المواد المعتمدة متاحة للصرف للفني','action_en','Approved materials are available to issue to the technician')::text,
    coalesce(r.approved_at,r.created_at),'/corrective/work_order/'||w.id
  from public.bf8_material_requests r join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='approved' and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and private.bf_wo_stock_manager(w,f.project_id)
    and exists(select 1 from public.bf8_material_lines l where l.request_id=r.id and (l.reserved_qty>0 or (
      l.quantity>l.issued_qty+l.reserved_qty and exists(select 1 from public.bf7_stock_lots st
       join public.bf_inv_warehouses wh on wh.id=st.warehouse_id and wh.status='active'
       where st.organization_id=w.organization_id and st.part_id=l.part_id and st.owner_client_id is not distinct from l.owner_client_id
        and st.quantity>st.reserved and (st.expires_on is null or st.expires_on>=current_date)))))
  union all
  select 'spare-custody:'||a.id||':'||case when a.issued_qty>a.received_qty+a.returned_unreceived_qty then 'receive' else 'consume' end,
    w.organization_id,w.client_id,'workflow_action','high',w.work_order_number||' — '||r.number,
    case when a.issued_qty>a.received_qty+a.returned_unreceived_qty then jsonb_build_object('action_ar','أكد استلام قطع الغيار المصروفة','action_en','Confirm receipt of issued spare parts')::text
      else jsonb_build_object('action_ar','سجل استخدام القطعة أو نسق إرجاعها للمستودع','action_en','Record part usage or coordinate return to the warehouse')::text end,
    coalesce((select max(e.created_at) from public.bf8_material_events e where e.allocation_id=a.id),r.created_at),'/corrective/work_order/'||w.id
  from public.bf8_allocations a join public.bf8_material_lines l on l.id=a.line_id
  join public.bf8_material_requests r on r.id=l.request_id join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  where r.status='approved' and private.bf_wo_stock_custody(w.id,a.id)
    and (a.issued_qty>a.received_qty+a.returned_unreceived_qty or a.received_qty>a.consumed_qty+a.returned_received_qty)
  union all
  select 'spare-close:'||r.id,w.organization_id,w.client_id,'workflow_action','high',w.work_order_number||' — '||r.number,
    jsonb_build_object('action_ar','تمت تسوية المواد — أغلق طلب المواد لاستكمال الصيانة','action_en','Materials reconciled — close the materials request to resume maintenance')::text,
    coalesce((select max(e.created_at) from public.bf8_material_events e where e.request_id=r.id),r.created_at),'/corrective/work_order/'||w.id
  from public.bf8_material_requests r join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
  left join public.bf44_workflows f on f.work_order_id=w.id
  where r.status='approved' and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
    and private.bf_wo_stock_manager(w,f.project_id)
    and exists(select 1 from public.bf8_material_lines l where l.request_id=r.id)
    and not exists(select 1 from public.bf8_material_lines l where l.request_id=r.id and (l.reserved_qty>0 or l.issued_qty<l.quantity or l.issued_qty<>l.consumed_qty+l.returned_received_qty+l.returned_unreceived_qty))
    and not exists(select 1 from public.bf_spare_purchase_links lk join public.bf7_requisitions rq on rq.id=lk.requisition_id where lk.material_request_id=r.id and (rq.status not in ('rejected','cancelled','ordered') or rq.status='ordered' and not exists(select 1 from public.bf7_purchase_orders p where p.requisition_id=rq.id and p.status='received')))
  union all
  select * from private.bf12_ppm_setup_items();
$function$
;
