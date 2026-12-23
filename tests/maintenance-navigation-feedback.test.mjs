import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('success and failure share centered portal with preserved viewport focus',()=>{
 const language=read('src/i18n/LanguageContext.jsx'),popup=read('src/components/ErrorPopup.jsx'),notice=read('src/components/FacilityFields.jsx'),styles=read('src/components/ErrorPopup.css')
 assert.match(language,/<ErrorPopup value=\{value\} message=\{message\} lang=\{lang\} kind=\{kind\}/)
 assert.match(popup,/createPortal\(/); assert.match(popup,/previous\.focus\(\{preventScroll:true\}\)/)
 assert.match(popup,/setDismissed\(value\)/);assert.match(styles,/position:fixed;inset:0/);assert.match(styles,/system-success-dialog/)
 assert.ok(!notice.includes('className="alert success"'))
})
test('technical report, materials, technician execution and statement next action resolve to existing targets',()=>{
 const corrective=read('src/pages/CorrectiveDetails.jsx'),spares=read('src/components/WorkOrderSpareParts.jsx'),tech=read('src/pages/TechnicianExecution.jsx'),statement=read('src/pages/MaintenanceStatementDetails.jsx'),list=read('src/pages/MaintenanceStatements.jsx')
 assert.ok(corrective.includes("focusMaintenanceSection('technical-record-'+id)"));assert.ok(corrective.includes("id={'technical-record-'+id}"));assert.ok(spares.includes("id={'spare-requests-'+workOrderId}"))
 for(const id of ['tech-start-','tech-step-','tech-complete-']){assert.ok(tech.includes("target={'"+id+"'+selected.id}"));assert.ok(tech.includes("id={'"+id+"'+selected.id}"))}
 for(const id of ['statement-lines-','statement-approval-'])assert.ok(statement.includes("id={'"+id+"'+id}"))
 assert.ok(list.includes('id="statement-create"'))
 assert.ok(read('src/pages/MaintenanceDossier.jsx').includes('state={{focusNextAction:true}}'))
})
