import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {maintenanceAction,checklistFocus} from '../src/lib/maintenanceFocus.js'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('PPM job renders the exact actionable checklist anchor, and leaves historical review when following the next action',()=>{
 const source=read('src/pages/PPMDetails.jsx')
 const job=source.slice(source.indexOf("{kind==='job'&&<>"))
 assert.match(job,/key==='execute'&&executor\?<FocusSectionButton target=\{'ppm-checklist-'\+id\} lang=\{lang\} onNavigate=\{\(\)=>setReviewStep\(null\)\}/)
 assert.match(job,/className="facility-panel maintenance-focus-target" id=\{'ppm-checklist-'\+id\} tabIndex=\{-1\}/)
 const steps=[{id:'one',title_ar:'فحص السيور والمحامل'},{id:'two',title_ar:'التشغيل'}]
 const results=[]
 assert.equal(maintenanceAction({kind:'ppm',status:'in_progress',assigned:true,steps,results}).title,steps[0].title_ar)
 assert.equal(checklistFocus(steps,[{step_id:'one',result:'pass'}]).next.id,'two')
})
test('shared navigation opens collapsed ancestors, scrolls and focuses, and reports a missing target',()=>{
 const source=read('src/components/MaintenanceFocus.jsx')
 const code=source.slice(source.indexOf('export function focusMaintenanceSection('),source.indexOf('// A cross-page shortcut')).replace('export function','function')
 const calls=[],details={tagName:'DETAILS',open:false,parentElement:null}
 const element={parentElement:details,tabIndex:-1,hasAttribute:()=>true,scrollIntoView:opts=>calls.push(['scroll',opts]),focus:opts=>calls.push(['focus',opts])}
 const fn=new Function('document',code+';return focusMaintenanceSection')({getElementById:id=>id==='ppm-checklist-one'?element:null})
 assert.equal(fn('missing'),false)
 assert.equal(fn('ppm-checklist-one'),true)
 assert.equal(details.open,true)
 assert.deepEqual(calls,[['scroll',{behavior:'smooth',block:'start'}],['focus',{preventScroll:true}]])
})
test('corrective and closeout focus destinations are present',()=>{
 const corrective=read('src/pages/CorrectiveDetails.jsx')
 for(const target of ['request-actions','assignment-actions','work-actions','field-actions'])assert.ok(corrective.includes("id={'"+target+"-'+id}"),target)
 assert.ok(read('src/pages/MaintenanceDossier.jsx').includes("id={'cycle-approval-'+id}"))
})
