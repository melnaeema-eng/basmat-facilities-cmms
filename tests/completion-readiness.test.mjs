import test from 'node:test'
import assert from 'node:assert/strict'
import {visibleMaterialBlockers,materialBlockerMessage,reportDraftOnRefresh} from '../src/lib/completionReadiness.js'
import {translateSystemMessage as translate} from '../src/i18n/systemMessages.js'
test('actual submitted material blocks completion and identifies independent review',()=>{
 const data={can_approve:true,requests:[{id:'a',number:'AMR-2026-000010',status:'submitted',own:true},{id:'b',status:'closed'},{id:'c',number:'AMR-2026-000011',status:'approved',purchase:{number:'PR-2026-000001',status:'submitted'}}]}
 const blocks=visibleMaterialBlockers(data);assert.equal(blocks.length,2);assert.equal(blocks[0].needsIndependentReview,true)
 assert.match(materialBlockerMessage(blocks[0],'ar'),/AMR-2026-000010.*مشرف/);assert.match(materialBlockerMessage(blocks[1],'en'),/PR-2026-000001/)
 assert.deepEqual(visibleMaterialBlockers({requests:[{status:'closed'},{status:'rejected'},{status:'cancelled'}]}),[])
 assert.equal(visibleMaterialBlockers({can_approve:true,requests:[{status:'submitted',own:false} ]})[0].needsIndependentReview,false)
})
test('known bilingual database rejection retains material or purchase reference',()=>{
 const msg={message:'سوِّ طلب المواد AMR-2026-000010 وسجّل الاستهلاك أو الإرجاع ثم أغلق الطلب. / Resolve material request AMR-2026-000010 and close it before proceeding.'}
 assert.match(translate(msg,'ar'),/AMR-2026-000010/);assert.doesNotMatch(translate(msg,'ar'),/Resolve/)
 assert.match(translate(msg,'en'),/AMR-2026-000010/);assert.doesNotMatch(translate(msg,'en'),/[\u0600-\u06ff]/)
 assert.match(translate({message:'Complete purchasing and receipt for PR-2026-000001 before completing, approving or closing the work order.'},'ar'),/PR-2026-000001/)
})
test('same active order keeps unsaved report during inventory refresh, different order resets',()=>{
 const draft={diagnosis:'entered',work_performed:'saved locally'};const row={status:'in_progress',diagnosis:'database'}
 assert.equal(reportDraftOnRefresh(draft,row,true),draft);assert.equal(reportDraftOnRefresh({},row,false).diagnosis,'database')
 assert.equal(reportDraftOnRefresh(draft,{status:'completed',diagnosis:'final'},true).diagnosis,'final')
})
