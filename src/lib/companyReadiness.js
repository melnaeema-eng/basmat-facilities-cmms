// Read-only checks; null means not verified, never missing.
export const readinessChecks=[
 {key:'owners',table:'bf_clients',permission:'clients.view',path:'/owners',ar:'الملاك',en:'Owners',filters:{status:'active',party_role:'owner'}},
 {key:'contracts',table:'bf_contracts',permission:'contracts.view',path:'/contracts',ar:'العقود',en:'Contracts',filters:{status:'active'}},
 {key:'projects',table:'bf35_projects',permission:'projects.view',path:'/project-setup',ar:'المشاريع',en:'Projects',filters:{status:'active'}},
 {key:'sites',table:'bf_sites',permission:'sites.view',path:'/sites',ar:'المواقع',en:'Sites',filters:{status:'active'}},
 {key:'buildings',table:'bf_buildings',permission:['locations.view','sites.view'],path:'/locations',ar:'المباني والمواقع الداخلية',en:'Buildings and internal locations',filters:{status:'active'}},
 {key:'assets',table:'bf_assets',permission:'assets.view',path:'/assets',ar:'الأصول',en:'Assets',filters:{status:'active'}},
 {key:'warehouses',table:'bf_inv_warehouses',permission:'inventory.view',path:'/inventory?tab=warehouses',ar:'المستودعات',en:'Warehouses',filters:{status:'active'}},
 {key:'bins',table:'bf_inv_bins',permission:'inventory.view',path:'/inventory?tab=warehouses',ar:'مواقع التخزين داخل المستودع',en:'Warehouse storage bins',filters:{}},
 {key:'parts',table:'bf_inv_parts',permission:'inventory.view',path:'/inventory?tab=parts',ar:'أصناف وقطع الغيار',en:'Parts and consumables',filters:{status:'active'}},
 {key:'team',table:'bf_acl_user_organizations',permission:'users.view',path:'/users',ar:'المستخدمون النشطون',en:'Active memberships',filters:{is_active:true},column:'user_id'},
 {key:'ppm',table:'bf_ppm_plans',permission:'ppm.view',path:'/ppm',ar:'خطط الصيانة الوقائية',en:'Preventive maintenance plans',filters:{status:'active'}}
]
// Company readiness is an owner-only view, not a side effect of operational management grants.
export function canViewCompanyReadiness(activeRole,organizationId){
 return !!organizationId&&activeRole?.role_code==='owner_rep'&&activeRole.organization_id===organizationId
}
export const readinessRoots=['/','/project-setup','/corrective','/ppm','/inventory']
export function readinessReturn(search){
 const path=new URLSearchParams(search).get('readinessReturn')
 return readinessRoots.includes(path)?path:null
}
export function readinessLink(path,from){
 const [root,qs='']=path.split('?'),params=new URLSearchParams(qs)
 if(readinessRoots.includes(from)&&root!==from)params.set('readinessReturn',from)
 const query=params.toString()
 return root+(query?'?'+query:'')
}
export function summarizeReadiness(rows){
 return {present:rows.filter(r=>r.count>0).length,missing:rows.filter(r=>r.count===0).length,unknown:rows.filter(r=>r.count==null).length}
}
export async function readCompanyReadiness(client,org,can){
 if(!org)return []
 return Promise.all(readinessChecks.map(async check=>{
  if(!(Array.isArray(check.permission)?check.permission.some(key=>can(key,org)):can(check.permission,org)))return {...check,count:null}
  try{
   let q=client.from(check.table).select(check.column||'id',{count:'exact',head:true}).eq('organization_id',org)
   for(const [key,value] of Object.entries(check.filters))q=q.eq(key,value)
   const {count,error}=await q
   return {...check,count:!error&&Number.isInteger(count)&&count>=0?count:null}
  }catch{return {...check,count:null}}
 }))
}
