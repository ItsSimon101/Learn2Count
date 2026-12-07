alter table learn2count_bank_private.import_receipts add column if not exists booking_date date, add column if not exists from_spending boolean not null default false;
create or replace function public.l2c_spend_move(p_owner uuid,p_key text,p_date date,p_amount numeric,p_name text) returns jsonb language plpgsql set search_path='' as $$
declare m date:=date_trunc('month',p_date)::date; tx uuid; old_receipt learn2count_bank_private.import_receipts%rowtype;
begin
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' or p_date is null or p_date> (now() at time zone 'Europe/Copenhagen')::date or p_amount is null or p_amount<=0 or p_amount>=1000000000 or p_amount<>round(p_amount,2) or p_name is null or char_length(trim(p_name)) not between 1 and 150 then raise exception 'invalid expense'; end if;
 perform pg_advisory_xact_lock(hashtextextended('finance:'||p_owner::text,0));
 if not exists(select 1 from learn2count_bank_private.connections where owner_id=p_owner and encrypted_session is not null and consent_expires>now()) then raise exception 'connection expired'; end if;
 select * into old_receipt from learn2count_bank_private.import_receipts where owner_id=p_owner and fingerprint=p_key;
 if found then
  if exists(select 1 from public.finance_transactions where user_id=p_owner and id=old_receipt.ledger_id) then return jsonb_build_object('result','already'); end if;
  if not old_receipt.from_spending and old_receipt.decision<>'ignore' then return jsonb_build_object('result','previously_reviewed'); end if;
  delete from learn2count_bank_private.import_receipts where owner_id=p_owner and fingerprint=p_key;
 end if;
 insert into public.finance_months(user_id,month) values(p_owner,m) on conflict do nothing;
 insert into public.finance_transactions(user_id,month,name,amount,kind,recurring,confirmed,cadence) values(p_owner,m,trim(p_name),p_amount,'expense',false,true,1) returning id into tx;
 insert into learn2count_bank_private.import_receipts(owner_id,fingerprint,ledger_id,decision,booking_date,from_spending) values(p_owner,p_key,tx,'new',p_date,true);
 return jsonb_build_object('result','saved','id',tx);
end $$;
create or replace function public.l2c_spend_unmove(p_owner uuid,p_id uuid) returns boolean language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('finance:'||p_owner::text,0));
 if not exists(select 1 from learn2count_bank_private.import_receipts where owner_id=p_owner and ledger_id=p_id and from_spending) then return false; end if;
 delete from learn2count_bank_private.import_receipts where owner_id=p_owner and ledger_id=p_id and from_spending;
 delete from public.finance_transactions where user_id=p_owner and id=p_id;
 return true;
end $$;
revoke all on function public.l2c_spend_move(uuid,text,date,numeric,text),public.l2c_spend_unmove(uuid,uuid) from public,anon,authenticated;
grant execute on function public.l2c_spend_move(uuid,text,date,numeric,text),public.l2c_spend_unmove(uuid,uuid) to service_role;
create or replace function public.l2c_budget_ledger(p_owner uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
 'months',coalesce((select jsonb_agg(m.month order by m.month desc) from public.finance_months m where m.user_id=p_owner),'[]'::jsonb),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'month',t.month,'name',t.name,'kind',t.kind,'amount',t.amount,'recurring',t.recurring,'confirmed',t.confirmed,'fingerprint',r.fingerprint,'bookingDate',r.booking_date,'fromSpending',coalesce(r.from_spending,false)) order by t.month desc,t.created_at,t.id) from public.finance_transactions t left join learn2count_bank_private.import_receipts r on r.owner_id=t.user_id and r.ledger_id=t.id where t.user_id=p_owner and t.due),'[]'::jsonb)
 )
$$;