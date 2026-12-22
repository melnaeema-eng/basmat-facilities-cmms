import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const migration=readFileSync(new URL('../sql/20261222_ASSET_INLINE_LOCATION.sql',import.meta.url),'utf8')
test('Asset location quick-add: allowed within persisted site, duplicate-safe, refuses crossing scope and unauthorized user',async()=>{
 const db=new PGlite(),q=(s,p=[])=>db.query(s,p)
 const [org,other,owner,site,site2,asset,asset2,manager,viewer,otherManager]=Array.from({length:10},(_,i)=>id(i+1))
 try{
 await db.exec(`
 create schema auth; create role anon; create role authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 create table bf_profiles(id uuid primary key,status text);
 create table bf_acl_user_organizations(user_id uuid,organization_id uuid,is_active boolean);
 create table acl(user_id uuid,organization_id uuid,permission text);
 create function bf_acl_has_permission(o uuid,k text,u uuid) returns boolean language sql stable set search_path=public as $$select exists(select 1 from acl where user_id=u and organization_id=o and permission=k)$$;
 create function bf_can(o uuid,k text) returns boolean language sql stable set search_path=public as $$select k='assets.manage' and bf_acl_has_permission(o,'facilities.assets.manage',auth.uid())$$;
 create table bf_sites(id uuid primary key,organization_id uuid,client_id uuid,status text);
 create table bf_assets(id uuid primary key,organization_id uuid,client_id uuid,site_id uuid,status text);
 create table bf_buildings(id uuid default gen_random_uuid() primary key,organization_id uuid,site_id uuid,name text,name_ar text,name_en text,status text,created_at timestamptz default now());
 create table bf_floors(id uuid default gen_random_uuid() primary key,organization_id uuid,site_id uuid,building_id uuid,name text,name_ar text,name_en text,level_no integer,status text,created_at timestamptz default now());
 create table bf_zones(id uuid default gen_random_uuid() primary key,organization_id uuid,site_id uuid,floor_id uuid,name text,name_ar text,name_en text,status text,created_at timestamptz default now());
 create table bf_rooms(id uuid default gen_random_uuid() primary key,organization_id uuid,site_id uuid,zone_id uuid,name text,name_ar text,name_en text,status text,created_at timestamptz default now());
 `)
 for(const u of [manager,viewer,otherManager])await q("insert into bf_profiles values($1,'active')",[u])
 await q("insert into bf_acl_user_organizations values($1,$4,true),($2,$4,true),($3,$5,true)",[manager,viewer,otherManager,org,other])
 await q("insert into acl values($1,$3,'facilities.assets.manage'),($2,$4,'facilities.assets.manage')",[manager,otherManager,org,other])
 await q("insert into bf_sites values($1,$3,$5,'active'),($2,$4,$5,'active')",[site,site2,org,other,owner])
 await q("insert into bf_assets values($1,$3,$5,$6,'active'),($2,$4,$5,$7,'active')",[asset,asset2,org,other,owner,site,site2])
 await db.exec(migration)
 const user=u=>q("select set_config('test.user',$1,false)",[u])
 const call=async(a=asset,k='check',p=null,ar=null,en=null,no=null)=>(await q("select bf_asset_inline_location($1,$2,$3,$4,$5,$6) result",[a,k,p,ar,en,no])).rows[0].result
 await user(manager);assert.deepEqual(await call(),{allowed:true})
 const b=await call(asset,'buildings',site,'المبنى الأول','Building 1')
 assert.equal(b.site_id,site)
 assert.equal((await call(asset,'buildings',site,'المبنى الأول','Building 1')).id,b.id)
 const f=await call(asset,'floors',b.id,null,'Ground floor',0);assert.equal(f.building_id,b.id)
 const z=await call(asset,'zones',f.id,'المنطقة أ',null)
 const r=await call(asset,'rooms',z.id,'غرفة 1','Room 1');assert.equal(r.zone_id,z.id)
 await assert.rejects(call(asset,'buildings',site2,'Other site'),/outside/)
 await assert.rejects(call(asset2,'buildings',site2,'Other company'),/permission/)
 await assert.rejects(call(asset,'rooms',b.id,'Invalid parent'),/outside/)
 await q("update bf_buildings set status='inactive' where id=$1",[b.id])
 await assert.rejects(call(asset,'buildings',site,'المبنى الأول'),/inactive/)
 await assert.rejects(call(asset,'zones',f.id,'Invalid ancestor'),/outside/)
 await user(viewer);await assert.rejects(call(asset,'buildings',site,'Unauthorized'),/permission/)
 await user(otherManager);await assert.rejects(call(asset,'buildings',site,'Unauthorized'),/permission/)
 await user(manager);await q("update bf_acl_user_organizations set is_active=false where user_id=$1",[manager])
 await assert.rejects(call(),/permission/)
 assert.equal((await q("select count(*)::int n from bf_buildings")).rows[0].n,1)
 assert.equal((await q("select has_function_privilege('anon','bf_asset_inline_location(uuid,text,uuid,text,text,integer)','execute') ok")).rows[0].ok,false)
 }finally{await db.close()}
})
