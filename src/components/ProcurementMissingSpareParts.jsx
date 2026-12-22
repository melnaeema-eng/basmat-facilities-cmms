import {useEffect,useState} from 'react'
import {useLanguage} from '../i18n/LanguageContext'
import {supabase} from '../lib/supabaseClient'
import {Field,Select,Notice,Dialog,FormActions} from './FacilityFields'

export default function ProcurementMissingSpareParts({parts=[],onSaved,company}){
 const {lang,t}=useLanguage(),L=(ar,en)=>lang==='ar'?ar:en
 const [rows,setRows]=useState([]),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(null),[form,setForm]=useState({})
 async function load(){
  const result=await supabase.rpc('bf_missing_spares',{p_action:'queue'})
  if(result.error)throw result.error
  setRows(result.data||[])
 }
 useEffect(()=>{load().catch(setError)},[])
 function start(row){
  setSelected(row);setError('');setSuccess('')
  setForm({mode:'existing',part_id:'',name_ar:row.item_name,name_en:row.item_name,manufacturer:row.manufacturer||'',manufacturer_part_number:row.part_number||'',reason:''})
 }
 async function submit(e){
  e.preventDefault();if(busy||!selected)return
  setBusy(true);setError('')
  try{
   const data=form.mode==='existing'?{part_id:form.part_id}:form.mode==='new'?{catalog:{name_ar:form.name_ar,name_en:form.name_en,manufacturer:form.manufacturer,manufacturer_part_number:form.manufacturer_part_number}}:{reason:form.reason}
   const result=await supabase.rpc('bf_missing_spares',{p_action:form.mode==='return'?'return':'resolve',p_id:selected.id,p_data:data})
   if(result.error)throw result.error
   setSelected(null);setSuccess(L('تم تحديث الطلب. تظهر النتيجة للفني داخل أمر العمل.','Request updated. The technician can see the result in the work order.'))
   await load();await onSaved()
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 const visible=rows.filter(r=>!company||r.organization_id===company)
 const set=(key,value)=>setForm(f=>({...f,[key]:value}))
 return <section className="facility-panel">
  <div className="row-actions"><h3>{L('طلبات الأصناف غير المسجلة','Missing catalog item requests')} ({visible.length})</h3><button type="button" className="btn xs secondary" onClick={()=>load().catch(setError)}>{t('refresh')}</button></div>
  <Notice error={error} success={success}/>
  {!visible.length&&<p className="muted">{L('لا توجد طلبات معتمدة بانتظار المشتريات.','No approved requests awaiting Procurement.')}</p>}
  {visible.map(row=><div className="facility-panel" key={row.id}><strong>{row.item_name} × {row.quantity}</strong><p>{row.work_order_number} · {[row.manufacturer,row.part_number].filter(Boolean).join(' · ')}</p><p>{row.reason}</p><button type="button" className="btn primary" onClick={()=>start(row)}>{L('مطابقة أو إضافة الصنف','Match or add catalog item')}</button></div>)}
  <Dialog open={!!selected} title={L('معالجة طلب صنف غير مسجل','Resolve missing catalog item')} onClose={()=>!busy&&setSelected(null)}>
   {selected&&<form className="form-grid" onSubmit={submit}>
    <p className="span-2">{selected.item_name} · {selected.work_order_number}</p>
    <Field label={L('الإجراء','Action')} wide><Select value={form.mode} onChange={v=>set('mode',v)} required options={[{value:'existing',label:L('مطابقة صنف موجود','Match existing item')},{value:'new',label:L('إضافة صنف جديد','Register new item')},{value:'return',label:L('رفض مع توضيح السبب','Reject with reason')}]}/></Field>
    {form.mode==='existing'&&<Field label={L('الصنف','Item')} required wide><Select required value={form.part_id} onChange={v=>set('part_id',v)} options={parts.filter(p=>p.organization_id===selected.organization_id&&p.status==='active').map(p=>({value:p.id,label:[p.sku,lang==='ar'?p.name_ar:p.name_en,p.manufacturer_part_number].filter(Boolean).join(' · ')}))}/></Field>}
    {form.mode==='new'&&[['name_ar','اسم الصنف بالعربية','Arabic name',200],['name_en','اسم الصنف بالإنجليزية','English name',200],['manufacturer','المصنّع','Manufacturer',150],['manufacturer_part_number','رقم قطعة المصنّع','Manufacturer part number',150]].map(([key,ar,en,max])=><Field key={key} label={L(ar,en)} required><input required maxLength={max} value={form[key]||''} onChange={e=>set(key,e.target.value)}/></Field>)}
    {form.mode==='return'&&<Field label={t('reason')} required wide><textarea minLength={5} maxLength={1000} required value={form.reason} onChange={e=>set('reason',e.target.value)}/></Field>}
    <FormActions busy={busy} onCancel={()=>setSelected(null)}/>
   </form>}
  </Dialog>
 </section>
}
