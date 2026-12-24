import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {modules,permitted} from '../src/config/modules.js'
import {hasFacilitiesPermission} from '../src/lib/facilitiesPermissions.js'
import {ownerSetupAllowed,hasOwnerPortalAccess} from '../src/lib/companyWorkspace.js'

const file=p=>readFileSync(new URL(p,import.meta.url),'utf8')
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')

test('Role context locks to one real assignment per authenticated session',async()=>{
 const db=new PGlite()
 const q=(sql,params=[])=>db.query(sql,params)
 const scalar=async(sql,params=[])=>Object.values((await q(sql,params)).rows[0])[0]
 const user=id(1),org=id(2),admin=id(3),supervisor=id(4),owner=id(5),expired=id(6),foreign=id(7),project=id(8),client=id(9),s1=id(10),s2=id(11),s3=id(12),s4=id(13),other=id(14),otherSession=id(15)
 const choose=r=>scalar('select public.bf_fac_login_role_context($1)',[r])
 const switchSession=async(s,u=user)=>{await q("select set_config('test.user_id',$1,false),set_config('test.session_id',$2,false)",[u,s])}
 const check=p=>scalar('select public.bf_acl_has_permission($1,$2)',[org,p])
 try{
 await db.exec(file('./fixtures/cycle-schema.sql'))
 await db.exec(`
 create schema private;
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users);
 create function auth.jwt() returns jsonb language sql stable set search_path=public as $$ select jsonb_build_object('session_id',nullif(current_setting('test.session_id',true),''))$$;
 alter table bf_organizations add column status text default 'active';
 alter table bf_acl_roles add column role_name_ar text,add column role_name_en text;
 create table bf_acl_super_users(user_id uuid,is_active boolean);
 create table private.bf48_test_cycle_access(project_id uuid,organization_id uuid,expires_at timestamptz,permission_keys text[]);
 create function public.bf_acl_home_org(p_user uuid default auth.uid()) returns uuid language sql stable set search_path=public as $$ select organization_id from bf_acl_user_organizations where user_id=p_user and is_active limit 1$$;
 create function public.bf_acl_org_module_enabled(p_org uuid,p_module text) returns boolean language sql stable set search_path=public as $$ select exists(select 1 from bf_acl_organization_modules where organization_id=p_org and module_code in('shared',p_module) and is_enabled)$$;
 create function public.bf_acl_my_context() returns jsonb language sql stable set search_path=public as $$ select jsonb_build_object('organizations',coalesce((select jsonb_agg(to_jsonb(o)) from bf_acl_user_organizations o where user_id=auth.uid() and is_active),'[]'), 'projects',coalesce((select jsonb_agg(to_jsonb(up)||jsonb_build_object('client_id',p.client_id,'status',p.status)) from bf_acl_user_projects up join bf35_projects p on p.id=up.project_id where up.user_id=auth.uid() and up.is_active),'[]'))$$;
 create function public.bf44_my_project_access() returns jsonb language sql stable set search_path=public as $$ select '[]'::jsonb$$;
 create function public.bf44_project_member(p_user uuid,p_project uuid,p_site uuid,p_org uuid) returns boolean language sql stable set search_path=public as $$ select exists(select 1 from bf_acl_user_projects where user_id=p_user and project_id=p_project and organization_id=p_org and is_active)$$;
 create function public.bf44_permission_keys(p_permission text) returns text[] language sql stable set search_path=public as $$ select array[p_permission]$$;
 create function private.bf48_test_member(p_user uuid,p_project uuid,p_site uuid,p_org uuid) returns boolean language sql stable set search_path=public as $$ select public.bf44_project_member(p_user,p_project,p_site,p_org)$$;
 grant usage on schema auth to authenticated;
 grant execute on function auth.uid(),auth.jwt() to authenticated;
 `)
 await db.exec(file('../sql/20261225_FACILITIES_LOGIN_ROLE_SESSION.sql'))
 await q('insert into auth.users(id) values($1),($2)',[user,other])
 await q("insert into bf_profiles(id,status,is_super_admin) values($1,'active',true),($2,'active',false)",[user,other])
 await q('insert into auth.sessions values($1,$5),($2,$5),($3,$5),($4,$5),($6,$7)',[s1,s2,s3,s4,user,otherSession,other])
 await q("insert into bf_organizations(id,name) values($1,'Zahran')",[org])
 await q('insert into bf_acl_user_organizations(user_id,organization_id) values($1,$2),($3,$2)',[user,org,other])
 await q("insert into bf35_projects(id,organization_id,client_id,name) values($1,$2,$3,'TEST project')",[project,org,client])
 await q("insert into bf_acl_user_projects(user_id,organization_id,project_id,module_code) values($1,$2,$3,'shared')",[user,org,project])
 await q("insert into bf_acl_organization_modules(organization_id,module_code) values($1,'shared')",[org])
 for(const [r,code,keys] of [[admin,'org_admin',['users.manage','facilities.inventory.view']],[supervisor,'maintenance_supervisor',['facilities.work_orders.view','facilities.ppm.view','facilities.work_orders.review']],[owner,'owner_rep',['projects.view','clients.view']],[expired,'technician',['facilities.ppm.execute']],[foreign,'viewer',['reports.view']]]){
  await q("insert into bf_acl_roles(id,role_code,module_code,role_name_ar,role_name_en) values($1,$2,'all',$2,$2)",[r,code])
  await q("insert into bf_acl_user_roles(user_id,organization_id,role_id,valid_until) values($1,$2,$3,$4)",[r===foreign?other:user,org,r,r===expired?'2000-01-01':null])
  for(const k of keys){
   await q("insert into bf_acl_permissions(permission_key,module_code) values($1,'shared')",[k])
   await q("insert into bf_acl_organization_permissions values($1,$2,true)",[org,k])
   await q("insert into bf_acl_role_permissions values($1,$2,true)",[r,k])
  }
 }
 await switchSession(s1)
 const key=r=>org+':'+r
 const before=await choose(null)
 assert.equal(before.selected_role,null)
 assert.equal(before.access,null)
 assert.deepEqual(new Set(before.options.map(x=>x.selection)),new Set([key(admin),key(supervisor),key(owner),'platform']))
 await assert.rejects(choose(key(expired)),/BAFM_ROLE_NOT_ASSIGNED/)
 await assert.rejects(choose(key(foreign)),/BAFM_ROLE_NOT_ASSIGNED/)
 const sup=await choose(key(supervisor))
 assert.equal(sup.access.super_admin,false)
 assert.equal(sup.access.roles.length,1)
 assert.equal(sup.selected_role.role_code,'maintenance_supervisor')
 assert.equal(await check('users.manage'),false)
 assert.equal(await check('facilities.work_orders.review'),true)
 assert.equal(await scalar('select public.bf_is_super_admin()'),false)
 assert.equal(await scalar('select public.bf_company_is_admin($1)',[org]),false)
 assert.equal(await scalar('select private.bf_spare_supervisor($1)',[org]),true)
 assert.equal(await scalar('select public.bf_acl_can_manage_org($1)',[org]),false)
 assert.equal(await scalar('select private.bf48_original_user_can($1,$2,$3,null)',[user,project,'users.manage']),false)
 const can=p=>hasFacilitiesPermission(sup.access.permissions,p,org)
 assert.equal(permitted(modules.find(m=>m.path==='/ppm'),can),true)
 assert.equal(permitted(modules.find(m=>m.path==='/inventory'),can),false)
 assert.equal((await choose(null)).selected_role.selection,key(supervisor))
 await assert.rejects(choose(key(admin)),/BAFM_ROLE_SESSION_LOCKED/)
 await switchSession(s2)
 assert.equal((await choose(null)).selected_role,null)
 const own=await choose(key(owner))
 const access={...own.access,role_assignments:own.access.roles}
 assert.equal(hasOwnerPortalAccess(access,org),true)
 assert.equal(ownerSetupAllowed(access,org,true),true)
 assert.equal(await check('users.manage'),false)
 assert.equal(await scalar('select private.bf_spare_supervisor($1)',[org]),false)
 await switchSession(s3)
 const adm=await choose(key(admin))
 assert.equal(adm.access.super_admin,false)
 assert.equal(await check('users.manage'),true)
 assert.equal(await check('facilities.work_orders.review'),false)
 assert.equal(await scalar('select public.bf_company_is_admin($1)',[org]),true)
 assert.equal(hasOwnerPortalAccess({...adm.access,role_assignments:adm.access.roles},org),false)
 await q('update bf_acl_user_roles set is_active=false where user_id=$1 and role_id=$2',[user,admin])
 assert.equal((await choose(null)).selected_role,null)
 assert.equal((await choose(null)).locked,true)
 assert.equal(await check('users.manage'),false)
 await switchSession(s4)
 assert.equal((await choose('platform')).access.super_admin,true)
 assert.equal(await scalar('select public.bf_is_super_admin()'),true)
 await switchSession(otherSession,other)
 assert.equal((await choose(null)).options.length,1)
 await assert.rejects(choose('platform'),/BAFM_ROLE_NOT_ASSIGNED/)
 await choose(key(foreign))
 assert.equal(await check('reports.view'),true)
 await db.exec('set role authenticated')
 await assert.rejects(q('select * from private.bf_fac_login_roles'),/permission denied/)
 assert.equal((await choose(null)).selected_role.role_code,'viewer')
 await db.exec('reset role')
 assert.equal(await scalar('select count(*)::int from bf_acl_user_roles'),5)
 }finally{await db.close()}
})

test('Login uses required dropdown and protected routes cannot render before role selection',()=>{
 const login=file('../src/pages/Login.jsx'),gate=file('../src/components/ProtectedRoute.jsx'),auth=file('../src/context/AuthContext.jsx')
 assert.match(login,/<select required value=\{selection\}/)
 assert.match(login,/disabled=\{busy\|\|!selection\}/)
 assert.match(gate,/!activeRole\|\|roleError/)
 assert.match(auth,/role\.options\?\.length===1/)
 assert.match(auth,/!roleState\.selected_role/)
})
