-- Reclassify existing, unreserved company-owned ordinary stock and reserve it
-- in one transaction. Never create a purchase receipt or duplicate physical stock.
create or replace function public.bf8_reserve_legacy(
 p_request uuid, p_line uuid, p_bin uuid, p_quantity numeric,
 p_unit_cost numeric, p_currency text, p_reference text, p_key uuid
) returns uuid
language plpgsql security definer set search_path=''
as $$
declare
 r public.bf8_material_requests;
 l public.bf8_material_lines;
 s public.bf_inv_stock;
 old_event public.bf8_idempotency;
 lot_id uuid;
 payload jsonb;
 audit_ref text;
begin
 if auth.uid() is null or p_key is null then
  raise exception 'Authentication required' using errcode='42501';
 end if;
 if p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity')
    or p_quantity<=0 or p_quantity>=1000000000000000 or p_quantity<>round(p_quantity,3)
    or p_unit_cost is null or p_unit_cost::text in ('NaN','Infinity','-Infinity')
    or p_unit_cost<0 or p_unit_cost>=100000000000000 or p_unit_cost<>round(p_unit_cost,4)
    or p_currency is null or p_currency !~ '^[A-Z]{3}$'
    or length(btrim(coalesce(p_reference,'')))<3 or length(p_reference)>100 then
  raise exception 'Invalid legacy stock quantity, cost, currency or reference';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key::text,0));
 select * into r from public.bf8_material_requests where id=p_request for update;
 if not found or not public.bf4_staff(r.organization_id,'inventory.manage') then
  raise exception 'Permission denied' using errcode='42501';
 end if;
 select * into l from public.bf8_material_lines where id=p_line and request_id=r.id and organization_id=r.organization_id for update;
 if not found or l.owner_client_id is not null then
  raise exception 'Legacy conversion requires a company-owned material line';
 end if;
 payload:=jsonb_build_object('line_id',p_line,'quantity',p_quantity,
  'legacy_bin',p_bin,'legacy_unit_cost',p_unit_cost,'legacy_currency',p_currency,'legacy_reference',btrim(p_reference));
 select * into old_event from public.bf8_idempotency where key=p_key;
 if found then
  if old_event.actor_id<>auth.uid() or old_event.request_id<>r.id or old_event.action<>'reserve'
     or old_event.payload-'stock_lot_id' is distinct from payload then
   raise exception 'Idempotency key conflict' using errcode='42501';
  end if;
  return public.bf8_action('reserve',r.id,old_event.payload,p_key);
 end if;
 if r.status<>'approved' or p_quantity>l.quantity-l.reserved_qty-l.issued_qty then
  raise exception 'Approved request with outstanding quantity required';
 end if;
 -- Support only ordinary, company-owned legacy stock, never guess batch, serial, expiry or owner.
 select * into s from public.bf_inv_stock
 where organization_id=r.organization_id and part_id=l.part_id and bin_id=p_bin
 and owner_client_id is null and lot_code='' and serial_number='' and expires_on is null for update;
 if not found or s.quantity-s.reserved<p_quantity then
  raise exception 'Insufficient unreserved legacy stock';
 end if;
 if not exists(select 1 from public.bf_inv_parts p where p.id=l.part_id and p.organization_id=r.organization_id and p.status='active')
 or not exists(select 1 from public.bf_inv_warehouses w where w.id=s.warehouse_id and w.organization_id=r.organization_id and w.status='active') then
  raise exception 'Stock location or part is inactive';
 end if;
 update public.bf_inv_stock set quantity=quantity-p_quantity
 where bin_id=s.bin_id and part_id=s.part_id and lot_code='' and serial_number='' and organization_id=r.organization_id;
 -- No supplier, invoice, new receipt or synthetic serial number is created.
 insert into public.bf7_stock_lots(organization_id,part_id,owner_client_id,lot_code,serial_number,expires_on,warehouse_id,bin_id,quantity,unit_cost,currency)
 values(r.organization_id,l.part_id,null,'','',null,s.warehouse_id,s.bin_id,p_quantity,p_unit_cost,p_currency)
 on conflict(organization_id,part_id,bin_id,owner_client_id,lot_code,serial_number,expires_on,currency,unit_cost)
 do update set quantity=public.bf7_stock_lots.quantity+excluded.quantity returning id into lot_id;
 audit_ref:='LEGACY-'||p_key::text||' / '||btrim(p_reference);
 insert into public.bf_inv_movements(organization_id,part_id,from_bin_id,quantity,action,reference,reason,actor_id)
 values(r.organization_id,l.part_id,s.bin_id,p_quantity,'adjust_out',audit_ref,'Reclassified to traceable stock, no physical withdrawal',auth.uid());
 insert into public.bf7_stock_moves(organization_id,part_id,destination_lot_id,action,quantity,reference,work_order_id,actor_id)
 values(r.organization_id,l.part_id,lot_id,'adjust_in',p_quantity,audit_ref,r.work_order_id,auth.uid());
 -- Existing reserve operation enforces permissions, project scope, active order,
 -- allocation limits, event logging and idempotency. Any failure rolls back conversion.
 return public.bf8_action('reserve',r.id,payload||jsonb_build_object('stock_lot_id',lot_id),p_key);
end;
$$;
revoke all on function public.bf8_reserve_legacy(uuid,uuid,uuid,numeric,numeric,text,text,uuid) from public, anon, authenticated;
grant execute on function public.bf8_reserve_legacy(uuid,uuid,uuid,numeric,numeric,text,text,uuid) to authenticated;
