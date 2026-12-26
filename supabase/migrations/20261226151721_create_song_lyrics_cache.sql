-- BREED MUSIC 2.0: armazenamento automático de letras
-- Escrita exclusiva do Worker via service_role; leitura pública só para faixas publicadas.
create table if not exists public.song_lyrics (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null unique references public.songs(id) on delete cascade,
  status text not null default 'found'
    check (status in ('found', 'not_found', 'instrumental')),
  plain_lyrics text,
  synced_lyrics text,
  source_name text not null default 'Letras.mus.br',
  source_url text,
  source_record_id text,
  attribution text not null default 'Letras.mus.br',
  language text not null default 'pt',
  provider_metadata jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now(),
  retry_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint song_lyrics_found_has_content check (
    status <> 'found'
    or nullif(btrim(coalesce(plain_lyrics, '')), '') is not null
    or nullif(btrim(coalesce(synced_lyrics, '')), '') is not null
  )
);

create index if not exists song_lyrics_status_retry_idx
  on public.song_lyrics (status, retry_after);

create index if not exists song_lyrics_fetched_at_idx
  on public.song_lyrics (fetched_at desc);

alter table public.song_lyrics enable row level security;

drop policy if exists "public can read lyrics for published songs" on public.song_lyrics;
create policy "public can read lyrics for published songs"
  on public.song_lyrics
  for select
  to anon, authenticated
  using (
    status in ('found', 'instrumental')
    and exists (
      select 1
      from public.songs as s
      where s.id = song_lyrics.song_id
        and s.status = 'published'
        and s.rights_approved = true
    )
  );

revoke all on table public.song_lyrics from public, anon, authenticated;
grant select on table public.song_lyrics to anon, authenticated;
grant all on table public.song_lyrics to service_role;

comment on table public.song_lyrics is
  'Cache de letras autorizado do BREED MUSIC. Somente o Worker/service_role grava; clientes leem letras de faixas publicadas.';
comment on column public.song_lyrics.synced_lyrics is
  'Letra sincronizada em formato LRC quando a fonte autorizada fornecer timestamps.';
comment on column public.song_lyrics.attribution is
  'Crédito obrigatório exibido junto da letra conforme autorização do provedor.';
