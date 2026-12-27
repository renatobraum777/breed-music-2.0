create table if not exists public.cover_search_state (
  song_id uuid primary key references public.songs(id) on delete cascade,
  status text not null check (status in ('found', 'not_found', 'temporary_error', 'needs_review')),
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  next_retry_at timestamptz,
  source text,
  source_video_id text,
  error text
);
create index if not exists cover_search_state_retry_idx
  on public.cover_search_state (next_retry_at)
  where status in ('not_found', 'temporary_error');
alter table public.cover_search_state enable row level security;
revoke all on table public.cover_search_state from anon, authenticated;
grant select, insert, update, delete on table public.cover_search_state to service_role;
