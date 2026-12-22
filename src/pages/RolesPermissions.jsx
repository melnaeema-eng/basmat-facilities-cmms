import {MessageText,useLanguage} from '../i18n/LanguageContext'
import CompanyField from '../components/CompanyField'
import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase} from '../lib/supabaseClient'
import {useAuth} from '../context/AuthContext'

export default function RolesPermissions(){
 const {access,refreshProfile,profile}=useAuth()
 const {lang}=useLanguage(),L=(ar,en)=>lang==='ar'?ar:en
 const [search,setSearch]=useState(''),[locationOnly,setLocationOnly]=useState(false)
 const [org,setOrg]=useState('')
 const [data,setData]=useState(null)
 const [adminAccess,setAdminAccess]=useState({can_manage:false,roles:[]})
 const [newRole,setNewRole]=useState({ar:'',en:''})
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [orgs,setOrgs]=useState(access?.organizations||[])

 useEffect(()=>{
  async function loadOrganizations(){
   if(access?.organizations?.length){
    setOrgs(access.organizations)
    return
   }

   if(access?.super_admin){
    const {data,error}=await supabase
     .from('bf_organizations')
     .select('id,name,name_ar,name_en,code,status')
     .order('name',{ascending:true})

    if(!error)setOrgs(data||[])
   }
  }

  loadOrganizations()
 },[access])

 useEffect(()=>{
  if(!org)setOrg(access?.home_organization_id||(access?.super_admin?'25abee4e-0084-4c44-ab95-649392aea091':''))
 },[org,access])

 async function load(){
  if(!org)return
  setBusy(true);setError('')
  const {data:d,error:e}=await supabase.rpc('bf_acl_admin_matrix',{p_org:org})
  setBusy(false)
  if(e){setError(e);return}
  if(d?.error){setError(d.error);return}
  setData({...d,roles:(d?.roles||[]).map(r=>r.role_code==='org_admin'?{...r,role_name_ar:'أدمن الشركة',role_name_en:'Company admin'}:r)})
  const admin=await supabase.rpc('bf_company_admin_access',{p_org:org});if(!admin.error)setAdminAccess(admin.data||{can_manage:false,roles:[]})
 }

 useEffect(()=>{load()},[org])

 const userRoles=userId=>new Set(
  (data?.user_roles||[]).filter(x=>x.user_id===userId&&x.is_active).map(x=>x.role_id)
 )
 const userProjects=userId=>new Set(
  (data?.user_projects||[]).filter(x=>x.user_id===userId&&x.is_active).map(x=>x.project_id)
 )

 async function setRole(userId,roleId,enabled){
  setBusy(true);setError('')
  const {error:e}=await supabase.rpc('bf_acl_set_user_role',{
   p_org:org,p_user:userId,p_role:roleId,p_enabled:enabled
  })
  setBusy(false)
  if(e){setError(e);return}
  await load()
  if(userId===profile?.id)await refreshProfile()
 }

 async function setProject(userId,projectId,enabled){
  setBusy(true);setError('')
  const {error:e}=await supabase.rpc('bf_acl_set_user_project',{
   p_org:org,p_user:userId,p_project:projectId,p_module:'shared',
   p_site:null,p_discipline:null,p_enabled:enabled
  })
  setBusy(false)
  if(e){setError(e);return}
  await load()
 }

 async function setPermission(roleId,key,allowed){
  setBusy(true);setError('')
  const {error:e}=await supabase.rpc('bf_acl_set_role_permission',{
   p_role:roleId,p_permission:key,p_allowed:allowed
  })
  setBusy(false)
  if(e){setError(e);return}
  await load()
  await refreshProfile()
 }

 async function createRole(e){e.preventDefault();if(!adminAccess.can_manage)return;setBusy(true);setError('')
  const {error}=await supabase.rpc('bf_company_create_role',{p_org:org,p_name_ar:newRole.ar.trim(),p_name_en:newRole.en.trim()})
  setBusy(false);if(error){setError(error);return}setNewRole({ar:'',en:''});await load()
 }
 const canAssign=role=>access?.super_admin||adminAccess.roles.some(r=>r.id===role.id)
 const canEditPermission=(role,permission)=>!!access?.super_admin||(adminAccess.can_manage&&role.organization_id===org&&!role.is_system&&canAssign(role)&&permission.organization_allowed&&!['users.manage','roles.manage','access.manage','security.manage','organizations.manage','organization.manage','enterprise-access.manage','*'].includes(permission.permission_key)&&!permission.permission_key.startsWith('platform.'))

 const permissions=(data?.permissions||[]).filter(p=>(!locationOnly||/^(sites|locations)\./.test(p.permission_key))&&[p.permission_key,p.description_ar,p.description_en].some(v=>String(v||'').toLowerCase().includes(search.trim().toLowerCase())))
 return <section className="facility-panel">
  <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
   <h1 style={{marginInlineEnd:'auto'}}>{L('الأدوار والصلاحيات','Roles & permissions')}</h1>
   <CompanyField><select value={org} onChange={e=>setOrg(e.target.value)}>
    {orgs.map(o=><option key={o.organization_id||o.id} value={o.organization_id||o.id}>
     {o.name_ar||o.name||o.name_en||o.code}
    </option>)}
   </select></CompanyField>
   <button onClick={load} disabled={busy}>{L('تحديث','Refresh')}</button>
  </div>

  {error&&<MessageText value={error}/>}
  {busy&&<p>جاري التحميل...</p>}

  {adminAccess.can_manage&&<form className="form-grid" onSubmit={createRole} style={{marginTop:20}}><h2 className="span-2">دور مخصص للشركة | Company role</h2><label>اسم الدور بالعربية<input required minLength={2} maxLength={100} value={newRole.ar} onChange={e=>setNewRole({...newRole,ar:e.target.value})}/></label><label>Role name in English<input required minLength={2} maxLength={100} value={newRole.en} onChange={e=>setNewRole({...newRole,en:e.target.value})}/></label><button className="btn primary" disabled={busy}>إنشاء دور وتحديد صلاحياته | Create role</button></form>}
  {data&&<>
   <h2>تعيين الأدوار للمستخدمين</h2>
   <div style={{overflowX:'auto'}}>
    <table className="facility-table">
     <thead><tr>
      <th>المستخدم</th>
      {data.roles.map(r=><th key={r.id}>{r.role_name_ar}<br/><small>{r.role_name_en}</small></th>)}
     </tr></thead>
     <tbody>{data.users.map(u=>{
      const current=userRoles(u.user_id)
      return <tr key={u.user_id}>
       <td><strong>{u.full_name||u.email}</strong><br/><small>{u.email}</small></td>
       {data.roles.map(r=><td key={r.id} style={{textAlign:'center'}}>
        <input type="checkbox" checked={current.has(r.id)} disabled={busy||!canAssign(r)}
         onChange={e=>setRole(u.user_id,r.id,e.target.checked)}/>
       </td>)}
      </tr>
     })}</tbody>
    </table>
   </div>

   <h2 style={{marginTop:28}}>نطاق المشاريع</h2>
   <div style={{overflowX:'auto'}}>
    <table className="facility-table">
     <thead><tr>
      <th>المستخدم</th>
      {data.projects.map(p=><th key={p.project_id}>{p.name}<br/><small>{p.project_code}</small></th>)}
     </tr></thead>
     <tbody>{data.users.map(u=>{
      const current=userProjects(u.user_id)
      return <tr key={u.user_id}>
       <td>{u.full_name||u.email}</td>
       {data.projects.map(p=><td key={p.project_id} style={{textAlign:'center'}}>
        <input type="checkbox" checked={current.has(p.project_id)} disabled={busy}
         onChange={e=>setProject(u.user_id,p.project_id,e.target.checked)}/>
       </td>)}
      </tr>
     })}</tbody>
    </table>
   </div>

   <h2 style={{marginTop:28}}>{L('مصفوفة صلاحيات الأدوار','Role permission matrix')}</h2>
   <div className="row-actions"><button type="button" className={'btn '+(locationOnly?'secondary':'primary')} onClick={()=>{setLocationOnly(false);setSearch('')}}>{L('كل الصلاحيات','All permissions')}</button><button type="button" className={'btn '+(locationOnly?'primary':'secondary')} onClick={()=>{setLocationOnly(true);setSearch('')}}>{L('المواقع والمباني والطوابق والغرف','Sites, buildings, floors and rooms')}</button><input aria-label={L('بحث الصلاحيات','Search permissions')} placeholder={L('بحث الصلاحيات','Search permissions')} value={search} onChange={e=>setSearch(e.target.value)}/><Link className="btn secondary" to="/users">{L('إسناد الأدوار حسب المشروع والموقع','Assign roles by project and site')}</Link></div>
   {locationOnly&&<p className="muted">{L('عرض وإدارة المواقع الرئيسية مستقلان عن عرض وإدارة المباني والطوابق والمناطق والغرف. لتحديد موقع عمل المستخدم استخدم إسناد المشروع والموقع.','Site viewing and management are separate from internal location viewing and management. Use project and site assignments to define the user’s work scope.')}</p>}
   <p>
    {access?.super_admin
      ?L('مدير المنصة: يمكنك تعديل القالب العام للدور.','Platform administrator: you can edit the system role template.')
      :L('يمكنك تعديل صلاحيات الأدوار المخصصة لشركتك. أنشئ دورًا مخصصًا عند الحاجة؛ قوالب الأدوار العامة محمية.','You can edit company-owned roles. Create a custom role when needed; system role templates are protected.')}
   </p>

   <div style={{overflowX:'auto',maxHeight:'60vh'}}>
    <table className="facility-table">
     <thead><tr>
      <th>الصلاحية</th>
      {data.roles.map(r=><th key={r.id}>{r.role_name_ar}</th>)}
     </tr></thead>
     <tbody>{permissions.map(p=><tr key={p.permission_key}>
      <td>
       <strong>{L(p.description_ar,p.description_en)||p.permission_key}</strong><br/>
       {!p.organization_allowed&&!access?.super_admin&&<small className="muted">{L('غير متاحة للشركة','Not available to this company')}</small>}<br/>
       <small>{p.permission_key}</small>
      </td>
      {data.roles.map(r=>{
       const rp=data.role_permissions.find(x=>x.role_id===r.id&&x.permission_key===p.permission_key)
       return <td key={r.id} style={{textAlign:'center'}}>
        <input type="checkbox"
         checked={!!rp?.is_allowed}
         title={!canEditPermission(r,p)?L('هذا الدور أو الصلاحية محمي؛ استخدم دورًا مخصصًا مخولًا.','This role or permission is protected; use an authorized custom role.'):undefined}
         disabled={busy||!canEditPermission(r,p)}
         onChange={e=>setPermission(r.id,p.permission_key,e.target.checked)}/>
       </td>
      })}
     </tr>)}</tbody>
    </table>
   </div>
  </>}
 </section>
}


