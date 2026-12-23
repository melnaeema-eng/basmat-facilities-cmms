import {useEffect,useId,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import './ErrorPopup.css'

export default function ErrorPopup({value,message,lang,kind='error'}){
 const [dismissed,setDismissed]=useState(null)
 const button=useRef(null),heading=useId(),description=useId()
 const visible=!!message&&dismissed!==value
 useEffect(()=>{
  if(!visible)return
  const previous=document.activeElement
  button.current?.focus({preventScroll:true})
  const trap=e=>{
   if(e.key==='Tab'&&button.current){e.preventDefault();button.current.focus({preventScroll:true})}
  }
  document.addEventListener('keydown',trap)
  return()=>{document.removeEventListener('keydown',trap);if(previous?.isConnected)previous.focus({preventScroll:true})}
 },[visible])
 if(!visible||typeof document==='undefined')return null
 const ar=lang==='ar'
 return createPortal(
  <div className="system-error-backdrop" dir={ar?'rtl':'ltr'}>
   <section className={"system-error-dialog"+(kind==='success'?' system-success-dialog':'')} role="alertdialog" aria-modal="true" aria-labelledby={heading} aria-describedby={description}>
    <h2 id={heading}>{kind==='success'?(ar?'تم الإجراء بنجاح':'Action completed successfully'):(ar?'تعذر إتمام الإجراء':'Unable to complete the action')}</h2>
    <p id={description}>{message}</p>
    <div className="system-error-actions"><button ref={button} type="button" className="btn primary" onClick={()=>setDismissed(value)}>{ar?'موافق':'OK'}</button></div>
   </section>
  </div>,document.body)
}
