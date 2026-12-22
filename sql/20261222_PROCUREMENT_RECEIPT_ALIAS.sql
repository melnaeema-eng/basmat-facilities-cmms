-- Avoid PL/pgSQL ambiguity between the bin_id variable and stock lot column.
-- Only replace the affected procedure; preserve existing grants and all data.
do $patch$
declare
  original text;
  patched text;
begin
  original := pg_get_functiondef('public.bf7_action(text,uuid,text,jsonb)'::regprocedure);
  patched := replace(original, 'owner_id uuid; bin_id uuid;', 'owner_id uuid; receipt_bin_id uuid;');
  patched := replace(patched, 'bin_id:=(p_data->>''bin_id'')::uuid;', 'receipt_bin_id:=(p_data->>''bin_id'')::uuid;');
  patched := replace(patched, 'b.id=bin_id', 'b.id=receipt_bin_id');
  if patched = original then
    if position('receipt_bin_id uuid' in original) > 0 then return; end if;
    raise exception 'Unexpected bf7_action definition; review required';
  end if;
  if position('receipt_bin_id uuid' in patched) = 0
    or position('receipt_bin_id:=' in patched) = 0
    or position('b.id=bin_id' in patched) > 0 then
    raise exception 'Incomplete bf7_action receipt patch';
  end if;
  execute patched;
end
$patch$;
