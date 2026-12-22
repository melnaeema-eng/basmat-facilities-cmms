import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase} from '../lib/supabaseClient'
import {useAuth} from '../context/AuthContext'
import {useLanguage} from '../i18n/LanguageContext'
import {Field,Select,Notice} from './FacilityFields'

const messages={
 assignment_access:['حسابك لا يملك صلاحية إدارة إسناد هذه المهمة في الشركة.','Your account cannot manage assignment for this task in its company.'],
 invalid_stage:['لا يمكن تغيير الإسناد في المرحلة الحالية. حدّث المهمة.','Assignment cannot change in the current stage. Refresh the task.'],
 plan_missing:['خطة الوقائية المرتبطة غير متاحة. راجع الخطة.','The linked preventive plan is unavailable. Review the plan.'],
 site_unavailable:['الموقع غير نشط أو لا يطابق شركة الصيانة والمالك. راجع بيانات الموقع.','The site is inactive or does not match the maintenance company and owner. Review the site.'],
 asset_unavailable:['المعدة غير نشطة أو لا تتبع الموقع والمالك المحددين. راجع بيانات المعدة.','The asset is inactive or does not belong to the selected site and owner. Review the asset.'],
 contract_mismatch:['العقد المرتبط لا يطابق الشركة والمالك. راجع العقد والخطة.','The linked contract does not match the company and owner. Review the contract and plan.'],
 project_required:['يوجد أكثر من مشروع مطابق للموقع والعقد. حدد المشروع المقصود.','More than one project matches the site and contract. Select the intended project.'],
 project_mismatch:['المشروع لا يطابق الموقع والعقد أو دورة الاعتماد غير مفعّلة. راجع الربط.','The project does not match the site and contract or its approval workflow is inactive. Review the links.'],
 project_enrollment_required:['أمر العمل غير مسجل في دورة المشروع المعتمدة. راجع ملف دورة الصيانة قبل الإسناد.','The work order is not enrolled in its approved project workflow. Review the maintenance cycle before assigning it.'],
 project_manager_access:['حساب المسؤول لا يمتلك صلاحية إدارة الإسناد لهذا المشروع والموقع.','The manager account lacks assignment management access for this project and site.'],
 technician_membership:['عضوية الفني في شركة الصيانة أو حسابه غير نشط. راجع بيانات المستخدم.','The technician account or membership in the maintenance company is inactive. Review the user record.'],
 technician_execution:['الفني لا يملك صلاحية التنفيذ المطلوبة فعليًا في هذه الشركة. راجع دوره وصلاحية التنفيذ، وليس صلاحية الإدارة فقط.','The technician lacks the actual execution permission in this company. Review the role and execution permission, not management permission alone.'],
 technician_project_access:['للفني صلاحية تنفيذ في الشركة، لكن لا يملك صلاحية تنفيذ هذه المهمة في المشروع والموقع المحددين. راجع إسناد المشروع والموقع.','The technician has company execution permission, but lacks execution access for this project and site. Review the project and site assignment.'],
 select_technician:['بيانات المهمة قابلة للتحقق. اختر الفني للتحقق من صلاحيته.','Task scope is verified. Choose a technician to check execution access.'],
 ready:['تم التحقق من بيانات المهمة وصلاحية إسناد الفني. يمكنك الإسناد.','The task scope and technician assignment access are verified. You can assign the task.'],
 verification_failed:['تعذر التحقق من الجاهزية. أعد التحقق قبل الإسناد.','Readiness could not be verified. Retry before assigning.']
}

export default function MaintenanceAssignment({kind,record,people=[],projects=[],busy,onAssign,onRefresh,detailsUrl}){
 const {lang}=useLanguage(),{can,access}=useAuth(),ar=lang==='ar'
 const L=(a,b)=>ar?a:b
 const [technician,setTechnician]=useState(''),[project,setProject]=useState('')
 const [replace,setReplace]=useState(false)
 const [result,setResult]=useState(null),[checking,setChecking]=useState(false),[error,setError]=useState('')
 const revision=useRef(0)
 const candidates=people.filter(p=>p.organization_id===record.organization_id)
 const key=[record.id,technician,project].join(':')
 const current=result?.key===key?result.data:null
 const request=async()=>{
  const {data,error}=await supabase.rpc('bf_maintenance_assignment_status',{p_kind:kind,p_record:record.id,p_user:technician||null,p_project:project||null})
  if(error)throw error
  return data
 }
 const verify=async({refresh=false,submit=false}={})=>{
  const ticket=++revision.current
  setChecking(true);setError('')
  try{
   if(refresh)await onRefresh?.()
   const data=await request()
   if(ticket!==revision.current)return
   setResult({key,data})
   if(submit&&data?.status==='ready')await onAssign({user_id:technician,...(kind==='ppm'?{project_id:data.project_id||undefined}:{replace})})
  }catch(e){if(ticket===revision.current){setResult({key,data:{status:'verification_failed'}});setError(e)}}
  finally{if(ticket===revision.current)setChecking(false)}
 }
 useEffect(()=>{verify();return()=>{revision.current++}},[key,record.status])
 const status=current?.status
 const ready=status==='ready'
 const usersPath=access?.super_admin?'/maintenance-companies?users='+encodeURIComponent(record.organization_id):'/users'
 const canEditUsers=can('users.manage',record.organization_id)||can('enterprise-access.manage',record.organization_id)
 const candidate=technician?candidates.find(p=>p.id===technician):null
 const editPath=usersPath+(technician?(usersPath.includes('?')?'&':'?')+'user='+encodeURIComponent(technician):'')
 const quick=(path,label)=><Link className="btn xs secondary" to={path} target="_blank" rel="noopener noreferrer">{label}</Link>
 return <div className="facility-panel assignment-readiness">
  <h3>{L('التحقق قبل الإسناد','Check before assignment')}</h3>
  <Notice error={error}/>
  {kind==='ppm'&&projects.length>1&&<Field label={L('المشروع','Project')}><Select value={project} onChange={setProject} disabled={busy||checking} options={projects.map(p=>({value:p.id,label:p.name}))}/></Field>}
  <Field label={L('الفني المخوّل','Authorized technician')}><Select value={technician} onChange={setTechnician} disabled={busy||checking} options={candidates.map(p=>({value:p.id,label:p.full_name||p.email}))}/></Field>
  {kind==='corrective'&&<label><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)} disabled={busy}/>{L('استبدال الإسناد السابق','Replace previous assignments')}</label>}
  {!candidates.length&&<p>{L('لا يوجد فني مؤهل متاح في قائمة الشركة الحالية. راجع إسناد المستخدمين والصلاحيات.','No eligible technician is available in the company directory. Review user roles and assignments.')}</p>}
  <p role="status" aria-live="polite" className={ready?'alert success':'muted'}>{checking?L('جارٍ التحقق…','Checking…'):messages[status]?.[ar?0:1]||L('اختر الفني للتحقق من الجاهزية.','Select a technician to check readiness.')}</p>
  <div className="row-actions">
   <button type="button" className="btn primary" disabled={busy||checking||!ready||!candidate} onClick={()=>verify({submit:true})}>{L('إسناد المهمة','Assign task')}</button>
   <button type="button" className="btn secondary" disabled={busy||checking} onClick={()=>verify({refresh:true})}>{L('إعادة التحقق','Recheck')}</button>
   {canEditUsers&&(!candidates.length||['technician_membership','technician_execution','technician_project_access','project_manager_access','assignment_access'].includes(status))&&quick(editPath,L('مراجعة صلاحيات المستخدم','Review user access'))}
   {can('sites.manage',record.organization_id)&&status==='site_unavailable'&&quick('/sites?edit='+encodeURIComponent(record.site_id||''),L('تعديل الموقع','Edit site'))}
   {can('assets.manage',record.organization_id)&&status==='asset_unavailable'&&record.asset_id&&quick('/assets/'+record.asset_id+'?edit=1',L('تعديل المعدة','Edit asset'))}
   {can('contracts.view',record.organization_id)&&status==='contract_mismatch'&&quick('/contracts',L('مراجعة العقد','Review contract'))}
   {can('enterprise-structure.view',record.organization_id)&&['project_mismatch','project_required'].includes(status)&&quick('/enterprise-structure',L('مراجعة ربط المشروع','Review project links'))}
   {status==='project_enrollment_required'&&quick('/work-orders',L('فتح دورة الصيانة','Open maintenance cycle'))}
   {status==='project_required'&&detailsUrl&&<Link className="btn xs secondary" to={detailsUrl}>{L('اختيار المشروع من تفاصيل المهمة','Choose project in task details')}</Link>}
  </div>
  <p className="muted">{L('تفتح روابط التصحيح في تبويب مستقل. عد إلى المهمة واضغط إعادة التحقق دون فقدان اختيارك.','Correction links open in a separate tab. Return to the task and recheck without losing your selection.')}</p>
 </div>
}
