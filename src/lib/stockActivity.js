const actionLabels={
 create:['إنشاء الطلب','Request created'],add_line:['إضافة أو تحديث بند','Add or update item'],
 submit:['تقديم الطلب','Request submitted'],approve:['اعتماد الطلب','Request approved'],reject:['رفض الطلب','Request rejected'],
 reserve:['حجز الكمية','Stock reserved'],release:['فك الحجز','Reservation released'],issue:['صرف القطعة','Stock issued'],
 receive:['تأكيد الاستلام','Receipt confirmed'],consume:['تسجيل الاستهلاك','Consumption recorded'],
 return:['إرجاع للمخزون','Returned to stock'],cancel:['إلغاء الطلب','Request cancelled'],close:['إغلاق الطلب','Request closed']
}
const localized=(values,lang)=>values[lang==='ar'?0:1]
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const readable=value=>typeof value==='string'&&value.trim()&&!uuid.test(value.trim())?value.trim():null
export const activityAction=(event,lang)=>localized(actionLabels[event.action]||['إجراء مسجل','Recorded action'],lang)
export const activityActor=(event,names,lang)=>readable(names?.[event.actor_id])||localized(['اسم المستخدم غير متاح','User name unavailable'],lang)
export function activityQuantity(event,lang){
 const value=event.quantity??(event.action==='add_line'?event.details?.quantity:null)
 if(value==null||value===''||!Number.isFinite(Number(value))||Number(value)<=0)return null
 return Number(value).toLocaleString(lang==='ar'?'ar-SA-u-nu-latn':'en-GB',{maximumFractionDigits:3})
}
export function activityDate(value,lang){
 const d=new Date(value)
 if(!value||Number.isNaN(d.getTime()))return '—'
 return new Intl.DateTimeFormat(lang==='ar'?'ar-SA-u-ca-gregory-nu-latn':'en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(d)
}
export function activityPart(event,parts,lines,lang){
 const id=event.details?.part_id||lines?.find(l=>l.id===event.line_id)?.part_id
 const p=parts?.find(p=>p.id===id)
 if(!p)return null
 return [readable(p.sku),readable(lang==='ar'?p.name_ar:p.name_en)||readable(p.name_ar)||readable(p.name_en)].filter(Boolean).join(' · ')||null
}
// Restrict lookup to actors already visible in the authorized event list.
// A failed or RLS-filtered name lookup must not block inventory operations.
export async function loadActivityNames(events,client){
 const ids=[...new Set(events.map(e=>e.actor_id).filter(id=>typeof id==='string'&&uuid.test(id)))]
 const names={}
 for(let i=0;i<ids.length;i+=200){
  try{
   const {data,error}=await client.from('bf_profiles').select('id,full_name').in('id',ids.slice(i,i+200))
   if(!error)for(const row of data||[])if(readable(row.full_name))names[row.id]=row.full_name
  }catch{}
 }
 return names
}
