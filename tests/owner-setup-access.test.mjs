import test from 'node:test'
import assert from 'node:assert/strict'
import {ownerSetupAllowed} from '../src/lib/companyWorkspace.js'
import {modules,permitted} from '../src/config/modules.js'
const access={organizations:[{id:'z',status:'active'},{id:'other',status:'active'}],projects:[{organization_id:'z',client_id:'owner',status:'active'}],role_assignments:[{organization_id:'z',role_code:'org_admin'}]}
test('company administrator with all permissions is not an owner',()=>{
 assert.equal(ownerSetupAllowed(access,'z',true),false)
 assert.equal(ownerSetupAllowed({...access,super_admin:true},'z',true),false)
})
test('owner role needs active membership, scoped project and underlying permission',()=>{
 const owner={...access,role_assignments:[{organization_id:'z',role_code:'owner_rep'}]}
 assert.equal(ownerSetupAllowed(owner,'z',true),true)
 assert.equal(ownerSetupAllowed(owner,'other',true),false)
 assert.equal(ownerSetupAllowed(owner,null,true),false)
 assert.equal(ownerSetupAllowed(owner,'z',false),false)
 assert.equal(ownerSetupAllowed({...owner,organizations:[{id:'z',status:'inactive'}]},'z',true),false)
})
test('only setup routes use owner-specific permission; stock and maintenance remain independent',()=>{
 for(const path of ['/owners','/project-setup','/enterprise-structure']){
  const route=modules.find(m=>m.path===path)
  assert.equal(route.permission.startsWith('owner-setup:'),true)
  assert.equal(permitted(route,k=>!k.startsWith('owner-setup:')),false)
 }
 for(const path of ['/ppm','/corrective','/inventory','/contracts','/statements']){
  assert.equal(permitted(modules.find(m=>m.path===path),k=>!k.startsWith('owner-setup:')),true)
 }
})
