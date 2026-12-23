-- Supplement factual missing records on one's own finished visit; never reopen it.
begin;
do $patch$
declare definition text:=pg_get_functiondef('public.bf9_action(text,uuid,uuid,jsonb)'::regprocedure);
 old_labor text:=$old$if p_action='labor' then
   if v.status<>'open' then raise exception 'Visit is not open';end if;$old$;
 new_labor text:=$new$if p_action='labor' then
   if v.status='finished' then
    -- bf23_finished_visit_recovery
    if v.technician_id<>actor or not public.bf9_can(p_wo,true) or v.finished_at is null
    then raise exception 'Permission denied' using errcode='42501';end if;
    perform 1 from public.bf_work_orders where id=p_wo and status in('accepted','in_progress') for update;
    if not found then raise exception 'Visit is not open';end if;
   elsif v.status<>'open' then raise exception 'Visit is not open';end if;$new$;
 old_evidence text:=$old$if not found or v.status<>'open' or v.technician_id<>actor
  then raise exception 'Your open visit is required';end if;$old$;
 new_evidence text:=$new$if not found or v.status not in('open','finished') or v.technician_id<>actor
  then raise exception 'Your open visit is required';end if;
  if v.status='finished' then
   if v.finished_at is null then raise exception 'Your open visit is required';end if;
   perform 1 from public.bf_work_orders where id=p_wo and status in('accepted','in_progress') for update;
   if not found then raise exception 'Your open visit is required';end if;
  end if;$new$;
begin
 if strpos(definition,'bf23_finished_visit_recovery')>0 then return;end if;
 if strpos(definition,old_labor)=0 or strpos(definition,old_evidence)=0
  or strpos(definition,'Labor exceeds visit end')=0 or strpos(definition,'Overlapping labor interval')=0
  then raise exception 'Field action changed; review recovery before applying';end if;
 execute replace(replace(definition,old_labor,new_labor),old_evidence,new_evidence);
end $patch$;
create or replace function public.bf9_finished_visit_recovery_available() returns boolean
language sql stable set search_path='' as $$ select true $$;
revoke all on function public.bf9_finished_visit_recovery_available() from public,anon;
grant execute on function public.bf9_finished_visit_recovery_available() to authenticated;
commit;
