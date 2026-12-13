alter table l2c_shop_scheduler_private.runs add column prej_ids text[];
CREATE OR REPLACE FUNCTION public.l2c_shop_scheduler(p_token text, p_op text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d date:=(now() at time zone 'UTC')::date; scope text:=p_data->>'scope'; provider text:=p_data->>'provider'; key text:=p_data->>'request_key'; cap integer; n integer; payload jsonb:=p_data->'payload'; out_data jsonb;
begin
 if length(p_token)<>72 or not exists(select 1 from l2c_shop_scheduler_private.credential where singleton and enabled and secret_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8')),'hex')) then
  raise exception 'scheduler not authorized' using errcode='42501';
 end if;
 if p_op='health' then return jsonb_build_object('enabled',true,'registered',(select count(*) from public.l2c_shop_product_ids),'last_run',(select to_jsonb(r) from l2c_shop_scheduler_private.runs r order by day desc limit 1));end if;
 if p_op='start' then
  insert into l2c_shop_scheduler_private.runs(day) values(d) on conflict do nothing;
  get diagnostics n=row_count;return to_jsonb(n=1);
 end if;
 if not exists(select 1 from l2c_shop_scheduler_private.runs where day=d and finished_at is null and started_at>now()-interval '10 minutes') then raise exception 'no active scheduled run';end if;
 if p_op='finish' then
  if pg_column_size(p_data)>12000 then raise exception 'invalid result';end if;
  update l2c_shop_scheduler_private.runs set finished_at=now(),result=p_data where day=d;return 'true'::jsonb;
 end if;
 if p_op='ids' then
  update l2c_shop_scheduler_private.runs r
     set prej_ids = coalesce(r.prej_ids, array(
       select i.provider_id from public.l2c_shop_product_ids i
        order by i.seen_at, i.provider_id limit 500))
   where r.day = d returning (
     select coalesce(jsonb_agg(jsonb_build_object('provider_id', id)), '[]'::jsonb)
     from unnest(r.prej_ids) as u(id)) into out_data;
  return out_data;
 end if;
 if p_op='claim' then
  if provider='prej' then if key is distinct from 'batch:known' then return 'false'::jsonb;end if;
  elsif provider='shelf' then
   if extract(dow from d) not in (0,4) or key is null or (key<>'chains' and key !~ '^shelf:store:(fotex|lidl|netto|365discount|rema1000):([1-9]|1[0-2])$') then return 'false'::jsonb;end if;
  else return 'false'::jsonb;end if;
  cap:=case when provider='shelf' then 20 else 15 end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('l2c_shop_'||provider));
  if (select count(*) from public.l2c_shop_calls c where c.provider=p_data->>'provider' and c.day=d)>=cap then return 'false'::jsonb;end if;
  if provider='shelf' and (select count(*) from public.l2c_shop_calls c where c.provider='shelf' and c.day>=date_trunc('month',d::timestamp)::date)>=600 then return 'false'::jsonb;end if;
  insert into public.l2c_shop_calls(provider,day,request_key) values(provider,d,key) on conflict do nothing;
  get diagnostics n=row_count;return to_jsonb(n=1);
 end if;
 if p_op not in ('cache','save') or scope is null or (scope not in ('shelf:chains','prej:batch:known') and scope !~ '^shelf:store:(fotex|lidl|netto|365discount|rema1000)$') then raise exception 'invalid scheduler operation';end if;
 if p_op='cache' then
  select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into out_data from public.l2c_shop_cache c where c.scope=p_data->>'scope';return out_data;
 end if;
 if split_part(scope,':',1)<>provider or length(coalesce(p_data->>'note',''))>500 or pg_column_size(payload)>5000000 then raise exception 'invalid payload';end if;
 if scope='shelf:chains' then
  if jsonb_typeof(payload)<>'object' then raise exception 'invalid chains';end if;
 elsif jsonb_typeof(payload)<>'array' or jsonb_array_length(payload)>3500 then raise exception 'invalid rows';end if;
 if provider='shelf' and extract(dow from d) not in (0,4) then raise exception 'not a shelf refresh day';end if;
 insert into public.l2c_shop_cache(scope,provider,payload,complete,note,updated_at)
 values(scope,provider,payload,coalesce((p_data->>'complete')::boolean,false),coalesce(p_data->>'note',''),now())
 on conflict on constraint l2c_shop_cache_pkey do update set payload=excluded.payload,complete=excluded.complete,note=excluded.note,updated_at=excluded.updated_at;
 if scope = 'prej:batch:known' then
   update public.l2c_shop_product_ids i set seen_at = now()
     from l2c_shop_scheduler_private.runs r
    where r.day = d and i.provider_id = any(r.prej_ids);
 end if;
 return 'true'::jsonb;
end;$function$
;
