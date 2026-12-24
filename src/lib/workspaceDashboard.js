import {supabase} from './supabaseClient'
import {dashboardToday,dashboardFilterKeys} from './workspaceCore'
export async function loadWorkspaceDashboard(can,organizationId,projectScope=false,filter='all',offset=0,client=supabase){
 const result={counts:{},errors:[],rows:[],assets:{}}
 if(!organizationId)return result
 const requested=dashboardFilterKeys.includes(filter)?filter:'all'
 if(projectScope){
  const {data,error}=await client.rpc('bf_fac_dashboard_projects_v2',{p_org:organizationId,p_filter:requested,p_offset:Math.max(0,offset)})
  if(error)return {...result,errors:['projects']}
  if(!data?.counts)return {...result,errors:['projectScope']}
  // Do not display permission categories outside the selected role.
  const counts={}
  for(const k of ['total','open','execution','completed','overdue'])if(can('corrective.view')&&Object.hasOwn(data.counts,k))counts[k]=data.counts[k]
  for(const k of ['ppmTotal','ppmDone','ppmOverdue'])if(can('ppm.view')&&Object.hasOwn(data.counts,k))counts[k]=data.counts[k]
  if(can('assets.view')&&Object.hasOwn(data.counts,'assets'))counts.assets=data.counts.assets
  return {...result,counts,rows:can('corrective.view')?data.rows||[]:[],assets:can('assets.view')?data.assets||{}:{}}
 }
 const now=new Date(),today=dashboardToday(now)
 const done=['completed','approved','closed']
 const active='(completed,approved,closed,cancelled)'
 const overdue=q=>q.not('status','in',active).or('sla_status.eq.breached,completion_due_at.lt.'+now.toISOString())
 const filterWork=(q,key)=>{
  q=q.neq('status','cancelled')
  if(key==='open')return q.not('status','in',active)
  if(key==='execution')return q.eq('status','in_progress')
  if(key==='completed')return q.in('status',done)
  if(key==='overdue')return overdue(q)
  return q
 }
 function query(table){return client.from(table).select('id',{count:'exact',head:true}).eq('organization_id',organizationId)}
 const definitions=[
  ['assets','assets.view',()=>query('bf_assets').neq('status','archived')],
  ...dashboardFilterKeys.map(key=>[key==='all'?'total':key,'corrective.view',()=>filterWork(query('bf_work_orders'),key)]),
  ['ppmTotal','ppm.view',()=>query('bf_ppm_jobs').neq('status','cancelled')],
  ['ppmDone','ppm.view',()=>query('bf_ppm_jobs').in('status',done)],
  ['ppmOverdue','ppm.view',()=>query('bf_ppm_jobs').not('status','in',active).lt('due_date',today)]
 ]
 // Limit concurrent RLS-heavy counts; a failure in one section does not erase others.
 const tasks=definitions.filter(([,permission])=>can(permission))
 for(let i=0;i<tasks.length;i+=3)await Promise.all(tasks.slice(i,i+3).map(async([key,,run])=>{
  try{const {count,error}=await run();if(error)throw error;result.counts[key]=count}
  catch{result.counts[key]=null;result.errors.push(key)}
 }))
 if(can('corrective.view')){
  try{
   const start=Math.max(0,offset)
   const q=client.from('bf_work_orders').select('id,work_order_number,title,priority,status,asset_id,completion_due_at,created_at,sla_status').eq('organization_id',organizationId)
   const {data,error}=await filterWork(q,requested).order('created_at',{ascending:false}).order('id').range(start,start+9)
   if(error)throw error
   result.rows=data||[]
   const ids=[...new Set(result.rows.map(x=>x.asset_id).filter(Boolean))]
   if(can('assets.view')&&ids.length){
    const {data:assets,error:assetError}=await client.from('bf_assets').select('id,asset_tag,name_ar,name_en,serial_number').in('id',ids).eq('organization_id',organizationId)
    if(assetError)result.errors.push('assetNames');else result.assets=Object.fromEntries((assets||[]).map(a=>[a.id,a]))
   }
  }catch{result.errors.push('recent')}
 }
 return result
}
