import test from 'node:test'
import assert from 'node:assert/strict'
import {readLocationData,locationRows} from '../src/lib/locationData.js'
test('location workspace loads only company-scoped hierarchy and metadata',async()=>{
 const calls=[]
 const client={from(table){const query={select(){return this},eq(key,id){calls.push([table,key,id]);return this},order(){return this},range(){return Promise.resolve({data:table==='bf_buildings'?[{id:'b',organization_id:'a'},{id:'other',organization_id:'b'}]:[],error:null})}};return query}}
 const data=await readLocationData(client,'a')
 assert.deepEqual(data.buildings,[{id:'b',organization_id:'a'}])
 assert.deepEqual(Object.keys(data).sort(),['buildings','clients','floors','organizations','rooms','sites','zones'])
 assert.ok(calls.every(c=>c[2]==='a'))
 assert.ok(!calls.some(c=>['bf_assets','bf_contracts'].includes(c[0])))
 assert.deepEqual(locationRows(null,'sites'),[])
 assert.deepEqual(locationRows({},'floors'),[])
 assert.deepEqual(locationRows({rooms:null},'rooms'),[])
})
test('rejects unscoped access and reports query failures rather than showing an empty hierarchy',async()=>{
 await assert.rejects(readLocationData({},''),/company/)
 const error=new Error('denied')
 const client={from(){return {select(){return this},eq(){return this},order(){return this},range(){return Promise.resolve({error})}}}}
 await assert.rejects(readLocationData(client,'a'),/denied/)
})
