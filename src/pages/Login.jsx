import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage,MessageText} from '../i18n/LanguageContext'

export default function Login() {
  const { signIn, signOut, user, profile, loading, activeRole, roleOptions, roleLocked, roleError, selectRole } = useAuth()
  const location=useLocation()
  const requestedPath=location.state?.from
  const returnPath=typeof requestedPath==='string'&&requestedPath.startsWith('/')&&!requestedPath.startsWith('//')&&!requestedPath.startsWith('/login')?requestedPath:'/'
  const { t, lang, setLang } = useLanguage()
  const [form, setForm] = useState({ email:'', password:'' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const [selection,setSelection]=useState('')
  const ar=lang==='ar'
  if (user && activeRole && !loading) return <Navigate to={returnPath} replace />
  const choose=async(e)=>{
    e.preventDefault()
    if(!selection)return
    setBusy(true);setError('')
    try{await selectRole(selection)}
    catch(err){setError(err)}
    finally{setBusy(false)}
  }
  const logout=async()=>{
    setBusy(true);setError('')
    try{const result=await signOut();if(result?.error)throw result.error;setSelection('');setForm({email:'',password:''})}
    catch(err){setError(err)}
    finally{setBusy(false)}
  }
  const showRoleError=err=>{
    const message=err?.message||String(err||'')
    if(message.includes('BAFM_ROLE_SESSION_LOCKED'))return ar?'تم تحديد دور لهذه الجلسة. سجل الخروج ثم اختر دورًا آخر.':'A role is already set for this session. Sign out to choose another.'
    if(message.includes('BAFM_ROLE_NOT_ASSIGNED'))return ar?'هذا الدور لم يعد مسندًا إليك. سجل الخروج وحاول مجددًا.':'This role is no longer assigned. Sign out and try again.'
    return ar?'تعذر التحقق من أدوار الحساب. حاول تسجيل الدخول مجددًا.':'Could not verify your account roles. Sign in again.'
  }


  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const {error}=await signIn(form.email.trim(),form.password)
      if(error)setError(error)
      else setForm({email:form.email,password:''})
    } catch {setError(lang==='ar'?'تعذر الاتصال. حاول مجدداً.':'Connection failed. Please retry.')}
    finally {setBusy(false)}
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-head">
          <img src="/bafm-logo.png" alt="Basmat Alnawabigh" style={{width:80,height:80,objectFit:"contain",borderRadius:16}}/>
          <h1>{t('appName')}</h1>
          <p>{lang==='ar'?'إدارة الأصول والصيانة والتشغيل':'Assets, maintenance and operations'}</p>
        </div>
        {loading?<p role="status">{ar?'جارٍ التحقق من الحساب…':'Checking account…'}</p>:user?<form onSubmit={choose} className="form-grid one">
          <h2>{ar?'اختر دور الدخول':'Choose your sign-in role'}</h2>
          {profile?.status==='active'&&!roleLocked&&!roleError&&roleOptions.length>0?<>
            <p>{ar?'ستظهر لك فقط الوحدات والإجراءات المسموح بها لهذا الدور. لتغييره، سجل الخروج ثم ادخل مجددًا.':'Only modules and actions allowed for this role will be shown. Sign out to choose another role.'}</p>
            <label>{ar?'الدور (إلزامي)':'Role (required)'}<select required value={selection} onChange={e=>setSelection(e.target.value)} disabled={busy}>
              <option value="">{ar?'اختر الدور…':'Select a role…'}</option>
              {roleOptions.map(o=><option key={o.selection} value={o.selection}>{ar?o.role_name_ar||o.role_name_en||o.role_code:o.role_name_en||o.role_name_ar||o.role_code}</option>)}
            </select></label>
            <button className="btn primary" disabled={busy||!selection}>{ar?'الدخول بالدور المحدد':'Continue with selected role'}</button>
          </>:<p role="alert">{roleError?showRoleError(roleError):roleLocked?(ar?'الدور المحدد لم يعد متاحًا. سجل الخروج واختر دورًا آخر.':'The selected role is no longer available. Sign out to select another.'):(ar?'لا يوجد دور فعال مسند لهذا الحساب. تواصل مع مسؤول الصلاحيات.':'No active role is assigned to this account. Contact your access administrator.')}</p>}
          {error&&<MessageText value={showRoleError(error)}/>}
          <button type="button" className="btn secondary" onClick={logout} disabled={busy}>{ar?'تسجيل الخروج':'Sign out'}</button>
          <button type="button" className="btn secondary" onClick={()=>setLang(ar?'en':'ar')}>{t('language')}</button>
        </form>:<form onSubmit={submit} className="form-grid one">
          <label>{t('email')}<input type="email" autoComplete="username" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} /></label>
          <label>{t('password')}<input type="password" autoComplete="current-password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})} /></label>
          {error && <MessageText value={error}/>}
          <button className="btn primary" disabled={busy}>{busy ? t('signingIn') : t('signIn')}</button>
          <button type="button" className="btn secondary" onClick={()=>setLang(lang==='ar'?'en':'ar')}>{t('language')}</button>
        </form>}
      </div>
    </div>
  )
}
