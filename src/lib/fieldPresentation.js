export function fieldPersonName(id,people,lang){
 return people.find(p=>p.id===id&&p.full_name?.trim())?.full_name.trim()||(lang==='ar'?'الاسم غير متاح':'Name unavailable')
}
export function fieldVisitState(data,userId,allowed){
 if(!data||!allowed)return {mode:'hidden',latest:null,missing:[]}
 const own=data.visits.filter(v=>v.technician_id===userId)
 if(own.some(v=>v.status==='open'))return {mode:'active',latest:null,missing:[]}
 const latest=own.filter(v=>v.status==='finished').sort((a,b)=>new Date(b.finished_at)-new Date(a.finished_at))[0]||null
 if(!latest)return {mode:'start',latest:null,missing:[]}
 const missing=[]
 if(data.requirements){
  if(data.visits.some(v=>v.status==='open'))missing.push('visits')
  if(!data.visits.some(v=>v.status==='finished'&&data.labor.some(l=>l.visit_id===v.id)))missing.push('labor')
  if(data.requirements.require_evidence&&!data.evidence.some(e=>e.status==='ready'))missing.push('evidence')
 }
 return {mode:'finished',latest,missing}
}
