// Locations need only their own hierarchy and filter metadata, not assets/contracts.
// Requests remain scoped by company and subject to the current visitor's RLS.
const definitions={sites:'bf_sites',buildings:'bf_buildings',floors:'bf_floors',zones:'bf_zones',rooms:'bf_rooms',organizations:'bf_organizations',clients:'bf_clients'}
export const locationRows=(data,key)=>Array.isArray(data?.[key])?data[key]:[]
export async function readLocationData(client,organizationId){
 if(!organizationId)throw Error('A company must be selected.')
 const entries=await Promise.all(Object.entries(definitions).map(async([key,table])=>{
  const rows=[]
  for(let start=0;start<100000;start+=500){
   const {data,error}=await client.from(table).select('*').eq(key==='organizations'?'id':'organization_id',organizationId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+499)
   if(error)throw error
   const batch=Array.isArray(data)?data:[]
   rows.push(...batch.filter(row=>row&&(key==='organizations'?row.id:row.organization_id)===organizationId))
   if(batch.length<500)return [key,rows]
  }
  throw Error('Dataset exceeds the current 100,000-record client limit. Use server-side pagination.')
 }))
 return Object.fromEntries(entries)
}
