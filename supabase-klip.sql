-- KLIP: højdepunkter og bloopers med likes — kør hele filen i Supabase SQL Editor.
-- Filen kan køres flere gange. Den sletter ikke noget.

create table if not exists padel_clips (
  id uuid primary key default gen_random_uuid(),
  url text not null check (url ~* '^https?://'),
  title text not null,
  kind text not null default 'highlight' check (kind in ('highlight', 'blooper')),
  player_ids uuid[] not null default '{}',
  added_by uuid references players(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists padel_clip_likes (
  clip_id uuid not null references padel_clips(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (clip_id, player_id)
);

-- Samme adgang som appens øvrige tabeller
alter table padel_clips enable row level security;
alter table padel_clip_likes enable row level security;

drop policy if exists "padel alle" on padel_clips;
create policy "padel alle" on padel_clips for all using (true) with check (true);
drop policy if exists "padel alle" on padel_clip_likes;
create policy "padel alle" on padel_clip_likes for all using (true) with check (true);

grant select, insert, update, delete on padel_clips, padel_clip_likes to anon, authenticated, service_role;

-- Kontrol
select 'Klip er klar' as status;
