import {bindHomeCompany,companyAdminPermission,companyWorkspace,hasOwnerPortalAccess,ownerPortalPermission,ownerSetupPermissionPrefix,ownerSetupAllowed} from '../lib/companyWorkspace'
import {hasFacilitiesPermission} from '../lib/facilitiesPermissions'
import {hasScopedCyclePermission} from '../lib/scopedCyclePermissions'
import {createContext,useContext,useEffect,useMemo,useState,useRef} from 'react'
import {supabase} from '../lib/supabaseClient'

const Context=createContext(null)
const empty={super_admin:false,organizations:[],roles:[],role_assignments:[],projects:[],permissions:[],project_permissions:[]}

function getSessionKey(session){
 try{
  const token=session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
  return session.user.id+':'+JSON.parse(atob(token)).session_id
 }catch{return session.access_token}
}

export function AuthProvider({children}){
 const [session,setSession]=useState(null)
 const [profile,setProfile]=useState(null)
 const [access,setAccess]=useState(empty)
 const [loading,setLoading]=useState(true)
 const [roleState,setRoleState]=useState({options:[],selected_role:null,locked:false})
 const [roleError,setRoleError]=useState(null)
 const sequence=useRef(0),sessionKey=useRef(null),currentSession=useRef(null)

 async function readAccess(userId,selection=null,autoSelect=true){
  const [p,r]=await Promise.all([
   supabase.from('bf_profiles').select('id,full_name,email,status,is_super_admin').eq('id',userId).maybeSingle(),
   supabase.rpc('bf_fac_login_role_context',{p_selection:selection})
  ])
  if(p.error)throw p.error
  if(r.error)throw r.error
  const role=r.data||{}
  // A multi-role user must explicitly choose; only a sole valid assignment is automatic.
  if(p.data?.status==='active'&&!role.selected_role&&!role.locked&&autoSelect&&role.options?.length===1)
   return readAccess(userId,role.options[0].selection,false)
  const selected=role.selected_role
  const payload=selected&&role.access?bindHomeCompany(role.access):empty
  return {
   role,
   profile:p.data?{...p.data,is_super_admin:!!selected&&payload.super_admin===true}:null,
   access:selected?{
    ...payload,
    role_assignments:payload.roles||[],
    roles:(payload.permissions||[]).map(x=>({organization_id:x.organization_id,permission:x.permission_key})),
    organizations:payload.organizations||[],
    projects:payload.projects||[],
    permissions:payload.permissions||[],
    project_permissions:payload.project_permissions||[]
   }:empty
  }
 }

 function applyAccess(result){
  setProfile(result.profile);setAccess(result.access);setRoleState(result.role);setRoleError(null)
 }
 function clearAccess(){
  setProfile(null);setAccess(empty);setRoleState({options:[],selected_role:null,locked:false});setRoleError(null)
 }
 async function load(next){
  const n=++sequence.current
  const key=next?.user?.id?getSessionKey(next):null
  if(key!==sessionKey.current){sessionKey.current=key;clearAccess();setLoading(!!next?.user)}
  currentSession.current=next
  setSession(next)
  if(!next?.user){clearAccess();setLoading(false);return}
  try{
   const result=await readAccess(next.user.id)
   if(n===sequence.current)applyAccess(result)
  }catch(e){
   console.error('Role context load failed',e)
   if(n===sequence.current){clearAccess();setRoleError(e)}
  }finally{if(n===sequence.current)setLoading(false)}
 }
 useEffect(()=>{
  let active=true
  // Auth callbacks must return before making another Supabase request.
  const {data:sub}=supabase.auth.onAuthStateChange((_event,next)=>{
   setTimeout(()=>{if(active)load(next)},0)
  })
  return()=>{active=false;sequence.current++;sub.subscription.unsubscribe()}
 },[])

 async function selectRole(selection){
  const id=currentSession.current?.user?.id
  if(!id||roleState.locked||!roleState.options?.some(o=>o.selection===selection))throw Error('BAFM_ROLE_NOT_ASSIGNED')
  const key=sessionKey.current
  const n=++sequence.current
  const result=await readAccess(id,selection,false)
  if(n===sequence.current)applyAccess(result)
  else if(key===sessionKey.current&&currentSession.current?.user?.id===id)await load(currentSession.current)
 }

 const can=(permission,org=null)=>{
  if(profile?.status!=='active'||!roleState.selected_role)return false
  // Every active user can open their own server-filtered action inbox.
  if(permission==='notifications.view')return true
  if(permission===companyAdminPermission)return companyWorkspace(access,profile).isSuperAdmin
  if(permission===ownerPortalPermission)return hasOwnerPortalAccess(access)
  if(permission.startsWith(ownerSetupPermissionPrefix)){
   const underlying=permission.slice(ownerSetupPermissionPrefix.length)
   const scope=org||companyWorkspace(access,profile).companyId
   const explicit=hasFacilitiesPermission(access?.permissions,underlying,scope)||hasFacilitiesPermission(access?.project_permissions,underlying,scope)
   return ownerSetupAllowed(access,scope,explicit)
  }
  if(access?.super_admin)return true
  return hasFacilitiesPermission(access?.permissions,permission,org)||
   hasFacilitiesPermission(access?.project_permissions,permission,org)
 }

 const canScoped=(permission,scope={})=>{
  if(!can(permission,scope.organization_id||null))return false
  if(access?.super_admin)return true
  if(!hasFacilitiesPermission(access?.permissions,permission,scope.organization_id||null)){
   return hasScopedCyclePermission(access?.project_permissions,permission,scope)
  }
  if(!scope.project_id&&!scope.site_id&&!scope.discipline_code)return true

  return (access?.projects||[]).some(p=>
    (!scope.organization_id||p.organization_id===scope.organization_id)&&
    (!scope.project_id||p.project_id===scope.project_id)&&
    (!scope.site_id||!p.site_id||p.site_id===scope.site_id)&&
    (!scope.discipline_code||!p.discipline_code||p.discipline_code===scope.discipline_code)
  )
 }

 const refreshProfile=async()=>{
  if(!currentSession.current?.user?.id)return
  await load(currentSession.current)
 }

 const value=useMemo(()=>({
  session,
  user:session?.user||null,
  profile,
  access,
  loading,
  roleOptions:roleState.options||[],
  activeRole:roleState.selected_role,
  roleLocked:!!roleState.locked,
  roleError,
  selectRole,
  can,
  canScoped,
  signIn:(email,password)=>supabase.auth.signInWithPassword({email,password}),
  signOut:()=>supabase.auth.signOut({scope:'local'}),
  refreshProfile
 }),[session,profile,access,loading,roleState,roleError])

 return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useAuth(){
 const v=useContext(Context)
 if(!v)throw Error('AuthProvider missing')
 return v
}


