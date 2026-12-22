import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../i18n/LanguageContext'
import { supabase } from '../lib/supabaseClient'
import SpareWorkflowSummary from './SpareWorkflowSummary'
import {spareWorkflow} from '../lib/spareWorkflow'
import { Field, Notice, Select, Status } from './FacilityFields'

const emptyForm = { part: '', quantity: '1', reason: '', item_name: '', manufacturer: '', part_number: '' }
const missingStatus={submitted:['بانتظار مراجعة المشرف','Awaiting supervisor review'],approved:['بانتظار المشتريات','Awaiting Procurement'],rejected:['مرفوض','Rejected'],resolved:['الصنف جاهز لطلب الصرف','Catalog item ready for request'],converted:['تحول إلى طلب قطع غيار','Converted to spare parts request']}

export default function WorkOrderSpareParts({ workOrder }) {
  const { can } = useAuth()
  const { lang, t } = useLanguage()
  const [data, setData] = useState(null)
  const [missing, setMissing] = useState([])
  const [missingMode,setMissingMode]=useState(false)
  const [missingRejection,setMissingRejection]=useState(null)
  const [form, setForm] = useState(emptyForm)
  const [rejection, setRejection] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const retry = useRef(null)
  const workOrderId = workOrder.id
  const L = (ar, en) => lang === 'ar' ? ar : en
  const label = part => [part.sku, L(part.name_ar, part.name_en) || part.name_ar || part.name_en,
    part.manufacturer, part.manufacturer_part_number].filter(Boolean).join(' · ')

  const load = useCallback(async () => {
    const result = await supabase.rpc('bf_work_order_spares', { p_work_order: workOrderId })
    if (result.error) throw result.error
    const proposals=await supabase.rpc('bf_missing_spares',{p_action:'read',p_work_order:workOrderId})
    if(proposals.error)throw proposals.error
    return {...result.data,missing:proposals.data||[]}
  }, [workOrderId])

  useEffect(() => {
    let current = true
    const reload = () => load().then(result => { if (current) {setData(result);setMissing(result.missing);if(result.can_request&&!result.parts.length)setMissingMode(true)} }).catch(result => {
      if (current && result.code !== '42501') setError(result)
    })
    const onStockChange = event => { if (event.detail?.workOrderId === workOrderId && event.detail?.source !== 'spares') reload() }
    reload()
    window.addEventListener('basmat-spare-workflow-changed', onStockChange)
    return () => { current = false; window.removeEventListener('basmat-spare-workflow-changed', onStockChange) }
  }, [load, workOrderId])

  async function run(action, requestId) {
    if (busy) return
    setBusy(true)
    setError('')
    setSuccess('')
    const args = { p_work_order: workOrderId, p_action: action }
    if (requestId) args.p_request = requestId
    if (action === 'request') {
      const fingerprint = JSON.stringify(form)
      if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, key: crypto.randomUUID() }
      Object.assign(args, { p_part: form.part, p_quantity: Number(form.quantity), p_reason: form.reason, p_key: retry.current.key })
    }
    if (action === 'reject') args.p_reason = rejection.reason
    try {
      const result = await supabase.rpc('bf_work_order_spares', args)
      if (result.error) throw result.error
      if (action === 'request') {
        setForm(emptyForm)
        retry.current = null
      }
      setRejection(null)
      setSuccess(action === 'request' ? L('أُرسل الطلب إلى مشرف الصيانة للمراجعة.', 'The request is ready for maintenance supervisor review.') : t('saved'))
      const fresh=await load();setData(fresh);setMissing(fresh.missing)
      window.dispatchEvent(new CustomEvent('basmat-spare-workflow-changed',{detail:{workOrderId,source:'spares'}}))
    } catch (failure) {
      setError(failure.message === 'Requested parts are available in stock'
        ? L('الكمية المطلوبة متوفرة. تابع الحجز والصرف من المستودع.', 'The requested quantity is available. Continue with stock reservation and issue.')
        : failure)
    } finally {
      setBusy(false)
    }
  }

  async function runMissing(action,id,details={}){
    if(busy)return
    setBusy(true);setError('');setSuccess('')
    try{
      if(action==='submit'){
        details={item_name:form.item_name,manufacturer:form.manufacturer,part_number:form.part_number,quantity:Number(form.quantity),reason:form.reason}
        const fingerprint=JSON.stringify(['missing',details])
        if(retry.current?.fingerprint!==fingerprint)retry.current={fingerprint,key:crypto.randomUUID()}
        id=retry.current.key
      }
      const result=await supabase.rpc('bf_missing_spares',{p_action:action,p_work_order:workOrderId,p_id:id,p_data:details})
      if(result.error)throw result.error
      if(action==='submit'){setForm(emptyForm);setMissingMode(false);retry.current=null}
      setMissingRejection(null)
      setSuccess(action==='submit'?L('أرسل طلب الصنف إلى المشرف. ستظهر حالته هنا.','The missing item request was sent to the supervisor. Track its status here.'):action==='approve'?L('أرسل الصنف إلى المشتريات للمطابقة أو الإضافة.','The item was sent to Procurement for matching or registration.'):action==='convert'?L('أرسل طلب القطعة المسجلة للمشرف لاعتماد الصرف.','The catalog item request was sent for supervisor issue approval.'):t('saved'))
      const fresh=await load();setData(fresh);setMissing(fresh.missing)
      window.dispatchEvent(new CustomEvent('basmat-spare-workflow-changed',{detail:{workOrderId,source:'spares'}}))
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  async function refresh(){
    if(busy)return
    setBusy(true);setError('')
    try{const fresh=await load();setData(fresh);setMissing(fresh.missing)}catch(e){setError(e)}finally{setBusy(false)}
  }

  if (!data && !error) return null

  return <section className="facility-panel" id="spare-parts-requests">
    <div className="row-actions"><h3>{L('طلبات قطع الغيار', 'Spare parts requests')}</h3><button type="button" className="btn secondary xs" disabled={busy} onClick={refresh}>{t('refresh')}</button></div>
    <Notice error={error} success={success} />
    {data?.can_request && <form className="facility-form" onSubmit={event => { event.preventDefault(); missingMode?runMissing('submit'):run('request') }}>
      <fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <div className="form-grid">
          <Field label={L('طريقة الطلب','Request type')} wide><Select value={missingMode?'missing':'catalog'} onChange={v=>setMissingMode(v==='missing')} required options={[{value:'catalog',label:L('صنف موجود في المستودع','Catalog item')},{value:'missing',label:L('قطعة غير موجودة في قائمة المستودع','Item not in catalog')}]}/></Field>
          {!missingMode?<Field label={L('الصنف من قائمة المستودع', 'Warehouse catalog item')} required>
            <Select required value={form.part} onChange={part => setForm({ ...form, part })}
              placeholder={t('select')} options={data.parts.map(part => ({
                value: part.id, label: label(part) + ' · ' + L('المتاح', 'Available') + ' ' + part.available,
              }))} />
          </Field>:<>
          <Field label={L('اسم القطعة ووصفها','Item name and specification')} required><input required maxLength={200} value={form.item_name} onChange={e=>setForm(f=>({...f,item_name:e.target.value}))}/></Field>
          <Field label={L('الشركة المصنّعة (إن وجدت)','Manufacturer (if known)')}><input maxLength={150} value={form.manufacturer} onChange={e=>setForm(f=>({...f,manufacturer:e.target.value}))}/></Field>
          <Field label={L('رقم القطعة (إن وجد)','Part number (if known)')}><input maxLength={150} value={form.part_number} onChange={e=>setForm(f=>({...f,part_number:e.target.value}))}/></Field>
          </>}
          <Field label={t('quantity')} required><input type="number" min="0.001" step="0.001" required value={form.quantity}
            onChange={event => setForm({ ...form, quantity: event.target.value })} /></Field>
          <Field label={t('reason')} wide required><textarea minLength={5} maxLength={1000} required value={form.reason}
            onChange={event => setForm({ ...form, reason: event.target.value })} /></Field>
        </div>
        <p className="muted">{missingMode?L('يراجع المشرف الطلب ثم تطابق المشتريات القطعة أو تضيفها. تابع الطلب هنا دون مغادرة أمر العمل.','The supervisor reviews the request and Procurement matches or registers the item. Track it here without leaving the order.'):L('إذا لم تجد القطعة، اختر قطعة غير موجودة في قائمة المستودع.','If the part is missing, choose Item not in catalog.')}</p>
        <button type="submit" className="btn primary" disabled={busy||(missingMode?!form.item_name.trim():!form.part)}>{L('إرسال طلب القطعة للمشرف', 'Send spare parts request for review')}</button>
      </fieldset>
    </form>}
    {missing.map(request=><div className="facility-panel" key={request.id}>
      <div className="row-actions"><strong>{request.item_name}</strong><span className="facility-status">{L(...(missingStatus[request.status]||[request.status,request.status]))}</span></div>
      <p>{[request.manufacturer,request.part_number].filter(Boolean).join(' · ')} × {request.quantity}</p><p>{request.reason}</p>
      {request.catalog_label&&request.part_id&&<p>{L('الصنف المطابق: ','Matched item: ')}{request.catalog_label}</p>}
      {request.resolution_note&&<p>{request.resolution_note}</p>}
      <div className="row-actions">
       {data?.can_approve&&!request.own&&request.status==='submitted'&&<><button type="button" className="btn primary" disabled={busy} onClick={()=>runMissing('approve',request.id)}>{L('اعتماد وإرسال للمشتريات','Approve and send to Procurement')}</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>setMissingRejection({id:request.id,reason:''})}>{t('reject')}</button></>}
       {data?.can_request&&request.own&&request.status==='resolved'&&<button type="button" className="btn primary" disabled={busy} onClick={()=>runMissing('convert',request.id)}>{L('متابعة طلب القطعة','Continue spare parts request')}</button>}
      </div>
      {missingRejection?.id===request.id&&<form onSubmit={e=>{e.preventDefault();runMissing('reject',request.id,{reason:missingRejection.reason})}}><Field label={t('reason')} required><textarea required minLength={5} maxLength={1000} value={missingRejection.reason} onChange={e=>setMissingRejection(r=>({...r,reason:e.target.value}))}/></Field><button type="submit" className="btn secondary" disabled={busy}>{L('تأكيد الرفض','Confirm rejection')}</button></form>}
    </div>)}
    {data?.requests.map(request => <div className="facility-panel" key={request.id}>
      <div className="row-actions"><strong>{request.number}</strong><Status value={request.status} /></div>
      <p>{request.reason}</p>
      <SpareWorkflowSummary request={request}/>
      {request.closing_reason && <p>{request.closing_reason}</p>}
      {request.purchase && <p>
        {L('طلب الشراء', 'Purchase requisition')}{' '}
        {can('procurement.view', workOrder.organization_id)
          ? <Link to={'/procurement/requisition/' + request.purchase.id}>{request.purchase.number}</Link>
          : request.purchase.number}{' '}<Status value={request.purchase.status} />
      </p>}
      <div className="row-actions">
        {data.can_approve && !request.own && request.status === 'submitted' && request.lines.length > 0 && <>
          <button type="button" className="btn primary" disabled={busy} onClick={() => run('approve', request.id)}>{L('اعتماد طلب القطعة', 'Approve spare parts request')}</button>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => setRejection({ id: request.id, reason: '' })}>{t('reject')}</button>
        </>}
        {data.can_purchase && request.status === 'approved' && (spareWorkflow(request).shortage>0 || spareWorkflow(request).shortage===null) && (!request.purchase || ['cancelled', 'rejected'].includes(request.purchase.status)) &&
          <button type="button" className="btn primary" disabled={busy} onClick={() => run('purchase', request.id)}>{L('إرسال العجز إلى المشتريات', 'Send shortage to Procurement')}</button>}
        {request.status==='approved'&&<a className="btn secondary" href="#spare-stock-actions">{L('متابعة الصرف والاستلام والاستخدام هنا','Continue issue, receipt and usage here')}</a>}
        {can('inventory.view', workOrder.organization_id) && <Link to={'/advanced-stock/' + request.id}>{L('سجل المواد والتفاصيل', 'Material details and history')}</Link>}
      </div>
      {rejection?.id === request.id && <form onSubmit={event => { event.preventDefault(); run('reject', request.id) }}>
        <Field label={t('reason')} required><textarea required minLength={5} maxLength={1000} value={rejection.reason}
          onChange={event => setRejection({ id: request.id, reason: event.target.value })} /></Field>
        <button type="submit" className="btn secondary" disabled={busy}>{L('تأكيد الرفض', 'Confirm rejection')}</button>
      </form>}
    </div>)}
  </section>
}
