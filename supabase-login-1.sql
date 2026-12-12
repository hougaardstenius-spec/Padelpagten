-- Trin 1 af 2: forbereder login. Ændrer ikke noget ved, hvordan appen virker nu.
create table if not exists padel_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('master', 'captain', 'fine_master', 'sync')),
  club_id uuid references clubs(id) on delete cascade,
  check ((role in ('master', 'sync')) = (club_id is null)),
  unique (user_id, role, club_id)
);
alter table padel_roles enable row level security;
revoke all on padel_roles from anon, authenticated;
grant select on padel_roles to authenticated;
drop policy if exists "egne roller" on padel_roles;
create policy "egne roller" on padel_roles for select to authenticated using (user_id = auth.uid());

-- Hjælpere til adgangsreglerne. Admin må altid det hele
create or replace function padel_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from padel_roles where user_id = auth.uid() and role = 'master')
$$;
create or replace function padel_leader() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from padel_roles where user_id = auth.uid() and role in ('master', 'captain'))
$$;
create or replace function padel_captain_of(hold uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from padel_roles where user_id = auth.uid()
    and (role = 'master' or (role = 'captain' and club_id = hold)))
$$;
create or replace function padel_fines(hold uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from padel_roles where user_id = auth.uid()
    and (role = 'master' or (role = 'fine_master' and club_id = hold)))
$$;
create or replace function padel_sync() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from padel_roles where user_id = auth.uid() and role in ('master', 'sync'))
$$;

-- Bruges kun herfra SQL-editoren til at give en bruger en rolle
create or replace function padel_giv_rolle(mail text, rolle text, hold text default null) returns text
language plpgsql set search_path = public as $$
declare uid uuid; cid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(mail);
  if uid is null then raise exception 'Der findes ingen bruger med e-mailen %', mail; end if;
  if hold is not null then
    select id into cid from clubs where name = hold;
    if cid is null then raise exception 'Der findes intet hold med navnet %', hold; end if;
  end if;
  if not exists (select 1 from padel_roles where user_id = uid and role = rolle and club_id is not distinct from cid) then
    insert into padel_roles (user_id, role, club_id) values (uid, rolle, cid);
  end if;
  return mail || ' er nu ' || rolle || coalesce(' for ' || hold, '');
end $$;
revoke execute on function padel_giv_rolle(text, text, text) from public, anon, authenticated;

-- Vis holdene og eventuelle automatikker i databasen (skal tjekkes før trin 2)
select 'hold' as type, name as navn, null as detalje from clubs where active is not false
union all
select 'automatik', c.relname::text, p.proname::text || case when p.prosecdef then ' (egne rettigheder)' else '' end
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
where n.nspname = 'public' and not t.tgisinternal
order by 1, 2;
