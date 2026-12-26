-- Remove o índice legado com o nome da coluna anterior.
drop index if exists public.song_lyrics_status_retry_idx;
create index if not exists song_lyrics_fetch_retry_idx
  on public.song_lyrics (fetch_status, retry_after);
