-- BREED MUSIC: exporta faixas publicadas sem letras e catálogo de proteção.
-- Somente SELECT. O script exige protected_catalog para bloquear faixas já verificadas.
SELECT json_build_object(
  'records', COALESCE((
    SELECT json_agg(json_build_object(
      'song_id', s.id, 'title', s.title, 'artist', a.name,
      'duration_seconds', COALESCE(s.duration_seconds, s.duration)
    ) ORDER BY a.name, s.title)
    FROM public.songs s
    LEFT JOIN public.artists a ON a.id = s.artist_id
    WHERE s.status = 'published'
      AND NOT EXISTS (SELECT 1 FROM public.song_lyrics l WHERE l.song_id = s.id)
  ), '[]'::json),
  'protected_catalog', COALESCE((
    SELECT json_agg(json_build_object(
      'song_id', verified.song_id, 'title', verified.title, 'artist', verified.artist
    ) ORDER BY verified.artist, verified.title)
    FROM (
      SELECT s.id AS song_id, s.title, a.name AS artist
      FROM public.songs s
      LEFT JOIN public.artists a ON a.id = s.artist_id
      JOIN public.song_lyrics l ON l.song_id = s.id
      WHERE s.status = 'published' AND l.review_status = 'verified'
      GROUP BY s.id, s.title, a.name
    ) verified
  ), '[]'::json)
) AS discovery_input;