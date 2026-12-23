import MaintenanceAssignment from '../components/MaintenanceAssignment'
import WorkOrderStock from '../components/WorkOrderStock'
import {NextActionCard,StageSection,FocusSectionButton,focusMaintenanceSection,useFollowMaintenanceAction} from '../components/MaintenanceFocus'
import {maintenanceAction} from '../lib/maintenanceFocus'
import FieldOperations from '../components/FieldOperations'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Link,useParams,useNavigate} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {useLanguage} from '../i18n/LanguageContext'
import {loadCorrective,loadHistory,action,priorities} from '../lib/corrective'
import {supabase} from '../lib/supabaseClient'
import {visibleMaterialBlockers,materialBlockerMessage,reportDraftOnRefresh} from '../lib/completionReadiness'
import {Field,Select,Notice,Status} from '../components/FacilityFields'
const empty={diagnosis:'',root_cause:'',work_performed:'',tests_performed:'',recommendations:'',text:'',reason:'',user_id:'',replace:false,response_due_at:'',completion_due_at:''}
export default function CorrectiveDetails(){
 const {kind,id}=useParams(),navigate=useNavigate(),{can,user}=useAuth(),{t,lang}=useLanguage()
 const [data,setData]=useState(null),[history,setHistory]=useState([]),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false),[form,setForm]=useState(empty)
 const [spareState,setSpareState]=useState(null)
 const [ppmLink,setPpmLink]=useState(null)
 const [spareVersion,setSpareVersion]=useState(0)
 const loadedRecord=useRef(null)
 const receiveSpareState=useCallback(snapshot=>setSpareState({id,snapshot}),[id])
 const blockers=visibleMaterialBlockers(spareState?.id===id?spareState.snapshot:null)
 const refreshMaterials=async()=>{
  const {data:state,error}=await supabase.rpc('bf_work_order_spares',{p_work_order:id})
  if(error)throw error
  receiveSpareState(state);setSpareVersion(v=>v+1);return state
 }
 const goMaterials=()=>{if(!focusMaintenanceSection('spare-requests-'+id))setError({ar:'لا تظهر طلبات المواد في هذه الصفحة ضمن صلاحياتك الحالية.',en:'Material requests are not visible on this page within your current access.'})}
 const load=async()=>{
  setError('')
  try{
   const [bundle,events]=await Promise.all([loadCorrective(),loadHistory(kind,id)])
   setData(bundle);setHistory(events);setSpareVersion(v=>v+1)
   const row=(kind==='request'?bundle.requests:bundle.workOrders).find(x=>x.id===id)
   if(row){const same=loadedRecord.current===id;loadedRecord.current=id;setForm(f=>reportDraftOnRefresh(same?f:empty,row,same))}
  }catch(e){setError(e)}
 }
 useEffect(()=>{load()},[kind,id])
 useEffect(()=>{
  if(kind!=='work_order')return
  let alive=true
  supabase.from('bf_ppm_jobs').select('id,job_number').eq('work_order_id',id).limit(1)
   .then(({data,error})=>{if(alive)setPpmLink({id,job:error?null:data?.[0]||null})})
  return()=>{alive=false}
 },[kind,id])
 const row=(kind==='request'?data?.requests:data?.workOrders)?.find(x=>x.id===id)
 const assigned=data?.assignments.filter(x=>x.work_order_id===id)||[]
 const manager=row&&can('corrective.manage',row.organization_id),approver=row&&can('corrective.approve',row.organization_id)
 const executor=row&&can('corrective.execute',row.organization_id)&&assigned.some(x=>x.user_id===user?.id)
 const requester=row&&can('corrective.request',row.organization_id)
 const set=(key,value)=>setForm(f=>({...f,[key]:value}))
 const run=async(command,payload={})=>{
  if(busy)return
  if(['hold','cancel','reject','reject_qa','reopen'].includes(command)&&form.reason.trim().length<5){setError(t('requiredReason'));return}
  if(['approve','close','cancel','reject','reject_qa','reopen'].includes(command)&&!confirm(t('confirmAction')))return
  setBusy(true);setError('');setSuccess('')
  try{
   if(command==='complete'){
    let latest;try{latest=await refreshMaterials()}catch{/* The server completion guard still validates any inaccessible request. */}
    const blocked=visibleMaterialBlockers(latest)
    if(blocked.length){setError({ar:blocked.map(r=>materialBlockerMessage(r,'ar')).join(' • '),en:blocked.map(r=>materialBlockerMessage(r,'en')).join(' • ')});return}
   }
   const result=await action(kind,id,command,payload)
   if(command==='convert'){navigate('/corrective/work_order/'+result);return}
   await load();setSuccess(t('saved'))
   if(command==='note')setForm(f=>({...f,text:''}))
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 const continueReport=visit=>{
  setForm(f=>({...f,diagnosis:f.diagnosis||visit.diagnosis||'',work_performed:f.work_performed||visit.work_performed||'',tests_performed:f.tests_performed||visit.tests_performed||''}))
  if(!focusMaintenanceSection('technical-record-'+id))setError({ar:'تعذر فتح التقرير الفني في هذه الصفحة.',en:'The technical report could not be opened on this page.'})
 }
 const button=(command,enabled,payload={},primary=false)=>enabled?<button type="button" disabled={busy} className={'btn '+(primary?'primary':'secondary')} onClick={()=>run(command,payload)}>{t(command)}</button>:null
 const value=x=>lang==='ar'?x?.name_ar||x?.name_en||x?.name:x?.name_en||x?.name_ar||x?.name
 const technician=assigned.map(a=>data?.staff.find(x=>x.id===a.user_id&&x.organization_id===row?.organization_id)?.full_name).filter(Boolean).join('، ')
 const nextAction=row&&maintenanceAction({kind,status:row.status,approvalStatus:row.approval_status,assigned:assigned.length>0,technician,lang,integrated:!!row.project_id})
 const ppmEvent=loadedRecord.current===id&&history.find(e=>e.action==='assigned_from_ppm'&&e.details?.ppm_job_id)
 const ppmJob=(ppmLink?.id===id?ppmLink.job:null)||(ppmEvent?{id:ppmEvent.details.ppm_job_id}:null)
 const linkedOrders=kind==='request'?(data?.workOrders||[]).filter(w=>w.request_id===id):[]
 const nextTarget={triage:'request-actions',convert:'request-actions',assign:'assignment-actions',accept:'work-actions',start:'work-actions',resume:'work-actions',execute:'field-actions',submit:'work-actions',review:'work-actions',close:'work-actions'}[nextAction?.key]
 const canFollow=({triage:manager,convert:manager,assign:manager,accept:executor,start:executor,resume:executor||manager,execute:executor||manager,submit:manager,review:approver,close:approver})[nextAction?.key]
 const isPPM=kind==='work_order'&&!!ppmJob
 const waitingLink=kind==='work_order'&&!ppmJob&&ppmLink?.id!==id
 useFollowMaintenanceAction(!isPPM&&!waitingLink&&nextTarget&&canFollow?nextTarget+'-'+id:null)
 const fields=[['organization_id','organization','organizations'],['client_id','client','clients'],['site_id','site','sites'],['contract_id','contractNumber','contracts'],['asset_id','asset','assets']]
 return <section className="facility-module">
  <div className="page-head"><div><Link to="/corrective">← {t('corrective')}</Link><h1>{row?.request_number||row?.work_order_number||t('loading')}</h1><p className="muted">{row?.title}</p></div><button className="btn secondary" onClick={load}>{t('refresh')}</button></div>
  <Notice error={error} success={success}/>{row?.project_id&&kind==='work_order'&&<Link className="btn primary" to={'/maintenance-cycle/'+id} state={{focusNextAction:true}}>{lang==='ar'?'ملف الدورة والاعتمادات وشهادة الإنجاز':'Cycle dossier, approvals & completion certificate'}</Link>}
  {!row?data?<p>{t('noData')}</p>:<p>{t('loading')}</p>:<>
   <NextActionCard action={isPPM?{...nextAction,title:lang==='ar'?'متابعة مهمة الصيانة الوقائية المرتبطة':'Continue the linked preventive maintenance task'}:nextAction} lang={lang}>
    <div className="row-actions">
     {waitingLink?<p>{t('loading')}</p>:isPPM?<Link className="btn primary" to={'/ppm/job/'+ppmJob.id} state={{focusNextAction:true}}>{lang==='ar'?'فتح مهمة الوقائية':'Open preventive maintenance task'}</Link>:nextAction?.key==='converted'?(linkedOrders.length?linkedOrders.map(w=><Link className="btn primary" key={w.id} to={'/corrective/work_order/'+w.id} state={{focusNextAction:true}}>{w.work_order_number}</Link>):<p>{lang==='ar'?'لا يظهر أمر العمل المرتبط ضمن صلاحيات حسابك.':'The linked order is not visible to this account.'}</p>):nextAction?.key==='dossier'?<Link className="btn primary" to={'/maintenance-cycle/'+id}>{lang==='ar'?'استكمال الاعتمادات والمستخلص':'Continue approvals and statement'}</Link>:nextTarget&&canFollow?<FocusSectionButton target={nextTarget+'-'+id} lang={lang}/>:!nextAction?.terminal&&<p>{lang==='ar'?'بانتظار المسؤول المخوّل بالإجراء.':'Waiting for the authorized responsible person.'}</p>}
    </div>{blockers.length>0&&row.status==='in_progress'&&<p>{lang==='ar'?'تقديم الإنجاز ينتظر تسوية طلبات المواد.':'Completion is waiting for material requests.'} <button className="btn secondary" type="button" onClick={goMaterials}>{lang==='ar'?'متابعة طلبات المواد':'Review material requests'}</button></p>}</NextActionCard>
   {kind==='work_order'&&<WorkOrderStock key={row.id} workOrderId={row.id} refreshKey={data} onRefresh={load}/>}
   <div className="stats-grid facility-stats">{[['priority',t(row.priority)],[kind==='request'?'requestStatus':'workStatus',t(row.status)],...(kind==='work_order'?[['approvalStatus',row.approval_status==='not_submitted'?(lang==='ar'?'لم يُقدّم تقرير الإنجاز':'Completion report not submitted'):t(row.approval_status)],['slaStatus',t(row.sla_status||'not_configured')]]:[])].map(([k,v])=><div className="stat-card" key={k}><span>{t(k)}</span><strong>{v}</strong></div>)}</div>
   <div className="facility-panel"><h3>{t('requestDetails')}</h3><div className="form-grid">{fields.map(([key,label,table])=><div key={key}><span className="muted">{t(label)}</span><p>{key==='asset_id'?data?.assets.find(x=>x.id===row[key])?.asset_tag:key==='contract_id'?data?.contracts.find(x=>x.id===row[key])?.contract_number:value(data?.[table].find(x=>x.id===row[key]))||'—'}</p></div>)}</div><p>{row.description}</p></div>
   {kind==='request'?<div className="facility-panel maintenance-focus-target" id={'request-actions-'+id} tabIndex={-1}><h3>{t('actions')}</h3>{manager&&['submitted','triaged'].includes(row.status)&&<><div className="form-grid"><Field label={t('priority')}><Select value={form.priority||row.priority} onChange={v=>set('priority',v)} options={priorities.map(x=>({value:x,label:t(x)}))}/></Field></div><div className="row-actions">{button('triage',row.status==='submitted',{priority:form.priority||row.priority})}{button('convert',true,{},true)}</div></>}{manager&&['submitted','triaged'].includes(row.status)&&<><Field label={t('reason')}><textarea disabled={busy||!(kind==='request'?manager&&['submitted','triaged'].includes(row.status):(manager||executor)&&['assigned','accepted','in_progress'].includes(row.status)||manager&&['draft','on_hold','completed'].includes(row.status)||approver&&['approved','closed'].includes(row.status))} value={form.reason} onChange={e=>set('reason',e.target.value)}/></Field><div className="row-actions">{button('reject',true,{reason:form.reason})}{button('cancel',true,{reason:form.reason})}</div></>}</div>:waitingLink?<p>{t('loading')}</p>:isPPM?<><div className="facility-panel"><p>{lang==='ar'?'تنفّذ خطوات الوقائية وتُعتمد من المهمة المرتبطة لضمان تطابق سجل الصيانة مع أمر العمل.':'Execute and approve PPM in the linked task to keep the checklist and work order consistent.'}</p></div>{(manager||executor)&&<FieldOperations key={row.id} workOrder={row} onRefresh={load} canExecute={executor} staff={data.staff} clients={data.clients} onSpareState={receiveSpareState} spareRefreshKey={spareVersion}/>}</>:
   <>
    <StageSection completed={assigned.length>0&&nextAction?.key!=='assign'} label={lang==='ar'?'الإسناد السابق وتعديله':'Assignment history and changes'}>    <div className="facility-panel maintenance-focus-target" id={'assignment-actions-'+id} tabIndex={-1}><h3>{t('assignedTo')}</h3><p>{assigned.map(a=>data.staff.find(x=>x.id===a.user_id&&x.organization_id===row.organization_id)?.full_name||(lang==='ar'?'فني مسند':'Assigned technician')).join('، ')||t('noAssignee')}</p>
     {manager&&['draft','assigned'].includes(row.status)&&<MaintenanceAssignment key={row.id} kind="corrective" record={row} people={data.staff} busy={busy} onAssign={payload=>run('assign',payload)} onRefresh={load}/>}
    </div>
</StageSection>
    <div className="facility-panel maintenance-focus-target" id={'work-actions-'+id} tabIndex={-1}><h3>{t('actions')}</h3><div className="row-actions">
     {button('accept',executor&&row.status==='assigned')}
     {button('start',executor&&row.status==='accepted')}
     {button('resume',(executor||manager)&&row.status==='on_hold')}
     {button('submit_qa',manager&&row.status==='completed'&&['not_submitted','rejected'].includes(row.approval_status))}
     {button('approve',approver&&row.status==='completed'&&row.approval_status==='pending',{},true)}
     {button('close',approver&&row.status==='approved'&&!row.project_id,{},true)}
    </div><p className="muted">{t('qaNotice')}</p>
    {(manager||executor)&&['draft','assigned','accepted','in_progress','on_hold','completed','approved','closed'].includes(row.status)&&<details className="maintenance-history"><summary>{lang==='ar'?'إجراءات أخرى أو إعادة العمل':'Other actions or rework'}</summary><Field label={t('reason')}><textarea disabled={busy||!(kind==='request'?manager&&['submitted','triaged'].includes(row.status):(manager||executor)&&['assigned','accepted','in_progress'].includes(row.status)||manager&&['draft','on_hold','completed'].includes(row.status)||approver&&['approved','closed'].includes(row.status))} value={form.reason} onChange={e=>set('reason',e.target.value)}/></Field><div className="row-actions">
      {button('hold',row.status==='assigned'||row.status==='accepted'||row.status==='in_progress',{reason:form.reason})}
      {button('reject_qa',manager&&row.status==='completed',{reason:form.reason})}
      {button('reopen',approver&&['approved','closed'].includes(row.status),{reason:form.reason})}
      {button('cancel',manager&&(row.status==='draft'||row.status==='assigned'||row.status==='accepted'||row.status==='on_hold'),{reason:form.reason})}
     </div></details>}
    </div>
    {manager&&['draft','assigned'].includes(row.status)&&<div className="facility-panel"><h3>{t('setSla')}</h3><p className="muted">{t('slaNotice')}</p><div className="form-grid"><Field label={t('responseDue')}><input type="datetime-local" value={form.response_due_at} onChange={e=>set('response_due_at',e.target.value)}/></Field><Field label={t('completionDue')}><input type="datetime-local" value={form.completion_due_at} onChange={e=>set('completion_due_at',e.target.value)}/></Field></div>{button('set_sla',true,{response_due_at:form.response_due_at?new Date(form.response_due_at).toISOString():null,completion_due_at:form.completion_due_at?new Date(form.completion_due_at).toISOString():null})}</div>}
    <StageSection completed={row.status!=='in_progress'} label={lang==='ar'?'سجل التنفيذ والتقرير الفني':'Execution history and technical report'}>    <div id={'field-actions-'+id} tabIndex={-1} className="maintenance-focus-target">{(manager||executor)&&<FieldOperations key={row.id} workOrder={row} onRefresh={load} canExecute={executor} staff={data.staff} clients={data.clients} onSpareState={receiveSpareState} spareRefreshKey={spareVersion} onContinue={row.status==='in_progress'&&executor?continueReport:null}/>}</div>
    <div className="facility-panel maintenance-focus-target" id={'technical-record-'+id} tabIndex={-1}><h3>{t('technicalRecord')}</h3><div className="form-grid">{[['diagnosis','diagnosis'],['root_cause','rootCause'],['work_performed','workPerformed'],['tests_performed','testsPerformed'],['recommendations','recommendations']].map(([key,label])=><Field label={t(label)} key={key} wide><textarea value={form[key]} onChange={e=>set(key,e.target.value)} disabled={!executor||row.status!=='in_progress'}/></Field>)}</div>{executor&&row.status==='in_progress'&&blockers.length>0?<div className="facility-panel" role="status" style={{borderInlineStart:'4px solid #b58b29'}}>
      <strong>{lang==='ar'?'تقديم الإنجاز متوقف على إجراءات المواد':'Completion is blocked by material requests'}</strong>
      <ul>{blockers.map(r=><li key={r.id}>{materialBlockerMessage(r,lang)}</li>)}</ul>
      <div className="row-actions"><button type="button" className="btn primary" onClick={goMaterials}>{lang==='ar'?'متابعة طلبات المواد':'Review material requests'}</button><button type="button" className="btn secondary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await refreshMaterials()}catch(e){setError(e)}finally{setBusy(false)}}}>{lang==='ar'?'تحديث حالة الطلبات':'Refresh request status'}</button></div>
     </div>:button('complete',executor&&row.status==='in_progress',{diagnosis:form.diagnosis,root_cause:form.root_cause,work_performed:form.work_performed,tests_performed:form.tests_performed,recommendations:form.recommendations},true)}{row.project_id&&<p className="muted">{lang==='ar'?'بعد اعتماد الإنجاز، استكمل التقرير والشهادة والمستخلص في ملف الدورة.':'After completion approval, continue the report, certificate and statement in the cycle dossier.'}</p>}</div>
</StageSection>
    {(executor||manager)&&!['closed','cancelled'].includes(row.status)&&<div className="facility-panel"><h3>{t('internalNote')}</h3><Field label={t('note')}><textarea disabled={busy||!((executor||manager)&&['assigned','accepted','in_progress','on_hold'].includes(row.status))} value={form.text} onChange={e=>set('text',e.target.value)}/></Field>{button('note',!!form.text.trim()&&['assigned','accepted','in_progress','on_hold'].includes(row.status),{text:form.text})}</div>}
   </>}
   <StageSection completed label={lang==='ar'?'سجل الخطوات السابقة':'Previous steps'}>   <div className="facility-panel"><h3>{t('history')}</h3>{history.length?history.map(e=><div key={e.id} className="facility-history-item" style={{padding:'12px 0',borderBottom:'1px solid var(--border, #ddd)'}}><strong>{t(e.action)}</strong> · {e.from_status?t(e.from_status)+' → ':''}{t(e.to_status||'')}<p className="muted">{new Date(e.created_at).toLocaleString(lang)} · {data?.staff.find(x=>x.id===e.actor_id)?.full_name||(lang==='ar'?'مستخدم النظام':'System user')}</p>{e.details?.reason&&<p>{e.details.reason}</p>}{e.details?.text&&<p>{e.details.text}</p>}</div>):<p>{t('noData')}</p>}</div></StageSection>
  </>}
 </section>
}


