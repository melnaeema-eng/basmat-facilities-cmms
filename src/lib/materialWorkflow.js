const number=v=>Number(v||0)
export const outstanding=l=>Math.max(0,number(l.quantity)-number(l.issued_qty)-number(l.reserved_qty))
export const toReceive=a=>Math.max(0,number(a.issued_qty)-number(a.received_qty)-number(a.returned_unreceived_qty))
export const toSettle=a=>Math.max(0,number(a.received_qty)-number(a.consumed_qty)-number(a.returned_received_qty))
export const lotBalance=s=>number(s.quantity)-number(s.reserved)
export function eligibleLots(lots,line,org,today){
 return lots.filter(s=>s.part_id===line.part_id&&s.organization_id===org&&(s.owner_client_id??null)===(line.owner_client_id??null)&&lotBalance(s)>0&&(!s.expires_on||s.expires_on>=today))
}
export function allocationActions(a,{manager,executor}){
 return [...(manager&&number(a.reserved_qty)>0?['issue','release']:[]),
 ...((manager||executor)&&toReceive(a)>0?['receive']:[]),
 ...((manager||executor)&&toSettle(a)>0?['consume']:[]),
 ...(manager&&(toReceive(a)>0||toSettle(a)>0)?['return']:[])]
}
export function materialWorkflow({row,lines,allocations,lots,today,manager,approver,executor,userId}){
 const isIndependent=row.created_by!==userId
 if(row.status==='submitted')return lines.length?{step:'approve',target:'material-actions',allowed:!!approver&&isIndependent,role:'approver'}:{step:'add_line',target:'material-add',allowed:!!(manager||executor),role:'requester'}
 if(row.status!=='approved')return {step:row.status,target:null,allowed:false,role:null}
 // Reconcile material already issued before opening more reservations.
 const next=allocations.find(a=>toReceive(a)>0)
 if(next)return {step:'receive',target:'material-allocation-'+next.id,allowed:!!(manager||executor),role:'technician',allocationId:next.id}
 const custody=allocations.find(a=>toSettle(a)>0)
 if(custody)return {step:'consume',target:'material-allocation-'+custody.id,allowed:!!(manager||executor),role:'technician',allocationId:custody.id}
 const reserved=allocations.find(a=>number(a.reserved_qty)>0)
 if(reserved)return {step:'issue',target:'material-allocation-'+reserved.id,allowed:!!manager,role:'manager',allocationId:reserved.id}
 const open=lines.filter(l=>outstanding(l)>0)
 const reservable=open.find(l=>eligibleLots(lots,l,row.organization_id,today).length)
 if(reservable)return {step:'reserve',target:'material-reserve-'+reservable.id,allowed:!!manager,role:'manager',lineId:reservable.id}
 if(open.length)return {step:'stock_missing',target:'material-reserve-'+open[0].id,allowed:!!manager,role:'manager',lineId:open[0].id}
 return {step:'close',target:'material-actions',allowed:!!manager,role:'manager'}
}
