import {useEffect,useState} from 'react'
import {Link,useOutletContext} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {useLanguage} from '../i18n/LanguageContext'
import {loadWorkspaceDashboard} from '../lib/workspaceDashboard'
import {dashboardCompliance,dashboardFilterKeys} from '../lib/workspaceCore'
import './Dashboard.css'

const labels={
 ar:{title:'لوحة معلومات المرافق',refresh:'تحديث',loading:'جارٍ تحميل البيانات…',error:'تعذر تحميل بعض البيانات. أعد المحاولة لتحديث الأقسام المتأثرة.',projectScope:'البيانات للمشاريع والمواقع المسندة لدورك الحالي.',companyScope:'البيانات في نطاق الشركة وصلاحيات دورك الحالي.',total:'إجمالي أوامر العمل',completed:'مكتملة',execution:'قيد التنفيذ',overdue:'متأخرة',compliance:'الالتزام بالصيانة الوقائية',assets:'إجمالي الأصول',live:'بيانات حية',unavailable:'غير متاح',orders:'أوامر صيانة المرافق',viewAll:'عرض الكل',all:'الكل',open:'مفتوحة',number:'رقم الأمر',subject:'العنوان',priority:'الأولوية',status:'الحالة',asset:'الأصل',due:'الاستحقاق',empty:'لا توجد أوامر عمل في هذه الحالة.',ppm:'الصيانة الوقائية للمرافق',jobs:'جميع المهام المجدولة',scheduled:'مجدولة',done:'مكتملة',remaining:'متأخرة',sla:'تنبيهات مستوى الخدمة',lateOrders:'أوامر العمل المتأخرة',latePpm:'مهام وقائية متأخرة',next:'التالي',previous:'السابق',noAccess:'لا توجد مؤشرات تشغيلية متاحة لهذا الدور.',chooseCompany:'افتح مساحة شركة لعرض لوحة المعلومات.',noProjects:'لا توجد مشاريع مرافق مسندة لهذا الدور في الشركة الحالية.',noSchedule:'لا توجد مهام مجدولة.',rateHelp:'النسبة = المهام المكتملة والمعتمدة والمغلقة ÷ جميع المهام المجدولة غير الملغاة.'},
 en:{title:'Facilities dashboard',refresh:'Refresh',loading:'Loading records…',error:'Some data could not be loaded. Refresh to retry.',projectScope:'Data for projects and sites assigned to your current role.',companyScope:'Data within the company and the current role’s permissions.',total:'Total work orders',completed:'Completed',execution:'In progress',overdue:'Overdue',compliance:'PM compliance',assets:'Total assets',live:'Live data',unavailable:'Unavailable',orders:'Facilities maintenance work orders',viewAll:'View all',all:'All',open:'Open',number:'Order no.',subject:'Title',priority:'Priority',status:'Status',asset:'Asset',due:'Due date',empty:'No work orders in this status.',ppm:'Facilities preventive maintenance',jobs:'All scheduled jobs',scheduled:'Scheduled',done:'Completed',remaining:'Overdue',sla:'SLA & maintenance alerts',lateOrders:'Overdue work orders',latePpm:'Overdue preventive jobs',next:'Next',previous:'Previous',noAccess:'No operational indicators are available for this role.',chooseCompany:'Open a company workspace to view its dashboard.',noProjects:'No Facilities projects are assigned to this role in the current company.',noSchedule:'No scheduled jobs.',rateHelp:'Completed, approved and closed jobs divided by all non-cancelled scheduled jobs.'}
}
const icons={
 total:<><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 9h6M9 13h6M9 17h4"/></>,
 completed:<path d="m5 12 4 4L19 6"/>,
 execution:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
 overdue:<><path d="M12 3v12"/><path d="M12 20v.1"/></>,
 compliance:<><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></>,
 assets:<><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7v10M12 7v10M16 7v10"/></>
}
export default function Dashboard(){
 const {can,profile,access}=useAuth(),{lang,t}=useLanguage(),ar=lang==='ar',s=labels[lang]||labels.en
 const organizationId=useOutletContext()
 const companyAdmin=access?.super_admin||profile?.is_super_admin||access?.role_assignments?.some(role=>role.organization_id===organizationId&&role.role_code==='org_admin')
 const hasAssignedProjects=(access?.projects||[]).some(project=>project.organization_id===organizationId&&['shared','facilities'].includes(project.module_code))
 const projectScope=Boolean(organizationId&&!companyAdmin)
 const canWork=!!organizationId&&can('corrective.view',organizationId),canPpm=!!organizationId&&can('ppm.view',organizationId),canAssets=!!organizationId&&can('assets.view',organizationId)
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0),[filter,setFilter]=useState('all'),[offset,setOffset]=useState(0)
 useEffect(()=>{
  let alive=true;setLoading(true);setData(null)
  if(projectScope&&!hasAssignedProjects){setData({counts:{},errors:[],rows:[],assets:{}});setLoading(false);return}
  loadWorkspaceDashboard(permission=>Boolean(organizationId&&can(permission,organizationId)),organizationId,projectScope,filter,offset)
  .then(result=>{if(alive)setData(result)}).catch(()=>{if(alive)setData({counts:{},errors:['load'],rows:[],assets:{}})}).finally(()=>{if(alive)setLoading(false)})
  return()=>{alive=false}
 },[can,organizationId,projectScope,hasAssignedProjects,revision,filter,offset])
 const c=data?.counts||{},ratio=dashboardCompliance(c.ppmTotal,c.ppmDone)
 const fmt=n=>Number.isFinite(n)?new Intl.NumberFormat(lang).format(n):'—'
 const value=key=>loading?'…':key==='compliance'?(ratio===null?'—':new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:0}).format(ratio/100)):fmt(c[key])
 const cards=[['total',canWork,'blue'],['completed',canWork,'green'],['execution',canWork,'orange'],['overdue',canWork,'red'],['compliance',canPpm,'pale'],['assets',canAssets,'pale']].filter(([,allowed])=>allowed)
 const filterCount=key=>c[key==='all'?'total':key]
 const total=filterCount(filter)
 const setTab=key=>{setFilter(key);setOffset(0)}
 const prefix=key=>key==='compliance'?ratio!==null:Number.isFinite(c[key])
 const errors=data?.errors||[]
 return <section className="workspace-dashboard facilities-dashboard">
  <div className="dashboard-heading"><div><h1>{s.title}</h1><p>{projectScope?s.projectScope:s.companyScope}</p></div><button className="btn secondary" onClick={()=>setRevision(x=>x+1)} disabled={loading}>{s.refresh}</button></div>
  {!!errors.length&&<div className="alert error" role="alert">{s.error}</div>}
  <div className="workspace-metrics">{cards.map(([key,,tone])=><article key={key} className={'workspace-metric '+tone}>
   <div className="dashboard-card-head"><span>{s[key]}</span><div className="workspace-metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icons[key]}</svg></div></div>
   <strong>{value(key)}</strong><small className={prefix(key)&&!loading?'dashboard-live':''}>{loading?s.loading:prefix(key)?s.live:s.unavailable}</small>
  </article>)}</div>
  <div className={'workspace-dashboard-grid '+(!canWork||!canPpm?'single':'')}>
   {canWork&&<article className="workspace-panel dashboard-orders">
    <div className="dashboard-panel-heading"><h2>{s.orders}</h2><Link to="/corrective">{s.viewAll}</Link></div>
    <div className="dashboard-filters" aria-label={s.status}>{dashboardFilterKeys.map(key=><button type="button" key={key} aria-pressed={filter===key} className={filter===key?'selected':''} onClick={()=>setTab(key)}>{s[key]} ({loading?'…':fmt(filterCount(key))})</button>)}</div>
    <div className="workspace-table"><table><thead><tr>{['number','subject','priority','status','asset','due'].map(key=><th key={key}>{s[key]}</th>)}</tr></thead><tbody>
     {!loading&&data?.rows.map(row=>{const a=data.assets[row.asset_id];return <tr key={row.id}><td><Link to={'/corrective/work_order/'+row.id}><strong>{row.work_order_number}</strong></Link></td><td>{row.title}</td><td><span className={'workspace-priority '+(row.priority==='P1'?'urgent':'')}>{t(row.priority)}</span></td><td><span className={'dashboard-status '+row.status}>{t(row.status)}</span></td><td>{a?.asset_tag||'—'}{a&&<small>{ar?a.name_ar||a.name_en:a.name_en||a.name_ar}</small>}</td><td>{row.completion_due_at?new Date(row.completion_due_at).toLocaleDateString(lang,{timeZone:'Asia/Riyadh'}):'—'}</td></tr>})}
     {!loading&&!data?.rows.length&&<tr><td colSpan={6} className="empty">{errors.some(key=>['recent','projects','projectScope','load'].includes(key))?s.unavailable:s.empty}</td></tr>}
     {loading&&<tr><td colSpan={6} className="empty" role="status">{s.loading}</td></tr>}
    </tbody></table></div>
    {(offset>0||Number.isFinite(total)&&total>10)&&<div className="dashboard-paging"><button className="btn secondary" disabled={loading||offset===0} onClick={()=>setOffset(x=>Math.max(0,x-10))}>{s.previous}</button><span>{Number.isFinite(total)?fmt(offset+1)+'–'+fmt(Math.min(offset+10,total))+' / '+fmt(total):'—'}</span><button className="btn secondary" disabled={loading||!Number.isFinite(total)||offset+10>=total} onClick={()=>setOffset(x=>x+10)}>{s.next}</button></div>}
   </article>}
   {canPpm&&<div className="dashboard-right-column">
    <article className="workspace-panel"><div className="dashboard-panel-heading"><h2>{s.ppm}</h2><Link className="dashboard-jobs-link" to="/ppm">{s.jobs}</Link></div>
     <div className="workspace-ppm-summary"><div className="workspace-ppm-ring" role="img" aria-label={s.compliance+': '+value('compliance')} style={{'--ppm-ratio':ratio||0}}><div><strong>{value('compliance')}</strong><span>{s.compliance}</span></div></div>
     <ul className="workspace-ppm-legend"><li><span>{s.scheduled}</span><strong>{value('ppmTotal')}</strong></li><li className="done"><span>{s.done}</span><strong>{value('ppmDone')}</strong></li><li className="remaining"><span>{s.remaining}</span><strong>{value('ppmOverdue')}</strong></li></ul></div>
     <small className="workspace-muted">{!loading&&c.ppmTotal===0?s.noSchedule:s.rateHelp}</small>
    </article>
    <article className="workspace-panel dashboard-alerts"><h2>{s.sla}</h2>{canWork&&<button type="button" onClick={()=>setTab('overdue')}><span>{s.lateOrders}</span><strong>{value('overdue')}</strong></button>}<Link to="/ppm"><span>{s.latePpm}</span><strong>{value('ppmOverdue')}</strong></Link></article>
   </div>}
  </div>
  {!organizationId&&access?.super_admin&&<div className="facility-panel"><Link to="/maintenance-companies">{s.chooseCompany}</Link></div>}
  {organizationId&&!companyAdmin&&!hasAssignedProjects&&<p className="facility-panel">{s.noProjects}</p>}
  {organizationId&&!cards.length&&<p className="facility-panel">{s.noAccess}</p>}
 </section>
}
