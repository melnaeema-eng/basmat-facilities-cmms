-- Current authorized action inbox: repeat unresolved notifications 24h after acknowledgement.
-- No operational records, permissions, read history or notification keys are changed.
create or replace function private.bf12_maintenance_procurement_actions()
returns table(notification_key text, organization_id uuid, client_id uuid, kind text, severity text, title text, body text, occurred_at timestamptz, action_url text)
language sql stable security definer set search_path='' as $$
 select 'missing-spare-catalog:'||r.id,w.organization_id,w.client_id,'workflow_action','high',
 w.work_order_number||' — '||r.item_name,
 jsonb_build_object('action_ar','المشتريات: طابق القطعة الناقصة أو أضفها إلى الأصناف','action_en','Procurement: match or add the missing catalog part')::text,
 coalesce(r.reviewed_at,r.created_at),'/procurement'
 from private.bf_missing_spare_requests r
 join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
 left join public.bf44_workflows f on f.work_order_id=w.id
 where r.status='approved' and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
 and public.bf7_can(r.organization_id,'procurement.manage') and public.bf7_can(r.organization_id,'procurement.view')
 union all
 select 'missing-spare-convert:'||r.id,w.organization_id,w.client_id,'workflow_action','high',
 w.work_order_number||' — '||r.item_name,
 jsonb_build_object('action_ar','الفني: تم تعريف القطعة؛ حوّلها إلى طلب مواد','action_en','Technician: catalog part ready; convert it to a materials request')::text,
 coalesce(r.resolved_at,r.created_at),'/corrective/work_order/'||w.id
 from private.bf_missing_spare_requests r
 join public.bf_work_orders w on w.id=r.work_order_id and w.organization_id=r.organization_id
 left join public.bf44_workflows f on f.work_order_id=w.id
 where r.status='resolved' and r.requested_by=auth.uid() and w.status in ('accepted','in_progress','on_hold') and f.report_id is null
 and public.bf4_assigned(w.id) and public.bf4_staff(w.organization_id,'corrective.execute')
 and (f.project_id is null or public.bf44_staff(f.project_id,'corrective.execute',w.site_id))
 union all
 select 'spare-create-po:'||q.id,q.organization_id,w.client_id,'workflow_action','high',
 q.number||' — '||w.work_order_number,
 jsonb_build_object('action_ar','المشتريات: أنشئ أمر شراء للطلب المعتمد','action_en','Procurement: create a purchase order for the approved requisition')::text,
 coalesce(q.approved_at,q.created_at),'/procurement/requisition/'||q.id
 from public.bf7_requisitions q join public.bf_work_orders w on w.id=q.work_order_id and w.organization_id=q.organization_id
 where q.status='approved' and w.status not in ('closed','cancelled')
 and public.bf7_can(q.organization_id,'procurement.view') and public.bf7_can(q.organization_id,'procurement.manage')
 and exists(select 1 from public.bf_spare_purchase_links l join public.bf8_material_requests r on r.id=l.material_request_id
 where l.requisition_id=q.id and r.work_order_id=w.id and r.organization_id=q.organization_id and r.status='approved')
 union all
 select 'spare-po-'||case when po.status='draft' then 'approve:' else 'receive:' end||po.id,
 po.organization_id,w.client_id,'workflow_action','high',po.number||' — '||w.work_order_number,
 case when po.status='draft' then jsonb_build_object('action_ar','المعتمد المستقل: راجع واعتمد أمر الشراء','action_en','Independent approver: review and approve the purchase order')
 else jsonb_build_object('action_ar','المشتريات والمخزون: سجّل استلام الكمية المتبقية','action_en','Procurement and inventory: record receipt of the remaining quantity') end::text,
 coalesce(po.approved_at,po.created_at),'/procurement/purchase_order/'||po.id
 from public.bf7_purchase_orders po join public.bf7_requisitions q on q.id=po.requisition_id and q.organization_id=po.organization_id
 join public.bf_work_orders w on w.id=q.work_order_id and w.organization_id=q.organization_id
 where w.status not in ('closed','cancelled') and public.bf7_can(po.organization_id,'procurement.view')
 and exists(select 1 from public.bf_spare_purchase_links l join public.bf8_material_requests r on r.id=l.material_request_id
 where l.requisition_id=q.id and r.work_order_id=w.id and r.organization_id=q.organization_id and r.status='approved')
 and ((po.status='draft' and po.created_by<>auth.uid() and public.bf7_can(po.organization_id,'procurement.approve'))
 or (po.status in ('approved','part_received') and public.bf7_can(po.organization_id,'procurement.manage')
 and public.bf4_staff(po.organization_id,'inventory.manage')
 and exists(select 1 from public.bf7_po_lines pl where pl.po_id=po.id and pl.quantity>pl.received_qty)));
$$;
revoke all on function private.bf12_maintenance_procurement_actions() from public,anon,authenticated;

-- Preserve the installed inbox, including historical deliveries and any existing ACL filters.
do $patch$
declare f text:=pg_get_functiondef('public.bf12_feed(boolean,integer,integer)'::regprocedure);
 old_mark text:=$old$ marked as (
  select d.*,(rr.notification_key is not null and (d.kind not in('approval_pending','approval_rejected','approval_decided') or rr.read_at>=d.occurred_at)) is_read,rr.read_at
  from dedup d$old$;
 new_mark text:=$new$ classified as (
  select d.*,(d.notification_key like 'next:%' or d.notification_key like 'spare-%'
   or d.notification_key like 'missing-spare-%' or d.notification_key like 'ppm-setup:%'
   or d.kind in ('approval_pending','sla_breached','work_order_on_hold','work_order_due','ppm_due','ppm_overdue')) pending_action
  from dedup d
 ),
 marked as (
  select d.*,
   (rr.notification_key is not null
    and (not d.pending_action or (rr.read_at>=d.occurred_at and rr.read_at>now()-interval '24 hours'))
    and (d.kind not in('approval_pending','approval_rejected','approval_decided') or rr.read_at>=d.occurred_at)) is_read,
   rr.read_at,
   case when d.pending_action then d.occurred_at end pending_since,
   case when d.pending_action and rr.read_at>=d.occurred_at then rr.read_at+interval '24 hours' end next_reminder_at,
   coalesce(d.pending_action and rr.read_at>=d.occurred_at and rr.read_at<=now()-interval '24 hours',false) is_reminder,
   case when d.kind='approval_pending' then (select a.reviewer_type from public.bf11_approvals a where 'approval:'||a.id::text=d.notification_key)
        when d.kind='statement_review' then split_part(d.notification_key,':',4) else null end pending_role
  from classified d$new$;
begin
 if strpos(f,'next_reminder_at')>0 then return; end if;
 if strpos(f,old_mark)=0 or strpos(f,'select * from private.bf12_next_action_items()')=0
 or strpos(f,'occurred_at desc,notification_key')=0 then raise exception 'Inbox definition changed; review before patching'; end if;
 f:=replace(f,'select * from private.bf12_next_action_items()','select * from private.bf12_next_action_items() union all select * from private.bf12_maintenance_procurement_actions()');
 f:=replace(f,old_mark,new_mark);
 f:=replace(f,'''unread'',(select count(*) from marked where not is_read),','''unread'',(select count(*) from marked where not is_read), ''pending'',(select count(*) from marked where pending_action),');
 f:=replace(f,'case severity when ''critical'' then 1 when ''high'' then 2 else 3 end,','case when pending_action and not is_read then 0 when pending_action then 1 else 2 end, case severity when ''critical'' then 1 when ''high'' then 2 else 3 end,');
 f:=replace(f,'occurred_at desc,notification_key','case when is_reminder then greatest(occurred_at,next_reminder_at) else occurred_at end desc,notification_key');
 execute f;
end $patch$;

-- Requisition approval belongs to the independent approver, not merely the buyer.
do $patch$
declare f text:=pg_get_functiondef('private.bf12_next_action_items()'::regprocedure);
 old_acl text:='(public.bf7_can(q.organization_id,''procurement.manage'') or public.bf7_can(q.organization_id,''procurement.approve''))';
begin
 if strpos(f,old_acl)>0 then
  execute replace(f,old_acl,'public.bf7_can(q.organization_id,''procurement.approve'')');
 end if;
end $patch$;
