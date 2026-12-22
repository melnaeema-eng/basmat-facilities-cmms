import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const migration=readFileSync(new URL('../sql/20261222_MAINTENANCE_ASSIGNMENT_READINESS.sql',import.meta.url),'utf8')
test('Assignment compatibility honors existing execution grants, never management-only, cross-company or super-user shortcuts',async()=>{
 const db=new PGlite()
 const q=(s,p=[])=>db.query(s,p)
 const scalar=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0]
 const org=id(10),other=id(11),owner=id(20),site=id(30),asset=id(40),contract=id(50),plan=id(60),job=id(70),project=id(80),manager=id(1),tech=id(2),manageOnly=id(3),superUser=id(4),legacy=id(5)
 const can=(u,o,k='ppm.execute')=>scalar('select public.bf4_user_can($1,$2,$3)',[u,o,k])
 const check=(u,p=null)=>scalar("select public.bf_maintenance_assignment_status('ppm',$1,$2,$3)",[job,u,p])
 try{
  await db.exec(`
   create schema auth;
   create role authenticated; create role anon;
   create function auth.uid() returns uuid language sql stable set search_path=public as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
   create table bf_profiles(id uuid primary key,full_name text,email text,status text,super_user boolean default false);
   create table bf_acl_user_organizations(user_id uuid,organization_id uuid,is_active boolean);
   create table explicit_acl(user_id uuid,organization_id uuid,permission text);
   create table scoped_acl(user_id uuid,project_id uuid,site_id uuid,permission text);
   create table bf_user_roles(user_id uuid,organization_id uuid,role_id uuid);
   create table bf_roles(id uuid,organization_id uuid,code text,is_active boolean);
   create table bf_role_permissions(role_id uuid,permission_id uuid);
   create table bf_permissions(id uuid,code text);
   create table bf62_project_assignments(user_id uuid,organization_id uuid,project_id uuid,role_id uuid,is_active boolean,valid_from date,valid_until date);
   create table bf35_projects(id uuid,organization_id uuid,client_id uuid,contract_id uuid,status text);
   create table bf35_project_sites(project_id uuid,site_id uuid,organization_id uuid,client_id uuid);
   create table bf44_policies(project_id uuid,contract_id uuid,status text);
   create table bf_sites(id uuid,organization_id uuid,client_id uuid,status text);
   create table bf_assets(id uuid,organization_id uuid,client_id uuid,site_id uuid,status text);
   create table bf_contracts(id uuid,organization_id uuid,client_id uuid);
   create table bf_ppm_plans(id uuid,project_id uuid,contract_id uuid);
   create table bf_ppm_jobs(id uuid,organization_id uuid,client_id uuid,site_id uuid,asset_id uuid,plan_id uuid,work_order_id uuid,status text);
   create table bf_work_orders(id uuid,organization_id uuid,client_id uuid,site_id uuid,asset_id uuid,contract_id uuid,project_id uuid,status text);
   create table bf44_workflows(work_order_id uuid,project_id uuid);
   create function bf_acl_is_super_user(p_user uuid default auth.uid()) returns boolean language sql stable set search_path=public as $$ select coalesce((select super_user from bf_profiles where id=p_user),false) $$;
   create function bf_acl_home_org(p_user uuid default auth.uid()) returns uuid language sql stable set search_path=public as $$ select organization_id from bf_acl_user_organizations where user_id=p_user and is_active limit 1 $$;
   create function bf_acl_has_permission(o uuid,k text,u uuid) returns boolean language sql stable set search_path=public as $$ select bf_acl_is_super_user(u) or (bf_acl_home_org(u)=o and exists(select 1 from explicit_acl where user_id=u and organization_id=o and permission=k)) $$;
   create function bf_acl_legacy_can(o uuid,k text,u uuid) returns boolean language sql stable set search_path=public as $$ select bf_acl_has_permission(o,case k when 'ppm.execute' then 'facilities.ppm.execute' when 'ppm.manage' then 'facilities.ppm.manage' when 'corrective.execute' then 'facilities.work_orders.execute' else 'facilities.work_orders.manage' end,u) $$;
   create function bf5_can(o uuid,k text) returns boolean language sql stable set search_path=public as $$ select bf_acl_legacy_can(o,k,auth.uid()) $$;
   create function bf4_staff(o uuid,k text) returns boolean language sql stable set search_path=public as $$ select bf_acl_legacy_can(o,k,auth.uid()) $$;
   create function bf44_user_can(u uuid,p uuid,k text,s uuid) returns boolean language sql stable set search_path=public as $$ select exists(select 1 from scoped_acl where user_id=u and project_id=p and site_id=s and permission=k) $$;
   create function bf44_staff(p uuid,k text,s uuid) returns boolean language sql stable set search_path=public as $$ select bf44_user_can(auth.uid(),p,k,s) $$;
  `)
  for(const u of [manager,tech,manageOnly,superUser,legacy]){
   await q("insert into bf_profiles values($1,'User','user@example.test','active',$2)",[u,u===superUser])
   await q('insert into bf_acl_user_organizations values($1,$2,true)',[u,org])
  }
  await q("insert into explicit_acl values($1,$3,'facilities.ppm.manage'),($2,$3,'facilities.ppm.execute'),($2,$3,'facilities.work_orders.execute'),($4,$3,'facilities.ppm.manage')",[manager,tech,org,manageOnly])
  await q("insert into bf_roles values($1,$2,'technician',true);",[id(90),org])
  await q("insert into bf_permissions values($1,'ppm.execute')",[id(91)])
  await q('insert into bf_role_permissions values($1,$2)',[id(90),id(91)])
  await q('insert into bf_user_roles values($1,$2,$3)',[legacy,org,id(90)])
  await q("insert into bf_sites values($1,$2,$3,'active')",[site,org,owner])
  await q("insert into bf_assets values($1,$2,$3,$4,'active')",[asset,org,owner,site])
  await q('insert into bf_contracts values($1,$2,$3)',[contract,org,owner])
  await q('insert into bf_ppm_plans values($1,null,$2)',[plan,contract])
  await q("insert into bf_ppm_jobs values($1,$2,$3,$4,$5,$6,null,'scheduled')",[job,org,owner,site,asset,plan])
  await db.exec(migration)
  assert.equal(await can(tech,org),true)
  assert.equal(await can(tech,org,'corrective.execute'),true)
  assert.equal(await can(tech,other),false)
  assert.equal(await can(manageOnly,org),false)
  assert.equal(await can(superUser,org),false)
  assert.equal(await can(legacy,org),true)
  await q("select set_config('test.user',$1,false)",[manager])
  assert.equal((await check(tech)).status,'ready')
  assert.equal((await check(manageOnly)).status,'technician_execution')
  assert.equal((await check(superUser)).status,'technician_execution')
  assert.deepEqual((await q('select id from bf5_staff_directory()')).rows.map(r=>r.id),[tech])
  await q("insert into bf35_projects values($1,$2,$3,$4,'active')",[project,org,owner,contract])
  await q('insert into bf35_project_sites values($1,$2,$3,$4)',[project,site,org,owner])
  await q("insert into bf44_policies values($1,$2,'active')",[project,contract])
  assert.equal((await check(tech)).status,'project_manager_access')
  await q("insert into scoped_acl values($1,$2,$3,'ppm.manage')",[manager,project,site])
  assert.equal((await check(tech)).status,'technician_project_access')
  await q("insert into scoped_acl values($1,$2,$3,'ppm.execute')",[tech,project,site])
  assert.deepEqual(await check(tech),{status:'ready',project_id:project})
  assert.equal((await check(tech,id(81))).status,'project_mismatch')
  await q('update bf_acl_user_organizations set is_active=false where user_id=$1',[tech])
  assert.equal(await can(tech,org),false)
  assert.equal((await check(tech)).status,'technician_membership')
  await q("select set_config('test.user',$1,false)",[manageOnly])
  // Management-only may check their company, but cannot infer protected project candidates.
  assert.equal((await check(tech)).status,'project_manager_access')
  await q("select set_config('test.user',$1,false)",[tech])
  assert.equal((await check(manager)).status,'assignment_access')
  assert.equal(await scalar("select has_function_privilege('anon','bf_maintenance_assignment_status(text,uuid,uuid,uuid)','execute')"),false)
 }finally{await db.close()}
})
