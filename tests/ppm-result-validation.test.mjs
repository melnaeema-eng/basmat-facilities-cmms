import test from 'node:test'
import assert from 'node:assert/strict'
import {validatePPMResult} from '../src/lib/ppmResultValidation.js'
import {translateSystemMessage} from '../src/i18n/systemMessages.js'
const textStep={required:true,response_type:'text'}
test('text step cannot pass with blank or whitespace-only observations',()=>{
 for(const comment of ['', '  ', 'a'])assert.equal(validatePPMResult(textStep,{result:'pass',comment}),'Text response required')
 assert.equal(validatePPMResult(textStep,{result:'pass',comment:'Actual measurements recorded'}),null)
})
test('reading accepts zero and enforces limits for pass only',()=>{
 const step={required:true,response_type:'reading',min_value:0,max_value:10}
 assert.equal(validatePPMResult(step,{result:'pass',reading:''}),'Reading required')
 assert.equal(validatePPMResult(step,{result:'pass',reading:0}),null)
 assert.equal(validatePPMResult(step,{result:'pass',reading:11}),'Reading outside limits cannot pass')
 assert.equal(validatePPMResult(step,{result:'fail',reading:11,comment:'Out of range'}),null)
})
test('failure and N/A require justification; required N/A is rejected',()=>{
 assert.equal(validatePPMResult({required:true,response_type:'pass_fail'},{result:'fail',comment:''}),'Failure requires details')
 assert.equal(validatePPMResult(textStep,{result:'na',comment:'Not applicable'}),'Required step cannot be marked N/A')
 assert.equal(validatePPMResult({...textStep,required:false},{result:'na',comment:'no'}),'N/A requires justification')
 assert.equal(validatePPMResult({...textStep,required:false},{result:'na',comment:'Not applicable'}),null)
})
test('server Text response required has precise localized errors',()=>{
 const e={message:'Text response required',code:'P0001'}
 assert.match(translateSystemMessage(e,'ar'),/القياسات الفعلية/)
 assert.match(translateSystemMessage(e,'en'),/actual text result or measurements/)
})
