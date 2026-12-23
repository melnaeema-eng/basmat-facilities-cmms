import {test} from 'node:test'
import assert from 'node:assert/strict'
import {activityAction,activityActor,activityQuantity,activityDate,activityPart,loadActivityNames} from '../src/lib/stockActivity.js'
const actor='20d977dd-4b06-408d-b9d1-dd57f841c682'
const event={action:'add_line',actor_id:actor,quantity:null,details:{part_id:'p',quantity:'1'}}
test('historical add_line renders human labels and requested quantity, not zero',()=>{
 assert.equal(activityAction(event,'ar'),'إضافة أو تحديث بند')
 assert.equal(activityAction(event,'en'),'Add or update item')
 assert.equal(activityQuantity(event,'ar'),'1')
 assert.equal(activityQuantity({action:'approve',quantity:null},'ar'),null)
 assert.equal(activityQuantity({action:'issue',quantity:2.5},'en'),'2.5')
 assert.equal(activityPart(event,[{id:'p',sku:'PART-000017',name_ar:'فلتر'}],[],'ar'),'PART-000017 · فلتر')
})
test('only readable actor names are rendered and timezone is Riyadh',()=>{
 assert.equal(activityActor(event,{[actor]:'testzhran'},'ar'),'testzhran')
 assert.equal(activityActor(event,{[actor]:actor},'ar'),'اسم المستخدم غير متاح')
 assert.ok(activityDate('2026-12-22T15:43:54Z','en').includes('18:43:54'))
})
test('actor lookup reads only visible event references and is resilient to denied lookups',async()=>{
 const client={from:table=>({select:columns=>({in:async(key,ids)=>{
 assert.equal(table,'bf_profiles');assert.equal(columns,'id,full_name');assert.equal(key,'id');assert.deepEqual(ids,[actor])
 return {data:[{id:actor,full_name:'testzhran'}]}
 }})})}
 assert.deepEqual(await loadActivityNames([event,event],client),{[actor]:'testzhran'})
 assert.deepEqual(await loadActivityNames([event],{from:()=>{throw Error('denied')}}),{})
})
