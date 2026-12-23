// Presentation only: never change the original database error, its code, or access checks.
const rules = [
 [/invalid legacy stock quantity, cost, currency or reference/i,'أدخل كمية صحيحة وتكلفة الوحدة الفعلية والعملة ومرجع المستند.','Enter a valid quantity, actual unit cost, currency and document reference.'],
 [/legacy conversion requires a company-owned material line/i,'التسوية متاحة للرصيد الأساسي العادي المملوك للشركة فقط.','Reclassification is available only for ordinary company-owned legacy stock.'],
 [/insufficient unreserved legacy stock/i,'تغير الرصيد الأساسي المتاح. حدّث الطلب واختر كمية متاحة غير محجوزة.','Available legacy stock changed. Refresh the request and choose an available unreserved quantity.'],
 [/approved request with outstanding quantity required/i,'الطلب غير معتمد أو لا توجد كمية متبقية للحجز. حدّث الطلب.','The request is not approved or has no outstanding quantity. Refresh the request.'],
 [/stock location or part is inactive/i,'الصنف أو المستودع غير نشط. راجع بياناته قبل الحجز.','The item or warehouse is inactive. Review its details before reserving.'],
 [/idempotency key conflict/i,'تغيرت بيانات العملية السابقة. حدّث الطلب قبل المحاولة مجددًا.','The previous operation data changed. Refresh the request before retrying.'],

 [/resolve the linked inventory request first|reconcile legacy material custody|reconcile advanced material custody/i,'سوِّ طلب المخزون المرتبط وسجّل الاستهلاك أو الإرجاع قبل تقديم الإنجاز.','Resolve the linked inventory request and record consumption or return before submitting completion.'],
 [/finish all field visits before completion/i,'أنه جميع الزيارات المفتوحة قبل تقديم الإنجاز.','Finish all open visits before submitting completion.'],
 [/a finished visit with recorded labor is required/i,'يلزم وجود زيارة منتهية وساعات عمل مسجلة قبل تقديم الإنجاز.','A finished visit with recorded labor is required before completion.'],
 [/verified field evidence is required/i,'أضف مرفقًا موثقًا قبل تقديم الإنجاز.','Verified field evidence is required before completion.'],
 [/work performed is required/i,'أدخل وصفًا للأعمال المنفذة لا يقل عن عشرة أحرف.','Enter a description of the work performed of at least ten characters.'],
 [/tests or a justified not-applicable statement are required/i,'سجّل نتائج الاختبارات أو سبب عدم انطباقها.','Record test results or explain why tests are not applicable.'],
 [/asset location creation permission required/i,'إضافة موقع داخلي تتطلب صلاحية إدارة هذا الأصل وعضوية نشطة في شركته.','Adding an internal location requires management access to this asset and active company membership.'],
 [/asset must belong to an active site/i,'يجب أن يكون الأصل مرتبطًا بموقع نشط قبل إضافة المواقع الداخلية.','The asset must belong to an active site before adding internal locations.'],
 [/invalid internal location details/i,'اختر المستوى والموقع الأب وأدخل اسمًا صحيحًا.','Select the level and parent and enter a valid name.'],
 [/internal location parent is outside the asset site or inactive/i,'الموقع الأب غير نشط أو خارج موقع هذا الأصل. اختر موقعًا تابعًا للأصل.','The parent location is inactive or outside this asset site. Select a location within the asset site.'],
 [/matching internal location is inactive/i,'يوجد موقع بالاسم نفسه لكنه غير نشط. اطلب من مسؤول المواقع إعادة تفعيله.','A matching location is inactive. Ask the location administrator to restore it.'],

 [/active approved missing part request required/i,'الطلب غير معتمد أو أمر العمل لم يعد مفتوحًا. راجع حالة الطلب.','The request is not approved or the work order is no longer active. Check its status.'],
 [/independent maintenance approval required/i,'يجب أن يراجع الطلب مشرف مخوّل غير مقدّم الطلب.','An authorized supervisor other than the requester must review the request.'],
 [/select an active catalog part/i,'اختر صنفًا نشطًا من قائمة مستودع الشركة.','Select an active catalog item from the company warehouse.'],
 [/catalog names, manufacturer and part number are required/i,'أكمل أسماء الصنف والمصنّع ورقم القطعة قبل إضافتها.','Complete the item names, manufacturer and part number before registering it.'],
 [/invalid request details/i,'بيانات الطلب غير مكتملة أو غير صالحة. راجع الاسم والكمية والسبب وحالة الطلب.','Request details are incomplete or invalid. Check the name, quantity, reason and request status.'],
 [/rejection reason required/i,'أدخل سبب الرفض (خمسة أحرف على الأقل).','Enter a rejection reason (at least five characters).'],
 [/idempotency key conflict/i,'تغيرت بيانات الطلب أثناء المحاولة. حدّث القائمة ثم أعد المحاولة.','The request changed during the attempt. Refresh the list and retry.'],

 [/^assignee lacks execution permission$/i,'الفني المحدد لا يمتلك صلاحية تنفيذ الصيانة الوقائية. اختر فنيًا مخوّلًا.','The selected technician lacks preventive maintenance execution permission. Choose an authorized technician.'],
 [/technician lacks (ppm|preventive maintenance) execution permission|ppm project execution permission required/i,'لا توجد صلاحية لتنفيذ الصيانة الوقائية في هذا النطاق. اختر فنيًا مخوّلًا.','Preventive maintenance execution permission is required in this scope. Choose an authorized technician.'],
 [/technician lacks corrective execution permission/i,'الفني المحدد لا يمتلك صلاحية تنفيذ الصيانة التصحيحية. اختر فنيًا مخوّلًا.','The selected technician lacks corrective maintenance execution permission. Choose an authorized technician.'],
 [/assignee does not have execution permission|technician lacks execution permission|assigned technician.*permission/i,'الفني المحدد لا يملك صلاحية التنفيذ في الشركة أو المشروع أو الموقع المحدد.','The selected technician does not have execution permission in the selected company, project or site.'],
 [/project work order creation permission required/i,'إنشاء أمر العمل يتطلب صلاحية الإنشاء في المشروع المحدد.','Creating a work order requires work order creation permission in the selected project.'],
 [/project access management permission required/i,'إدارة إسناد المشاريع تتطلب صلاحية إدارة الوصول إلى المشاريع.','Managing project assignments requires project access management permission.'],
 [/project maintenance management permission required/i,'تحتاج إلى صلاحية إدارة الصيانة في المشروع المحدد.','Maintenance management permission is required in the selected project.'],
 [/ppm assignment permission required/i,'إسناد مهمة الصيانة الوقائية يتطلب صلاحية الإسناد.','Preventive maintenance assignment permission is required.'],
 [/not the assigned technician|assigned technician required/i,'يجب إسناد العمل إلى الفني المخوّل قبل التنفيذ.','The work must be assigned to the authorized technician before execution.'],
 [/technician has a scheduling conflict/i,'يوجد تعارض في جدول الفني. اختر موعدًا آخر أو فنيًا متاحًا.','The technician has a scheduling conflict. Select another time or available technician.'],
 [/active site requires geographic location/i,'تفعيل الموقع يتطلب تحديد موقعه الجغرافي.','An active site requires a geographic location.'],
 [/approved procedure required|select an approved procedure|procedure is not approved/i,'اختر إجراء صيانة وقائية معتمدًا قبل المتابعة.','Select an approved preventive maintenance procedure before continuing.'],
 [/add procedure steps first/i,'أضف خطوات الإجراء أولًا.','Add procedure steps first.'],
 [/complete (every checklist step|all required procedure steps)|resolve failed steps/i,'أكمل جميع خطوات الفحص المطلوبة وعالج الخطوات غير المجتازة قبل المتابعة.','Complete all required checklist steps and resolve failed steps before continuing.'],
 [/required step cannot be marked n\/a/i,'لا يمكن تحديد خطوة إلزامية على أنها غير منطبقة.','A required step cannot be marked not applicable.'],
 [/n\/a requires justification/i,'أدخل سبب عدم انطباق الخطوة.','Enter a justification for marking the step not applicable.'],
 [/reading outside limits cannot pass/i,'لا يمكن اعتماد قراءة خارج الحدود المسموح بها.','A reading outside the allowed limits cannot pass.'],
 [/text response required/i,'سجّل النتيجة النصية أو القياسات الفعلية في الحقل المطلوب قبل الحفظ (ثلاثة أحرف على الأقل).','Enter the actual text result or measurements in the required field before saving (at least three characters).'],
 [/checklist result required/i,'اختر نتيجة خطوة الفحص قبل الحفظ.','Select the checklist result before saving.'],
 [/reading required/i,'أدخل القراءة المطلوبة.','Enter the required reading.'],
 [/failure requires details|diagnosis is required/i,'أدخل تفاصيل العطل والتشخيص المطلوب.','Enter the required failure details and diagnosis.'],
 [/procedure category does not match asset|manufacturer mismatch|model mismatch/i,'الإجراء لا يطابق فئة الأصل أو الشركة المصنعة أو الموديل.','The procedure does not match the asset category, manufacturer or model.'],
 [/ppm job is not schedulable|work order is not schedulable/i,'لا يمكن جدولة المهمة في حالتها الحالية.','The task cannot be scheduled in its current state.'],
 [/schedule cannot start in the distant past|invalid schedule window|invalid schedule horizon|invalid date range/i,'الفترة الزمنية غير صالحة. راجع تاريخ البداية والنهاية.','The time range is invalid. Check the start and end dates.'],
 [/pause active plans before archiving a procedure/i,'أوقف الخطط النشطة قبل أرشفة الإجراء.','Pause active plans before archiving the procedure.'],
 [/work order is closed/i,'أمر العمل مغلق ولا يمكن تنفيذ هذا الإجراء عليه.','The work order is closed and cannot accept this action.'],
 [/execute the linked approved ppm checklist/i,'نفّذ قائمة الفحص الوقائية المعتمدة والمرتبطة بأمر العمل، دون إنشاء مسار تصحيحي مكرر.','Execute the linked approved preventive checklist without starting a duplicate corrective workflow.'],
 [/finish open technician visits first|finished technician visit, actual labor and verified execution evidence required/i,'أكمل زيارات الفني وسجّل ساعات العمل وأدلة التنفيذ المطلوبة أولًا.','Finish the technician visits and record required labor and execution evidence first.'],
 [/final report required|generate the immutable technical report first/i,'أنشئ التقرير الفني النهائي قبل المتابعة.','Generate the final technical report before continuing.'],
 [/closure blocked: completion certificate required|completion certificate must be included/i,'لا يمكن الإغلاق قبل استكمال شهادة الإنجاز واعتمادها حسب دورة العمل.','Closure requires the completion certificate and its required workflow approval.'],
 [/closure blocked: owner acceptance required|owner acceptance and configured consultant review required|consultant review must precede owner acceptance/i,'استكمل مراجعة الاستشاري المطلوبة وقبول المالك قبل المتابعة.','Complete the required consultant review and owner acceptance before continuing.'],
 [/closure blocked: device required/i,'حدد الأصل المرتبط بأمر العمل قبل الإغلاق.','Select the asset linked to the work order before closing it.'],
 [/requester cannot approve own work|independent (internal |statement )?approval (is )?required|OEM_INDEPENDENT/i,'يتطلب الاعتماد مراجعًا مخوّلًا مستقلًا عن منشئ الطلب.','Approval requires an authorized reviewer independent of the requester.'],
 [/OEM_STEP_SOURCE/i,'أكمل تعليمات الخطوات ومراجعها من دليل المصنع.','Complete the step instructions and references from the manufacturer manual.'],
 [/OEM_REVIEW_REQUIRED/i,'أضف ملاحظات المراجعة وأكّد مطابقة الدليل للموديل والخطوات.','Add review notes and confirm the manual matches the model and steps.'],
 [/approval is not pending|approval belongs to an earlier revision/i,'الاعتماد ليس معلقًا أو يخص نسخة سابقة. حدّث الصفحة وراجع الحالة.','The approval is no longer pending or belongs to an earlier revision. Refresh and review its status.'],
 [/reason (is )?required|comment (is )?required|closure notes are required/i,'أدخل السبب أو الملاحظات المطلوبة لإتمام الإجراء.','Enter the required reason or comments to complete the action.'],
 [/insufficient (available )?stock/i,'الكمية المتوفرة في المخزون غير كافية.','Available stock is insufficient.'],
 [/requested parts are available in stock/i,'قطع الغيار المطلوبة متوفرة في المخزون.','The requested parts are available in stock.'],
 [/invalid .*transition|action is unavailable at the current step|invalid (closeout |integrated approval |statement )?action/i,'الإجراء غير متاح في الحالة الحالية للسجل. حدّث الصفحة وراجع المرحلة.','This action is unavailable in the current record state. Refresh and review the workflow stage.'],
 [/scope mismatch|must share one valid scope|does not belong to site|incomplete asset trace/i,'بيانات الأصل أو الموقع أو المشروع أو العقد غير متطابقة. راجع الارتباطات المحددة.','The asset, site, project or contract scope does not match. Review the selected relationships.'],
 [/invalid login credentials|invalid_credentials/i,'البريد الإلكتروني أو كلمة المرور غير صحيحة.','The email address or password is incorrect.'],
 [/email not confirmed|email_not_confirmed/i,'يرجى تأكيد بريدك الإلكتروني قبل تسجيل الدخول.','Confirm your email address before signing in.'],
 [/authentication required|jwt expired|invalid jwt|session.*expired|not authenticated|refresh token|session_not_found/i,'انتهت الجلسة أو يلزم تسجيل الدخول. سجّل الدخول مجددًا.','Your session has expired or sign-in is required. Sign in again.'],
 [/cannot coerce the result to a single json object|json object requested, multiple \(or no\) rows returned/i,'تعذر الحصول على سجل واحد مطابق. قد يكون غير موجود أو غير متاح لهذا الحساب أو توجد سجلات مكررة.','A single matching record could not be obtained. It may be missing, inaccessible to this account or duplicated.'],
 [/duplicate key|unique constraint|already exists|already registered/i,'يوجد سجل بهذه البيانات مسبقًا. راجع السجل الحالي قبل إعادة المحاولة.','A record with these details already exists. Review the existing record before retrying.'],
 [/foreign key constraint/i,'لا يمكن إتمام الإجراء بسبب وجود بيانات مرتبطة أو ارتباط غير صالح.','This action cannot be completed because of related records or an invalid reference.'],
 [/null value in column|violates not-null constraint/i,'بعض البيانات الإلزامية ناقصة. أكمل الحقول المطلوبة.','Required information is missing. Complete the required fields.'],
 [/violates check constraint|invalid input syntax|invalid payload/i,'بعض البيانات المدخلة غير صالحة. راجع الحقول وحاول مجددًا.','Some entered information is invalid. Review the fields and retry.'],
 [/could not find.*(function|column|table)|relation .* does not exist|function .* does not exist|schema cache|install .*first/i,'إحدى وظائف النظام أو مكوناته غير متاحة حاليًا. تواصل مع مسؤول النظام.','A system function or component is currently unavailable. Contact your administrator.'],
 [/failed to fetch|networkerror|network error|connection failed|load failed|timeout|timed out/i,'تعذر الاتصال بالخدمة. تحقق من الاتصال وحاول مجددًا.','Unable to connect to the service. Check your connection and retry.'],
 [/too many requests|rate limit|over_request_rate_limit/i,'تجاوزت عدد المحاولات المسموح بها مؤقتًا. انتظر قليلًا ثم حاول مجددًا.','Too many attempts. Wait briefly before retrying.'],
 [/logo must be 1 mb or less/i,'يجب ألا يتجاوز حجم الشعار 1 ميغابايت.','The logo must be 1 MB or smaller.'],
 [/png, jpg or webp logo required/i,'استخدم شعارًا بصيغة PNG أو JPG أو WebP بحجم لا يتجاوز 1 ميغابايت.','Use a PNG, JPG or WebP logo no larger than 1 MB.'],
 [/could not read logo|invalid logo/i,'تعذر قراءة الشعار أو أن الملف غير صالح.','The logo could not be read or the file is invalid.'],
 [/camera is not supported|unable to start camera|unable to start qr reader/i,'تعذر تشغيل الكاميرا. تحقق من دعم المتصفح وإذن الكاميرا.','Unable to start the camera. Check browser support and camera permission.'],
 [/payload too large|file.*too large|maximum file size/i,'حجم الملف يتجاوز الحد المسموح به. اختر ملفًا أصغر.','The file exceeds the allowed size. Choose a smaller file.'],
 [/permission denied|permission required|access denied|not authorized|row.level security|forbidden|insufficient privilege|unauthorized|authorization required/i,'ليس لديك الصلاحية المطلوبة لهذا الإجراء. تواصل مع مسؤول الصلاحيات.','You do not have the required permission for this action. Contact your access administrator.'],
 [/not found|no rows/i,'السجل المطلوب غير موجود أو غير متاح لهذا الحساب.','The requested record was not found or is unavailable to this account.'],
]

// SQLSTATE / PostgREST / Auth codes are kept even when message wording changes.
const codeMessages = {
 PGRST116: ['تعذر الحصول على سجل واحد مطابق. تحقق من وجود السجل وإمكانية الوصول إليه.','A single matching record could not be obtained. Verify the record exists and is accessible.'],
 '42501': ['ليس لديك الصلاحية المطلوبة لهذا الإجراء. تواصل مع مسؤول الصلاحيات.','You do not have the required permission for this action. Contact your access administrator.'],
 '23505': ['يوجد سجل بهذه البيانات مسبقًا.','A record with these details already exists.'],
 '23503': ['تعذر إتمام الإجراء بسبب بيانات مرتبطة أو ارتباط غير صالح.','This action cannot be completed because of related records or an invalid reference.'],
 '23502': ['أكمل البيانات الإلزامية قبل المتابعة.','Complete the required information before continuing.'],
 '23514': ['البيانات لا تستوفي شروط الحفظ. راجع الحقول المدخلة.','The data does not meet the save requirements. Review the entered fields.'],
 '22P02': ['صيغة البيانات المدخلة غير صالحة.','The entered data format is invalid.'],
 PGRST202: ['وظيفة النظام المطلوبة غير متاحة. تواصل مع مسؤول النظام.','The required system function is unavailable. Contact your administrator.'],
 PGRST204: ['أحد حقول النظام غير متاح. تواصل مع مسؤول النظام.','A required system field is unavailable. Contact your administrator.'],
 PGRST301: ['انتهت الجلسة. سجّل الدخول مجددًا.','Your session has expired. Sign in again.'],
 '42883': ['وظيفة النظام المطلوبة غير متاحة. تواصل مع مسؤول النظام.','The required system function is unavailable. Contact your administrator.'],
 '42P01': ['بيانات النظام المطلوبة غير متاحة. تواصل مع مسؤول النظام.','Required system data is unavailable. Contact your administrator.'],
}
const fallback = {
 error: ['تعذر إتمام الإجراء. أعد المحاولة أو تواصل مع مسؤول النظام.','The action could not be completed. Retry or contact your administrator.'],
 success: ['تم الإجراء بنجاح.','The action completed successfully.'],
 warning: ['يرجى مراجعة البيانات والحالة قبل المتابعة.','Review the data and status before continuing.'],
}
const normalize = s => s.trim().replace(/\s+/g,' ').toLowerCase()
const arabic = /[\u0600-\u06ff]/

export function createMessageTranslator(dictionaries = []) {
 const bilingual = new Map()
 for (const dict of dictionaries) {
  for (const [key, en] of Object.entries(dict.en || {})) {
   const ar = dict.ar?.[key]
   if (typeof en !== 'string' || typeof ar !== 'string' || !en || !ar) continue
   const pair = [ar,en]
   bilingual.set(normalize(en),pair)
   bilingual.set(normalize(ar),pair)
  }
 }
 for (const [,ar,en] of rules) {
  bilingual.set(normalize(ar),[ar,en])
  bilingual.set(normalize(en),[ar,en])
 }
 return (value, lang, kind = 'error') => {
  if (value == null || value === '') return ''
  const index = lang === 'ar' ? 0 : 1
  if (typeof value.ar === 'string' && typeof value.en === 'string') return index === 0 ? value.ar : value.en
  const message = typeof value === 'string' ? value : typeof value.message === 'string' ? value.message : ''
  if(kind==='error'){
   const material=message.match(/Resolve material request (AMR-\d{4}-\d+) and close it before proceeding/i)
   if(material)return index===0?'طلب المواد '+material[1]+' غير مغلق. استكمل اعتماد الطلب والصرف والاستلام وتسجيل الاستهلاك أو الإرجاع ثم الإغلاق قبل تقديم الإنجاز.':'Material request '+material[1]+' is not closed. Complete its approval, issue, receipt, consumption or return, and closure before submitting completion.'
   const purchase=message.match(/Complete purchasing and receipt for (PR-\d{4}-\d+) before completing/i)
   if(purchase)return index===0?'طلب الشراء '+purchase[1]+' غير مكتمل. استكمل الشراء واستلام الكمية المتبقية أولًا.':'Purchase requisition '+purchase[1]+' is incomplete. Complete purchasing and receipt of the remaining quantity first.'
  }
  const existing = bilingual.get(normalize(message))
  if (existing) return existing[index]
  if (kind === 'error') {
   for (const [pattern,ar,en] of rules) if (pattern.test(message)) return index === 0 ? ar : en
   if (codeMessages[value.code]) return codeMessages[value.code][index]
  }
  // Authored, already-localized UI strings remain intact. Unknown technical errors
  // are never exposed verbatim; do not send error details to any external service.
  if (typeof value === 'string' && message && (index === 0 ? arabic.test(message) : !arabic.test(message))) return message
  return (fallback[kind] || fallback.error)[index]
 }
}
export const translateSystemMessage = createMessageTranslator()
