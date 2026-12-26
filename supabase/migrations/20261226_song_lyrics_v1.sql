-- BREED MUSIC 2.0: normalização do cache de letras para a v1.
-- Mantém uma única representação canônica da sincronização (JSONB).
-- Tudo que chega por ingestão entra como draft até a validação do lote-piloto.

drop policy if exists "public can read lyrics for published songs" on public.song_lyrics;

alter table public.song_lyrics
  rename column plain_lyrics to lyrics_plain;

alter table public.song_lyrics
  rename column status to fetch_status;

alter table public.song_lyrics
  add column if not exists synced_lines jsonb,
  add column if not exists review_status text not null default 'draft',
  add column if not exists match_confidence numeric(5,4),
  add column if not exists catalog_key text generated always as ('breed:' || song_id::text) stored,
  add column if not exists last_error text;

-- Preserva LRC legado, convertendo cada timestamp em milissegundos.
-- Também suporta múltiplos timestamps consecutivos na mesma linha LRC.
do $$
declare
  v_row record;
  v_line text;
  v_parts text[];
  v_times bigint[];
  v_time bigint;
  v_minutes integer;
  v_seconds integer;
  v_millis integer;
  v_lines jsonb;
begin
  for v_row in
    select song_id, synced_lyrics
    from public.song_lyrics
    where synced_lyrics is not null and btrim(synced_lyrics) <> ''
  loop
    v_lines := '[]'::jsonb;

    for v_line in
      select regexp_split_to_table(v_row.synced_lyrics, E'\\r?\\n')
    loop
      v_times := array[]::bigint[];

      loop
        v_parts := regexp_match(
          v_line,
          '^\\[(\\d{1,2}):(\\d{2})(?:\\.(\\d{1,3}))?\\](.*)$'
        );

        exit when v_parts is null;

        v_minutes := v_parts[1]::integer;
        v_seconds := v_parts[2]::integer;
        v_millis := coalesce(rpad(v_parts[3], 3, '0')::integer, 0);

        v_times := array_append(
          v_times,
          ((v_minutes * 60 + v_seconds) * 1000 + v_millis)::bigint
        );

        v_line := v_parts[4];
      end loop;

      if cardinality(v_times) > 0 then
        foreach v_time in array v_times loop
          v_lines := v_lines || jsonb_build_array(
            jsonb_build_object('t', v_time, 'line', btrim(v_line))
          );
        end loop;
      end if;
    end loop;

    update public.song_lyrics
    set synced_lines = v_lines
    where song_id = v_row.song_id;
  end loop;
end
$$;

alter table public.song_lyrics
  drop constraint if exists song_lyrics_status_check,
  drop constraint if exists song_lyrics_found_has_content;

alter table public.song_lyrics
  drop column if exists synced_lyrics;

alter table public.song_lyrics
  alter column fetch_status set default 'pending',
  alter column fetched_at drop not null,
  alter column fetched_at drop default;

alter table public.song_lyrics
  add constraint song_lyrics_fetch_status_check
    check (fetch_status in ('pending', 'found', 'not_found', 'instrumental', 'temporary_error', 'permanent_error')),
  add constraint song_lyrics_review_status_check
    check (review_status in ('draft', 'verified', 'rejected')),
  add constraint song_lyrics_match_confidence_check
    check (match_confidence is null or (match_confidence >= 0 and match_confidence <= 1)),
  add constraint song_lyrics_synced_lines_array_check
    check (synced_lines is null or jsonb_typeof(synced_lines) = 'array'),
  add constraint song_lyrics_found_has_content_check
    check (
      fetch_status <> 'found'
      or nullif(btrim(coalesce(lyrics_plain, '')), '') is not null
      or (synced_lines is not null and jsonb_array_length(synced_lines) > 0)
    ),
  add constraint song_lyrics_verified_is_deliverable_check
    check (review_status <> 'verified' or fetch_status in ('found', 'instrumental'));

create unique index if not exists song_lyrics_catalog_key_uidx
  on public.song_lyrics (catalog_key);

create index if not exists song_lyrics_fetch_retry_idx
  on public.song_lyrics (fetch_status, retry_after);

create index if not exists song_lyrics_review_idx
  on public.song_lyrics (review_status, match_confidence desc);

create index if not exists song_lyrics_fetched_at_idx
  on public.song_lyrics (fetched_at desc);

alter table public.song_lyrics enable row level security;

create policy "public can read verified lyrics for published songs"
  on public.song_lyrics
  for select
  to anon, authenticated
  using (
    review_status = 'verified'
    and fetch_status in ('found', 'instrumental')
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
  'Fonte única de verdade das letras do BREED MUSIC. Ingestão isolada; entrega pública somente de registros verificados ligados a faixas publicadas.';
comment on column public.song_lyrics.catalog_key is
  'Chave estável derivada do UUID interno da faixa (song_id); não é uma chave externa nem depende de título/artista.';
comment on column public.song_lyrics.synced_lines is
  'Formato canônico JSONB: array de objetos {t: milissegundos, line: texto}. LRC é formato de importação/exportação, não armazenado.';
comment on column public.song_lyrics.fetch_status is
  'Estado da coleta, independente da revisão editorial: pending, found, not_found, instrumental, temporary_error ou permanent_error.';
comment on column public.song_lyrics.review_status is
  'Estado de revisão: draft, verified ou rejected. Somente verified é elegível para entrega pública.';
comment on column public.song_lyrics.fetched_at is
  'Momento da última resposta válida da fonte; falhas temporárias não devem sobrescrever este valor.';
comment on column public.song_lyrics.last_error is
  'Última falha operacional resumida. Não representa rejeição editorial.';
