-- Fortryder trin 2: alle må igen alt på padel-tabellerne, som før.
begin;
do $$
declare t text; p record;
begin
  foreach t in array array['players','player_stats','matches','match_lineup','match_players','votes','awards',
    'partner_stats','clubs','club_players','fines','fine_categories','padel_rankedin','padel_league_teams',
    'padel_social_events','padel_social_attendance','padel_trophies','padel_clips','padel_clip_likes']
  loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy "padel alle" on public.%I for all using (true) with check (true)', t);
  end loop;
end $$;
commit;
