import {useEffect,useState} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {useLanguage} from '../i18n/LanguageContext'
import {supabase} from '../lib/supabaseClient'
import {modules,permitted} from '../config/modules'
import {readCompanyReadiness,readinessRoots,readinessReturn,readinessLink,summarizeReadiness} from '../lib/companyReadiness'
import './CompanyReadiness.css'

export default function CompanyReadiness({organizationId,companyName}){
 const {can}=useAuth(),{lang}=useLanguage(),ar=lang==='ar'
 const location=useLocation(),[rows,setRows]=useState(null),[revision,setRevision]=useState(0)
 const [expanded,setExpanded]=useState(location.pathname==='/'||location.pathname==='/project-setup')
 const allowed=Boolean(organizationId)&&['projects.manage','inventory.manage','users.manage','assets.manage','ppm.manage'].some(key=>can(key,organizationId))
 const visible=allowed&&readinessRoots.includes(location.pathname)
 const back=readinessReturn(location.search)
 useEffect(()=>{
  if(!visible)return
  let alive=true;const timer=window.setTimeout(()=>{if(alive)setRows(null)},0)
  readCompanyReadiness(supabase,organizationId,can).then(result=>{if(alive){window.clearTimeout(timer);setRows(result)}})
  return()=>{alive=false;window.clearTimeout(timer)}
 },[organizationId,visible,location.pathname,revision,can])
 useEffect(()=>{
  if(!visible)return
  const refresh=()=>setRevision(v=>v+1)
  window.addEventListener('basmat-company-readiness-changed',refresh)
  window.addEventListener('focus',refresh)
  return()=>{window.removeEventListener('basmat-company-readiness-changed',refresh);window.removeEventListener('focus',refresh)}
 },[visible])
 if(!visible&&!back)return null
 const total=summarizeReadiness(rows||[])
 const label=count=>count==null?(ar?'غير متحقق':'Not verified'):count===0?(ar?'لا يوجد في النطاق المرئي':'None in visible scope'):(ar?'متاح':'Available')+' · '+count
 return <section className="company-readiness" aria-label={ar?'جاهزية الشركة':'Company readiness'}>
  {back&&<Link className="btn secondary readiness-back" to={back}>{ar?'العودة إلى الشاشة السابقة':'Return to previous screen'}</Link>}
  {visible&&<><div className="readiness-heading"><div><h2>{ar?'جاهزية الشركة للتشغيل':'Company operational readiness'}{companyName?' — '+companyName:''}</h2>
  <p>{!rows?(ar?'جارٍ التحقق من الإعدادات…':'Checking setup…'):(ar?`متاح: ${total.present} · يحتاج استكمالًا: ${total.missing} · غير متحقق: ${total.unknown}`:`Available: ${total.present} · Needs setup: ${total.missing} · Not verified: ${total.unknown}`)}</p></div>
  <div className="row-actions"><button className="btn secondary" type="button" onClick={()=>setRevision(v=>v+1)}>{ar?'تحديث':'Refresh'}</button><button className="btn primary" aria-expanded={expanded} type="button" onClick={()=>setExpanded(v=>!v)}>{expanded?(ar?'إخفاء التفاصيل':'Hide details'):(ar?'استكمال الإعدادات':'Review setup')}</button></div></div>
  {expanded&&rows&&<><div className="readiness-grid">{rows.map(row=>{
   const root=row.path.split('?')[0],mod=modules.find(m=>m.path===root)
   const canOpen=mod&&permitted(mod,key=>can(key,organizationId))
   return <article className="readiness-item" key={row.key}><div><strong>{ar?row.ar:row.en}</strong><span className={'readiness-status '+(row.count==null?'unknown':row.count===0?'needed':'ready')}>{label(row.count)}</span></div>
    {canOpen&&<Link className="btn secondary" to={readinessLink(row.path,back||location.pathname)}>{row.count===0?(ar?'استكمال':'Set up'):(ar?'فتح':'Open')}</Link>}</article>
  })}</div><p className="readiness-note">{ar?'الفحص للسجلات المتاحة حسب صلاحياتك، ولا يؤكد جاهزية كل أصل أو كفاية رصيد المخزون. لا يمنعك من متابعة الصيانة.':'Checks cover records visible to your permissions; they do not certify each asset or stock sufficiency. Maintenance remains available.'}</p></>}</>}
 </section>
}
