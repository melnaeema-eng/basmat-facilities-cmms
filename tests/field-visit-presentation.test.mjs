import test from 'node:test'
import assert from 'node:assert/strict'
import {fieldPersonName,fieldVisitState} from '../src/lib/fieldPresentation.js'
const data={visits:[{id:'v',technician_id:'u',status:'finished',finished_at:'2026-12-22T10:00:00Z'}],labor:[{visit_id:'v'}],evidence:[{status:'ready'}],requirements:{require_evidence:true}}
test('finished own visit advances without normal start',()=>{assert.equal(fieldVisitState(data,'u',true).mode,'finished');assert.deepEqual(fieldVisitState(data,'u',true).missing,[]);assert.equal(fieldVisitState(data,'other',true).mode,'start');assert.equal(fieldVisitState(data,'u',false).mode,'hidden');assert.equal(fieldVisitState(null,'u',true).mode,'hidden')})
test('open and missing evidence/labor',()=>{assert.equal(fieldVisitState({...data,visits:[...data.visits,{id:'v2',technician_id:'u',status:'open'}]},'u',true).mode,'active');assert.deepEqual(fieldVisitState({...data,labor:[],evidence:[]},'u',true).missing,['labor','evidence'])})
test('names only, no internal identifiers',()=>{assert.equal(fieldPersonName('u',[{id:'u',full_name:' Test Technician '}],'en'),'Test Technician');assert.equal(fieldPersonName('secret-uuid',[],'ar'),'الاسم غير متاح');assert.equal(fieldPersonName('secret-uuid',[],'en'),'Name unavailable')})
