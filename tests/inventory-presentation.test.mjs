import test from 'node:test'
import assert from 'node:assert/strict'
import {inventoryUnitLabel} from '../src/lib/inventoryUnitLabel.js'
import {inventoryDict} from '../src/lib/inventoryLanguage.js'
import {advancedStockDict} from '../src/lib/advancedStockLanguage.js'
import {procurementDict} from '../src/lib/procurementLanguage.js'
test('Unit codes localize without rewriting custom units',()=>{
 assert.equal(inventoryUnitLabel('each','ar'),'قطعة')
 assert.equal(inventoryUnitLabel('قطعة','en'),'Each')
 assert.equal(inventoryUnitLabel('KG','ar'),'كيلوغرام')
 assert.equal(inventoryUnitLabel('Custom-42','ar'),'Custom-42')
 assert.equal(inventoryUnitLabel(null,'ar'),'—')
})
test('Stock explanations remain distinct and omit internal sprint terminology',()=>{
 for(const lang of ['ar','en']){
  for(const value of [inventoryDict[lang].inventoryBalanceNotice,advancedStockDict[lang].stockNotice,procurementDict[lang].procurementStockNotice]){
   assert.ok(value);assert.doesNotMatch(value,/Sprint/i)
  }
  assert.notEqual(inventoryDict[lang].inventoryBalanceNotice,advancedStockDict[lang].stockNotice)
 }
})
