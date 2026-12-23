import CompanyField from '../components/CompanyField'
import {useEffect,useState} from 'react'
import {useLocation,Link} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {companyWorkspace} from '../lib/companyWorkspace'
import {useLanguage,MessageText} from '../i18n/LanguageContext'
import {loadDocumentControl,createControlledDocument,addDocumentRevision,archiveControlledDocument,controlledFileAccept,validateControlledFile,uploadControlledFile,downloadControlledFile,isControlledFile} from '../lib/documentControl'
import {supabase} from '../lib/supabaseClient'

const types={drawing:['مخطط','Drawing'],om_manual:['دليل التشغيل والصيانة','O&M manual'],warranty:['ضمان','Warranty'],certificate:['شهادة','Certificate'],method_statement:['منهجية العمل','Method statement'],datasheet:['ورقة بيانات','Datasheet'],policy:['سياسة','Policy'],procedure:['إجراء','Procedure'],other:['أخرى','Other']}
const blank={organization_id:'',client_id:'',site_id:'',asset_id:'',document_type:'drawing',title:'',discipline:'general',expiry_date:''}
export default function DocumentControl(){
 const {t,lang}=useLanguage(),ar=lang==='ar',tr=(a,b)=>ar?a:b
 const {can,access,profile}=useAuth(),scope=companyWorkspace(access,profile)
 const uploadMode=useLocation().pathname==='/document-upload'
 const [data,setData]=useState({documents:[],summary:{}}),[directory,setDirectory]=useState({orgs:[],clients:[],sites:[],assets:[]})
 const [form,setForm]=useState({...blank,organization_id:scope.companyId||''})
 const [file,setFile]=useState(null),[pending,setPending]=useState(null),[revision,setRevision]=useState('01'),[rev,setRev]=useState(null),[revFile,setRevFile]=useState(null),[revUploaded,setRevUploaded]=useState(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[reset,setReset]=useState(0)
 const canManage=can('document-control.manage',form.organization_id||scope.companyId||null)
 const load=async()=>{setBusy(true);setError('');try{setData(await loadDocumentControl({organization_id:scope.isSuperAdmin?null:scope.companyId}))}catch(e){setError(e)}finally{setBusy(false)}}
 useEffect(()=>{load();Promise.all([
  supabase.from('bf_organizations').select('id,name').eq('status','active'),
  supabase.from('bf_clients').select('id,organization_id,name').eq('status','active'),
  supabase.from('bf_sites').select('id,organization_id,client_id,name').eq('status','active'),
  supabase.from('bf_assets').select('id,organization_id,client_id,site_id,asset_tag,name_ar,name_en').eq('status','active')
 ]).then(rs=>{const failed=rs.find(r=>r.error);if(failed)throw failed.error;setDirectory({orgs:rs[0].data||[],clients:rs[1].data||[],sites:rs[2].data||[],assets:rs[3].data||[]})}).catch(setError)},[scope.companyId])
 const save=async e=>{
  e.preventDefault();setError('');setMessage('');setBusy(true)
  try{
   if(!canManage)throw new Error(tr('ليس لديك صلاحية إدارة المستندات لهذه الشركة.','You cannot manage documents for this company.'))
   if(uploadMode||file||pending){if(!file&&!pending?.uploaded)throw new Error(tr('اختر ملف المستند.','Select the document file.'));if(file)validateControlledFile(file,lang)}
   let current=pending
   if(!current){const id=await createControlledDocument(form);current={id,organization_id:form.organization_id};setPending(current)}
   if(file||current.uploaded){
    if(!current.uploaded){current={...current,uploaded:await uploadControlledFile(current.organization_id,current.id,file,lang)};setPending(current)}
    await addDocumentRevision({document_id:current.id,revision, ...current.uploaded})
   }
   setPending(null);setFile(null);setRevision('01');setReset(v=>v+1);setForm(v=>({...v,title:'',expiry_date:''}));await load();setMessage(tr('تم حفظ المستند بنجاح.','Document saved successfully.'))
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 const saveRev=async e=>{
  e.preventDefault();setError('');setBusy(true)
  try{let meta=revUploaded;if(!meta){if(!revFile)throw new Error(tr('اختر ملف المراجعة.','Select the revision file.'));meta=await uploadControlledFile(rev.organization_id,rev.document_id,revFile,lang);setRevUploaded(meta)}await addDocumentRevision({...rev,...meta});setRev(null);setRevFile(null);setRevUploaded(null);await load();setMessage(tr('تم حفظ المراجعة.','Revision saved.'))}catch(e){setError(e)}finally{setBusy(false)}
 }
 const archive=async id=>{if(!window.confirm(tr('أرشفة المستند؟','Archive this document?')))return;try{setBusy(true);await archiveControlledDocument(id);await load()}catch(e){setError(e)}finally{setBusy(false)}}
 const download=async d=>{try{await downloadControlledFile(d.file_url,d.file_name)}catch(e){setError(e)}}
 const s=data.summary||{},locked=busy||!!pending
 const sites=directory.sites.filter(x=>x.organization_id===form.organization_id&&x.client_id===form.client_id)
 const assets=directory.assets.filter(x=>x.organization_id===form.organization_id&&x.client_id===form.client_id&&(!form.site_id||x.site_id===form.site_id))
 const fileHint=tr('PDF أو Word أو Excel أو PowerPoint أو صور — حتى 25 ميغابايت','PDF, Word, Excel, PowerPoint or images — up to 25 MB')
 return <section className="facility-module">
  <div className="page-head"><h1>{uploadMode?tr('المستندات ورفع الملفات','Documents & upload'):t('documentControlTitle')}</h1><div className="row-actions">{!uploadMode&&canManage&&<Link className="btn primary" to="/document-upload">{tr('رفع مستند','Upload document')}</Link>}<button className="btn secondary" onClick={load} disabled={busy}>{t('dcRefresh')}</button></div></div>
  {error&&<MessageText value={error}/>}
  {message&&<MessageText value={message} kind="success"/>}
  {!uploadMode&&<div className="stats-grid facility-stats">{[['dcTotal',s.total],['dcActive',s.active],['dcArchived',s.archived],['dcExpiring',s.expiring_60],['dcNoRevision',s.without_revision]].map(([k,v])=><div className="stat-card" key={k}><span>{t(k)}</span><strong>{v??0}</strong></div>)}</div>}
  {canManage?<form className="facility-panel" onSubmit={save}><h2>{uploadMode?tr('رفع مستند جديد','Upload new document'):t('dcNew')}</h2><fieldset disabled={locked} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="form-grid">
   <CompanyField>Organization<select required value={form.organization_id} onChange={e=>setForm(v=>({...v,organization_id:e.target.value,client_id:'',site_id:'',asset_id:''}))}><option value="">—</option>{directory.orgs.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></CompanyField>
   <label>{t('dcClient')}<select required value={form.client_id} onChange={e=>setForm(v=>({...v,client_id:e.target.value,site_id:'',asset_id:''}))}><option value="">—</option>{directory.clients.filter(x=>x.organization_id===form.organization_id).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>{t('dcSite')}<select value={form.site_id} onChange={e=>setForm(v=>({...v,site_id:e.target.value,asset_id:''}))}><option value="">—</option>{sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>{t('dcAsset')}<select value={form.asset_id} onChange={e=>{const a=assets.find(x=>x.id===e.target.value);setForm(v=>({...v,asset_id:e.target.value,site_id:a?.site_id||v.site_id}))}}><option value="">—</option>{assets.map(x=><option key={x.id} value={x.id}>{x.asset_tag} — {ar?(x.name_ar||x.name_en):(x.name_en||x.name_ar)}</option>)}</select></label>
   <label>{t('dcType')}<select value={form.document_type} onChange={e=>setForm(v=>({...v,document_type:e.target.value}))}>{Object.entries(types).map(([k,v])=><option key={k} value={k}>{v[ar?0:1]}</option>)}</select></label>
   <label>{t('dcTitle')}<input required minLength={3} value={form.title} onChange={e=>setForm(v=>({...v,title:e.target.value}))}/></label>
   <label>{t('dcDiscipline')}<input value={form.discipline} onChange={e=>setForm(v=>({...v,discipline:e.target.value}))}/></label>
   <label>{t('dcExpiry')}<input type="date" value={form.expiry_date} onChange={e=>setForm(v=>({...v,expiry_date:e.target.value}))}/></label>
   <label>{tr('ملف المستند','Document file')}{uploadMode?' *':''}<input key={reset} type="file" accept={controlledFileAccept} required={uploadMode} onChange={e=>setFile(e.target.files?.[0]||null)}/><small>{fileHint}</small></label>
   <label>{t('dcRevision')}<input required={!!file||uploadMode} value={revision} onChange={e=>setRevision(e.target.value)}/></label>
  </div></fieldset>
  {pending&&<p>{tr('تم إنشاء سجل المستند. أعد المحاولة لاستكمال رفع الملف دون إنشاء سجل مكرر.','Document record created. Retry to finish the upload without creating a duplicate.')}</p>}
  <button className="btn primary" disabled={busy}>{pending?tr('استكمال الحفظ','Resume saving'):file||uploadMode?tr('رفع وحفظ المستند','Upload and save document'):t('dcAdd')}</button>
  {pending&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setPending(null);setFile(null);setReset(v=>v+1);setForm(v=>({...v,title:'',expiry_date:''}));load()}}>{tr('الرجوع للسجل المحفوظ','Return to saved record')}</button>}
  </form>:<p>{tr('صلاحية عرض المستندات فقط.','Document access is read-only.')}</p>}
  {rev&&<form className="facility-panel" onSubmit={saveRev}><h2>{t('dcAddRevision')}</h2><div className="form-grid">
   <label>{t('dcRevision')}<input required disabled={busy||!!revUploaded} value={rev.revision} onChange={e=>setRev(v=>({...v,revision:e.target.value}))}/></label>
   <label>{t('dcIssueDate')}<input type="date" value={rev.issue_date} onChange={e=>setRev(v=>({...v,issue_date:e.target.value}))}/></label>
   <label>{t('dcDescription')}<input value={rev.description} onChange={e=>setRev(v=>({...v,description:e.target.value}))}/></label>
   <label>{tr('ملف المراجعة','Revision file')}<input type="file" accept={controlledFileAccept} required={!revUploaded} disabled={busy||!!revUploaded} onChange={e=>setRevFile(e.target.files?.[0]||null)}/><small>{fileHint}</small></label>
  </div><button className="btn primary" disabled={busy}>{tr('رفع المراجعة وحفظها','Upload and save revision')}</button> <button type="button" className="btn secondary" disabled={busy} onClick={()=>{setRev(null);setRevFile(null);setRevUploaded(null)}}>{tr('إلغاء','Cancel')}</button></form>}
  <div className="facility-panel"><h2>{tr('المستندات المسجلة','Registered documents')}</h2>{!data.documents?.length?<p>{t('dcNoData')}</p>:<div className="table-wrap"><table><thead><tr><th>{t('dcNumber')}</th><th>{t('dcClient')}</th><th>{t('dcSite')}</th><th>{t('dcType')}</th><th>{t('dcTitle')}</th><th>{t('dcRevision')}</th><th>{t('dcExpiry')}</th><th>{t('dcStatus')}</th><th>{tr('الملف والإجراءات','File & actions')}</th></tr></thead><tbody>{data.documents.map(d=><tr key={d.id}><td>{d.document_number}</td><td>{d.client_name}</td><td>{d.site_name||'—'}</td><td>{types[d.document_type]?.[ar?0:1]||d.document_type}</td><td>{d.title}</td><td>{d.current_revision}</td><td>{d.expiry_date||'—'}</td><td>{d.status}</td><td>{d.file_name&&<div>{d.file_name}</div>}{isControlledFile(d.file_url)&&<button className="btn xs secondary" onClick={()=>download(d)}>{tr('تحميل الملف','Download file')}</button>}{can('document-control.manage',d.organization_id)&&d.status!=='archived'&&<><button className="btn xs secondary" disabled={busy||!!pending} onClick={()=>{setRev({document_id:d.id,organization_id:d.organization_id,revision:'',description:'',issue_date:new Date().toISOString().slice(0,10)});setRevFile(null);setRevUploaded(null)}}>{t('dcAddRevision')}</button> <button className="btn xs danger-soft" disabled={busy} onClick={()=>archive(d.id)}>{t('dcArchive')}</button></>}</td></tr>)}</tbody></table></div>}</div>
 </section>
}
