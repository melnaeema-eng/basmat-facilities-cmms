export function latestReview(approvals,kind){return (approvals||[]).filter(a=>a.reviewer_type===kind).sort((a,b)=>b.round-a.round)[0]}
export function reviewApproved(approvals,kind){return latestReview(approvals,kind)?.status==='approved'}
export function cycleSteps(dossier){
 const w=dossier.work_order||{},finished=['completed','approved','closed'].includes(w.status),internallyApproved=['approved','closed'].includes(w.status)
 const consultantNeeded=!!dossier.policy?.consultant_reviewer
 const cancelled=w.status==='cancelled',focus=cycleNextAction(dossier)
 const activeKey=({assign:'assignment',accept:'acceptance',start:'execution',resume:'execution',submitQa:'internal',submit:consultantNeeded&&!reviewApproved(dossier.approvals,'consultant')?'consultant':'owner',rework:consultantNeeded&&!reviewApproved(dossier.approvals,'consultant')?'consultant':'owner',statementSubmit:'statementApproval',statementRework:'statementApproval',statementConsultant:'statementApproval',statementOwner:'statementApproval',statementPrepare:'statement',close:'closed'})[focus.key]||focus.key
 const status=w.status,started=['in_progress','on_hold','completed','approved','closed'].includes(status),assigned=['assigned','accepted','in_progress','on_hold','completed','approved','closed'].includes(status)
 const ppm=!!dossier.ppm_job
 const pendingMaterials=pendingCycleMaterials(dossier).length>0
 return [
  ['registered',!!w.id||!!status],['assignment',assigned],['acceptance',ppm?assigned:started||status==='accepted'],['execution',finished],['materials',!pendingMaterials&&finished],['internal',internallyApproved],['report',!!dossier.report],
  ['consultant',!consultantNeeded||reviewApproved(dossier.approvals,'consultant')],['owner',reviewApproved(dossier.approvals,'owner')],
  ['certificate',!!dossier.certificate],['statement',!!dossier.statement],['statementApproval',dossier.statement?.status==='approved'],['closed',focus.key==='closed'&&focus.terminal]
 ].map(([key,done])=>({key,done,optional:(key==='consultant'&&!consultantNeeded)||(key==='acceptance'&&ppm),current:!cancelled&&!focus.terminal&&key===(activeKey==='consultant'&&!consultantNeeded?'owner':activeKey)}))
}


export const pendingCycleMaterials=d=>(d.material_requests||[]).filter(r=>!['closed','cancelled','rejected'].includes(r.status))

export function cycleNextAction(d){
 const w=d.work_order||{},approvals=d.approvals||[]
 if(w.status==='cancelled')return {key:'cancelled',role:null,terminal:true}
 if(['completed','approved','closed'].includes(w.status)&&pendingCycleMaterials(d).length)return {key:'materials',role:'materials'}
 if(!['approved','closed'].includes(w.status)){
  if(['draft','scheduled'].includes(w.status))return {key:'assign',role:'supervisor'}
  if(w.status==='assigned')return {key:d.ppm_job?'start':'accept',role:'technician'}
  if(w.status==='accepted')return {key:'start',role:'technician'}
  if(w.status==='on_hold')return {key:'resume',role:'technician'}
  if(w.status==='completed')return {key:!d.ppm_job&&['not_submitted','rejected'].includes(w.approval_status)?'submitQa':'internal',role:'supervisor'}
  return {key:'execution',role:'technician'}
 }
 if(!d.report)return {key:'report',role:'supervisor'}
 const consultant=latestReview(approvals,'consultant'),owner=latestReview(approvals,'owner')
 const outstanding=d.policy?.consultant_reviewer&&consultant?.status!=='approved'?['consultant',consultant]:owner?.status!=='approved'?['owner',owner]:null
 if(outstanding){
  const [role,review]=outstanding
  return review?.status==='pending'?{key:role,role}:{key:review?.status==='rejected'?'rework':'submit',role:'supervisor'}
 }
 if(!d.certificate)return {key:'certificate',role:'supervisor'}
 if(!d.statement)return {key:'statement',role:'contractor'}
 if(d.statement.status!=='approved')return statementNextAction(d.statement.status,true)?.action||{key:'statement',role:'contractor'}
 if(w.status==='closed')return {key:'closed',role:null,terminal:true}
 return {key:'close',role:'supervisor'}
}

export function statementNextAction(status,hasLines,cycleClosed=false){
 const steps={
  draft: hasLines ? ['statementSubmit','contractor','تقديم المستخلص للاعتماد','Submit the statement for approval'] : ['statementPrepare','contractor','إضافة شهادة الإنجاز إلى المستخلص','Add a completion certificate to the statement'],
  rejected:['statementRework','contractor','تصحيح المستخلص وإعادة تقديمه','Correct and resubmit the statement'],
  consultant_review:['statementConsultant','consultant','مراجعة المستخلص لدى الاستشاري','Consultant review of the statement'],
  owner_review:['statementOwner','owner','اعتماد المستخلص وإغلاق الدورة','Approve the statement and close the cycle'],
  approved: cycleClosed ? ['closed',null,'تم الإغلاق','Closed'] : ['close','supervisor','التحقق من إغلاق أوامر العمل المرتبطة','Verify closure of linked work orders']
 }
 const step=steps[status]
 if(!step)return null
 const [key,role,ar,en]=step
 return {action:{key,role,terminal:role===null},title:[ar,en]}
}
