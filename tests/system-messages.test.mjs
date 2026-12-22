import test from 'node:test'
import assert from 'node:assert/strict'
import {createMessageTranslator,translateSystemMessage as translate} from '../src/i18n/systemMessages.js'
import {notificationBody} from '../src/lib/notificationPresentation.js'

test('preventive and corrective execution refusals identify the correct maintenance type in both languages',()=>{
 for(const [message,ar,en] of [
  ['Assignee lacks execution permission',/الوقائية/,/preventive maintenance/],
  ['Technician lacks PPM execution permission',/الوقائية/,/Preventive maintenance/],
  ['Technician lacks corrective execution permission',/التصحيحية/,/corrective maintenance/],
  ['Project work order creation permission required',/أمر العمل/,/work order/],
 ]){
  const error=Object.freeze({code:'P0001',message})
  assert.match(translate(error,'ar'),ar)
  assert.match(translate(error,'en'),en)
  assert.equal(error.message,message)
  assert.equal(error.code,'P0001')
 }
})
test('Supabase codes and technical messages produce readable errors without exposing details',()=>{
 const error={code:'PGRST116',message:'Cannot coerce the result to a single JSON object',details:'internal data'}
 assert.match(translate(error,'ar'),/سجل واحد/)
 assert.match(translate(error,'en'),/single matching record/)
 for(const code of ['42501','23505','23503','23502','23514','22P02','PGRST202','PGRST204','PGRST301','42883','42P01']){
  const raw={code,message:'technical details should not surface'}
  assert.match(translate(raw,'ar'),/[\u0600-\u06ff]/)
  assert.doesNotMatch(translate(raw,'en'),/technical details|[\u0600-\u06ff]/)
 }
 assert.match(translate(new Error('Invalid login credentials'),'ar'),/كلمة المرور/)
 assert.match(translate(new Error('Failed to fetch'),'en'),/connect/)
 assert.doesNotMatch(translate(new Error('unknown internal SQL error'),'en'),/SQL/)
})
test('existing success messages follow the currently selected language',()=>{
 const localize=createMessageTranslator([{ar:{saved:'تم الحفظ بنجاح'},en:{saved:'Saved successfully'}}])
 assert.equal(localize('Saved successfully','ar','success'),'تم الحفظ بنجاح')
 assert.equal(localize('تم الحفظ بنجاح','en','success'),'Saved successfully')
 assert.equal(localize('','ar'),'')
 assert.match(localize('unmapped warning','ar','warning'),/[\u0600-\u06ff]/)
})
test('system-generated notification dates are translated without changing user notes',()=>{
 const item={kind:'ppm_due',body:'PPM due 2026-12-22'}
 assert.equal(notificationBody(item,'ar'),'موعد الصيانة الوقائية: 2026-12-22')
 assert.equal(notificationBody(item,'en'),'Preventive maintenance due: 2026-12-22')
 assert.equal(notificationBody({kind:'approval_pending',body:'ملاحظات المراجع'},'en'),'ملاحظات المراجع')
})
