-- BREED MUSIC: contagem própria de reproduções qualificadas.
-- Uma reprodução é registrada apenas após o frontend confirmar 30 s reais de áudio.
-- A tabela de eventos e a RPC ficam restritas ao Worker (service_role).

ALTER TABLE public.songs
  ADD COLUMN IF NOT EXISTS play_count bigint NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'songs_play_count_nonnegative'
      AND conrelid = 'public.songs'::regclass
  ) THEN
    ALTER TABLE public.songs
      ADD CONSTRAINT songs_play_count_nonnegative CHECK (play_count >= 0);
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.song_play_events (
  event_id uuid PRIMARY KEY,
  song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS song_play_events_song_created_idx
  ON public.song_play_events (song_id, created_at DESC);

ALTER TABLE public.song_play_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.song_play_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.song_play_events TO service_role;

-- O Worker usa a chave server-side e não expõe service_role no navegador.
GRANT SELECT ON TABLE public.songs TO service_role;
GRANT UPDATE (play_count) ON TABLE public.songs TO service_role;

CREATE OR REPLACE FUNCTION public.record_song_play(
  p_event_id uuid,
  p_song_id uuid
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  inserted_rows integer := 0;
  current_count bigint;
BEGIN
  IF p_event_id IS NULL OR p_song_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.song_play_events (event_id, song_id)
  SELECT p_event_id, s.id
  FROM public.songs AS s
  WHERE s.id = p_song_id
    AND s.status = 'published'
    AND s.rights_approved IS TRUE
    AND s.audio_object_key IS NOT NULL
  ON CONFLICT (event_id) DO NOTHING;

  GET DIAGNOSTICS inserted_rows = ROW_COUNT;

  IF inserted_rows = 1 THEN
    UPDATE public.songs
    SET play_count = play_count + 1
    WHERE id = p_song_id
      AND status = 'published'
      AND rights_approved IS TRUE
      AND audio_object_key IS NOT NULL
    RETURNING play_count INTO current_count;
  ELSE
    SELECT play_count
    INTO current_count
    FROM public.songs
    WHERE id = p_song_id;
  END IF;

  RETURN current_count;
END;
$$;

REVOKE ALL ON FUNCTION public.record_song_play(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_song_play(uuid, uuid)
  TO service_role;
