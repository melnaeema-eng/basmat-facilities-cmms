import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const migration=readFileSync(new URL('../sql/20261222_MISSING_SPARE_PARTS.sql',import.meta.url),'utf8')
test('Missing parts follow technician -> independent supervisor -> company Procurement -> existing material approval; no duplicate or cross-company access',async()=>{
 const db=new PGlite(),q=(s,p=[])=>db.query(s,p)
 const [org,other,order,order2,tech,supervisor,buyer,outsider,part,foreignPart,request,request2,material]=Array.from({length:13},(_,i)=>id(i+1))
 try{
  await db.exec(`
   create schema auth; create schema private; create role anon; create role authenticated;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
   create table bf_organizations(id uuid primary key);
   create table bf_profiles(id uuid primary key,status text);
   create table bf_work_orders(id uuid primary key,organization_id uuid,status text,work_order_number text);
   create table bf44_workflows(work_order_id uuid,report_id uuid);
   create table bf_inv_parts(id uuid primary key,organization_id uuid,status text,sku text,name_ar text,name_en text);
   create table bf8_material_requests(id uuid primary key,work_order_id uuid,created_by uuid,part_id uuid,quantity numeric,reason text);
   create table grants(user_id uuid,organization_id uuid,kind text);
   create function bf7_can(o uuid,k text) returns boolean language sql set search_path=public as $$select exists(select 1 from grants where user_id=auth.uid() and organization_id=o and kind=k)$$;
   create function bf_procurement_catalog_part(o uuid,d jsonb) returns uuid language plpgsql set search_path=public as $$begin if not bf7_can(o,'procurement.manage') then raise exception 'Procurement permission required';end if;return (select id from bf_inv_parts where organization_id=o and status='active' limit 1);end;$$;
   create function bf_work_order_spares(p_work_order uuid,p_action text default 'read',p_request uuid default null,p_part uuid default null,p_quantity numeric default null,p_reason text default null,p_key uuid default null)
   returns jsonb language plpgsql set search_path=public as $$
   declare o uuid; state text; technician boolean; supervisor boolean; v_id uuid;
   begin select organization_id,status into o,state from bf_work_orders where id=p_work_order;
    technician:=bf7_can(o,'tech');supervisor:=bf7_can(o,'supervisor');
    if not (technician or supervisor) then raise exception 'Work order spare parts access required' using errcode='42501';end if;
    if p_action='read' then return jsonb_build_object('can_request',technician and state='in_progress','can_approve',supervisor and state='in_progress');end if;
    if not technician or state<>'in_progress' or p_action<>'request' then raise exception 'Assigned technician required';end if;
    insert into bf8_material_requests values(p_key,p_work_order,auth.uid(),p_part,p_quantity,p_reason) on conflict do nothing returning id into v_id;
    return jsonb_build_object('id',coalesce(v_id,p_key));
   end;$$;
  `)
  await q('insert into bf_organizations values ($1),($2)',[org,other])
  for(const actor of [tech,supervisor,buyer,outsider])await q("insert into bf_profiles values($1,'active')",[actor])
  await q("insert into bf_work_orders values($1,$2,'in_progress','WO-1'),($3,$4,'in_progress','WO-2')",[order,org,order2,other])
  await q("insert into bf_inv_parts values($1,$2,'active','SKU','صنف','Part'),($3,$4,'active','SKU2','آخر','Other')",[part,org,foreignPart,other])
  await q("insert into grants values($1,$4,'tech'),($2,$4,'supervisor'),($3,$4,'procurement.manage'),($5,$6,'procurement.manage')",[tech,supervisor,buyer,org,outsider,other])
  await db.exec(migration)
  const user=u=>q("select set_config('test.user',$1,false)",[u])
  const call=async(action,wo=order,key=request,data={})=>(await q('select bf_missing_spares($1,$2,$3,$4::jsonb) result',[action,wo,key,JSON.stringify(data)])).rows[0].result
  const draft={item_name:'Filter',quantity:2,reason:'Faulty filter',manufacturer:'AC Co',part_number:'123'}
  await user(tech)
  await call('submit',order,request,draft);await call('submit',order,request,draft)
  assert.equal((await call('read')).length,1)
  await assert.rejects(call('submit',order,request,{...draft,quantity:3}),/Idempotency/)
  await assert.rejects(call('approve'),/Independent/)
  await assert.rejects(call('convert'),/Invalid/)
  await assert.rejects(call('resolve',null,request,{part_id:part}),/Procurement/)
  await user(buyer);assert.equal((await call('queue',null)).length,0)
  await user(supervisor);await call('approve')
  await user(outsider);assert.equal((await call('queue',null)).length,0);await assert.rejects(call('resolve',null,request,{part_id:part}),/Procurement/)
  await user(buyer);assert.equal((await call('queue',null)).length,1)
  await assert.rejects(call('resolve',null,request,{part_id:foreignPart}),/active catalog/)
  await call('resolve',null,request,{part_id:part});assert.equal((await call('queue',null)).length,0)
  await user(tech);assert.equal((await call('read'))[0].status,'resolved')
  await call('convert');await call('convert')
  assert.equal((await call('read'))[0].status,'converted')
  const materials=(await q('select * from bf8_material_requests')).rows
  assert.equal(materials.length,1);assert.equal(materials[0].created_by,tech);assert.equal(materials[0].part_id,part)
  await call('submit',order,request2,draft)
  await user(supervisor);await call('reject',order,request2,{reason:'Wrong item'})
  await user(tech);assert.equal((await call('read')).find(r=>r.id===request2).resolution_note,'Wrong item')
  await assert.rejects(call('submit',order2,id(99),draft),/access required/)
  assert.equal((await q("select has_function_privilege('anon','bf_missing_spares(text,uuid,uuid,jsonb)','execute') ok")).rows[0].ok,false)
 }finally{await db.close()}
})
test('Asset editor keeps the form open, adds locations using existing permission, selects the new record and resets only lower levels',()=>{
 const source=readFileSync(new URL('../src/components/AssetEditor.jsx',import.meta.url),'utf8')
 assert.match(source,/can\('locations.manage',form.organization_id\)/)
 assert.match(source,/save\(tables\[config.key\],payload\)/)
 assert.match(source,/chooseLocation\(config.key,row.id\)/)
 assert.match(source,/resetBelow\(key\)/)
 assert.match(source,/if\(locationBusy\|\|locationDraft\)return/)
})
