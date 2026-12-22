const n=v=>Number(v)||0
const eps=0.0000001
export function spareWorkflow(request,lines=request?.lines||[]){
 if(!request)return {stage:'unknown',shortage:null}
 if(['closed','rejected','cancelled'].includes(request.status))return {stage:request.status,shortage:0}
 if(request.status==='submitted')return {stage:lines.length?'review':'add_line',shortage:null}
 if(request.status!=='approved')return {stage:'unknown',shortage:null}
 if(!lines.length||lines.some(l=>l.available==null||l.issued_qty==null))return {stage:'check_stock',shortage:null}
 let shortage=0,issuable=0,reserved=0,awaiting=0,unused=0,outstanding=0
 const pool=new Map()
 for(const l of lines){
  const key=(l.part_id||l.sku||l.id)+':'+(l.owner_client_id||'company')
  if(!pool.has(key))pool.set(key,Math.max(0,n(l.available)))
  const needed=Math.max(0,n(l.quantity)-n(l.reserved_qty)-n(l.issued_qty))
  const available=Math.min(needed,pool.get(key))
  pool.set(key,pool.get(key)-available)
  shortage+=needed-available;issuable+=available;reserved+=n(l.reserved_qty)
  awaiting+=Math.max(0,n(l.issued_qty)-n(l.received_qty)-n(l.returned_unreceived_qty))
  unused+=Math.max(0,n(l.received_qty)-n(l.consumed_qty)-n(l.returned_received_qty))
  outstanding+=Math.max(0,n(l.quantity)-n(l.issued_qty))
 }
 const purchaseActive=!!request.purchase&&!['cancelled','rejected'].includes(request.purchase.status)
 const stage=awaiting>eps?'receive':unused>eps?'consume':reserved+issuable>eps?'issue':shortage>eps?(purchaseActive?'purchase_wait':'purchase'):outstanding>eps?'check_stock':purchaseActive&&request.purchase.status!=='ordered'?'purchase_wait':'close'
 return {stage,shortage,issuable,reserved,awaiting,unused,outstanding,purchaseActive}
}
export const spareStageLabels={
 unknown:['تعذر تحديد الخطوة التالية','Next action not verified'],
 add_line:['أضف الأصناف والكميات قبل المراجعة','Add items and quantities before review'],
 review:['المشرف: مراجعة واعتماد مستقل','Supervisor: independent review and approval'],
 check_stock:['تحقق من رصيد المستودع','Check warehouse stock'],
 purchase:['المشرف: إرسال العجز للمشتريات','Supervisor: send shortage to Procurement'],
 purchase_wait:['المشتريات: الاعتماد والطلب والتوريد','Procurement: approval, order and delivery'],
 issue:['أمين المستودع: حجز وصرف للفني','Storekeeper: reserve and issue to technician'],
 receive:['الفني: تأكيد الاستلام','Technician: confirm receipt'],
 consume:['الفني: تسجيل الاستخدام أو الإرجاع','Technician: record usage or return'],
 close:['أمين المستودع: تحقق من إتمام التوريد وتسوية الطلب ثم أغلقه','Storekeeper: verify delivery and reconciliation, then close request'],
 closed:['طلب المواد مغلق — تابع تنفيذ الصيانة والتقرير','Materials closed — resume maintenance and report'],
 rejected:['الطلب مرفوض — راجع سبب الرفض','Request rejected — review the reason'],
 cancelled:['الطلب ملغى','Request cancelled']
}
export function stockEventLabel(action,lang){
 const labels={create:['إنشاء الطلب','Create request'],add_line:['إضافة صنف','Add item'],submit:['إرسال للمراجعة','Submit for review'],approve:['اعتماد','Approve'],reject:['رفض','Reject'],reserve:['حجز','Reserve'],release:['تحرير الحجز','Release reservation'],issue:['صرف للفني','Issue to technician'],receive:['استلام','Receive'],consume:['استخدام','Consume'],return:['إرجاع','Return'],cancel:['إلغاء','Cancel'],close:['إغلاق','Close'],purchase:['طلب شراء','Purchase request']}
 return (labels[action]||['إجراء مسجل','Recorded action'])[lang==='ar'?0:1]
}
