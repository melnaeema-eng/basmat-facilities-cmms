import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {dashboardCompliance,dashboardToday} from '../src/lib/workspaceCore.js'
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')

test('Dashboard compliance preserves zero and unavailable, using Riyadh dates',()=>{
 assert.equal(dashboardCompliance(14,1),7)
 assert.equal(dashboardCompliance(14,0),0)
 assert.equal(dashboardCompliance(0,0),null)
 assert.equal(dashboardCompliance(null,0),null)
 assert.equal(dashboardToday(new Date('2026-12-24T22:00:00Z')),'2026-12-25')
})
test('Dashboard SQL isolates selected role, assigned project, site, status and tenant',async()=>{
 const db=new PGlite(),q=(s,p=[])=>db.query(s,p)
 const scalar=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0]
 const user=id(1),org=id(2),otherOrg=id(3),role=id(4),otherRole=id(5),p=id(6),p2=id(7),site=id(8),otherSite=id(9),client=id(10),plan=id(11),asset=id(12)
 const fetch=(filter='all',offset=0,o=org)=>scalar('select bf_fac_dashboard_projects_v2($1,$2,$3)',[o,filter,offset])
 try{
 await db.exec(read('./fixtures/cycle-schema.sql'))
 await db.exec(`
 create schema private;
 alter table bf_organizations add column status text default 'active';
 alter table bf_work_orders add column project_id uuid,add column completion_due_at timestamptz,add column sla_status text;
 alter table bf_ppm_plans add column organization_id uuid,add column project_id uuid;
 create table bf44_workflows(work_order_id uuid,project_id uuid);
 create table private.bf48_test_cycle_access(project_id uuid);
 create function private.bf_fac_role_choice() returns text language sql stable as $$select nullif(current_setting('test.role',true),'')$$;
 create function private.bf_fac_role_options(p_user uuid) returns table(selection text,organization_id uuid,role_id uuid) language sql stable security definer set search_path='' as $$select ur.organization_id::text||':'||ur.role_id::text,ur.organization_id,ur.role_id from public.bf_acl_user_roles ur where ur.user_id=p_user and ur.is_active$$;
 create function public.bf44_permission_keys(p_permission text) returns text[] language sql immutable as $$select case p_permission when 'corrective.view' then array['corrective.view','facilities.work_orders.view'] when 'ppm.view' then array['ppm.view','facilities.ppm.view'] else array[p_permission] end$$;
 create function public.bf44_project_member(p_user uuid,p_project uuid,p_site uuid,p_org uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.bf_acl_user_projects up where up.user_id=p_user and up.project_id=p_project and up.organization_id=p_org and up.is_active and (up.site_id is null or up.site_id=p_site))$$;
 create function public.bf44_staff(p_project uuid,p_permission text,p_site uuid) returns boolean language sql stable as $$select false$$;
 `)
 await db.exec(read('../sql/20261225_FACILITIES_DASHBOARD_V2.sql'))
 await q("insert into bf_organizations(id,name) values($1,'Test'),($2,'Other')",[org,otherOrg])
 await q("insert into bf35_projects(id,organization_id,client_id,name) values($1,$3,$4,'Allowed'),($2,$3,$4,'Not assigned')",[p,p2,org,client])
 await q("insert into bf35_project_sites(project_id,site_id,organization_id,client_id) values($1,$3,$4,$5),($1,$6,$4,$5),($2,$3,$4,$5)",[p,p2,site,org,client,otherSite])
 await q("insert into bf_acl_user_projects(user_id,organization_id,project_id,site_id,module_code) values($1,$2,$3,$4,'shared')",[user,org,p,site])
 for(const r of [role,otherRole]){
 await q("insert into bf_acl_roles(id,role_code,module_code) values($1,'viewer','all')",[r])
 await q("insert into bf_acl_user_roles(user_id,organization_id,role_id) values($1,$2,$3)",[user,org,r])
 }
 await q("insert into bf_acl_organization_modules(organization_id,module_code) values($1,'shared')",[org])
 for(const [r,key] of [[role,'facilities.work_orders.view'],[role,'facilities.ppm.view'],[otherRole,'facilities.assets.view']]){
 await q("insert into bf_acl_permissions(permission_key,module_code) values($1,'facilities')",[key])
 await q("insert into bf_acl_organization_permissions values($1,$2,true)",[org,key])
 await q("insert into bf_acl_role_permissions values($1,$2,true)",[r,key])
 }
 await q("insert into bf_assets(id,organization_id,client_id,site_id,asset_tag) values($1,$2,$3,$4,'TEST')",[asset,org,client,site])
 for(const [n,o,project,location,status,due] of [[20,org,p,site,'assigned','2000-01-01'],[21,org,p,site,'in_progress','2999-01-01'],[22,org,p,site,'approved','2000-01-01'],[23,org,p,site,'cancelled','2000-01-01'],[24,org,p2,site,'draft','2000-01-01'],[25,org,p,otherSite,'draft','2000-01-01'],[26,otherOrg,p,site,'draft','2000-01-01']]){
 await q("insert into bf_work_orders(id,organization_id,project_id,site_id,client_id,asset_id,status,completion_due_at) values($1,$2,$3,$4,$5,$6,$7,$8)",[id(n),o,project,location,client,asset,status,due])
 }
 await q("insert into bf_ppm_plans(id,project_id,organization_id) values($1,$2,$3)",[plan,p,org])
 for(const [n,status,due] of [[30,'assigned','2000-01-01'],[31,'completed','2000-01-01'],[32,'assigned','2999-01-01'],[33,'cancelled','2000-01-01']]){
 await q("insert into bf_ppm_jobs(id,plan_id,organization_id,client_id,site_id,status,due_date) values($1,$2,$3,$4,$5,$6,$7)",[id(n),plan,org,client,site,status,due])
 }
 await q("select set_config('test.user_id',$1,false),set_config('test.role',$2,false)",[user,org+':'+role])
 const data=await fetch()
 assert.deepEqual(data.counts,{total:3,open:2,execution:1,completed:1,overdue:1,ppmTotal:3,ppmDone:1,ppmOverdue:1})
 assert.equal(data.rows.length,3)
 assert.deepEqual(data.assets,{})
 assert.deepEqual((await fetch('overdue')).rows.map(x=>x.id),[id(20)])
 assert.deepEqual((await fetch('completed')).rows.map(x=>x.id),[id(22)])
 assert.equal((await fetch('open')).rows.length,2)
 assert.equal((await fetch('execution')).rows.length,1)
 assert.equal((await fetch('all',10)).rows.length,0)
 assert.deepEqual(await fetch('all',0,otherOrg),{})
 await q("select set_config('test.role',$1,false)",[org+':'+otherRole])
 assert.deepEqual((await fetch()).counts,{assets:1})
 assert.deepEqual((await fetch()).rows,[])
 await q("select set_config('test.role','',false)")
 assert.deepEqual(await fetch(),{})
 }finally{await db.close()}
})
