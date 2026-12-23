import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
const sql=name=>readFileSync(new URL('../sql/'+name,import.meta.url),'utf8')
test('finished visit recovery preserves audit, interval bounds, ownership and active order',async()=>{
 const db=new PGlite()
 const actor='10000000-0000-0000-0000-000000000001',wo='20000000-0000-0000-0000-000000000001',visit='30000000-0000-0000-0000-000000000001'
 try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.actor')::uuid$$;
 create table bf_profiles(id uuid,status text);
 create table bf_work_orders(id uuid,organization_id uuid,status text,work_order_number text);
 create table bf9_visits(id uuid,work_order_id uuid,organization_id uuid,technician_id uuid,status text,started_at timestamptz,finished_at timestamptz,visit_number text);
 create table bf9_labor(id uuid default gen_random_uuid(),organization_id uuid,visit_id uuid,technician_id uuid,started_at timestamptz,ended_at timestamptz,activity text,created_by uuid);
 create table bf9_evidence(id uuid,organization_id uuid,work_order_id uuid,visit_id uuid,uploaded_by uuid,file_name text,object_path text,mime_type text,file_size bigint,caption text,status text default 'pending',verified_at timestamptz);
 create table bf9_events(organization_id uuid,work_order_id uuid,visit_id uuid,actor_id uuid,action text,details jsonb);
 create table storage.objects(bucket_id text,name text,owner_id text,metadata jsonb);
 create function bf9_can(uuid,boolean default false) returns boolean language sql as $$select true$$;
 create function bf4_staff(uuid,text) returns boolean language sql as $$select true$$;
 select set_config('test.actor','${actor}',false);
 insert into bf_profiles values('${actor}','active'),('10000000-0000-0000-0000-000000000002','active');
 insert into bf_work_orders values('${wo}','40000000-0000-0000-0000-000000000001','in_progress','WO-1');
 insert into bf9_visits values('${visit}','${wo}','40000000-0000-0000-0000-000000000001','${actor}','finished','2020-01-01 09:00Z','2020-01-01 10:00Z','VIS-1');`)
 await db.exec(sql('056_FIELD_VISIT_START_RECOVERY.sql'))
 const labor=(start,end)=>db.query("select bf9_action('labor',$1,$2,$3)",[wo,visit,JSON.stringify({started_at:start,ended_at:end,activity:'Actual repair'})])
 const evidence=()=>db.query("select bf9_action('register_evidence',$1,null,$2)",[wo,JSON.stringify({visit_id:visit,mime_type:'image/png',file_size:100,file_name:'repair.png'})])
 await assert.rejects(labor('2020-01-01T09:00Z','2020-01-01T09:30Z'),/Visit is not open/)
 await db.exec(sql('20261223_FINISHED_VISIT_RECOVERY.sql'))
 await db.exec(sql('20261223_FINISHED_VISIT_RECOVERY.sql'))
 await labor('2020-01-01T09:00Z','2020-01-01T09:30Z')
 await assert.rejects(labor('2020-01-01T09:20Z','2020-01-01T09:40Z'),/Overlapping labor interval/)
 await assert.rejects(labor('2020-01-01T09:30Z','2020-01-01T10:01Z'),/Labor exceeds visit end/)
 await evidence()
 await db.exec("select set_config('test.actor','10000000-0000-0000-0000-000000000002',false)")
 await assert.rejects(labor('2020-01-01T09:30Z','2020-01-01T10:00Z'),/Permission denied/)
 await assert.rejects(evidence(),/Your open visit is required/)
 await db.exec("select set_config('test.actor','"+actor+"',false);update bf_work_orders set status='closed'")
 await assert.rejects(labor('2020-01-01T09:30Z','2020-01-01T10:00Z'),/Visit is not open/)
 await assert.rejects(evidence(),/Assigned technician required/)
 assert.equal((await db.query('select status from bf9_visits')).rows[0].status,'finished')
 assert.equal((await db.query('select count(*)::int n from bf9_events')).rows[0].n,2)
 }finally{await db.close()}
})
