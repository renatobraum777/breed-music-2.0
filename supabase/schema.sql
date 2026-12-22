-- BREED MUSIC 2.0 - Supabase schema
-- Execute no SQL Editor do Supabase. Nunca coloque a service_role key no frontend.
create extension if not exists pgcrypto;

create table if not exists public.artists (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  youtube_channel_id text unique,
  youtube_channel_url text,
  audio_permission_status text not null default 'pending_written'
    check (audio_permission_status in ('written_confirmed','verbal_pending','pending_written','excluded')),
  is_active boolean not null default false,
  auto_publish boolean not null default false,
  youtube_backfill_complete boolean not null default false,
  youtube_backfill_page_token text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete restrict,
  title text not null,
  description text,
  release_date date,
  source_video_id text unique,
  source_url text,
  view_count bigint,
  duration_seconds integer,
  is_new_release boolean not null default false,
  status text not null default 'pending_review'
    check (status in ('candidate','pending_review','approved','published','rejected')),
  rights_approved boolean not null default false,
  audio_object_key text,
  audio_mime_type text,
  audio_bytes bigint,
  audio_provider text,
  audio_source_reference text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint songs_release_date_window check (release_date is null or release_date >= date '2020-01-01')
);

create table if not exists public.ingestion_audit (
  id bigserial primary key,
  song_id uuid references public.songs(id) on delete set null,
  action text not null,
  actor text not null default 'system',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Compatibility with the first Supabase setup.
alter table public.artists add column if not exists auto_publish boolean not null default false;
alter table public.songs add column if not exists audio_provider text;
alter table public.songs add column if not exists audio_source_reference text;

create index if not exists songs_artist_release_idx on public.songs (artist_id, release_date desc);
create index if not exists songs_status_release_idx on public.songs (status, release_date desc);
create index if not exists songs_views_idx on public.songs (view_count desc nulls last);
create index if not exists songs_new_release_idx on public.songs (is_new_release, release_date desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists artists_updated_at on public.artists;
create trigger artists_updated_at before update on public.artists for each row execute function public.set_updated_at();
drop trigger if exists songs_updated_at on public.songs;
create trigger songs_updated_at before update on public.songs for each row execute function public.set_updated_at();

alter table public.artists enable row level security;
alter table public.songs enable row level security;
alter table public.ingestion_audit enable row level security;
drop policy if exists "public can read active artists" on public.artists;
create policy "public can read active artists" on public.artists for select to anon, authenticated
  using (is_active = true and audio_permission_status <> 'excluded');
drop policy if exists "public can read published songs with audio" on public.songs;
create policy "public can read published songs with audio" on public.songs for select to anon, authenticated
  using (status = 'published' and rights_approved = true and audio_object_key is not null);
-- Sem policy de escrita pública. O Worker usa service_role apenas no servidor.
