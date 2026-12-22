-- Apply once to an existing BREED MUSIC Supabase project.
alter table public.songs
  add column if not exists audio_provider text,
  add column if not exists audio_source_reference text;
