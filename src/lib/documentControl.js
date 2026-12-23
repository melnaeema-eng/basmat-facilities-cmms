import {supabase} from './supabaseClient'
export async function loadDocumentControl(f={}){const {data,error}=await supabase.rpc('bf30_center',{p_org:f.organization_id||null,p_client:f.client_id||null,p_type:f.document_type||null,p_status:f.status||null,p_limit:f.limit||300});if(error)throw error;return data}
export async function createControlledDocument(v){const {data,error}=await supabase.rpc('bf30_create_document',{p_org:v.organization_id,p_client:v.client_id,p_site:v.site_id||null,p_asset:v.asset_id||null,p_type:v.document_type,p_title:v.title,p_discipline:v.discipline||'general',p_expiry:v.expiry_date||null});if(error)throw error;return data}
export async function addDocumentRevision(v){const {data,error}=await supabase.rpc('bf30_add_revision',{p_document:v.document_id,p_revision:v.revision,p_description:v.description||'',p_issue_date:v.issue_date||null,p_file_name:v.file_name||null,p_file_url:v.file_url||null,p_file_size:v.file_size||null,p_mime_type:v.mime_type||null,p_checksum:v.checksum||null});if(error)throw error;return data}
export async function archiveControlledDocument(id){const {error}=await supabase.rpc('bf30_archive_document',{p_document:id});if(error)throw error}

export const CONTROLLED_BUCKET='bf30-controlled-documents'
const PREFIX='storage:'+CONTROLLED_BUCKET+'/'
const MIME={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',doc:'application/msword',xls:'application/vnd.ms-excel',ppt:'application/vnd.ms-powerpoint',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}
export const controlledFileAccept=Object.keys(MIME).map(x=>'.'+x).join(',')
export function validateControlledFile(file,lang='ar'){
 const ext=file?.name?.split('.').pop()?.toLowerCase()
 if(!file||!MIME[ext]||file.size<1||file.size>25*1024*1024)throw new Error(lang==='ar'?'اختر ملف PDF أو Office أو صورة بحجم لا يتجاوز 25 ميغابايت.':'Choose a PDF, Office file or image up to 25 MB.')
 return {ext,mime:MIME[ext]}
}
export async function uploadControlledFile(org,documentId,file,lang){
 const {ext,mime}=validateControlledFile(file,lang)
 const path=org+'/'+documentId+'/'+crypto.randomUUID()+'.'+ext
 const {error}=await supabase.storage.from(CONTROLLED_BUCKET).upload(path,file,{contentType:mime,upsert:false})
 if(error)throw error
 return {file_name:file.name,file_url:PREFIX+path,file_size:file.size,mime_type:mime}
}
export const isControlledFile=url=>typeof url==='string'&&url.startsWith(PREFIX)
export async function downloadControlledFile(url,name){
 if(!isControlledFile(url))throw new Error('Invalid document file')
 const {data,error}=await supabase.storage.from(CONTROLLED_BUCKET).createSignedUrl(url.slice(PREFIX.length),60,{download:name||true})
 if(error)throw error
 const a=document.createElement('a');a.href=data.signedUrl;a.rel='noopener noreferrer';a.click()
}
