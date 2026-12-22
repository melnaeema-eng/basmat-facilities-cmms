-- Honor the already-assigned contracts.manage ACL in the existing contract RLS.
-- Preserve all current bridge mappings and the fallback. No role/data changes.
do $patch$
declare definition text; patched text;
begin
  definition := pg_get_functiondef('public.bf_can(uuid,text)'::regprocedure);
  if position('when ''contracts.manage'' then' in lower(definition)) > 0 then return; end if;
  if position('when ''contracts.view'' then public.bf_acl_has_permission(p_org,''contracts.view'',auth.uid())' in definition)=0 then
    raise exception 'Unexpected permission bridge definition; manual review required';
  end if;
  patched := replace(definition,
    'when ''contracts.view'' then public.bf_acl_has_permission(p_org,''contracts.view'',auth.uid())',
    'when ''contracts.view'' then public.bf_acl_has_permission(p_org,''contracts.view'',auth.uid()) when ''contracts.manage'' then public.bf_acl_has_permission(p_org,''contracts.manage'',auth.uid())');
  execute patched;
end
$patch$;
notify pgrst, 'reload schema';
