import {test} from 'node:test'
import assert from 'node:assert/strict'
import {materialWorkflow,eligibleLots,allocationActions} from '../src/lib/materialWorkflow.js'
const line={id:'l',part_id:'p',owner_client_id:null,quantity:1,reserved_qty:0,issued_qty:0}
const lot={id:'s',part_id:'p',organization_id:'org',owner_client_id:null,quantity:15,reserved:0}
const row={status:'approved',organization_id:'org',created_by:'requester'}
const base={row,lines:[line],allocations:[],lots:[lot],today:'2026-12-23',manager:true,approver:true,executor:true,userId:'manager'}
test('requires independent approval',()=>{
 assert.equal(materialWorkflow({...base,row:{...row,status:'submitted'},userId:'requester'}).allowed,false)
 assert.equal(materialWorkflow({...base,row:{...row,status:'submitted'}}).step,'approve')
})
test('empty, expired, depleted and other-owner lots cannot reserve',()=>{
 const lots=[{...lot,expires_on:'2026-12-22'},{...lot,reserved:15},{...lot,owner_client_id:'owner'},{...lot,organization_id:'other'}]
 assert.equal(eligibleLots(lots,line,'org',base.today).length,0)
 assert.equal(materialWorkflow({...base,lots}).step,'stock_missing')
})
test('reserve, issue, receive, settle, close sequence',()=>{
 assert.equal(materialWorkflow(base).step,'reserve')
 const a={id:'a',reserved_qty:1,issued_qty:0,received_qty:0,consumed_qty:0}
 assert.equal(materialWorkflow({...base,allocations:[a]}).step,'issue')
 const issued={...a,reserved_qty:0,issued_qty:1}
 assert.equal(materialWorkflow({...base,allocations:[issued]}).step,'receive')
 const received={...issued,received_qty:1}
 assert.equal(materialWorkflow({...base,allocations:[received]}).step,'consume')
 assert.equal(materialWorkflow({...base,lines:[{...line,issued_qty:1}],allocations:[{...received,consumed_qty:1}]}).step,'close')
 assert.equal(materialWorkflow({...base,row:{...row,status:'closed'}}).target,null)
})
test('return reconciles custody; only authorized users can act',()=>{
 const a={id:'a',issued_qty:1,received_qty:1,returned_received_qty:1}
 assert.equal(materialWorkflow({...base,lines:[{...line,issued_qty:1}],allocations:[a]}).step,'close')
 assert.deepEqual(allocationActions(a,{manager:true,executor:true}),[])
 assert.deepEqual(allocationActions({...a,reserved_qty:1},{manager:false,executor:true}),[])
 assert.equal(materialWorkflow({...base,manager:false}).allowed,false)
})
test('partial lot shortage remains visible',()=>{
 const a={id:'a',issued_qty:0.5,received_qty:0.5,consumed_qty:0.5}
 assert.equal(materialWorkflow({...base,lots:[],lines:[{...line,issued_qty:0.5}],allocations:[a]}).step,'stock_missing')
})
test('each live workflow target identifies the corresponding form',async()=>{
 const {readFile}=await import('node:fs/promises')
 const page=await readFile(new URL('../src/pages/AdvancedStockDetails.jsx',import.meta.url),'utf8')
 const procurement=await readFile(new URL('../src/pages/Procurement.jsx',import.meta.url),'utf8')
 for(const id of ['material-add','material-actions','material-reserve-','material-allocation-'])assert.ok(page.includes(id))
 assert.ok(page.includes('scrollIntoView'))
 assert.ok(page.includes('returnRequest='))
 assert.ok(procurement.includes("'/advanced-stock/'+returnRequest"))
 assert.ok(procurement.includes("params.get('tab')==='stock'"))
})
