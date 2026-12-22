import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
const patch=readFileSync(new URL('../sql/20261222_CONTRACT_MANAGE_ACL.sql',import.meta.url),'utf8')
test('contract ACL bridge honors only existing company-scoped grant and preserves other permission mappings',async()=>{
 const db=new PGlite();try{
 await db.exec(`create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table public.grants(org uuid,user_id uuid,permission text);
 create function public.bf_acl_has_permission(o uuid,p text,u uuid) returns boolean language sql stable as $$select exists(select 1 from public.grants where org=o and user_id=u and permission=p)$$;
 create function public.bf_acl_legacy_can(o uuid,p text,u uuid) returns boolean language sql stable as $$select p='corrective.view' and u is not null$$;
 create function public.bf_can(p_org uuid,p_permission text) returns boolean language sql stable security definer set search_path='' as $$ select case lower(coalesce(p_permission,'')) when 'contracts.view' then public.bf_acl_has_permission(p_org,'contracts.view',auth.uid()) else public.bf_acl_legacy_can(p_org,p_permission,auth.uid()) end; $$;
 insert into public.grants values('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','contracts.manage'),('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','contracts.view'),('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','contracts.view');
 create role authenticated;
 create table public.bf_contracts(id int,organization_id uuid,sla_targets jsonb);
 insert into public.bf_contracts values(1,'00000000-0000-0000-0000-000000000001','{}'),(2,'00000000-0000-0000-0000-000000000004','{}');
 alter table public.bf_contracts enable row level security;
 grant select,update on public.bf_contracts to authenticated;
 grant usage on schema auth to authenticated;
 create policy read_contract on public.bf_contracts for select to authenticated using(public.bf_can(organization_id,'contracts.view'));
 create policy write_contract on public.bf_contracts for update to authenticated using(public.bf_can(organization_id,'contracts.manage')) with check(public.bf_can(organization_id,'contracts.manage'));
 `);
 const actor=async n=>db.query("select set_config('test.uid',$1,false)",[n?'00000000-0000-0000-0000-00000000000'+n:'']);
 const allowed=async(p='contracts.manage')=>(await db.query("select public.bf_can('00000000-0000-0000-0000-000000000001',$1) as ok",[p])).rows[0].ok;
 await actor(2);assert.equal(await allowed(),false);
 await db.exec(patch);await db.exec(patch);
 await actor(2);assert.equal(await allowed(),true);assert.equal(await allowed('contracts.view'),true);assert.equal(await allowed('corrective.view'),true);
 await db.exec('set role authenticated');
 let result=await db.query("update public.bf_contracts set sla_targets=$1::jsonb where id=1 returning id",[JSON.stringify({P1:{response:30,completion:60}})]);assert.equal(result.rows.length,1);
 result=await db.query("update public.bf_contracts set sla_targets='{}' where id=2 returning id");assert.equal(result.rows.length,0);
 await actor(3);assert.equal(await allowed(),false);assert.equal(await allowed('contracts.view'),true);
 result=await db.query("update public.bf_contracts set sla_targets='{}' where id=1 returning id");assert.equal(result.rows.length,0);
 await actor(0);assert.equal(await allowed(),false);
 }finally{await db.close()}
})
