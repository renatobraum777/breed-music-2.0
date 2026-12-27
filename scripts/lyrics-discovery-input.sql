-- BREED MUSIC: exporta somente faixas publicadas sem registro em song_lyrics.
-- Consulta somente de leitura. O resultado é um JSON array aceito por lrclib-discover-v2.mjs.
SELECT COALESCE(
  json_agg(
    json_build_object(
      'song_id', s.id,
      'title', s.title,
      'artist', a.name,
      'duration_seconds', COALESCE(s.duration_seconds, s.duration)
    )
    ORDER BY a.name, s.title
  ),
  '[]'::json
) AS catalog
FROM public.songs s
LEFT JOIN public.artists a ON a.id = s.artist_id
WHERE s.status = 'published'
  AND NOT EXISTS (
    SELECT 1
    FROM public.song_lyrics l
    WHERE l.song_id = s.id
  );