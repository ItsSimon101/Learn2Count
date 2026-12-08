create table if not exists public.l2c_private_salary_gate (
  id integer primary key check (id=1),
  password_hash text not null,
  failures integer not null default 0,
  locked_until timestamptz,
  last_failure timestamptz
);
alter table public.l2c_private_salary_gate enable row level security;
revoke all on table public.l2c_private_salary_gate from public, anon, authenticated;
create or replace function public.l2c_private_salary_verify(p_password text)
returns text language plpgsql security definer set search_path = pg_catalog, public, extensions as $$
declare g public.l2c_private_salary_gate%rowtype;
begin
  select * into g from public.l2c_private_salary_gate where id=1 for update;
  if not found then return 'unconfigured'; end if;
  if g.locked_until > now() then return 'locked'; end if;
  if p_password is not null and length(p_password) between 1 and 72 and extensions.crypt(p_password,g.password_hash)=g.password_hash then
    update public.l2c_private_salary_gate set failures=0,locked_until=null,last_failure=null where id=1;
    return 'ok';
  end if;
  if g.last_failure is null or g.last_failure < now()-interval '15 minutes' then g.failures:=0; end if;
  g.failures:=g.failures+1;
  update public.l2c_private_salary_gate set failures=g.failures,last_failure=now(),locked_until=case when g.failures>=5 then now()+interval '15 minutes' else null end where id=1;
  return case when g.failures>=5 then 'locked' else 'invalid' end;
end; $$;
revoke all on function public.l2c_private_salary_verify(text) from public, anon, authenticated;
grant execute on function public.l2c_private_salary_verify(text) to service_role;