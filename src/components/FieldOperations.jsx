import WorkOrderSpareParts from './WorkOrderSpareParts'
import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {useLanguage} from '../i18n/LanguageContext'
import {Field,Select,Notice,Status} from './FacilityFields'
import {fieldPersonName,fieldVisitState} from '../lib/fieldPresentation'
import {loadField,fieldAction,uploadEvidence,openEvidence,enableField,localDateTime} from '../lib/fieldOperations'

const emptyVisit={diagnosis:'',work_performed:'',tests_performed:'',notes:''}
export default function FieldOperations({workOrder,onRefresh,canExecute=false,staff=[],clients=[],onContinue,onSpareState,spareRefreshKey}){
 const {can,user,profile}=useAuth(),{t,lang}=useLanguage()
 const [data,setData]=useState(null),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false)
 const [form,setForm]=useState(emptyVisit),[labor,setLabor]=useState({started_at:'',ended_at:'',activity:''})
 const [reason,setReason]=useState(''),[file,setFile]=useState(null),[caption,setCaption]=useState(''),[requireEvidence,setRequireEvidence]=useState(true)
 const [tab,setTab]=useState('visits')
 const wo=workOrder?.id
 const manager=can('corrective.manage',workOrder?.organization_id)
 const executor=canExecute
 const [ownVisit,setOwnVisit]=useState(null)
 const [blockingVisit,setBlockingVisit]=useState(null)
 const load=async()=>{
  if(!wo)return
  try{
   const result=await loadField(wo)
   setData(result);setError('')
   const current=result.visits.find(v=>v.status==='open'&&v.technician_id===user?.id)||null
   setOwnVisit(current)
   if(current)setLabor(old=>old.started_at?old:{...old,started_at:localDateTime(current.started_at),ended_at:localDateTime(new Date())})
  }catch(e){setError(e)}
 }
 useEffect(()=>{load()},[wo])
 const run=async(command,id=null,payload={})=>{
  const closesVisit=['finish_visit','cancel_visit'].includes(command)
  const permitted=command==='enable'?manager:closesVisit?canCloseVisit:allowed
  if(busy||!permitted)return
  if(['finish_visit','cancel_visit','enable'].includes(command)&&!confirm(t('confirmAction')))return
  setBusy(true);setError('');setSuccess('');setBlockingVisit(null)
  try{
   if(command==='enable')await enableField(wo,requireEvidence)
   else await fieldAction(command,wo,id,payload)
   await load();setSuccess(t('saved'))
   if(command==='finish_visit')setForm(emptyVisit)
   if(command==='labor')setLabor({started_at:'',ended_at:'',activity:''})
   if(command==='cancel_visit')setReason('')
   onRefresh?.()
  }catch(e){
   if(command==='start_visit'&&e.code==='PT409'&&e.message==='An earlier field visit is still open'){
    let details={}
    try{details=JSON.parse(e.details)||{}}catch{/* Details are hidden outside the current scope. */}
    setBlockingVisit(details)
   }else setError(e)
  }
  finally{setBusy(false)}
 }
 const upload=async e=>{
  e.preventDefault();if(!allowed||busy||!file||!recordVisit)return
  setBusy(true);setError('');setSuccess('')
  try{await uploadEvidence(wo,recordVisit.id,file,caption);setFile(null);setCaption('');await load();setSuccess(t('saved'))}
  catch(e){setError(e)}finally{setBusy(false)}
 }
 const openFile=async id=>{
  try{
   const url=await openEvidence(id)
   window.open(url,'_blank','noopener,noreferrer')
  }catch(e){setError(e)}
 }
 const localDate=value=>value?new Date(value).toLocaleString(lang,{timeZone:'Asia/Riyadh',calendar:'gregory'}):'—'
 const people=[...(data?.people||[]),...staff.filter(p=>p.organization_id===workOrder.organization_id),...(profile?[profile]:[])]
 const person=id=>fieldPersonName(id,people,lang)
 const allowed=executor&&['accepted','in_progress'].includes(workOrder.status)
 const canCloseVisit=Boolean(ownVisit&&(executor||manager))
 const visitState=fieldVisitState(data,user?.id,allowed)
 const recordVisit=ownVisit||(data?.recovery&&visitState.mode==='finished'?visitState.latest:null)
 const openTab=key=>{
  setTab(key)
  if(key==='labor'&&recordVisit&&!labor.activity)setLabor({started_at:localDateTime(recordVisit.started_at),ended_at:localDateTime(recordVisit.finished_at||new Date()),activity:''})
 }
 return <div className="facility-panel">
  <div className="page-head"><h2>{t('fieldOperations')}</h2><button type="button" className="btn secondary" onClick={load}>{t('refresh')}</button></div>
  <Notice error={error} success={success}/>
  {blockingVisit&&<div className="alert warning" role="alert">
   <p>{lang==='ar'?'لديك زيارة ميدانية مفتوحة. أنهِ الزيارة السابقة قبل بدء زيارة لأمر عمل آخر.':'You have an open field visit. Finish it before starting a visit on another work order.'}</p>
   {blockingVisit.work_order_id&&<Link to={'/corrective/work_order/'+blockingVisit.work_order_id} target="_blank" rel="noopener noreferrer">
    {lang==='ar'?'فتح أمر العمل السابق':'Open previous work order'} · {blockingVisit.work_order_number} · {blockingVisit.visit_number}
   </Link>}
  </div>}
  <WorkOrderSpareParts key={wo} workOrder={workOrder} onSnapshot={onSpareState} refreshKey={spareRefreshKey}/>
  <p className="muted">{t('fieldNotice')}</p>
  <div className="row-actions">
   {[['visits','fieldVisits'],['labor','fieldLabor'],['evidence','fieldEvidence']].map(([key,label])=><button type="button" key={key} className={'btn '+(tab===key?'primary':'secondary')} onClick={()=>openTab(key)}>{t(label)}</button>)}
  </div>
  {manager&&!data?.requirements&&!['completed','approved','closed','cancelled'].includes(workOrder.status)&&<div className="facility-panel">
   <h3>{t('fieldControls')}</h3><p className="muted">{t('fieldGateNotice')}</p>
   <label><input type="checkbox" checked={requireEvidence} onChange={e=>setRequireEvidence(e.target.checked)}/> {t('requireEvidence')}</label>
   <div className="row-actions"><button type="button" className="btn secondary" disabled={busy} onClick={()=>run('enable')}>{t('enableField')}</button></div>
  </div>}
  {data?.requirements&&<p className="muted">{t('fieldGateNotice')}</p>}
  {tab==='visits'&&<>
   {visitState.mode==='start'&&<button type="button" className="btn primary" disabled={busy} onClick={()=>run('start_visit')}>{t('startVisit')}</button>}
   {visitState.mode==='finished'&&<div className="facility-panel">
    <strong>{t('fieldVisitFinished')}</strong> · {visitState.latest.visit_number}
    <p>{t(visitState.missing.length?'fieldVisitMissing':'fieldVisitContinueHint')}</p>
    {visitState.missing.length>0&&<ul>{visitState.missing.map(k=><li key={k}>{t(({visits:'fieldOpenVisitRemaining',labor:'fieldLaborRemaining',evidence:'fieldEvidenceRemaining'})[k])}</li>)}</ul>}
    {data?.recovery&&<div className="row-actions">{visitState.missing.includes('labor')&&<button type="button" className="btn primary" onClick={()=>openTab('labor')}>{t('recordLabor')}</button>}{visitState.missing.includes('evidence')&&<button type="button" className="btn primary" onClick={()=>openTab('evidence')}>{t('uploadEvidence')}</button>}</div>}
    {visitState.missing.length>0&&!data?.recovery&&<p>{lang==='ar'?'يتطلب استكمال بيانات الزيارة المنتهية تحديث خدمة النظام. لا تبدأ زيارة وهمية.':'Completing missing records for a finished visit requires a server update. Do not start a fictitious visit.'}</p>}
    {visitState.missing.length===0&&onContinue&&<button type="button" className="btn primary" disabled={busy} onClick={()=>onContinue(visitState.latest)}>{t('fieldContinueReport')}</button>}
    <details style={{marginTop:'12px'}}><summary>{t('fieldFollowUp')}</summary>
     <p>{t('fieldFollowUpHint')}</p>
     <button type="button" className="btn secondary" disabled={busy} onClick={()=>{if(confirm(t('fieldFollowUpConfirm')))run('start_visit')}}>{t('fieldStartFollowUp')}</button>
    </details>
   </div>}
   {ownVisit&&<fieldset disabled={!canCloseVisit||busy} className="facility-panel" style={{minWidth:0}}>
    <h3>{t('visitNumber')}: {ownVisit.visit_number}</h3>
    <p>{t('startedAt')}: {localDate(ownVisit.started_at)}</p>
    <div className="form-grid">
     {['diagnosis','work_performed','tests_performed','notes'].map(key=><Field key={key} label={t(({work_performed:'workPerformed',tests_performed:'testsPerformed'})[key]||key)} wide><textarea value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></Field>)}
    </div>
    <div className="row-actions"><button type="button" className="btn primary" disabled={busy||form.work_performed.trim().length<5} onClick={()=>run('finish_visit',ownVisit.id,form)}>{t('finishVisit')}</button></div>
    <Field label={t('reason')}><textarea value={reason} onChange={e=>setReason(e.target.value)}/></Field>
    <button type="button" className="btn secondary" disabled={busy||reason.trim().length<5} onClick={()=>run('cancel_visit',ownVisit.id,{reason})}>{t('cancelVisit')}</button>
   </fieldset>}
   {data?.visits.map(v=><div className="facility-panel" key={v.id} style={{marginBlock:'12px'}}>
    <div className="row-actions"><strong>{v.visit_number}</strong><Status value={v.status}/></div>
    <p>{t('technician')}: {person(v.technician_id)}</p>
    <p>{t('startedAt')}: {localDate(v.started_at)} · {t('finishedAt')}: {localDate(v.finished_at)}</p>
    {v.diagnosis&&<p><strong>{t('diagnosis')}:</strong> {v.diagnosis}</p>}
    {v.work_performed&&<p><strong>{t('workPerformed')}:</strong> {v.work_performed}</p>}
    {v.tests_performed&&<p><strong>{t('testsPerformed')}:</strong> {v.tests_performed}</p>}
    {v.notes&&<p>{v.notes}</p>}
   </div>)}
  </>}
  {tab==='labor'&&<>
   <p className="muted">{t('laborNotice')}</p>
   {recordVisit?.status==='finished'&&<p>{lang==='ar'?'سجّل ساعات العمل الفعلية داخل فترة الزيارة المنتهية فقط.':'Record only actual hours within the finished visit.'} {recordVisit.visit_number}</p>}
   {recordVisit&&<form className="facility-form" onSubmit={e=>{e.preventDefault();run('labor',recordVisit.id,{...labor,started_at:new Date(labor.started_at).toISOString(),ended_at:new Date(labor.ended_at).toISOString()})}}>
    <fieldset disabled={!allowed||busy} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="form-grid">
     <Field label={t('startedAt')} required><input type="datetime-local" step="1" required value={labor.started_at} onChange={e=>setLabor(f=>({...f,started_at:e.target.value}))}/></Field>
     <Field label={t('endedAt')} required><input type="datetime-local" step="1" required value={labor.ended_at} onChange={e=>setLabor(f=>({...f,ended_at:e.target.value}))}/></Field>
     <Field label={t('activity')} required wide><textarea required minLength={5} value={labor.activity} onChange={e=>setLabor(f=>({...f,activity:e.target.value}))}/></Field>
    </div><button className="btn primary" disabled={busy}>{t('recordLabor')}</button></fieldset>
   </form>}
   <div className="facility-panel"><strong>{t('duration')}: {(data?.labor.reduce((n,l)=>n+Number(l.minutes||0),0)||0)} {t('minutes')}</strong></div>
   {data?.labor.map(l=><div className="facility-panel" key={l.id} style={{marginBlock:'8px'}}>
    <div className="row-actions"><strong>{l.activity}</strong><span>{l.minutes} {t('minutes')}</span></div>
    <p>{localDate(l.started_at)} — {localDate(l.ended_at)}</p><p className="muted">{person(l.technician_id)}</p>
   </div>)}
  </>}
  {tab==='evidence'&&<>
   <p className="muted">{t('evidenceNotice')}</p>
   {recordVisit&&<form className="facility-form" onSubmit={upload}>
    <fieldset disabled={!allowed||busy} style={{border:0,padding:0,margin:0,minWidth:0}}><Field label={t('file')} required><input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" required onChange={e=>setFile(e.target.files?.[0]||null)}/></Field>
    <Field label={t('caption')}><input value={caption} onChange={e=>setCaption(e.target.value)}/></Field>
    <button className="btn primary" disabled={busy||!file}>{t('uploadEvidence')}</button></fieldset>
   </form>}
   {data?.evidence.map(e=><div className="facility-panel" key={e.id} style={{marginBlock:'8px'}}>
    <div className="row-actions"><strong>{e.file_name}</strong><Status value={e.status}/></div>
    <p>{e.caption}</p><p className="muted">{localDate(e.created_at)} · {person(e.uploaded_by)}</p>
    {e.status==='ready'&&<button type="button" className="btn secondary" onClick={()=>openFile(e.id)}>{t('openEvidence')}</button>}
   </div>)}
  </>}
  <div className="facility-panel">
   <h3>{t('fieldMaterials')}</h3><p className="muted">{t('materialsNotice')}</p>
   {data?.materials.map(m=><div className="row-actions" key={m.part_id+'-'+(m.owner_client_id||'company')} style={{padding:'8px 0'}}>
    <strong>{m.sku}</strong><span>{m.owner_client_id?(clients.find(c=>c.id===m.owner_client_id&&c.organization_id===workOrder.organization_id)?.name||t('fieldOwnerUnavailable')):t('companyStock')}</span>
    <span>{Number(m.consumed_quantity).toLocaleString(undefined,{maximumFractionDigits:3})} {m.unit}</span>
   </div>)}
   {!data?.materials.length&&<p>{t('noData')}</p>}
   <Link to="/advanced-stock">{t('advancedStock')}</Link>
  </div>
 </div>
}

