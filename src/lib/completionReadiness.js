// The existing server guard remains authoritative. These are visible request states,
 // not a replacement for authorization or final completion checks.
export function visibleMaterialBlockers(snapshot){
 return (snapshot?.requests||[]).filter(r=>['submitted','approved'].includes(r.status)).map(r=>({
  id:r.id,number:r.number,status:r.status,own:!!r.own,
  purchase:r.purchase&&['draft','submitted','approved'].includes(r.purchase.status)?r.purchase:null,
  needsIndependentReview:r.status==='submitted'&&!(snapshot.can_approve&&!r.own)
 }))
}
export function materialBlockerMessage(r,lang){
 const ar=lang==='ar'
 if(r.status==='submitted')return ar
 ? r.number+' — '+(r.needsIndependentReview?'بانتظار اعتماد مشرف مخوّل مستقل عن مقدم الطلب.':'اعتمد الطلب أو ارفضه مع توضيح السبب.')
 : r.number+' — '+(r.needsIndependentReview?'Awaiting approval by an authorized supervisor independent of the requester.':'Approve the request or reject it with a reason.')
 if(r.purchase)return ar?r.number+' — استكمل الشراء '+r.purchase.number+' واستلام القطعة.':r.number+' — Complete purchasing '+r.purchase.number+' and receipt.'
 return ar?r.number+' — استكمل صرف واستلام القطع وتسجيل الاستهلاك أو الإرجاع وإغلاق طلب المواد.':r.number+' — Complete issue, receipt, consumption or return, and close the materials request.'
}
export function reportDraftOnRefresh(form,row,sameRecord){
 if(sameRecord&&row.status==='in_progress')return form
 return {...form,diagnosis:row.diagnosis||'',root_cause:row.root_cause||'',work_performed:row.work_performed||'',tests_performed:row.tests_performed||'',recommendations:row.recommendations||''}
}
