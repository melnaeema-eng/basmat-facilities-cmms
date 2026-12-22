import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {hasFacilitiesPermission} from '../src/lib/facilitiesPermissions.js'
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const migration=readFileSync(new URL('../sql/20261222_LOCATION_PERMISSION_CATALOG.sql',import.meta.url),'utf8')
test('Internal location permissions are delegable without adding any role grants, respect company entitlements and return assigned site names',async()=>{
 const db=new PGlite(),q=(s,p=[])=>db.query(s,p)
 const [org,other,user,role,project,site]=Array.from({length:6},(_,i)=>id(i+1))
 try{
 await db.exec(`
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 create table bf_acl_permissions(permission_key text primary key,module_code text,description_ar text,description_en text,is_active boolean);
 create table bf_acl_organization_permissions(organization_id uuid,permission_key text,is_allowed boolean,primary key(organization_id,permission_key));
 create table bf_acl_user_organizations(user_id uuid,organization_id uuid,is_active boolean);
 create table bf_organizations(id uuid,name text,name_ar text,name_en text,code text);
 create table bf_acl_roles(id uuid,role_code text,role_name_ar text,role_name_en text,module_code text,is_active boolean);
 create table bf_acl_role_permissions(role_id uuid,permission_key text,is_allowed boolean);
 create table bf_acl_user_roles(user_id uuid,organization_id uuid,role_id uuid,is_active boolean,valid_from date,valid_until date);
 create table bf35_projects(id uuid,organization_id uuid,client_id uuid,project_code text,name text,status text);
 create table bf_acl_user_projects(user_id uuid,organization_id uuid,project_id uuid,site_id uuid,discipline_code text,module_code text,is_active boolean,valid_from date,valid_until date);
 create table bf_sites(id uuid,organization_id uuid,name text);
 create function bf_acl_is_super_user(u uuid) returns boolean language sql as $$select false$$;
 create function bf_is_super_admin() returns boolean language sql as $$select false$$;
 create function bf_acl_has_permission(o uuid,k text,u uuid) returns boolean language sql stable set search_path=public as $$select exists(select 1 from bf_acl_organization_permissions op join bf_acl_role_permissions rp on rp.permission_key=op.permission_key and rp.is_allowed join bf_acl_user_roles ur on ur.role_id=rp.role_id and ur.organization_id=op.organization_id where op.organization_id=o and op.permission_key=k and op.is_allowed and ur.user_id=u and ur.is_active)$$;
 `)
 await q("insert into bf_acl_organization_permissions values($1,'sites.view',true),($1,'sites.manage',true),($2,'sites.view',true),($2,'sites.manage',false)",[org,other])
 await q("insert into bf_organizations values($1,'Company','شركة','Company','ORG')",[org])
 await q("insert into bf_acl_user_organizations values($1,$2,true)",[user,org])
 await q("insert into bf_acl_roles values($1,'custom','دور','Role','shared',true)",[role])
 await q("insert into bf_acl_user_roles values($1,$2,$3,true,null,null)",[user,org,role])
 await q("insert into bf35_projects values($1,$2,null,'P1','Project','active')",[project,org])
 await q("insert into bf_sites values($1,$2,'Dammam')",[site,org])
 await q("insert into bf_acl_user_projects values($1,$2,$3,$4,null,'shared',true,null,null)",[user,org,project,site])
 await q("select set_config('test.user',$1,false)",[user])
 await db.exec(migration)
 assert.equal((await q("select count(*)::int n from bf_acl_role_permissions")).rows[0].n,0)
 assert.equal((await q("select count(*)::int n from bf_acl_permissions where permission_key like 'locations.%'")).rows[0].n,2)
 assert.equal((await q("select is_allowed from bf_acl_organization_permissions where organization_id=$1 and permission_key='locations.manage'",[other])).rows[0].is_allowed,false)
 const can=async key=>(await q('select bf_acl_legacy_can($1,$2,$3) ok',[org,key,user])).rows[0].ok
 assert.equal(await can('locations.manage'),false);assert.equal(await can('locations.view'),false)
 await q("insert into bf_acl_role_permissions values($1,'locations.manage',true)",[role])
 assert.equal(await can('locations.manage'),true);assert.equal(await can('locations.view'),true)
 assert.equal((await q('select bf_acl_my_context() context')).rows[0].context.projects[0].site_name,'Dammam')
 await db.exec(migration)
 assert.equal((await q("select count(*)::int n from bf_acl_role_permissions")).rows[0].n,1)
 }finally{await db.close()}
})
test('Frontend location viewing follows explicit manage permission without granting manage from site or asset roles',()=>{
 assert.equal(hasFacilitiesPermission([{organization_id:'a',permission_key:'locations.manage'}],'locations.view','a'),true)
 for(const k of ['sites.manage','facilities.assets.manage','locations.view'])assert.equal(hasFacilitiesPermission([{organization_id:'a',permission_key:k}],'locations.manage','a'),false)
 assert.equal(hasFacilitiesPermission([{organization_id:'a',permission_key:'locations.manage'}],'locations.view','b'),false)
})
