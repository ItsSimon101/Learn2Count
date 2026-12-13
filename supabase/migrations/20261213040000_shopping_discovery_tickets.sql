-- A database owner can authorize one specific Prej query per expiring ticket.
-- No credentials or permissions for the household's financial data are involved.
create table l2c_shop_scheduler_private.discovery_tickets (
  token_hash text primary key check (length(token_hash) = 64),
  query_text text not null check (length(trim(query_text)) between 2 and 80),
  expires_at timestamptz not null,
  claimed_at timestamptz
);
revoke all on l2c_shop_scheduler_private.discovery_tickets from public, anon, authenticated;

create function public.l2c_shop_claim_discovery(p_ticket text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ticket l2c_shop_scheduler_private.discovery_tickets%rowtype;
  today date := (now() at time zone 'UTC')::date;
  used integer;
  refreshed boolean;
begin
  if p_ticket is null or p_ticket !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into ticket from l2c_shop_scheduler_private.discovery_tickets
    where token_hash = encode(sha256(convert_to(p_ticket, 'UTF8')), 'hex')
      and expires_at > now() and claimed_at is null for update;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtext('l2c_shop_prej'));
  select count(*), coalesce(bool_or(request_key = 'batch:known'), false)
    into used, refreshed from public.l2c_shop_calls where provider = 'prej' and day = today;
  if used >= (case when refreshed then 15 else 14 end) then return null; end if;
  insert into public.l2c_shop_calls(provider,day,request_key)
    values('prej',today,'prej:search:' || lower(ticket.query_text)) on conflict do nothing;
  if not found then return null; end if;
  update l2c_shop_scheduler_private.discovery_tickets set claimed_at = now()
    where token_hash = ticket.token_hash;
  return ticket.query_text;
end $$;
revoke all on function public.l2c_shop_claim_discovery(text) from public;
grant execute on function public.l2c_shop_claim_discovery(text) to anon;
