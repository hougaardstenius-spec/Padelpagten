-- Trin 2 af 2: låser databasen. Kør FØRST, når login virker i appen.
-- Kan fortrydes med supabase-login-fortryd.sql
begin;

-- Fjern de gamle "alle må alt"-regler på padel-tabellerne. Alle må stadig læse
do $$
declare t text; p record;
begin
  foreach t in array array['players','player_stats','matches','match_lineup','match_players','votes','awards',
    'partner_stats','clubs','club_players','fines','fine_categories','padel_rankedin','padel_league_teams',
    'padel_social_events','padel_social_attendance','padel_trophies','padel_clips','padel_clip_likes']
  loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy "alle kan se" on public.%I for select to anon, authenticated using (true)', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;

  -- Kun admin
  foreach t in array array['players','clubs','club_players','fine_categories','padel_trophies']
  loop
    execute format('create policy "admin retter" on public.%I for all to authenticated using (padel_admin()) with check (padel_admin())', t);
  end loop;

  -- Kaptajner og admin
  foreach t in array array['player_stats','match_players','partner_stats','awards','padel_social_events','padel_social_attendance']
  loop
    execute format('create policy "kaptajn retter" on public.%I for all to authenticated using (padel_leader()) with check (padel_leader())', t);
  end loop;

  -- Rankedin-opdateringen
  foreach t in array array['padel_rankedin','padel_league_teams']
  loop
    execute format('create policy "synkronisering" on public.%I for all to authenticated using (padel_sync()) with check (padel_sync())', t);
  end loop;
end $$;

-- Kampe: alle kan oprette ranglistekampe uden resultat
create policy "alle opretter ranglistekampe" on matches for insert to anon, authenticated
  with check (match_type = 'training' and score_us is null and score_them is null and voting_open is not true);
-- Kampe fra Lunar-programmet oprettes, første gang en spiller svarer. Kun på datoer, der står i programmet
create policy "lunar kampe" on matches for insert to anon, authenticated
  with check (match_type = 'official' and score_us is null and score_them is null and voting_open is not true
    and exists (
      select 1 from padel_league_teams l,
        jsonb_array_elements(case when jsonb_typeof(l.fixtures) = 'array' then l.fixtures else '[]'::jsonb end) f
      where f ->> 'date' = matches.match_date::text
    ));
create policy "kaptajn opretter" on matches for insert to authenticated
  with check (padel_captain_of(club_id) or (match_type = 'training' and padel_leader()));
create policy "kaptajn retter" on matches for update to authenticated using (padel_leader()) with check (padel_leader());
create policy "admin sletter" on matches for delete to authenticated using (padel_admin());

-- Tilmelding og afstemning er åben for spillerne
create policy "alle melder til" on match_lineup for insert to anon, authenticated with check (true);
create policy "alle retter svar" on match_lineup for update to anon, authenticated using (true) with check (true);
create policy "kaptajn sletter" on match_lineup for delete to authenticated using (padel_leader());
create policy "alle stemmer" on votes for insert to anon, authenticated with check (true);
create policy "alle retter stemme" on votes for update to anon, authenticated using (true) with check (true);
create policy "kaptajn sletter" on votes for delete to authenticated using (padel_leader());

-- Klip: alle kan dele og like, kun kaptajner og admin kan slette
create policy "alle deler klip" on padel_clips for insert to anon, authenticated with check (url ~* '^https?://');
create policy "kaptajn sletter" on padel_clips for delete to authenticated using (padel_leader());
create policy "alle liker" on padel_clip_likes for insert to anon, authenticated with check (true);
create policy "alle retter like" on padel_clip_likes for update to anon, authenticated using (true) with check (true);
create policy "alle fjerner like" on padel_clip_likes for delete to anon, authenticated using (true);

-- Bøder: holdets bødemester og admin
create policy "bødemester opretter" on fines for insert to authenticated with check (padel_fines(club_id));
create policy "bødemester retter" on fines for update to authenticated using (padel_fines(club_id)) with check (padel_fines(club_id));
create policy "admin sletter" on fines for delete to authenticated using (padel_admin());

-- De gamle koder bruges ikke mere og skal ikke kunne læses
alter table clubs alter column captain_pin drop not null;
update clubs set captain_pin = null, fine_master_pin = null;

commit;
