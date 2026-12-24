import {useEffect,useState} from 'react'
import {Link,useOutletContext} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {useLanguage} from '../i18n/LanguageContext'
import {loadWorkspaceDashboard} from '../lib/workspaceDashboard'
import './Dashboard.css'
const labels={
 en:{kicker:'OPERATIONS OVERVIEW',title:'Every facility. One clear workflow.',intro:'Follow maintenance from asset registration to execution, review and closeout.',refresh:'Refresh',loading:'Loading live records…',error:'Some records could not be loaded. Retry to refresh the affected sections.',active:'Active work orders',assets:'Active assets',review:'Awaiting review',overdue:'SLA breached',workflow:'Maintenance workflow',workflowNote:'Corrective work orders grouped by their recorded status.',assignment:'Assignment',execution:'In progress',closeout:'Closeout',closed:'Closed',recent:'Recent work orders',all:'Open maintenance center',number:'Work order',asset:'Asset',priority:'Priority',status:'Status',due:'Due date',empty:'No work orders in your authorized scope.',ppm:'Preventive maintenance',month:'Current month',done:'Executed',scheduled:'Scheduled',completionRate:'Completion rate',remaining:'Remaining',noSchedule:'No jobs scheduled this month',ppmNote:'Executed includes completed, approved and closed jobs.',quick:'Start your next action',setup:'Set up a project',register:'Register an asset',library:'Open asset & PPM library',work:'Manage maintenance',approve:'Review approvals',reports:'Open reports',noAccess:'Your account has no operational modules assigned. Contact your access administrator.',unavailable:'Unavailable',scope:'Counts follow the records available to your account.'},
 ar:{kicker:'نظرة على التشغيل',title:'كل مرفق، ودورة عمل واضحة.',intro:'تابع الصيانة من تسجيل الأصل إلى التنفيذ والمراجعة والإغلاق.',refresh:'تحديث',loading:'جارٍ تحميل البيانات…',error:'تعذر تحميل بعض البيانات. أعد المحاولة لتحديث الأقسام المتأثرة.',active:'أوامر العمل النشطة',assets:'الأصول النشطة',review:'بانتظار المراجعة',overdue:'تجاوز مستوى الخدمة',workflow:'دورة الصيانة',workflowNote:'أوامر العمل التصحيحية حسب الحالة المسجلة.',assignment:'الإسناد',execution:'قيد التنفيذ',closeout:'استكمال الإغلاق',closed:'مغلق',recent:'أحدث أوامر العمل',all:'فتح مركز الصيانة',number:'أمر العمل',asset:'الأصل',priority:'الأولوية',status:'الحالة',due:'تاريخ الاستحقاق',empty:'لا توجد أوامر عمل ضمن نطاق صلاحياتك.',ppm:'الصيانة الوقائية',month:'الشهر الحالي',done:'تم التنفيذ',scheduled:'مجدول',completionRate:'نسبة الإنجاز',remaining:'المتبقي',noSchedule:'لا توجد مهام مجدولة هذا الشهر',ppmNote:'يشمل المنفذ الحالات المكتملة والمعتمدة والمغلقة.',quick:'ابدأ الإجراء التالي',setup:'إعداد مشروع',register:'تسجيل أصل',library:'مكتبة الأصول والصيانة',work:'إدارة الصيانة',approve:'مراجعة الاعتمادات',reports:'فتح التقارير',noAccess:'لا توجد وحدات تشغيلية مسندة لحسابك. تواصل مع مسؤول الصلاحيات.',unavailable:'غير متاح',scope:'الأعداد حسب السجلات المتاحة لحسابك.'}
}
const metricIcons={
 active:<><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 9h6M9 13h6M9 17h4"/></>,
 closed:<path d="m5 12 4 4L19 6"/>,
 execution:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
 overdue:<><path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5M12 17h.01"/></>,
 assets:<><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6V3h8v3M8 10v7M12 10v7M16 10v7"/></>,
 review:<><path d="M16 4h3v17H5V4h3M8 2h8v4H8z"/><path d="m8 13 3 3 5-6"/></>
}
export default function Dashboard(){
 const {can,profile,access}=useAuth(),{lang,t}=useLanguage(),ar=lang==='ar',s=labels[lang]||labels.en
 const organizationId=useOutletContext()
 const companyAdmin=access?.super_admin||profile?.is_super_admin||access?.role_assignments?.some(role=>role.organization_id===organizationId&&role.role_code==='org_admin')
 const hasAssignedProjects=(access?.projects||[]).some(project=>project.organization_id===organizationId&&['shared','facilities'].includes(project.module_code))
 const projectScope=Boolean(organizationId&&!companyAdmin&&hasAssignedProjects)
 const inWorkspace=permission=>Boolean(organizationId&&can(permission,organizationId))
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0)
 useEffect(()=>{
  let alive=true;setLoading(true)
  loadWorkspaceDashboard(permission=>Boolean(organizationId&&can(permission,organizationId)),organizationId,projectScope).then(result=>{if(alive)setData(result)}).catch(()=>{if(alive)setData({counts:{},errors:['load'],rows:[],assets:{}})}).finally(()=>{if(alive)setLoading(false)})
  return()=>{alive=false}
 },[can,organizationId,projectScope,revision])
 const c=data?.counts||{}
 const value=key=>loading?'…':c[key]===null||c[key]===undefined?'—':new Intl.NumberFormat(lang).format(c[key])
 const cards=[['active','corrective.view','blue'],['closed','corrective.view','green'],['execution','corrective.view','orange'],['overdue','corrective.view','red'],['assets','assets.view','teal'],['review','corrective.view','purple']].filter(([,p])=>inWorkspace(p))
 const quick=[['/project-setup','setup','owner-setup:organizations.view'],['/facility-asset-cockpit','register','assets.view'],['/asset-library','library','assets.view'],['/work-orders','work',['corrective.view','ppm.view']],['/approvals','approve','approvals.view'],['/reports','reports','reports.view']].filter(([, ,p])=>Array.isArray(p)?p.some(inWorkspace):inWorkspace(p))
 const ratio=c.ppmTotal>0&&c.ppmDone!=null?Math.round(c.ppmDone/c.ppmTotal*100):null
 return <section className="workspace-dashboard">
  <div className="workspace-hero"><div><span className="workspace-eyebrow">{s.kicker}</span><h1>{s.title}</h1><p>{s.intro}</p><small>{profile?.full_name}</small></div><div className="workspace-hero-symbol" aria-hidden="true"><span/><span/><span/></div></div>
  <div className="workspace-section-head"><p>{projectScope?(ar?'الإحصاءات للمشاريع والمواقع المسندة لحسابك.':'Counts reflect the projects and sites assigned to your account.'):s.scope}</p><button className="btn secondary" onClick={()=>setRevision(x=>x+1)} disabled={loading}>{s.refresh}</button></div>
  {!!data?.errors.length&&<div className="alert error" role="alert">{s.error}</div>}
  {loading&&<p className="workspace-sr" role="status">{s.loading}</p>}
  <div className="workspace-metrics">{cards.map(([key,,tone])=><article key={key} className={'workspace-metric '+tone}><div className="workspace-metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{metricIcons[key]}</svg></div><div className="workspace-metric-copy"><span>{s[key]}</span><strong>{value(key)}</strong>{!loading&&c[key]===null&&<small>{s.unavailable}</small>}</div></article>)}</div>
  <div className="workspace-dashboard-grid">
   {inWorkspace('corrective.view')&&<article className="workspace-panel"><div className="workspace-section-head"><h2>{s.workflow}</h2><Link to="/work-orders">{s.all} ↗</Link></div><p className="workspace-muted">{s.workflowNote}</p><div className="workspace-pipeline">{['assignment','execution','review','closeout','closed'].map((key,i)=><div key={key}><span className="workspace-step-number">{i+1}</span><strong>{value(key)}</strong><span>{s[key]}</span></div>)}</div></article>}
   {inWorkspace('ppm.view')&&<article className="workspace-panel"><div className="workspace-section-head"><h2>{s.ppm}</h2><span className="workspace-pill">{s.month}</span></div><div className="workspace-ppm-summary"><div className="workspace-ppm-ring" role="img" aria-label={s.completionRate+': '+(loading?s.loading:ratio===null?(c.ppmTotal===0?s.noSchedule:s.unavailable):new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:0}).format(ratio/100))} style={{'--ppm-ratio':Math.min(100,Math.max(0,ratio||0))}}><div><strong>{loading?'…':ratio===null?'—':new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:0}).format(ratio/100)}</strong><span>{s.completionRate}</span></div></div><ul className="workspace-ppm-legend"><li className="scheduled"><span>{s.scheduled}</span><strong>{value('ppmTotal')}</strong></li><li className="done"><span>{s.done}</span><strong>{value('ppmDone')}</strong></li><li className="remaining"><span>{s.remaining}</span><strong>{loading?'…':c.ppmTotal==null||c.ppmDone==null?'—':new Intl.NumberFormat(lang).format(Math.max(0,c.ppmTotal-c.ppmDone))}</strong></li></ul></div>{!loading&&c.ppmTotal===0&&<p className="workspace-muted">{s.noSchedule}</p>}<small className="workspace-muted">{s.ppmNote}</small></article>}
  </div>
  {inWorkspace('corrective.view')&&<article className="workspace-panel"><div className="workspace-section-head"><h2>{s.recent}</h2><Link to="/work-orders">{s.all} ↗</Link></div><div className="workspace-table"><table><thead><tr>{['number','asset','priority','status','due'].map(k=><th key={k}>{s[k]}</th>)}</tr></thead><tbody>{!loading&&data?.rows.map(row=>{
   const a=data.assets[row.asset_id]
   return <tr key={row.id}><td><Link to={'/corrective/work_order/'+row.id}><strong>{row.work_order_number}</strong></Link><small>{row.title}</small></td><td>{a?(ar?a.name_ar||a.name_en:a.name_en||a.name_ar)||a.asset_tag:'—'}<small>{a?.serial_number||a?.asset_tag}</small></td><td><span className={'workspace-priority '+(row.priority==='P1'?'urgent':'')}>{t(row.priority)}</span></td><td>{t(row.status)}</td><td>{row.completion_due_at?new Date(row.completion_due_at).toLocaleDateString(lang,{timeZone:'Asia/Riyadh'}):'—'}</td></tr>
  })}{!loading&&!data?.rows.length&&<tr><td colSpan={5} className="empty">{data?.errors.some(key=>['recent','load','projects'].includes(key))?s.unavailable:s.empty}</td></tr>}{loading&&<tr><td colSpan={5} className="empty">{s.loading}</td></tr>}</tbody></table></div></article>}
  {!!quick.length&&<article className="workspace-panel"><h2>{s.quick}</h2><div className="workspace-quick-grid">{quick.map(([to,key])=><Link key={key} to={to}><span>{s[key]}</span><b aria-hidden="true">↗</b></Link>)}</div></article>}
  {!organizationId&&<div className="facility-panel"><Link to="/maintenance-companies">{ar?'افتح مساحة شركة لعرض لوحة المعلومات.':'Open a company workspace to view its dashboard.'}</Link></div>}
  {organizationId&&!cards.length&&!quick.length&&!inWorkspace('ppm.view')&&<div className="facility-panel">{s.noAccess}</div>}
  {organizationId&&!companyAdmin&&!hasAssignedProjects&&<p className="workspace-muted">{ar?'لا توجد مشاريع مرافق مسندة لحسابك حاليًا. راجع أدمن الشركة إذا كنت تتوقع ظهور مشروع محدد.':'No Facilities projects are assigned to your account. Contact your company administrator if you expect a particular project.'}</p>}
 </section>
}
