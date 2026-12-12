-- Tilmelding til sociale arrangementer. Kør i Supabase → SQL Editor, FØR den nye app lægges ud.
-- Kan køres flere gange. Køres supabase-login-2.sql igen, skal denne køres bagefter.
begin;

alter table public.padel_social_events add column if not exists location text;
-- Rækker fra før betyder "var med"
alter table public.padel_social_attendance add column if not exists status text not null default 'confirmed'
  check (status in ('confirmed', 'declined'));

grant select, insert, update on public.padel_social_attendance to anon;

-- Alle må melde til og fra, men kun til arrangementer, der ikke er holdt endnu,
-- og uden at kunne sætte en placering
drop policy if exists "alle melder til" on public.padel_social_attendance;
create policy "alle melder til" on public.padel_social_attendance for insert to anon, authenticated
  with check ("placing" is null and exists (
    select 1 from public.padel_social_events e
    where e.id = event_id and e.event_date >= (now() at time zone 'Europe/Copenhagen')::date
  ));

drop policy if exists "alle retter svar" on public.padel_social_attendance;
create policy "alle retter svar" on public.padel_social_attendance for update to anon, authenticated
  using ("placing" is null and exists (
    select 1 from public.padel_social_events e
    where e.id = event_id and e.event_date >= (now() at time zone 'Europe/Copenhagen')::date
  ))
  with check ("placing" is null and exists (
    select 1 from public.padel_social_events e
    where e.id = event_id and e.event_date >= (now() at time zone 'Europe/Copenhagen')::date
  ));

commit;

select 'Tilmelding til sociale arrangementer er slået til' as resultat;
