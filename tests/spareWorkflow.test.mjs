import test from 'node:test'
import assert from 'node:assert/strict'
import {spareWorkflow,stockEventLabel} from '../src/lib/spareWorkflow.js'
const line=(changes={})=>({id:'L',sku:'P',quantity:2,available:0,reserved_qty:0,issued_qty:0,received_qty:0,consumed_qty:0,returned_received_qty:0,returned_unreceived_qty:0,...changes})
test('spare workflow follows approval, shortage, purchase, issue, receipt, consumption and closure',()=>{
 const approved={status:'approved'}
 assert.equal(spareWorkflow({status:'submitted'},[]).stage,'add_line')
 assert.equal(spareWorkflow({status:'submitted'},[line()]).stage,'review')
 assert.equal(spareWorkflow(approved,[line()]).stage,'purchase')
 assert.equal(spareWorkflow({...approved,purchase:{status:'submitted'}},[line()]).stage,'purchase_wait')
 assert.equal(spareWorkflow(approved,[line({available:2})]).stage,'issue')
 assert.equal(spareWorkflow(approved,[line({issued_qty:2})]).stage,'receive')
 assert.equal(spareWorkflow(approved,[line({issued_qty:2,received_qty:2})]).stage,'consume')
 assert.equal(spareWorkflow(approved,[line({issued_qty:2,received_qty:2,consumed_qty:1,returned_received_qty:1})]).stage,'close')
 assert.equal(spareWorkflow({status:'closed'},[line()]).stage,'closed')
 assert.equal(spareWorkflow(approved,[{quantity:1}]).stage,'check_stock')
 assert.equal(stockEventLabel('add_line','ar'),'إضافة صنف')
})
