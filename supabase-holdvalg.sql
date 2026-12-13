-- Valg af hvem der spiller. Kør i Supabase → SQL Editor, FØR den nye app lægges ud.
-- Kan køres flere gange.
begin;

-- Hvem oprettede ranglistekampen (må vælge hvem der spiller)
alter table public.matches add column if not exists created_by uuid references public.players(id) on delete set null;
-- Valgt til at spille blandt de tilmeldte
alter table public.match_lineup add column if not exists selected boolean not null default false;

-- Melder man fra, er man ikke længere valgt. På holdkampe må kun kaptajner og admin ændre valget.
-- På ranglistekampe er det åbent ligesom tilmeldingen
create or replace function public.padel_holdvalg() returns trigger
language plpgsql security definer set search_path = public as $$
declare previous boolean := false;
begin
  if new.status is distinct from 'confirmed' then
    new.selected := false;
    return new;
  end if;
  if tg_op = 'UPDATE' then previous := old.selected; end if;
  if new.selected is distinct from previous
     and exists (select 1 from matches m where m.id = new.match_id and m.match_type = 'official')
     and not padel_leader() then
    raise exception 'Kun kaptajner og admin kan vælge hold til holdkampe' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists padel_holdvalg on public.match_lineup;
create trigger padel_holdvalg before insert or update on public.match_lineup
  for each row execute function public.padel_holdvalg();

commit;

select 'Holdvalg er slået til' as resultat;
