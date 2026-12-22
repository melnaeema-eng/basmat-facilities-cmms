import test from 'node:test'
import assert from 'node:assert/strict'
import {modules,permitted} from '../src/config/modules.js'
import {readCompanyReadiness} from '../src/lib/companyReadiness.js'
import {hasFacilitiesPermission} from '../src/lib/facilitiesPermissions.js'
test('site viewer opens internal locations without gaining management permissions',()=>{
 const rows=[{organization_id:'a',permission_key:'sites.view'}]
 const can=(key,org='a')=>hasFacilitiesPermission(rows,key,org)
 const mod=modules.find(m=>m.path==='/locations')
 assert.equal(permitted(mod,k=>can(k,'a')),true)
 assert.equal(permitted(mod,k=>can(k,'b')),false)
 assert.equal(can('locations.manage'),false)
 assert.equal(permitted(mod,()=>false),false)
})
test('readiness counts buildings for an authorized site viewer only in selected company',async()=>{
 let calls=[]
 const client={from(table){return {select(){return this},eq(k,v){calls.push([table,k,v]);return this},then(resolve){resolve({count:1,error:null})}}}}
 const result=await readCompanyReadiness(client,'a',(key,org)=>key==='sites.view'&&org==='a')
 assert.equal(result.find(r=>r.key==='buildings').count,1)
 assert.ok(calls.some(c=>c[0]==='bf_buildings'&&c[1]==='organization_id'&&c[2]==='a'))
 const denied=await readCompanyReadiness(client,'b',()=>false)
 assert.equal(denied.find(r=>r.key==='buildings').count,null)
})
