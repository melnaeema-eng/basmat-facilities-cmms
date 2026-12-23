import {useEffect,useState} from 'react'
import {Link,useParams} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {useLanguage,MessageText} from '../i18n/LanguageContext'
import {loadAdvanced,loadCosts,stockAction,qty,available,unissued,awaitingReceipt,returnable} from '../lib/advancedStock'
import {eligibleLots,allocationActions,materialWorkflow} from '../lib/materialWorkflow'
import {activityAction,activityActor,activityQuantity,activityDate,activityPart} from '../lib/stockActivity'
import {Field,Select,Notice,Status} from '../components/FacilityFields'
export default function AdvancedStockDetails(){
 const {id}=useParams(),{can,user}=useAuth(),{t,lang}=useLanguage()
 const [data,setData]=useState(null),[costs,setCosts]=useState([]),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false)
 const [form,setForm]=useState({part_id:'',owner_client_id:'',quantity:''}),[reason,setReason]=useState('')
 const [operations,setOperations]=useState({}),[pending,setPending]=useState(null)
 const load=async()=>{
  setError('')
  try{
   const bundle=await loadAdvanced()
   setData(bundle)
   const request=bundle.requests.find(x=>x.id===id)
   if(request&&can('inventory.cost.view',request.organization_id))setCosts(await loadCosts(request.organization_id,request.work_order_id))
   else setCosts([])
  }catch(e){setError(e)}
 }
 useEffect(()=>{load()},[id])
 const row=data?.requests.find(x=>x.id===id)
 const lines=data?.lines.filter(x=>x.request_id===id)||[]
 const allocations=data?.allocations.filter(a=>lines.some(l=>l.id===a.line_id))||[]
 const events=data?.events.filter(e=>e.request_id===id).sort((a,b)=>a.id-b.id)||[]
 const manager=row&&can('inventory.manage',row.organization_id),approver=row&&can('inventory.approve',row.organization_id)
 const executor=row&&can('inventory.request',row.organization_id)&&(row.created_by===user?.id||data?.assignments.some(a=>a.work_order_id===row.work_order_id&&a.user_id===user?.id))
 const name=x=>lang==='ar'?x?.name_ar||x?.name_en||x?.name:x?.name_en||x?.name_ar||x?.name
 const opts=(rows,label)=>(rows||[]).map(x=>({value:x.id,label:label(x)}))
 const part=id=>data?.parts.find(x=>x.id===id)
 const lot=id=>data?.lots.find(x=>x.id===id)
 const wo=data?.workOrders.find(x=>x.id===row?.work_order_id)
 const setOp=(key,field,value)=>setOperations(o=>({...o,[key]:{...o[key],[field]:value}}))
 const op=(key,field)=>operations[key]?.[field]??''
 const remaining=l=>Number(l.issued_qty)-Number(l.consumed_qty)-Number(l.returned_received_qty)-Number(l.returned_unreceived_qty)
 const local=(ar,en)=>lang==='ar'?ar:en
 const dateParts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]))
 const today=dateParts.year+'-'+dateParts.month+'-'+dateParts.day
 const lotsFor=l=>eligibleLots(data.lots,l,row.organization_id,today)
 const legacyFor=l=>(data.legacy||[]).filter(st=>st.organization_id===row.organization_id&&st.part_id===l.part_id&&st.owner_client_id==null&&l.owner_client_id==null&&!st.lot_code&&!st.serial_number&&!st.expires_on&&available(st)>0&&data.warehouses.some(w=>w.id===st.warehouse_id&&w.organization_id===row.organization_id&&w.status==='active'))
 const workflow=row?materialWorkflow({row,lines,allocations,lots:data.lots,today,manager,approver,executor,userId:user?.id}):null
 const legacyLine=workflow?.step==='stock_missing'?lines.find(l=>l.id===workflow.lineId):null
 const legacyPossible=legacyLine&&legacyFor(legacyLine).length>0
 const labels={add_line:local('إضافة أصناف الطلب','Add request items'),approve:local('اعتماد الطلب','Approve request'),reserve:local('حجز الكمية','Reserve quantity'),stock_missing:legacyPossible?local('تسوية وحجز من الرصيد الموجود','Reclassify and reserve existing stock'):local('توفير مخزون موثق مطابق','Provide matching traceable stock'),issue:local('صرف القطعة للفني','Issue to technician'),receive:local('تأكيد الاستلام','Confirm receipt'),consume:local('تسوية العهدة: استهلاك أو إرجاع','Reconcile custody: consume or return'),close:local('إغلاق طلب المواد','Close material request')}
 const roles={approver:local('معتمد مستقل عن مقدم الطلب','Approver other than requester'),requester:local('مقدم الطلب أو أمين المستودع','Requester or inventory manager'),manager:local('أمين المستودع المخوّل','Authorized inventory manager'),technician:local('الفني المخوّل أو أمين المستودع','Authorized technician or inventory manager')}
 const shortage=lines.some(l=>unissued(l)>0)
 const closeReady=lines.length>0&&lines.every(l=>Number(l.reserved_qty)===0&&remaining(l)===0)
 const completed=step=>step==='approve'?!!row.approved_at&&['approved','closed'].includes(row.status):step==='reserve'?lines.length>0&&lines.every(l=>unissued(l)<=0):step==='issue'?lines.length>0&&lines.every(l=>Number(l.issued_qty)>=Number(l.quantity)):step==='receive'?allocations.length>0&&allocations.every(a=>awaitingReceipt(a)<=0)&&lines.every(l=>Number(l.issued_qty)>=Number(l.quantity)):step==='consume'?allocations.length>0&&allocations.every(a=>awaitingReceipt(a)<=0&&returnable(a)<=0)&&lines.every(l=>Number(l.issued_qty)>=Number(l.quantity)):step==='close'?row.status==='closed':false
 const procurementLink=line=>'/procurement?tab=stock&returnRequest='+encodeURIComponent(id)+'&part='+encodeURIComponent(line.part_id)+'&org='+encodeURIComponent(row.organization_id)
 const goNext=()=>{
  if(!workflow?.allowed||!workflow.target)return
  if(workflow.allocationId)setOperations(o=>({...o,[workflow.allocationId]:{...o[workflow.allocationId],action:workflow.step}}))
  const target=document.getElementById(workflow.target)
  if(!target)return
  target.scrollIntoView({behavior:'smooth',block:'center'})
  target.focus({preventScroll:true})
 }
 const run=async(command,payload={},key=null)=>{
  if(busy)return
  if(['approve','reject','issue','return','cancel','close','reserve_legacy'].includes(command)&&!confirm(t('confirmAction')))return
  setBusy(true);setError('');setSuccess('')
  const actionKey=key||crypto.randomUUID()
  const record={command,payload,key:actionKey}
  setPending(record)
  try{
   await stockAction(command,id,payload,actionKey)
   setPending(null);await load();setSuccess(t('saved'));setOperations({})
   if(command==='add_line')setForm({part_id:'',owner_client_id:'',quantity:''})
   if(['cancel','close','reject'].includes(command))setReason('')
  }catch(e){setError(e)}
  finally{setBusy(false)}
 }
 const retry=()=>pending&&run(pending.command,pending.payload,pending.key)
 const button=(command,enabled,payload={},primary=false)=>enabled?<button type="button" disabled={busy} className={'btn '+(primary?'primary':'secondary')} onClick={()=>run(command,payload)}>{t(command)}</button>:null
 const submitLine=e=>{e.preventDefault();run('add_line',form)}
 const doQuantity=(command,key,payload,limit)=>{
  const n=Number(op(key,'quantity'))
  if(!Number.isFinite(n)||n<=0||n>limit){setError(t('quantity')+': 0 < q ≤ '+qty(limit));return}
  run(command,{...payload,quantity:n,reference:op(key,'reference')||undefined})
 }
 const details=items=><div className="form-grid">{items.map(([key,value])=><div key={key}><span className="muted">{t(key)}</span><p>{value??'—'}</p></div>)}</div>
 return <section className="facility-module">
  <div className="page-head"><div><Link to="/advanced-stock">← {t('advancedStock')}</Link><h1>{row?.number||t('loading')}</h1></div><button className="btn secondary" onClick={load}>{t('refresh')}</button></div>
  <Notice error={error} success={success}/>
  {pending&&!busy&&<div className="facility-panel"><button className="btn secondary" onClick={retry}>{t('retryOperation')}</button></div>}
  {!row?data?<p>{t('noData')}</p>:<p>{t('loading')}</p>:<>
   <div className="facility-panel"><h3>{t('details')}</h3>{details([['workOrder',<Link to={'/corrective/work_order/'+row.work_order_id}>{wo?.work_order_number||row.work_order_id}</Link>],['status',<Status value={row.status}/>],['reason',row.reason],['createdAt',activityDate(row.created_at,lang)]])}<p className="muted">{t('requestNotice')}</p></div>
   <div className="facility-panel" aria-label={local('تسلسل طلب المواد','Material request workflow')} style={{borderInlineStart:'4px solid #526e40'}}>
    <h3>{local('مسار طلب المواد','Material request workflow')}</h3>
    <div className="row-actions" style={{flexWrap:'wrap'}}>{['approve','reserve','issue','receive','consume','close'].map(step=><span key={step} className="badge" style={workflow?.step===step||(step==='reserve'&&workflow?.step==='stock_missing')?{background:'#526e40',color:'white'}:{}}>{completed(step)?'✓ ':''}{labels[step]}</span>)}</div>
    <h4>{workflow.target?local('الإجراء التالي','Next action'):local('الحالة النهائية','Final status')}: {labels[workflow.step]||t(workflow.step)}</h4>
    {workflow.role&&<p><strong>{local('المسؤول','Responsible')}:</strong> {roles[workflow.role]}</p>}
    {workflow.step==='approve'&&row.created_by===user?.id&&<p>{local('لا يمكنك اعتماد طلب أنشأته بنفسك. ينتظر اعتماد مستخدم آخر مخوّل.','You cannot approve your own request. Another authorized user must approve it.')}</p>}
    {workflow.target&&!workflow.allowed&&<p>{local('بانتظار المسؤول المخوّل؛ لا يلزمك تنفيذ هذا الإجراء.','Waiting for the authorized person; no action is required from you.')}</p>}
    {workflow.step==='stock_missing'&&legacyPossible&&<p>{local('يوجد رصيد أساسي مطابق. يمكن تسوية الكمية المطلوبة وحجزها الآن دون شراء جديد.','Matching basic stock exists. Reclassify and reserve the requested quantity without a new purchase.')}</p>}
    {workflow.step==='stock_missing'&&!legacyPossible&&<p>{local('لا يوجد رصيد قابل للحجز في سجل المخزون الموثق لنفس الشركة ومالك الصنف. رصيد المخزون الأساسي لا يكفي لإجراء الحجز هنا.','No eligible traceable stock exists for this company and stock owner. Basic inventory balances cannot be reserved here.')}</p>}
    {workflow.step==='stock_missing'&&!legacyPossible&&can('procurement.view',row.organization_id)&&<Link className="btn secondary" to={procurementLink(lines.find(l=>l.id===workflow.lineId))}>{local('فتح المخزون الموثق للصنف','Open traceable stock for this part')}</Link>}
    {workflow.allowed&&workflow.target&&<button type="button" className="btn primary" onClick={goNext}>{local('انتقل للإجراء المطلوب','Go to required action')}</button>}
    {workflow.step==='closed'&&<Link className="btn secondary" to={'/corrective/work_order/'+row.work_order_id}>{local('العودة إلى أمر العمل','Return to work order')}</Link>}
   </div>
   <div className="facility-panel"><h3>{t('advancedRequests')}</h3>
    {lines.map(l=><div className="facility-panel" key={l.id} style={{marginBlock:'12px'}}>
     <strong>{part(l.part_id)?.sku} · {name(part(l.part_id))}</strong>
     {details([['stockOwner',l.owner_client_id?data.clients.find(c=>c.id===l.owner_client_id)?.name:t('companyStock')],['quantity',qty(l.quantity)],['reserved',qty(l.reserved_qty)],['issued',qty(l.issued_qty)],['received',qty(l.received_qty)],['consumed',qty(l.consumed_qty)],['returned',qty(Number(l.returned_received_qty)+Number(l.returned_unreceived_qty))]])}
     {manager&&row.status==='approved'&&unissued(l)>0&&<div className="facility-panel" id={'material-reserve-'+l.id} tabIndex={-1}><h4>{t('reserve')}</h4><p className="muted">{t('serialNotice')}</p>
      {!lotsFor(l).length&&legacyFor(l).length>0&&<div className="facility-panel">
       <h4>{local('حجز من الرصيد الأساسي الموجود','Reserve from existing basic stock')}</h4>
       <p>{local('تُنقل الكمية المطلوبة فقط إلى السجل الموثق وتُحجز في عملية واحدة. يجب تأكيد تكلفة الوحدة من المستند الأصلي. لا يُنشأ شراء جديد ولا يُضاعف الرصيد.','Only the requested quantity is reclassified and reserved in one operation. Confirm the unit cost from the original document. No purchase or duplicate stock is created.')}</p>
       {(()=>{
        const key='legacy-'+l.id, sources=legacyFor(l),source=sources.find(st=>st.bin_id===op(key,'bin'))||(sources.length===1?sources[0]:null)
        const max=source?Math.min(unissued(l),available(source)):0
        const q=op(key,'quantity')===''?max:Number(op(key,'quantity')),cost=op(key,'cost'),currency=op(key,'currency')||'SAR',reference=op(key,'reference')
        return <div className="form-grid">
         <Field label={local('المستودع والرف والرصيد','Warehouse, bin and balance')}><Select value={source?.bin_id||''} onChange={v=>setOperations(o=>({...o,[key]:{...o[key],bin:v,quantity:''}}))} options={sources.map(st=>({value:st.bin_id,label:name(data.warehouses.find(w=>w.id===st.warehouse_id))+' / '+(data.bins.find(b=>b.id===st.bin_id)?.code||'—')+' · '+qty(available(st))}))} /></Field>
         <Field label={t('quantity')}><input type="number" min="0.001" step="0.001" max={max} value={q||''} onChange={e=>setOp(key,'quantity',e.target.value)}/></Field>
         <Field label={local('تكلفة الوحدة الفعلية','Actual unit cost')} required><input type="number" min="0" step="0.0001" value={cost} onChange={e=>setOp(key,'cost',e.target.value)}/></Field>
         <Field label={local('العملة','Currency')} required><input maxLength={3} value={currency} onChange={e=>setOp(key,'currency',e.target.value.toUpperCase())}/></Field>
         <Field label={local('مرجع مستند التكلفة أو الجرد','Cost or stocktake document reference')} required><input maxLength={100} value={reference} onChange={e=>setOp(key,'reference',e.target.value)}/></Field>
         <div className="row-actions"><button type="button" className="btn primary" disabled={busy||!source||!Number.isFinite(q)||q<=0||q>max||cost===''||!Number.isFinite(Number(cost))||Number(cost)<0||! /^[A-Z]{3}$/.test(currency)||reference.trim().length<3} onClick={()=>run('reserve_legacy',{line_id:l.id,bin_id:source.bin_id,quantity:q,unit_cost:Number(cost),currency,reference:reference.trim()})}>{local('تسوية وحجز الآن','Reclassify and reserve now')}</button></div>
        </div>
       })()}
      </div>}
      {!lotsFor(l).length&&!legacyFor(l).length&&<div role="status"><p>{local('لا توجد دفعات متاحة ومطابقة لهذا الصنف. تحقق من الاستلام الموثق والمالك والصلاحية والرصيد المتاح.','No matching available lots. Check traceable receipts, stock ownership, expiry and available balance.')}</p>{can('procurement.view',row.organization_id)&&<Link className="btn secondary" to={procurementLink(l)}>{local('فتح المخزون الموثق والمشتريات','Open traceable stock and procurement')}</Link>}</div>}
      {lotsFor(l).length>0&&<><Field label={t('allocation')}><Select disabled={!lotsFor(l).length} placeholder={t('select')} value={op('reserve-'+l.id,'stock_lot_id')} onChange={v=>setOp('reserve-'+l.id,'stock_lot_id',v)}
       options={opts(lotsFor(l),st=>`${name(data.warehouses.find(w=>w.id===st.warehouse_id))} / ${data.bins.find(b=>b.id===st.bin_id)?.code} · ${st.lot_code||'—'} · ${st.serial_number||'—'} · ${qty(available(st))}`)}/></Field>
      <div className="form-grid"><Field label={t('quantity')}><input type="number" min="0.001" step="0.001" value={op('reserve-'+l.id,'quantity')} onChange={e=>setOp('reserve-'+l.id,'quantity',e.target.value)}/></Field><div className="row-actions"><button type="button" className="btn primary" disabled={busy||!lotsFor(l).some(st=>st.id===op('reserve-'+l.id,'stock_lot_id'))} onClick={()=>doQuantity('reserve','reserve-'+l.id,{line_id:l.id,stock_lot_id:op('reserve-'+l.id,'stock_lot_id')},Math.min(unissued(l),available(lot(op('reserve-'+l.id,'stock_lot_id'))||{quantity:0,reserved:0})))}>{t('reserve')}</button></div></div></>}
     </div>}
     {allocations.filter(a=>a.line_id===l.id).map(a=>{
      const st=lot(a.stock_lot_id)
      const actions=allocationActions(a,{manager,executor})
      const action=actions.includes(op(a.id,'action'))?op(a.id,'action'):actions[0]||''
      const limit=action==='release'||action==='issue'?Number(a.reserved_qty):action==='receive'?awaitingReceipt(a):action==='consume'?returnable(a):op(a.id,'custody')==='received'?returnable(a):awaitingReceipt(a)

      return <div className="facility-panel" id={'material-allocation-'+a.id} tabIndex={-1} key={a.id} style={{marginBlock:'12px'}}>
       <strong>{t('allocation')}: {st?.lot_code||'—'} / {st?.serial_number||'—'}</strong>
       <p>{name(data.warehouses.find(w=>w.id===st?.warehouse_id))} / {data.bins.find(b=>b.id===st?.bin_id)?.code}</p>
       {details([['reserved',qty(a.reserved_qty)],['issued',qty(a.issued_qty)],['received',qty(a.received_qty)],['consumed',qty(a.consumed_qty)],['returned',qty(Number(a.returned_received_qty)+Number(a.returned_unreceived_qty))]])}
       {row.status==='approved'&&actions.length>0&&<div className="form-grid">
        <Field label={t('actions')}><Select value={action} onChange={v=>setOperations(o=>({...o,[a.id]:{action:v}}))}
         options={actions.map(v=>({value:v,label:t(v)}))}/></Field>
        <Field label={t('quantity')}><input type="number" min="0.001" step="0.001" value={op(a.id,'quantity')} onChange={e=>setOp(a.id,'quantity',e.target.value)}/></Field>
        {action==='return'&&<Field label={t('custody')}><Select value={op(a.id,'custody')} onChange={v=>setOp(a.id,'custody',v)} options={[...(returnable(a)>0?[{value:'received',label:t('receivedCustody')}]:[]),...(awaitingReceipt(a)>0?[{value:'unreceived',label:t('unreceivedCustody')}]:[])]}/></Field>}
        <Field label={t('reference')}><input value={op(a.id,'reference')} onChange={e=>setOp(a.id,'reference',e.target.value)}/></Field>
        <div className="row-actions"><button type="button" disabled={busy||!action||!Number.isFinite(Number(op(a.id,'quantity')))||Number(op(a.id,'quantity'))<=0||Number(op(a.id,'quantity'))>limit||(action==='return'&&!op(a.id,'custody'))} className="btn primary" onClick={()=>{
         doQuantity(action,a.id,{line_id:l.id,allocation_id:a.id,...(action==='return'?{custody:op(a.id,'custody')}:{})},limit)
        }}>{t(action)}</button></div>
       </div>}
      </div>
     })}
    </div>)}
    {row.status==='submitted'&&(manager||executor)&&<form id="material-add" tabIndex={-1} className="facility-form" onSubmit={submitLine}><h3>{t('addLine')}</h3><div className="form-grid">
     <Field label={t('part')} required><Select required value={form.part_id} onChange={v=>setForm(f=>({...f,part_id:v}))} options={opts(data.parts.filter(p=>p.organization_id===row.organization_id&&p.status==='active'),p=>p.sku+' · '+name(p))}/></Field>
     <Field label={t('stockOwner')}><Select value={form.owner_client_id} onChange={v=>setForm(f=>({...f,owner_client_id:v}))} options={[{value:'',label:t('companyStock')},...(wo?.client_id?data.clients.filter(c=>c.id===wo.client_id).map(c=>({value:c.id,label:c.name})):[])]}/></Field>
     <Field label={t('quantity')} required><input required type="number" min="0.001" step="0.001" value={form.quantity} onChange={e=>setForm(f=>({...f,quantity:e.target.value}))}/></Field>
    </div><button className="btn primary" type="submit" disabled={busy}>{t('addLine')}</button></form>}
   </div>
   <div className="facility-panel" id="material-actions" tabIndex={-1}><h3>{t('actions')}</h3><div className="row-actions">{button('approve',approver&&row.created_by!==user?.id&&row.status==='submitted'&&lines.length>0,{},true)}{button('close',manager&&row.status==='approved'&&closeReady&&reason.trim().length>=5,{reason})}</div>
    {(manager||executor)&&['submitted','approved'].includes(row.status)&&<><Field label={t('reason')}><textarea value={reason} onChange={e=>setReason(e.target.value)}/></Field><div className="row-actions">{button('reject',approver&&row.created_by!==user?.id&&row.status==='submitted'&&reason.trim().length>=5,{reason})}{button('cancel',!lines.some(l=>Number(l.issued_qty)>0)&&reason.trim().length>=5,{reason})}</div></>}
    {row.status==='approved'&&closeReady&&!shortage&&<p>{local('أدخل سبب الإغلاق لتوثيق انتهاء التسوية.','Enter the closing reason to document reconciliation.')}</p>}{row.status==='approved'&&closeReady&&shortage&&<p>{local('لا يزال جزء من الطلب غير مصروف. لا تغلقه إلا إذا لم يعد مطلوبًا، وسجّل سبب الإغلاق.','Some requested quantity remains unissued. Close only if no longer needed, and record the reason.')}</p>}<p className="muted">{t('closureNotice')} {t('independentApproval')}</p>
   </div>
   {can('inventory.cost.view',row.organization_id)&&<div className="facility-panel"><h3>{t('advancedCosts')}</h3>{costs.length?costs.map(c=><div key={c.currency} className="row-actions"><strong>{c.currency}</strong><strong>{Number(c.actual_cost).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>):<p>{t('noData')}</p>}<p className="muted">{t('costNotice')}</p></div>}
   <div className="facility-panel"><h3>{t('history')}</h3>{events.map(e=>{const quantity=activityQuantity(e,lang),item=activityPart(e,data.parts,lines,lang);return <div key={e.id} style={{padding:'12px 0',borderBottom:'1px solid #ddd'}}><strong>{activityAction(e,lang)}</strong>{item&&<p>{item}</p>}{quantity!==null&&<p>{t('quantity')}: {quantity}</p>}<p className="muted">{local('بواسطة','By')}: {activityActor(e,data.activityNames,lang)} · {activityDate(e.created_at,lang)}</p>{e.details?.reason&&<p>{e.details.reason}</p>}</div>})}</div>
  </>}
 </section>
}
