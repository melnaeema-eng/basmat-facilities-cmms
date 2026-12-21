-- Keep the legacy permission bridge aligned with the current ACL keys used by
-- client/owner management.  Without these two direct mappings, organization
-- administrators can see owners in the UI but RLS silently filters UPDATEs.

create or replace function public.bf_can(p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case lower(coalesce(p_permission, ''))
    when 'clients.view' then public.bf_acl_has_permission(p_org, 'clients.view', auth.uid())
    when 'clients.manage' then public.bf_acl_has_permission(p_org, 'clients.manage', auth.uid())
    else public.bf_acl_legacy_can(p_org, p_permission, auth.uid())
  end;
$$;

revoke all on function public.bf_can(uuid,text) from public;
grant execute on function public.bf_can(uuid,text) to authenticated;

notify pgrst, 'reload schema';
