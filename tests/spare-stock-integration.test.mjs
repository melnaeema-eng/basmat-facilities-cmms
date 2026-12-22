import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
const file=p=>readFileSync(new URL('../sql/'+p,import.meta.url),'utf8')
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
test('Isolated procurement and custody: catalog shortage, independent approvals, purchase, receipt, issue, consumption, return and closure',async()=>{
 const db=new PGlite(),org=id(1),tech=id(2),supervisor=id(3),buyer=id(4),approver=id(5),store=id(6),wo=id(7),part=id(8),warehouse=id(9),bin=id(10),client=id(11),site=id(12),role=id(13),outsider=id(14)
 const q=(s,p=[])=>db.query(s,p),one=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0]
 const actor=u=>q("select set_config('test.uid',$1,false)",[u])
 let key=100;const stock=(action,target,data={})=>one('select bf_work_order_stock($1,$2,$3,$4,$5)',[wo,action,target,data,id(key++)])
 const spare=(action,request=null,p=null,quantity=null,reason=null)=>one('select bf_work_order_spares($1,$2,$3,$4,$5,$6,$7)',[wo,action,request,p,quantity,reason,id(key++)])
 const procure=(kind,target,action,payload={})=>one('select bf7_action($1,$2,$3,$4)',[kind,target,action,payload])
 try{
 await db.exec(`
 create schema auth;create schema private;create role anon;create role authenticated;
 create function auth.uid() returns uuid language sql stable set search_path=public as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table auth.users(id uuid primary key);
 create table bf_profiles(id uuid primary key,status text,full_name text);
 create table bf_organizations(id uuid primary key);
 create table bf_clients(id uuid primary key,organization_id uuid,name text,unique(id,organization_id));
 create table bf_work_orders(id uuid primary key,organization_id uuid,client_id uuid,site_id uuid,project_id uuid,status text,work_order_number text);
 create table bf_work_order_assignments(work_order_id uuid,user_id uuid);
 create table bf44_workflows(work_order_id uuid,project_id uuid,report_id uuid);
 create table bf_acl_user_organizations(user_id uuid,organization_id uuid,is_active boolean);
 create table bf_acl_roles(id uuid,organization_id uuid,role_code text,is_active boolean);
 create table bf_acl_user_roles(user_id uuid,organization_id uuid,role_id uuid,is_active boolean,valid_from date,valid_until date);
 create table bf_acl_user_projects(user_id uuid,organization_id uuid,project_id uuid,is_active boolean,module_code text,site_id uuid,discipline_code text,valid_from date,valid_until date);
 create table fixture_permissions(user_id uuid,organization_id uuid,permission text);
 create function bf4_staff(o uuid,k text) returns boolean language sql stable set search_path=public as $$select exists(select 1 from fixture_permissions where user_id=auth.uid() and organization_id=o and permission=k)$$;
 create function bf4_assigned(w uuid) returns boolean language sql stable set search_path=public as $$select exists(select 1 from bf_work_order_assignments where work_order_id=w and user_id=auth.uid())$$;
 create function bf44_staff(p uuid,k text,s uuid) returns boolean language sql stable set search_path=public as $$select false$$;
 create function bf44_project_member(u uuid,p uuid,s uuid,o uuid) returns boolean language sql stable set search_path=public as $$select false$$;
 create table bf_migrations(version int primary key);insert into bf_migrations values(6);
 create table bf_permissions(id uuid default gen_random_uuid(),code text unique,description text);
 create table bf_roles(id uuid,code text);
 create table bf_role_permissions(role_id uuid,permission_id uuid,unique(role_id,permission_id));
 create table bf_inv_parts(id uuid primary key default gen_random_uuid(),organization_id uuid,sku text,name_ar text,name_en text,manufacturer text,manufacturer_part_number text,created_by uuid,created_at timestamptz default now(),status text default 'active',unique(id,organization_id));
 create sequence bf6_part_seq;
 create table bf_inv_warehouses(id uuid primary key,organization_id uuid,name_ar text,name_en text,status text,unique(id,organization_id));
 create table bf_inv_bins(id uuid primary key,organization_id uuid,warehouse_id uuid,code text,unique(id,organization_id,warehouse_id));
 create table bf_inv_requests(id uuid primary key);
 create function private.bf12_next_action_items() returns table(notification_key text,organization_id uuid,client_id uuid,kind text,severity text,title text,body text,occurred_at timestamptz,action_url text) language sql as $$select null::text,null::uuid,null::uuid,null::text,null::text,null::text,null::text,null::timestamptz,null::text where false$$;
 `)
 await db.exec(file('008_PROCUREMENT.sql'));await db.exec(file('009_ADVANCED_STOCK.sql'));await db.exec(file('055_WORK_ORDER_SPARE_PARTS.sql'));await db.exec(file('057_WORK_ORDER_STOCK_ACTIONS.sql'));await db.exec(file('20261222_PROCUREMENT_RECEIPT_ALIAS.sql'))
 await q('insert into bf_organizations values($1)',[org])
 for(const u of [tech,supervisor,buyer,approver,store,outsider]){
  await q('insert into auth.users values($1)',[u])
  await q("insert into bf_profiles values($1,'active','TEST actor')",[u])
  if(u!==outsider)await q('insert into bf_acl_user_organizations values($1,$2,true)',[u,org])
 }
 await q("insert into bf_acl_roles values($1,$2,'maintenance_supervisor',true)",[role,org])
 await q('insert into bf_acl_user_roles values($1,$2,$3,true,null,null)',[supervisor,org,role])
 for(const [u,permissions] of [[tech,['corrective.execute']],[supervisor,['corrective.manage']],[buyer,['procurement.manage','inventory.manage','inventory.view']],[approver,['procurement.approve']],[store,['inventory.manage','inventory.view']]])for(const permission of permissions)await q('insert into fixture_permissions values($1,$2,$3)',[u,org,permission])
 await q("insert into bf_clients values($1,$2,'TEST owner')",[client,org])
 await q("insert into bf_work_orders values($1,$2,$3,$4,null,'in_progress','TEST-WO-001')",[wo,org,client,site])
 await q('insert into bf_work_order_assignments values($1,$2)',[wo,tech])
 await q("insert into bf_inv_parts(id,organization_id,sku,name_ar,name_en) values($1,$2,'TEST-FILTER','فلتر اختبار','TEST filter')",[part,org])
 await q("insert into bf_inv_warehouses values($1,$2,'مستودع اختبار','TEST warehouse','active')",[warehouse,org])
 await q("insert into bf_inv_bins values($1,$2,$3,'TEST-A')",[bin,org,warehouse])
 await actor(tech)
 const request=(await spare('request',null,part,2,'TEST ONLY — filter replacement')).id
 await assert.rejects(()=>spare('approve',request),/approval permission|Independent/i)
 await actor(supervisor);await spare('approve',request)
 const pr=(await spare('purchase',request)).id
 assert.equal((await spare('purchase',request)).id,pr)
 await actor(buyer)
 const supplier=await procure('supplier',null,'create',{organization_id:org,name:'TEST ONLY — supplier'})
 await assert.rejects(()=>procure('purchase_order',null,'create',{requisition_id:pr,supplier_id:supplier,prices:{[part]:0}}),/Approved requisition/)
 await actor(approver);await procure('requisition',pr,'approve')
 await actor(buyer)
 const po=await procure('purchase_order',null,'create',{requisition_id:pr,supplier_id:supplier,prices:{[part]:0},currency:'SAR'})
 await actor(approver);await procure('purchase_order',po,'approve')
 const poLine=await one('select id from bf7_po_lines where po_id=$1',[po])
 await actor(buyer);await stock('supplier_receipt',poLine,{quantity:2,bin_id:bin,supplier_reference:'TEST DELIVERY'})
 assert.equal(await one('select status from bf7_purchase_orders where id=$1',[po]),'received')
 const line=await one('select id from bf8_material_lines where request_id=$1',[request]),lot=await one('select id from bf7_stock_lots where part_id=$1',[part])
 await actor(store);await stock('issue',line,{quantity:2,stock_lot_id:lot,recipient:tech})
 const allocation=await one('select id from bf8_allocations where line_id=$1',[line])
 await assert.rejects(()=>stock('close',request),/reconcile|custody|release/i)
 await actor(outsider);await assert.rejects(()=>stock('receive',allocation,{quantity:2}),/access required/i)
 await actor(tech);await stock('receive',allocation,{quantity:2});await stock('consume',allocation,{quantity:1})
 await actor(store);await stock('return',allocation,{quantity:1,custody:'received'})
 await stock('close',request)
 assert.equal(await one('select status from bf8_material_requests where id=$1',[request]),'closed')
 assert.equal(Number(await one('select quantity from bf7_stock_lots where id=$1',[lot])),1)
 const totals=(await q('select quantity,issued_qty,received_qty,consumed_qty,returned_received_qty from bf8_material_lines where id=$1',[line])).rows[0]
 assert.deepEqual(Object.values(totals).map(Number),[2,2,2,1,1])
 }finally{await db.close()}
})
