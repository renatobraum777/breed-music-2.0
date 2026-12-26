-- BREED MUSIC 2.0: versionamento do conteúdo de letras e ajuste fino de sincronização.
-- Esta migração espelha a alteração aditiva já validada no projeto Supabase principal.

alter table public.song_lyrics
  add column if not exists offset_ms integer not null default 0,
  add column if not exists schema_version smallint not null default 1,
  add column if not exists version_hash text;

alter table public.song_lyrics
  add constraint song_lyrics_offset_ms_range_check
    check (offset_ms between -30000 and 30000),
  add constraint song_lyrics_schema_version_check
    check (schema_version >= 1),
  add constraint song_lyrics_version_hash_check
    check (version_hash is null or version_hash ~ '^[0-9a-f]{64}$');

comment on column public.song_lyrics.offset_ms is
  'Ajuste global de sincronização em milissegundos. Positivo desloca a exibição das linhas para mais tarde.';
comment on column public.song_lyrics.schema_version is
  'Versão do formato canônico de dados de letra; independente da revisão editorial.';
comment on column public.song_lyrics.version_hash is
  'SHA-256 do conteúdo canônico, schema_version e offset_ms; usado para ETag e invalidação de cache.';
