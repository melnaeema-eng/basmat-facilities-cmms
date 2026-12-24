import test from 'node:test'
import assert from 'node:assert/strict'
import {readCompanyReadiness,readinessChecks,summarizeReadiness,readinessLink,readinessReturn,canViewCompanyReadiness} from '../src/lib/companyReadiness.js'
test('checks use only the selected company, and unavailable is distinct from missing',async()=>{
 const calls=[]
 const client={from(table){const call={table,filters:{}};calls.push(call);return {select(column,options){assert.equal(options.head,true);return this},eq(k,v){call.filters[k]=v;return this},then(resolve){resolve(table==='bf_inv_parts'?{error:{message:'denied'}}:{count:table==='bf_inv_warehouses'?0:2})}}}}
 const rows=await readCompanyReadiness(client,'company-a',key=>key==='inventory.view')
 assert.equal(calls.length,3);assert.ok(calls.every(c=>c.filters.organization_id==='company-a'))
 assert.equal(rows.find(r=>r.key==='warehouses').count,0)
 assert.equal(rows.find(r=>r.key==='parts').count,null)
 assert.deepEqual(summarizeReadiness(rows),{present:1,missing:1,unknown:readinessChecks.length-2})
 assert.deepEqual(await readCompanyReadiness(client,'',()=>true),[])
})
test('links preserve a known return route and reject external redirects',()=>{
 assert.equal(readinessLink('/inventory?tab=warehouses','/project-setup'),'/inventory?tab=warehouses&readinessReturn=%2Fproject-setup')
 assert.equal(readinessReturn('?readinessReturn=%2Fproject-setup'),'/project-setup')
 assert.equal(readinessReturn('?readinessReturn=https://example.com'),null)
 assert.equal(readinessReturn('?readinessReturn=//example.com'),null)
})

test('readiness is exclusive to the selected owner role within its company',()=>{
 const role=role_code=>({role_code,organization_id:'company-a'})
 assert.equal(canViewCompanyReadiness(role('owner_rep'),'company-a'),true)
 for(const code of ['org_admin','maintenance_supervisor','technician','storekeeper','facility_manager','super_admin']){
  assert.equal(canViewCompanyReadiness(role(code),'company-a'),false)
 }
 assert.equal(canViewCompanyReadiness(role('owner_rep'),'company-b'),false)
 assert.equal(canViewCompanyReadiness(null,'company-a'),false)
 assert.equal(canViewCompanyReadiness(role('owner_rep'),null),false)
})
