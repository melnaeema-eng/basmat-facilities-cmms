import { PGlite } from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const sql=await readFile(new URL('../sql/bafm_legacy_stock_reservation.sql',import.meta.url),'utf8')
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const [org,req,line,part,bin,wh,wo,actor,key]=Array.from({length:9},(_,i)=>id(i+1))
test('legacy reclassification and reserve is atomic, auditable, idempotent, and permission checked',async()=>{
 const db=new PGlite()
 try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create function public.bf4_staff(uuid,text) returns boolean language sql stable as $$select auth.uid() is not null and current_setting('test.allow',true)='yes'$$;
 create table bf8_material_requests(id uuid primary key,organization_id uuid,work_order_id uuid,status text);
 create table bf8_material_lines(id uuid primary key,request_id uuid,organization_id uuid,part_id uuid,owner_client_id uuid,quantity numeric,reserved_qty numeric default 0,issued_qty numeric default 0);
 create table bf_inv_stock(organization_id uuid,part_id uuid,warehouse_id uuid,bin_id uuid,owner_client_id uuid,lot_code text,serial_number text,expires_on date,quantity numeric,reserved numeric,primary key(bin_id,part_id,lot_code,serial_number));
 create table bf_inv_parts(id uuid primary key,organization_id uuid,status text);
 create table bf_inv_warehouses(id uuid primary key,organization_id uuid,status text);
 create table bf7_stock_lots(id uuid default gen_random_uuid() primary key,organization_id uuid,part_id uuid,owner_client_id uuid,lot_code text,serial_number text,expires_on date,warehouse_id uuid,bin_id uuid,quantity numeric,reserved numeric default 0,unit_cost numeric,currency text,
 unique nulls not distinct(organization_id,part_id,bin_id,owner_client_id,lot_code,serial_number,expires_on,currency,unit_cost));
 create table bf_inv_movements(organization_id uuid,part_id uuid,from_bin_id uuid,quantity numeric,action text,reference text,reason text,actor_id uuid);
 create table bf7_stock_moves(organization_id uuid,part_id uuid,destination_lot_id uuid,action text,quantity numeric,reference text,work_order_id uuid,actor_id uuid);
 create table bf8_idempotency(key uuid primary key,organization_id uuid,actor_id uuid,request_id uuid,action text,payload jsonb);
 create function bf8_action(a text,r uuid,d jsonb,k uuid) returns uuid language plpgsql as $$
 begin
 if current_setting('test.fail',true)='yes' then raise exception 'Project stock permission required';end if;
 if exists(select 1 from public.bf8_idempotency where key=k) then return r;end if;
 update public.bf7_stock_lots set reserved=reserved+(d->>'quantity')::numeric where id=(d->>'stock_lot_id')::uuid;
 update public.bf8_material_lines set reserved_qty=reserved_qty+(d->>'quantity')::numeric where id=(d->>'line_id')::uuid;
 insert into public.bf8_idempotency values(k,'${org}',auth.uid(),r,a,d);
 return r;
 end $$;
 insert into bf8_material_requests values('${req}','${org}','${wo}','approved');
 insert into bf8_material_lines values('${line}','${req}','${org}','${part}',null,1,0,0);
 insert into bf_inv_parts values('${part}','${org}','active');
 insert into bf_inv_warehouses values('${wh}','${org}','active');
 insert into bf_inv_stock values('${org}','${part}','${wh}','${bin}',null,'','',null,15,0);
 set test.actor='${actor}'; set test.allow='yes'; set test.fail='no';
 `)
 await db.exec(sql)
 const reserve=(k=key,qty=1,cost=12.5)=>db.query('select public.bf8_reserve_legacy($1,$2,$3,$4,$5,$6,$7,$8)',[req,line,bin,qty,cost,'SAR','2213',k])
 const balances=async()=>(await db.query('select (select quantity from bf_inv_stock)::int legacy,(select coalesce(sum(quantity),0) from bf7_stock_lots)::int tracked,(select coalesce(sum(reserved),0) from bf7_stock_lots)::int reserved,(select count(*) from bf_inv_movements)::int outgoing,(select count(*) from bf7_stock_moves)::int incoming')).rows[0]
 await db.exec("set test.allow='no'")
 await assert.rejects(reserve(),/Permission denied/)
 await db.exec("set test.allow='yes'; set test.fail='yes'")
 await assert.rejects(reserve(),/Project stock permission required/)
 assert.deepEqual(await balances(),{legacy:15,tracked:0,reserved:0,outgoing:0,incoming:0})
 await db.exec("set test.fail='no'")
 await assert.rejects(reserve(key,2),/outstanding/)
 await reserve()
 assert.deepEqual(await balances(),{legacy:14,tracked:1,reserved:1,outgoing:1,incoming:1})
 await reserve()
 await assert.rejects(reserve(key,1,13),/Idempotency key conflict/)
 await assert.rejects(reserve(id(10)),/outstanding/)
 assert.deepEqual(await balances(),{legacy:14,tracked:1,reserved:1,outgoing:1,incoming:1})
 const perms=(await db.query("select has_function_privilege('anon','public.bf8_reserve_legacy(uuid,uuid,uuid,numeric,numeric,text,text,uuid)','EXECUTE') anon,has_function_privilege('authenticated','public.bf8_reserve_legacy(uuid,uuid,uuid,numeric,numeric,text,text,uuid)','EXECUTE') authenticated")).rows[0]
 assert.deepEqual(perms,{anon:false,authenticated:true})
 }finally{await db.close()}
})
