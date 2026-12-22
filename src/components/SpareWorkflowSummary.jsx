import {spareWorkflow,spareStageLabels} from '../lib/spareWorkflow'
import {useLanguage} from '../i18n/LanguageContext'
export default function SpareWorkflowSummary({request,lines,purchaseVerified=true}){
 const {lang}=useLanguage(),ar=lang==='ar',L=(a,b)=>ar?a:b
 const progress=spareWorkflow(request,lines),stage=!purchaseVerified&&request.status==='approved'?['تابع حالة الشراء والصرف من أمر العمل','Review purchase and issue status in the work order']:(spareStageLabels[progress.stage]||spareStageLabels.unknown)
 const format=v=>Number(v||0).toLocaleString(lang,{maximumFractionDigits:3})
 return <div className="facility-panel" style={{borderInlineStart:'4px solid #53773e',padding:'12px',marginBlock:'10px'}}>
 <strong>{L('الإجراء التالي: ','Next action: ')}{L(...stage)}</strong>
 {Array.isArray(lines||request.lines)&&(lines||request.lines).map(l=><div key={l.id} style={{display:'flex',gap:'12px',flexWrap:'wrap',marginBlock:'8px'}}>
  <strong>{L(l.name_ar||l.sku,l.name_en||l.sku)||L('الصنف','Item')}</strong><span>{L('المطلوب','Required')}: {format(l.quantity)}</span>
  {l.available!=null&&<span>{L('المتاح بالمستودع','Available')}: {format(l.available)}</span>}
  {l.reserved_qty!=null&&<><span>{L('محجوز','Reserved')}: {format(l.reserved_qty)}</span><span>{L('مصروف','Issued')}: {format(l.issued_qty)}</span><span>{L('مستلم','Received')}: {format(l.received_qty)}</span><span>{L('مستخدم','Used')}: {format(l.consumed_qty)}</span><span>{L('مرتجع','Returned')}: {format(Number(l.returned_received_qty||0)+Number(l.returned_unreceived_qty||0))}</span></>}
 </div>)}
 {progress.shortage>0&&<p className="muted">{L('العجز الحالي','Current shortage')}: {format(progress.shortage)}</p>}
 {request.own&&progress.stage==='review'&&<p className="muted">{L('لا يمكن اعتماد طلبك بنفسك. ينتظر الطلب مشرفًا مستقلًا.','You cannot approve your own request. It awaits an independent supervisor.')}</p>}
 </div>
}
