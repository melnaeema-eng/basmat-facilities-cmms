-- Legitimate owner-approved closeout must use the same guarded write context
-- as the corrective API. Preserve all existing permission and material guards.
-- Only replaces the exact closing UPDATE inside the existing statement function.
begin;
do $patch$
declare target regprocedure;
 definition text;
 marker text:='bf23_statement_close_context';
 old_sql text:=$old$update public.bf_work_orders set status='closed',closed_at=coalesce(closed_at,now()),updated_at=now() where id=rec.work_order_id and status='approved';$old$;
 new_sql text:=$new$declare bf23_statement_close_context text:=current_setting('bf4.authorized_write',true);
     begin
      perform set_config('bf4.authorized_write','yes',true);
      update public.bf_work_orders set status='closed',closed_at=coalesce(closed_at,now()),updated_at=now() where id=rec.work_order_id and status='approved';
      perform set_config('bf4.authorized_write',coalesce(bf23_statement_close_context,''),true);
     exception when others then
      perform set_config('bf4.authorized_write',coalesce(bf23_statement_close_context,''),true);
      raise;
     end;$new$;
begin
 -- 053 wraps the core function for a time-limited isolated test project.
 -- Patch the core, never broaden or extend that test grant.
 target:=coalesce(to_regprocedure('private.bf53_original_statement_action(text,uuid,jsonb)'),
                  to_regprocedure('public.bf44_statement_action(text,uuid,jsonb)'));
 if target is null then raise exception 'Integrated statement action is missing';end if;
 definition:=pg_get_functiondef(target);
 if strpos(definition,marker)>0 then return;end if;
 if strpos(definition,old_sql)=0 or strpos(definition,'Appointed statement reviewer required')=0
    or strpos(definition,'Independent statement approval required')=0
    or strpos(definition,'bf44_assert_materials')=0 then
  raise exception 'Statement definition changed; review closeout before applying';
 end if;
 execute replace(definition,old_sql,new_sql);
end $patch$;
commit;
