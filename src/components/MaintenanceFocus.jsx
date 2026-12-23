import './MaintenanceFocus.css'
export function NextActionCard({action,lang='ar',children}){
 if(!action)return null
 const ar=lang==='ar'
 return <div className={'maintenance-focus'+(action.terminal?' is-finished':'')} role="status" aria-live="polite" aria-atomic="true">
  <span className="maintenance-focus-label">{action.terminal?(ar?'حالة العمل':'Work status'):(ar?'الإجراء التالي':'Next action')}</span>
  <h2>{action.title}</h2>
  {!action.terminal&&<p><strong>{ar?'المسؤول: ':'Responsible: '}</strong>{action.responsible}</p>}
  {children}
 </div>
}
// Navigate within the actual record without changing its data or losing the draft.
export function focusMaintenanceSection(id){
 const element=document.getElementById(id)
 if(!element)return false
 for(let parent=element.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true
 element.scrollIntoView({behavior:'smooth',block:'start'})
 element.focus({preventScroll:true})
 return true
}
export function FocusSectionButton({target,lang='ar',label,onNavigate}){
 return <button type="button" className="btn primary" onClick={()=>{onNavigate?.();if(!focusMaintenanceSection(target))window.alert(lang==='ar'?'تعذر العثور على الإجراء المطلوب في هذه الصفحة. حدّث البيانات وحاول مرة أخرى.':'The required action could not be found on this page. Refresh the data and try again.')}}>{label||(lang==='ar'?'انتقل للإجراء المطلوب':'Go to next action')}</button>
}
export function StageSection({completed=false,label,children}){
 return completed?<details className="maintenance-history"><summary>{label}</summary>{children}</details>:<>{children}</>
}
