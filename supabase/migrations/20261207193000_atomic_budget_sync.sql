-- A failed archive write rolls back the budget revision and automatic sync timestamp.
create or replace function public.l2c_sync_put(
 p_owner uuid, p_revision bigint, p_state text, p_auto boolean, p_months jsonb
) returns boolean language plpgsql set search_path='' as $$
declare
 batch jsonb;
begin
 if jsonb_typeof(p_months) is distinct from 'array' or jsonb_array_length(p_months)=0 then
  raise exception 'Missing spending months';
 end if;
 if not public.l2c_budget_put(p_owner,p_revision,p_state,p_auto) then return false; end if;
 for batch in
  select jsonb_agg(item order by n)
  from jsonb_array_elements(p_months) with ordinality as entries(item,n)
  group by (n-1)/12
 loop
  if not public.l2c_spending_put(p_owner,p_revision+1,batch) then
   raise exception 'Spending archive write failed';
  end if;
 end loop;
 return true;
end $$;
revoke all on function public.l2c_sync_put(uuid,bigint,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.l2c_sync_put(uuid,bigint,text,boolean,jsonb) to service_role;
