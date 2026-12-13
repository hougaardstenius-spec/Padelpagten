-- ============================================================
-- NYT DESIGN — kør hele filen i Supabase → SQL Editor → New query
-- Kan køres flere gange uden at lave dubletter.
-- ============================================================

-- 1) Nye felter og tabeller -----------------------------------
alter table players add column if not exists rankedin_id text;
alter table matches add column if not exists club_id uuid;

create table if not exists padel_rankedin (
  player_id uuid primary key references players(id) on delete cascade,
  ranking_list text,
  standing int,
  standing_diff int,
  points numeric,
  week int,
  year int,
  wins_year int,
  losses_year int,
  lunar jsonb,
  updated_at timestamptz default now()
);

create table if not exists padel_league_teams (
  team_id bigint primary key,
  team_name text not null,
  league_id int not null,
  pool_name text,
  player_rankedin_ids jsonb,
  standings jsonb,
  fixtures jsonb,
  updated_at timestamptz default now()
);

create table if not exists padel_social_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date date not null,
  created_at timestamptz default now()
);

create table if not exists padel_social_attendance (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references padel_social_events(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  "placing" int check ("placing" between 1 and 3),
  unique (event_id, player_id)
);

create table if not exists padel_trophies (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  title text not null,
  subtitle text,
  awarded_on date not null default current_date,
  created_at timestamptz default now()
);

-- 2) Adgang (samme åbne model som resten af appen) ------------
do $$
declare t text;
begin
  foreach t in array array['padel_rankedin','padel_league_teams','padel_social_events','padel_social_attendance','padel_trophies']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "padel alle" on %I', t);
    execute format('create policy "padel alle" on %I for all using (true) with check (true)', t);
  end loop;
end $$;

-- 3) Nye holdnavne: Padelpagten I, II og III -------------------
-- Hold IV og V skjules i appen, men slettes ikke.
alter table clubs add column if not exists active boolean not null default true;
update clubs set name = 'Padelpagten I'   where name in ('Padelværket I', 'Rulo 1');
update clubs set name = 'Padelpagten II'  where name in ('Padelværket II', 'Rulo 2');
update clubs set name = 'Padelpagten III' where name in ('Padelværket III', 'Rulo 3');
update clubs set active = false where name in ('Padelværket IV', 'Padelværket V', 'Rulo 4', 'Rulo 5');

-- 4) Spillerlisten --------------------------------------------
-- Findes spilleren allerede, opdateres navn, side, Rankedin-ID og hold.
-- Ellers oprettes spilleren. Ingen spillere slettes.
-- Ret holdnavnene i sidste kolonne her, hvis Hold 1/Hold 2 skal hedde noget andet.
do $$
declare
  r record;
  pid players.id%type;
  cid clubs.id%type;
begin
  for r in
    select * from (values
      ('Dennis Hougaard-Stenius',     null,                     'DH', 'VN', 'R000142565', 'Padelpagten II'),
      ('Rasmus Ravn',                 null,                     'RR', 'HØ', 'R000269356', 'Padelpagten II'),
      ('Nichlas Hindsberg',           null,                     'NH', 'HØ', 'R000080838', 'Padelpagten II'),
      ('Michael Romeo',               'Michael Bornhøft',       'MR', 'VN', 'R000195706', 'Padelpagten II'),
      ('Kristian Nørhave',            null,                     'KN', 'HØ', 'R000080329', 'Padelpagten II'),
      ('Christina Hamann',            'Christina Damm Hamann',  'CH', 'HØ', 'R000211702', 'Padelpagten II'),
      ('Janus Knudsen',               null,                     'JK', 'VN', 'R000228529', 'Padelpagten II'),
      ('Rasmus Hammer',               null,                     'RH', 'HY', 'R000217042', 'Padelpagten II'),
      ('Nikolaj Tjæder',              'Nicolaj Tjæder',         'NT', 'VN', 'R000132800', 'Padelpagten I'),
      ('Michael Holm',                'Michael Lindhardt Holm', 'MH', 'VN', 'R000184651', 'Padelpagten I'),
      ('Julius Risbyman',             null,                     'JR', 'HØ', 'R000195107', 'Padelpagten I'),
      ('Anders Baron',                null,                     'AB', 'VN', 'R000171986', 'Padelpagten I'),
      ('Per Laust Johansen',          null,                     'PJ', 'HØ', 'R000180140', 'Padelpagten I'),
      ('Michael Birkemark Mortensen', null,                     'MM', 'HØ', 'R000190046', 'Padelpagten I'),
      ('Morten Storgaard Andersen',   null,                     'MA', 'VN', 'R000204107', 'Padelpagten I'),
      ('Anders Dybig',                null,                     'AD', 'HØ', 'R000185032', 'Padelpagten I'),
      ('Søren Haugaard',              null,                     'SH', 'HY', 'R000228610', 'Padelpagten I'),
      ('Jesper Adsbøl',               null,                     'JA', 'HY', 'R000132758', 'Padelpagten I')
    ) as t(name, old_name, initials, side, rankedin_id, club_name)
  loop
    pid := null;
    cid := null;

    select p.id into pid from players p where p.rankedin_id = r.rankedin_id limit 1;
    if pid is null then
      select p.id into pid from players p
      where lower(trim(p.name)) in (lower(r.name), lower(coalesce(r.old_name, r.name)))
      limit 1;
    end if;

    if pid is null then
      insert into players (name, initials, color, position)
      values (r.name, r.initials, '#8f6a12', r.side)
      returning id into pid;
      insert into player_stats (player_id) values (pid);
    end if;

    update players
    set name = r.name, position = r.side, rankedin_id = r.rankedin_id
    where id = pid;

    select c.id into cid from clubs c where c.name = r.club_name limit 1;
    if cid is not null then
      delete from club_players where player_id = pid;
      insert into club_players (player_id, club_id) values (pid, cid);
    end if;
  end loop;
end $$;

-- 5) Kontrol: viser alle spillere med hold ---------------------
select p.name, p.position as side, c.name as hold, p.rankedin_id
from players p
left join club_players cp on cp.player_id = p.id
left join clubs c on c.id = cp.club_id and c.active
order by c.name nulls last, p.name;
