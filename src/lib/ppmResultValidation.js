// Mirror server-side bf5_action checklist validation without weakening it.
export function validatePPMResult(step,{result,reading,comment}){
 if(!['pass','fail','na'].includes(result))return 'Checklist result required'
 const note=String(comment??'').trim()
 if(result==='na'){
  if(step.required)return 'Required step cannot be marked N/A'
  if(note.length<5)return 'N/A requires justification'
  return null
 }
 if(step.response_type==='reading'){
  if(reading==null||String(reading).trim()===''||!Number.isFinite(Number(reading)))return 'Reading required'
  const n=Number(reading)
  if(result==='pass'&&((step.min_value!=null&&step.min_value!==''&&n<Number(step.min_value))||(step.max_value!=null&&step.max_value!==''&&n>Number(step.max_value))))return 'Reading outside limits cannot pass'
 }
 if(step.response_type==='text'&&note.length<3)return 'Text response required'
 if(result==='fail'&&note.length<5)return 'Failure requires details'
 return null
}
