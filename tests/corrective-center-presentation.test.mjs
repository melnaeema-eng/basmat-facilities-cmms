import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {correctiveDict} from '../src/lib/correctiveLanguage.js'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('Corrective action labels are uniquely scoped and both dialog and button use them',()=>{const s=read('src/pages/Corrective.jsx');assert.equal(correctiveDict.ar.correctiveNewRequest,'طلب صيانة جديد');assert.equal(correctiveDict.en.correctiveNewWorkOrder,'New work order');assert.equal(s.split("t(tab==='request'?'correctiveNewRequest':'correctiveNewWorkOrder')").length-1,2)})
test('Request summaries distinguish submitted and triaged, keep selected numbers visible',()=>{const s=read('src/pages/Corrective.jsx');assert.ok(s.includes("['awaitingTriage',requestStats.submitted,'submitted']"));assert.ok(s.includes("['triagedItems',requestStats.triaged,'triaged']"));assert.ok(s.includes("if(scope==='submitted'||scope==='triaged')return x.status===scope"));assert.match(read('src/workspace.css'),/ops-summary-card.selected strong\{color:#172033\}/)})
test('Guide progress is shown only for a started guide and has separated RTL markup',()=>{assert.match(read('src/components/GuidedWorkflowBar.jsx'),/currentFlow&&<span>\{ar\?'تقدم الدليل':'Guide progress'\}/);assert.match(read('src/bafm-theme.css'),/\.guided-workflow-main\{display:flex;flex-wrap:wrap/ )})
