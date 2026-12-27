import {
  cleanLyrics,
  parseLrcToLines,
  validateSyncedLines,
  extractLetrasOriginal,
  normalizeLetrasArtistSlug
} from './lyrics-core.mjs';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  YOUTUBE_API_KEY: string;
  INGEST_TOKEN: string;
  PUBLIC_ORIGIN?: string;
  SUPABASE_AUDIO_BUCKET?: string;
  LETRAS_ATTRIBUTION?: string;
  LRCLIB_CONTENT_RIGHTS_CONFIRMED?: string;
  CATALOG_START_DATE?: string;
  CATALOG_END_DATE?: string;
  MAX_PAGES_PER_CHANNEL?: string;
  INCREMENTAL_PAGES_PER_CHANNEL?: string;
  MANUAL_UPLOADS_RIGHTS_CONFIRMED?: string;
}

interface ArtistRow {
  id: string;
  name: string;
  youtube_channel_id: string;
  audio_permission_status: string;
  is_active: boolean;
  youtube_backfill_complete: boolean;
  youtube_backfill_page_token: string | null;
  auto_publish: boolean;
}

interface VideoRecord {
  id: string;
  snippet: {
    title: string;
    description?: string;
    publishedAt: string;
    categoryId?: string;
  };
  statistics?: { viewCount?: string };
  contentDetails?: { duration?: string };
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8'
};

const ALLOWED_AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/webm'
]);

const MAX_AUDIO_BYTES = 45 * 1024 * 1024;

function json(data: unknown, status = 200, extra: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extra }
  });
}

function corsHeaders(env: Env): HeadersInit {
  return {
    'access-control-allow-origin': env.PUBLIC_ORIGIN || '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS,HEAD',
    'access-control-allow-headers': 'content-type,authorization,range,if-none-match',
    'access-control-expose-headers':
      'content-range,accept-ranges,content-length,content-type,etag',
    'vary': 'origin'
  };
}

function withCors(response: Response, env: Env) {
  const headers = new Headers(response.headers);

  for (const [key, value] of Object.entries(corsHeaders(env))) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function isAdmin(request: Request, env: Env) {
  return Boolean(env.INGEST_TOKEN) &&
    request.headers.get('authorization') === `Bearer ${env.INGEST_TOKEN}`;
}

async function dbRequest(
  env: Env,
  path: string,
  init: RequestInit = {}
) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = new Headers(init.headers || {});

  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set('authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);

  if (!headers.has('content-type') && init.body) {
    headers.set('content-type', 'application/json');
  }

  return fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers
  });
}

function storageBucket(env: Env): string {
  return env.SUPABASE_AUDIO_BUCKET || 'music-audio';
}

function encodeStorageKey(key: string): string {
  return key
    .split('/')
    .map(part => encodeURIComponent(part))
    .join('/');
}

function publicAudioUrl(env: Env, key: string): string {
  return `${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/${encodeURIComponent(storageBucket(env))}/${encodeStorageKey(key)}`;
}

async function storageRequest(
  env: Env,
  key: string,
  init: RequestInit = {}
) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = new Headers(init.headers || {});

  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set('authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);

  return fetch(
    `${base}/storage/v1/object/${encodeURIComponent(storageBucket(env))}/${encodeStorageKey(key)}`,
    { ...init, headers }
  );
}

function parseIsoDuration(value = ''): number | null {
  const match = value.match(
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/
  );

  if (!match) return null;

  return Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
}

function normalizeTrackTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function youtube<T>(
  env: Env,
  resource: string,
  params: Record<string, string>
): Promise<T> {
  const url = new URL(
    `https://www.googleapis.com/youtube/v3/${resource}`
  );

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  url.searchParams.set('key', env.YOUTUBE_API_KEY);

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `YouTube Data API ${resource}: ${response.status} ${await response.text()}`
    );
  }

  return response.json() as Promise<T>;
}

async function listArtists(env: Env): Promise<ArtistRow[]> {
  const response = await dbRequest(
    env,
    'artists?select=id,name,youtube_channel_id,audio_permission_status,is_active,auto_publish,youtube_backfill_complete,youtube_backfill_page_token&is_active=eq.true&audio_permission_status=neq.excluded&youtube_channel_id=not.is.null&order=name.asc'
  );

  if (!response.ok) {
    throw new Error(
      `Supabase artists: ${response.status} ${await response.text()}`
    );
  }

  return response.json() as Promise<ArtistRow[]>;
}

/* =========================================================
   SINCRONIZAÇÃO DE ARTISTAS E FAIXAS
   ========================================================= */

async function syncArtist(
  env: Env,
  artist: ArtistRow
): Promise<number> {
  const start = env.CATALOG_START_DATE || '2020-01-01';
  const end = env.CATALOG_END_DATE ||
    new Date().toISOString().slice(0, 10);

  const backfillComplete =
    artist.youtube_backfill_complete === true;

  const configuredLimit = backfillComplete
    ? Number(env.INCREMENTAL_PAGES_PER_CHANNEL || 2)
    : Number(env.MAX_PAGES_PER_CHANNEL || 5);

  const pageLimit = backfillComplete
    ? Math.min(5, Math.max(1, configuredLimit))
    : Math.min(20, Math.max(1, configuredLimit));

  const channel = await youtube<{
    items?: Array<{
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  }>(
    env,
    'channels',
    {
      part: 'contentDetails',
      id: artist.youtube_channel_id
    }
  );

  const uploads =
    channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;

  if (!uploads) return 0;

  const ids: string[] = [];

  let pageToken = backfillComplete
    ? ''
    : (artist.youtube_backfill_page_token || '');

  let nextPageToken = '';
  let reachedStart = false;

  for (
    let page = 0;
    page < pageLimit && !reachedStart;
    page++
  ) {
    const params: Record<string, string> = {
      part: 'snippet,contentDetails',
      playlistId: uploads,
      maxResults: '50'
    };

    if (pageToken) {
      params.pageToken = pageToken;
    }

    const data = await youtube<{
      items?: Array<{
        contentDetails?: {
          videoId?: string;
          videoPublishedAt?: string;
        };
        snippet?: { publishedAt?: string };
      }>;
      nextPageToken?: string;
    }>(
      env,
      'playlistItems',
      params
    );

    for (const item of data.items || []) {
      const videoId = item.contentDetails?.videoId;

      const published =
        item.contentDetails?.videoPublishedAt ||
        item.snippet?.publishedAt;

      if (!videoId || !published) continue;

      const date = published.slice(0, 10);

      if (date < start) {
        reachedStart = true;
        continue;
      }

      if (date <= end) {
        ids.push(videoId);
      }
    }

    nextPageToken = data.nextPageToken || '';
    pageToken = nextPageToken;

    if (!pageToken) break;
  }

  const nowBackfillComplete =
    backfillComplete || reachedStart || !nextPageToken;

  let upserted = 0;

  if (ids.length) {
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);

      const videos = await youtube<{
        items?: VideoRecord[];
      }>(
        env,
        'videos',
        {
          part: 'snippet,statistics,contentDetails',
          id: chunk.join(',')
        }
      );

      const rows = (videos.items || [])
        .filter(v => {
          const date = (v.snippet?.publishedAt || '').slice(0, 10);
          const duration =
            parseIsoDuration(v.contentDetails?.duration || '') || 0;
          const title = v.snippet?.title || '';

          const excluded =
            /\b(shorts?|live|ao vivo|react|reaction|bastidores|making of|trailer|teaser|entrevista|podcast|vlog|gameplay|an[uú]ncio|announcement|reacting|stream)\b/i.test(title);

          const musicSignals =
            /\b(rap|music|m[uú]sica|oficial|official|ost|cypher|personagem|anime|geek)\b/i.test(title);

          const musicCategory =
            v.snippet?.categoryId === '10';

          return (
            date >= start &&
            date <= end &&
            Boolean(title) &&
            duration >= 60 &&
            duration <= 1200 &&
            !excluded &&
            (musicCategory || musicSignals)
          );
        })
        .map(v => ({
          artist_id: artist.id,
          title: v.snippet.title,
          description: (v.snippet.description || '').slice(0, 5000),
          release_date: v.snippet.publishedAt.slice(0, 10),
          source_video_id: v.id,
          source_url: `https://www.youtube.com/watch?v=${v.id}`,
          view_count: v.statistics?.viewCount
            ? Number(v.statistics.viewCount)
            : null,
          duration_seconds: parseIsoDuration(
            v.contentDetails?.duration || ''
          ),
          is_new_release:
            Date.now() - Date.parse(v.snippet.publishedAt) <=
            30 * 24 * 60 * 60 * 1000,
          status: artist.auto_publish
            ? 'approved'
            : 'pending_review',
          rights_approved: artist.auto_publish === true
        }));

      if (!rows.length) continue;

      const existingResponse = await dbRequest(
        env,
        `songs?select=id,title,source_video_id,status,rights_approved&artist_id=eq.${encodeURIComponent(artist.id)}&limit=5000`
      );

      if (!existingResponse.ok) {
        throw new Error(
          `Supabase existing songs: ${existingResponse.status} ${await existingResponse.text()}`
        );
      }

      const existing = await existingResponse.json() as Array<{
        id: string;
        title: string;
        source_video_id: string | null;
        status: string;
        rights_approved: boolean;
      }>;

      const byVideoId = new Map(
        existing
          .filter(x => x.source_video_id)
          .map(x => [x.source_video_id as string, x])
      );

      const byTitle = new Map<
        string,
        Array<{
          id: string;
          title: string;
          source_video_id: string | null;
          status: string;
          rights_approved: boolean;
        }>
      >();

      for (const item of existing) {
        const key = normalizeTrackTitle(item.title);
        const bucket = byTitle.get(key) || [];

        bucket.push(item);
        byTitle.set(key, bucket);
      }

      const mergeRows: Array<Record<string, unknown>> = [];
      const createRows: Array<Record<string, unknown>> = [];

      const claimedSongIds = new Set<string>();
      const seenTitles = new Set<string>();

      for (const row of rows) {
        const titleKey = normalizeTrackTitle(String(row.title));

        if (seenTitles.has(titleKey)) continue;

        const videoMatch = byVideoId.get(
          String(row.source_video_id)
        );

        if (videoMatch) {
          if (!claimedSongIds.has(videoMatch.id)) {
            const preserveState = [
              'approved',
              'published',
              'rejected'
            ].includes(videoMatch.status);

            mergeRows.push({
              ...row,
              id: videoMatch.id,
              ...(artist.auto_publish
                ? {
                    status: 'approved',
                    rights_approved: true
                  }
                : preserveState
                  ? {
                      status: videoMatch.status,
                      rights_approved: videoMatch.rights_approved
                    }
                  : {
                      status: 'pending_review',
                      rights_approved: false
                    })
            });

            claimedSongIds.add(videoMatch.id);
          }

          seenTitles.add(titleKey);
          continue;
        }

        const titleMatches = byTitle.get(titleKey) || [];

        const seedMatch = titleMatches.find(
          x =>
            !x.source_video_id &&
            !claimedSongIds.has(x.id)
        );

        if (seedMatch) {
          const preserveState = [
            'approved',
            'published',
            'rejected'
          ].includes(seedMatch.status);

          mergeRows.push({
            ...row,
            id: seedMatch.id,
            ...(artist.auto_publish
              ? {
                  status: 'approved',
                  rights_approved: true
                }
              : preserveState
                ? {
                    status: seedMatch.status,
                    rights_approved: seedMatch.rights_approved
                  }
                : {
                    status: 'pending_review',
                    rights_approved: false
                  })
          });

          claimedSongIds.add(seedMatch.id);
          seenTitles.add(titleKey);
        } else if (titleMatches.length) {
          seenTitles.add(titleKey);
        } else {
          createRows.push(row);
          seenTitles.add(titleKey);
        }
      }

      if (mergeRows.length) {
        const merged = await dbRequest(
          env,
          'songs?on_conflict=id',
          {
            method: 'POST',
            headers: {
              prefer: 'resolution=merge-duplicates,return=minimal'
            },
            body: JSON.stringify(mergeRows)
          }
        );

        if (!merged.ok) {
          throw new Error(
            `Supabase seed reconciliation: ${merged.status} ${await merged.text()}`
          );
        }

        upserted += mergeRows.length;
      }

      if (createRows.length) {
        const created = await dbRequest(
          env,
          'songs?on_conflict=source_video_id',
          {
            method: 'POST',
            headers: {
              prefer: 'resolution=merge-duplicates,return=minimal'
            },
            body: JSON.stringify(createRows)
          }
        );

        if (!created.ok) {
          throw new Error(
            `Supabase song upsert: ${created.status} ${await created.text()}`
          );
        }

        upserted += createRows.length;
      }
    }
  }

  // Salva o cursor somente depois do processamento das faixas.
  const cursorUpdate = await dbRequest(
    env,
    `artists?id=eq.${encodeURIComponent(artist.id)}`,
    {
      method: 'PATCH',
      headers: {
        prefer: 'return=minimal'
      },
      body: JSON.stringify({
        youtube_backfill_complete: nowBackfillComplete,
        youtube_backfill_page_token:
          nowBackfillComplete ? null : nextPageToken,
        last_synced_at: new Date().toISOString()
      })
    }
  );

  if (!cursorUpdate.ok) {
    throw new Error(
      `Falha ao salvar cursor de sincronização: ${cursorUpdate.status} ${await cursorUpdate.text()}`
    );
  }

  return upserted;
}

async function syncChannels(env: Env) {
  const artists = await listArtists(env);

  const result: Array<{
    artist: string;
    candidates: number;
    error?: string;
  }> = [];

  for (const artist of artists) {
    try {
      result.push({
        artist: artist.name,
        candidates: await syncArtist(env, artist)
      });
    } catch (error) {
      result.push({
        artist: artist.name,
        candidates: 0,
        error: String(error)
      });
    }
  }

  return {
    checked: artists.length,
    results: result,
    synced_at: new Date().toISOString()
  };
}

/* =========================================================
   CATÁLOGO PÚBLICO
   ========================================================= */

async function getCatalog(request: Request, env: Env) {
  const withCount = 'songs?select=id,title,release_date,view_count,play_count,is_new_release,status,audio_object_key,source_video_id,cover_url,rights_approved,artist:artists(name,image_url)&status=in.(approved,published)&rights_approved=eq.true&order=release_date.desc.nullslast,view_count.desc.nullslast';
  const legacy = 'songs?select=id,title,release_date,view_count,is_new_release,status,audio_object_key,source_video_id,cover_url,rights_approved,artist:artists(name,image_url)&status=in.(approved,published)&rights_approved=eq.true&order=release_date.desc.nullslast,view_count.desc.nullslast';
  let response = await dbRequest(env, withCount);
  const hasPlayCounts = response.ok;
  if (!response.ok) response = await dbRequest(env, legacy);
  if (!response.ok) {
    const details = await response.text();
    console.error('Erro Supabase catalog:', response.status, details);
    return json({ error: 'Não foi possível carregar o catálogo.', diagnostic: details.slice(0, 1500) }, 502);
  }
  const rows = await response.json() as Array<{
    id:string;title:string;release_date:string|null;view_count:number|null;play_count?:number|null;
    is_new_release:boolean;status:string;audio_object_key:string|null;source_video_id:string|null;
    cover_url:string|null;rights_approved:boolean;artist?:{name:string;image_url?:string|null}|null;
  }>;
  return json(rows.map(row => {
    const hasAudio = Boolean(row.audio_object_key);
    return {
      id:row.id,title:row.title,release_date:row.release_date,view_count:row.view_count,
      play_count:hasPlayCounts?Number(row.play_count||0):0,
      artist:{name:row.artist?.name||'Artista',image_url:row.artist?.image_url||null},
      status:row.status,is_new_release:row.is_new_release,playable:hasAudio&&row.status==='published',
      audio_url:hasAudio?new URL(`/audio/${encodeStorageKey(row.audio_object_key!)}`,request.url).toString():null,
      cover_url:row.cover_url||null,
      thumbnail_url:row.source_video_id?`https://i.ytimg.com/vi/${encodeURIComponent(row.source_video_id)}/hqdefault.jpg`:null
    };
  }));
}

async function getArtistImages(_request: Request, env: Env): Promise<Response> {
  const response = await dbRequest(env,'artists?select=id,name,image_url&order=name.asc');
  if (!response.ok) return json({error:'Não foi possível carregar as fotos dos artistas.'},502);
  return json(await response.json(),200,{'cache-control':'no-store'});
}

function coverRetryAt(status: string): string | null {
  const delay = status === 'not_found' ? 30 * 24 * 60 * 60 * 1000
    : status === 'temporary_error' ? 12 * 60 * 60 * 1000 : 0;
  return delay ? new Date(Date.now() + delay).toISOString() : null;
}

function findGeekArtistConfig(name: string, slug?: string | null): GeekArtistConfig | undefined {
  const wanted = normalizeTrackTitle(name).replace(/\s+/g, '');
  return GEEK_ARTISTS.find(config =>
    (slug && config.slug === slug) ||
    [config.name, config.slug, ...config.aliases].some(value =>
      normalizeTrackTitle(value).replace(/\s+/g, '') === wanted
    )
  );
}

type OfficialUpload = { videoId: string; title: string; thumbnail: string };

async function getOfficialUploads(
  env: Env,
  channelId: string,
  uploadsPlaylistId: string
): Promise<OfficialUpload[]> {
  const cacheKey = new Request(
    `https://breed-music-cache.local/api/official-uploads?channel=${encodeURIComponent(channelId)}`,
    { method: 'GET' }
  );
  const cached = await caches.default.match(cacheKey);
  if (cached) return await cached.json() as OfficialUpload[];

  const videos: OfficialUpload[] = [];
  let pageToken = '';
  const pageLimit = Math.min(10, Math.max(1, Number(env.MAX_PAGES_PER_CHANNEL || '5')));

  for (let page = 0; page < pageLimit; page++) {
    const params: Record<string, string> = {
      part: 'snippet,contentDetails',
      playlistId: uploadsPlaylistId,
      maxResults: '50'
    };
    if (pageToken) params.pageToken = pageToken;

    const result = await youtube<{
      items?: Array<{
        snippet?: {
          title?: string;
          thumbnails?: Record<string, { url: string }>;
          resourceId?: { videoId?: string };
        };
        contentDetails?: { videoId?: string };
      }>;
      nextPageToken?: string;
    }>(env, 'playlistItems', params);

    for (const item of result.items || []) {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || '';
      const title = String(item.snippet?.title || '').trim();
      if (!videoId || !title || /^(deleted|private) video$/i.test(title)) continue;
      videos.push({
        videoId,
        title,
        thumbnail: youtubeThumb({ snippet: item.snippet })
      });
    }

    pageToken = result.nextPageToken || '';
    if (!pageToken) break;
  }

  const response = new Response(JSON.stringify(videos), {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'public, max-age=43200'
    }
  });
  await caches.default.put(cacheKey, response);
  return videos;
}

function matchOfficialUpload(songTitle: string, uploads: OfficialUpload[]) {
  const ignored = new Set([
    'a','o','as','os','de','da','do','das','dos','e','um','uma',
    'mp3','song','audio','official','video','lyrics','lyric','feat','ft','music'
  ]);
  const tokens = normalizeTrackTitle(songTitle).split(' ').filter(token => token.length > 1 && !ignored.has(token));
  if (!tokens.length) return { kind: 'not_found' as const };

  const excluded = /\b(shorts?|live|ao vivo|react|reaction|cover|instrumental|karaoke|trailer|teaser|bastidores|making of|podcast|vlog|gameplay|an[uú]ncio|announcement|stream|prévia|preview|pre-save|pré-save)\b/i;
  const matches = uploads.map(upload => {
    if (excluded.test(upload.title)) return { upload, score: 0 };
    const normalized = normalizeTrackTitle(upload.title);
    const videoTokens = new Set(normalized.split(' ').filter(token => !ignored.has(token)));
    const phrase = tokens.join(' ');
    const score = normalized.includes(phrase) ? 100
      : tokens.every(token => videoTokens.has(token)) ? 95
      : tokens.length === 1 && tokens[0].length >= 4 && videoTokens.has(tokens[0]) ? 85
      : 0;
    return { upload, score };
  }).filter(item => item.score >= 85).sort((a, b) => b.score - a.score);

  if (!matches.length) return { kind: 'not_found' as const };
  if (matches.length > 1 && matches[0].score === matches[1].score && matches[0].upload.videoId !== matches[1].upload.videoId) {
    return { kind: 'ambiguous' as const };
  }
  return { kind: 'found' as const, upload: matches[0].upload };
}

async function resolveArtistChannel(
  env: Env,
  artist: { name: string; slug?: string | null; youtube_channel_id?: string | null }
): Promise<YTChannel | null> {
  const config = findGeekArtistConfig(artist.name, artist.slug);
  const ids = [...new Set([artist.youtube_channel_id, config?.channelId].filter((value): value is string => Boolean(value)))];

  for (const id of ids) {
    const result = await youtube<{ items?: YTChannel[] }>(env, 'channels', {
      part: 'snippet,brandingSettings,contentDetails',
      id
    });
    if (result.items?.[0]) return result.items[0];
  }

  if (config?.handle) return getChannelForGeekArtist(env, config);
  return null;
}

async function backfillArtistPhotos(env: Env): Promise<{ checked: number; saved: number }> {
  const response = await dbRequest(env,
    'artists?select=id,name,slug,youtube_channel_id,image_url,audio_permission_status&image_url=is.null&limit=100'
  );
  if (!response.ok) throw new Error(`Supabase artists photo query ${response.status}`);
  const artists = (await response.json()) as Array<{
    id: string; name: string; slug?: string | null; youtube_channel_id?: string | null;
    image_url: string | null; audio_permission_status?: string | null;
  }>;
  const pending = artists.filter(artist => artist.audio_permission_status !== 'excluded');
  const ids = [...new Set(pending.map(artist => {
    const config = findGeekArtistConfig(artist.name, artist.slug);
    return artist.youtube_channel_id || config?.channelId || '';
  }).filter(Boolean))];

  const channelById = new Map<string, YTChannel>();
  if (ids.length) {
    const result = await youtube<{ items?: YTChannel[] }>(env, 'channels', {
      part: 'snippet,brandingSettings,contentDetails',
      id: ids.slice(0, 50).join(',')
    });
    for (const channel of result.items || []) channelById.set(channel.id, channel);
  }

  let saved = 0;
  for (const artist of pending) {
    const config = findGeekArtistConfig(artist.name, artist.slug);
    const channelId = artist.youtube_channel_id || config?.channelId || '';
    let channel = channelId ? channelById.get(channelId) || null : null;
    if (!channel && config?.handle) channel = await getChannelForGeekArtist(env, config);
    const imageUrl = channel ? youtubeThumb({ snippet: channel.snippet }) : '';
    if (!imageUrl) continue;

    const update = await dbRequest(env, `artists?id=eq.${encodeURIComponent(artist.id)}&image_url=is.null`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ image_url: imageUrl })
    });
    if (update.ok) saved++;
  }
  return { checked: pending.length, saved };
}

async function backfillCoverImages(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: 'Não autorizado.' }, 401);

  const limit = Math.min(8, Math.max(1, Number(new URL(request.url).searchParams.get('limit') || '8')));
  const songsResponse = await dbRequest(env,
    'songs?select=id,title,cover_url,artist:artists(id,name,slug,youtube_channel_id)&cover_url=is.null&status=in.(approved,published)&rights_approved=eq.true&order=created_at.asc&limit=500'
  );
  if (!songsResponse.ok) return json({ error: 'Não foi possível carregar as músicas sem capa.' }, 502);
  const songs = await songsResponse.json() as Array<{
    id: string; title: string; cover_url: string | null;
    artist?: { id: string; name: string; slug?: string | null; youtube_channel_id?: string | null } | null;
  }>;

  const stateResponse = await dbRequest(env, 'cover_search_state?select=song_id,status,attempts,next_retry_at');
  if (!stateResponse.ok) return json({ error: 'A tabela de controle de capas não está pronta. Aplique a migração de capas primeiro.' }, 503);
  const states = await stateResponse.json() as Array<{
    song_id: string; status: string; attempts: number; next_retry_at: string | null;
  }>;
  const stateBySong = new Map<string, { song_id: string; status: string; attempts: number; next_retry_at: string | null }>(
    states.map(row => [row.song_id, row] as const)
  );
  const now = Date.now();
  const due = songs.filter(song => {
    const previous = stateBySong.get(song.id);
    if (!previous) return true;
    if (previous.status === 'found' || previous.status === 'needs_review') return false;
    return !previous.next_retry_at || Date.parse(previous.next_retry_at) <= now;
  }).slice(0, limit);

  type Outcome = { status: string; sourceVideoId: string | null; error: string | null };
  const outcomes = new Map<string, Outcome>();
  const groups = new Map<string, typeof due>();
  for (const song of due) {
    const key = song.artist?.id || song.artist?.name || song.id;
    const group = groups.get(key) || [];
    group.push(song);
    groups.set(key, group);
  }

  const candidateMatches: Array<{ song: typeof due[number]; upload: OfficialUpload }> = [];
  for (const group of groups.values()) {
    const artist = group[0].artist;
    if (!artist) {
      for (const song of group) outcomes.set(song.id, { status: 'needs_review', sourceVideoId: null, error: 'artista_nao_vinculado' });
      continue;
    }

    try {
      const channel = await resolveArtistChannel(env, artist);
      const uploadsPlaylistId = channel?.contentDetails?.relatedPlaylists?.uploads;
      if (!channel || !uploadsPlaylistId) {
        for (const song of group) outcomes.set(song.id, { status: 'needs_review', sourceVideoId: null, error: 'canal_oficial_ou_playlist_de_uploads_nao_configurada' });
        continue;
      }

      const uploads = await getOfficialUploads(env, channel.id, uploadsPlaylistId);
      for (const song of group) {
        const match = matchOfficialUpload(song.title, uploads);
        if (match.kind === 'found') {
          candidateMatches.push({ song, upload: match.upload });
        } else if (match.kind === 'ambiguous') {
          outcomes.set(song.id, { status: 'needs_review', sourceVideoId: null, error: 'correspondencia_ambigua_no_canal_oficial' });
        } else {
          outcomes.set(song.id, { status: 'not_found', sourceVideoId: null, error: 'faixa_nao_encontrada_nos_uploads_recentes' });
        }
      }
    } catch (error) {
      for (const song of group) outcomes.set(song.id, { status: 'temporary_error', sourceVideoId: null, error: String(error).slice(0, 300) });
    }
  }

  let validVideos = new Map<string, YTVideo>();
  let validationError: string | null = null;
  const videoIds = [...new Set(candidateMatches.map(item => item.upload.videoId))];
  if (videoIds.length) {
    try {
      const result = await youtube<{ items?: YTVideo[] }>(env, 'videos', {
        part: 'snippet,contentDetails,status',
        id: videoIds.slice(0, 50).join(',')
      });
      validVideos = new Map<string, YTVideo>((result.items || []).filter(validGeekVideo).map(video => [video.id, video] as const));
    } catch (error) {
      validationError = String(error).slice(0, 300);
    }
  }

  let songsFound = 0;
  let songsNotFound = 0;
  let songsNeedsReview = 0;
  for (const item of candidateMatches) {
    if (validationError) {
      outcomes.set(item.song.id, { status: 'temporary_error', sourceVideoId: null, error: validationError });
      continue;
    }
    const video = validVideos.get(item.upload.videoId);
    const thumbnail = video ? youtubeThumb(video) || item.upload.thumbnail : '';
    if (!video || !thumbnail) {
      outcomes.set(item.song.id, { status: 'not_found', sourceVideoId: null, error: 'video_privado_indisponivel_ou_nao_embeddable' });
      continue;
    }

    try {
      const update = await dbRequest(env, `songs?id=eq.${encodeURIComponent(item.song.id)}&cover_url=is.null`, {
        method: 'PATCH',
        headers: { prefer: 'return=minimal' },
        body: JSON.stringify({ cover_url: thumbnail })
      });
      if (!update.ok) throw new Error(`Supabase cover update ${update.status}: ${await update.text()}`);
      outcomes.set(item.song.id, { status: 'found', sourceVideoId: item.upload.videoId, error: null });
      songsFound++;
    } catch (error) {
      outcomes.set(item.song.id, { status: 'temporary_error', sourceVideoId: null, error: String(error).slice(0, 300) });
    }
  }

  const stateRows = due.map(song => {
    const outcome = outcomes.get(song.id) || { status: 'temporary_error', sourceVideoId: null, error: 'tentativa_nao_concluida' };
    if (outcome.status === 'not_found') songsNotFound++;
    if (outcome.status === 'needs_review') songsNeedsReview++;
    const previous = stateBySong.get(song.id);
    return {
      song_id: song.id,
      status: outcome.status,
      attempts: Number(previous?.attempts || 0) + 1,
      last_attempt_at: new Date().toISOString(),
      next_retry_at: coverRetryAt(outcome.status),
      source: 'youtube_official_uploads_playlist',
      source_video_id: outcome.sourceVideoId,
      error: outcome.error
    };
  });

  if (stateRows.length) {
    const savedStates = await dbRequest(env, 'cover_search_state?on_conflict=song_id', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(stateRows)
    });
    if (!savedStates.ok) return json({ error: 'Não foi possível salvar o estado das tentativas de capa.' }, 502);
  }

  let artistPhotosChecked = 0;
  let artistPhotosSaved = 0;
  try {
    const photos = await backfillArtistPhotos(env);
    artistPhotosChecked = photos.checked;
    artistPhotosSaved = photos.saved;
  } catch (error) {
    console.warn('Artist photo backfill temporarily unavailable:', error);
  }

  const remainingResponse = await dbRequest(env,
    'songs?select=id&cover_url=is.null&status=in.(approved,published)&rights_approved=eq.true&limit=1000'
  );
  const remaining = remainingResponse.ok ? (await remainingResponse.json() as unknown[]).length : null;

  return json({
    ok: true,
    songs_checked: due.length,
    songs_found: songsFound,
    songs_not_found: songsNotFound,
    songs_needs_review: songsNeedsReview,
    artist_photos_checked: artistPhotosChecked,
    artist_photos_saved: artistPhotosSaved,
    remaining_without_cover: remaining,
    note: 'As capas vêm da playlist oficial de uploads de cada canal; somente URLs de miniaturas de vídeos públicos e incorporáveis são salvas no Supabase. Nenhum arquivo é copiado para o Storage.'
  });
}

async function adminArtists(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  const response = await dbRequest(
    env,
    'artists?select=id,name,youtube_channel_id,youtube_channel_url,audio_permission_status,is_active,auto_publish,last_synced_at&audio_permission_status=neq.excluded&order=name.asc'
  );

  if (!response.ok) {
    return json({
      error: 'Não foi possível carregar os artistas.'
    }, 502);
  }

  return json(await response.json());
}

async function createArtist(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  let body: {
    name?: string;
    channel_input?: string;
  };

  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: 'JSON inválido.' }, 400);
  }

  const name = String(body.name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80);

  if (!name) {
    return json({
      error: 'Informe o nome do artista.'
    }, 400);
  }

  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (!slug) {
    return json({
      error: 'Nome de artista inválido.'
    }, 400);
  }

  const channelInput = String(body.channel_input || '').trim();

  let channelId: string | null = null;

  if (channelInput) {
    channelId = await resolveYoutubeChannelId(
      env,
      channelInput
    );

    if (!channelId) {
      return json({
        error: 'Não consegui resolver esse canal. Use URL oficial, @handle ou ID UC.'
      }, 422);
    }
  }

  const payload = {
    name,
    slug,
    youtube_channel_id: channelId,
    youtube_channel_url: channelInput || null,
    audio_permission_status: 'pending_written',
    is_active: false,
    auto_publish: false
  };

  const response = await dbRequest(
    env,
    'artists?on_conflict=name',
    {
      method: 'POST',
      headers: {
        prefer: 'return=representation,resolution=ignore-duplicates'
      },
      body: JSON.stringify(payload)
    }
  );

  if (!response.ok) {
    return json({
      error: 'Não foi possível criar o artista. Confira se o nome ou canal já existem.'
    }, 409);
  }

  const rows = await response.json() as Array<{
    id: string;
    name: string;
    slug: string;
  }>;

  if (!rows[0]) {
    return json({
      error: 'Esse artista já existe no catálogo.'
    }, 409);
  }

  await dbRequest(
    env,
    'ingestion_audit',
    {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        song_id: null,
        action: 'artist_created',
        actor: 'admin',
        details: {
          artist_id: rows[0].id,
          slug
        }
      })
    }
  );

  return json({
    ok: true,
    artist: rows[0]
  }, 201);
}

async function adminCandidates(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  const response = await dbRequest(
    env,
    'songs?select=id,title,description,release_date,source_video_id,source_url,view_count,duration_seconds,status,rights_approved,audio_object_key,audio_provider,audio_source_reference,artist:artists(name,audio_permission_status,is_active,auto_publish)&status=in.(candidate,pending_review,approved)&order=release_date.desc.nullslast'
  );

  if (!response.ok) {
    return json({
      error: 'Não foi possível carregar os candidatos.'
    }, 502);
  }

  return json(await response.json());
}

async function pipelineTracks(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  const limit = Math.min(
    20,
    Math.max(
      1,
      Number(
        new URL(request.url).searchParams.get('limit') || '8'
      )
    )
  );

  const response = await dbRequest(
    env,
    `songs?select=id,title,source_video_id,source_url,artist:artists!inner(name,audio_permission_status,is_active,auto_publish)&status=eq.approved&rights_approved=eq.true&audio_object_key=is.null&artist.is_active=eq.true&artist.audio_permission_status=eq.written_confirmed&order=release_date.asc.nullslast&limit=${limit}`
  );

  if (!response.ok) {
    return json({
      error: 'Não foi possível consultar a fila automática.'
    }, 502);
  }

  return json(await response.json());
}

async function resolveYoutubeChannelId(
  env: Env,
  input: string
): Promise<string | null> {
  const value = input.trim();

  const direct = value.match(/UC[a-zA-Z0-9_-]{22}/)?.[0];

  if (direct) return direct;

  const handleMatch = value.match(
    /(?:youtube\.com\/(?:@|c\/|user\/)|^@)([A-Za-z0-9._-]+)/i
  );

  const handle =
    handleMatch?.[1] ||
    (value.startsWith('@') ? value.slice(1) : '');

  if (!handle) return null;

  const result = await youtube<{
    items?: Array<{ id: string }>;
  }>(
    env,
    'channels',
    {
      part: 'id',
      forHandle: handle
    }
  );

  return result.items?.[0]?.id || null;
}

async function updateArtistConfig(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  let body: {
    artist_id?: string;
    channel_input?: string;
    rights_confirmation?: string;
    is_active?: boolean;
    auto_publish?: boolean;
  };

  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: 'JSON inválido.' }, 400);
  }

  const artistId = String(body.artist_id || '');
  const channelInput = String(body.channel_input || '').trim();

  if (!artistId) {
    return json({
      error: 'Informe o artista.'
    }, 400);
  }

  if (
    body.is_active === true &&
    body.rights_confirmation !== 'confirmed'
  ) {
    return json({
      error: 'Confirme a autorização antes de ativar o artista.'
    }, 400);
  }

  let channelId: string | null = null;

  if (channelInput) {
    channelId = await resolveYoutubeChannelId(
      env,
      channelInput
    );

    if (!channelId) {
      return json({
        error: 'Não consegui resolver o canal. Use o link oficial, @handle ou ID UC do canal.'
      }, 422);
    }
  }

  if (body.is_active === true && !channelId) {
    return json({
      error: 'Informe o canal oficial antes de ativar o artista.'
    }, 400);
  }

  const patch: Record<string, unknown> = {
    is_active: body.is_active === true,
    auto_publish:
      body.is_active === true && body.auto_publish === true,
    audio_permission_status:
      body.is_active === true
        ? 'written_confirmed'
        : 'pending_written'
  };

  if (channelId) {
    patch.youtube_channel_id = channelId;
    patch.youtube_channel_url = channelInput;
    patch.youtube_backfill_complete = false;
    patch.youtube_backfill_page_token = null;
  }

  const update = await dbRequest(
    env,
    `artists?id=eq.${encodeURIComponent(artistId)}`,
    {
      method: 'PATCH',
      headers: {
        prefer: 'return=representation'
      },
      body: JSON.stringify(patch)
    }
  );

  if (!update.ok) {
    return json({
      error: 'Não foi possível salvar a configuração do artista.'
    }, 502);
  }

  const rows = await update.json() as Array<{
    id: string;
    name: string;
    youtube_channel_id: string;
    is_active: boolean;
    audio_permission_status: string;
  }>;

  if (!rows[0]) {
    return json({
      error: 'Artista não encontrado para atualização.'
    }, 404);
  }

  await dbRequest(
    env,
    'ingestion_audit',
    {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        song_id: null,
        action: 'artist_source_configured',
        actor: 'admin',
        details: {
          artist_id: artistId,
          channel_id: channelId,
          is_active: body.is_active === true,
          auto_publish: body.auto_publish === true,
          rights_confirmation:
            body.is_active === true
        }
      })
    }
  );

  return json({
    ok: true,
    artist: rows[0]
  });
}

/* =========================================================
   REVISÃO DE FAIXAS
   ========================================================= */

async function adminReview(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  let body: {
    song_id?: string;
    decision?: string;
    rights_approved?: boolean;
  };

  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: 'JSON inválido.' }, 400);
  }

  const songId = String(body.song_id || '');

  if (
    !songId ||
    !['approve', 'reject'].includes(String(body.decision))
  ) {
    return json({
      error: 'Informe song_id e decision approve/reject.'
    }, 400);
  }

  const songResponse = await dbRequest(
    env,
    `songs?id=eq.${encodeURIComponent(songId)}&select=id,artist_id,source_video_id,source_url`
  );

  if (!songResponse.ok) {
    return json({
      error: 'Falha ao consultar faixa.'
    }, 502);
  }

  const songs = await songResponse.json() as Array<{
    id: string;
    artist_id: string;
    source_video_id: string | null;
    source_url: string | null;
  }>;

  const song = songs[0];

  if (!song) {
    return json({
      error: 'Faixa não encontrada.'
    }, 404);
  }

  if (
    body.decision === 'approve' &&
    (!song.source_video_id || !song.source_url)
  ) {
    return json({
      error: 'A faixa ainda não foi vinculada a um vídeo oficial. Sincronize o canal antes de aprovar.'
    }, 409);
  }

  let status: 'approved' | 'rejected' = 'rejected';
  let rightsApproved = false;

  if (body.decision === 'approve') {
    if (body.rights_approved !== true) {
      return json({
        error: 'Confirme os direitos da faixa antes da aprovação.'
      }, 400);
    }

    const artistResponse = await dbRequest(
      env,
      `artists?id=eq.${encodeURIComponent(song.artist_id)}&select=id,audio_permission_status,is_active`
    );

    if (!artistResponse.ok) {
      return json({
        error: 'Falha ao consultar artista.'
      }, 502);
    }

    const artists = await artistResponse.json() as Array<{
      id: string;
      audio_permission_status: string;
      is_active: boolean;
    }>;

    const artist = artists[0];

    if (
      !artist ||
      !artist.is_active ||
      artist.audio_permission_status !== 'written_confirmed'
    ) {
      return json({
        error: 'Artista sem canal ativo ou autorização escrita habilitada.'
      }, 403);
    }

    status = 'approved';
    rightsApproved = true;
  }

  const update = await dbRequest(
    env,
    `songs?id=eq.${encodeURIComponent(songId)}`,
    {
      method: 'PATCH',
      headers: {
        prefer: 'return=representation'
      },
      body: JSON.stringify({
        status,
        rights_approved: rightsApproved
      })
    }
  );

  if (!update.ok) {
    return json({
      error: 'Não foi possível salvar a revisão.'
    }, 502);
  }

  const updatedRows = await update.json() as Array<{ id: string }>;

  if (!updatedRows.length) {
    return json({
      error: 'A faixa não foi atualizada.'
    }, 404);
  }

  await dbRequest(
    env,
    'ingestion_audit',
    {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        song_id: songId,
        action: status,
        actor: 'admin_review',
        details: {
          rights_approved: rightsApproved
        }
      })
    }
  );

  return json({
    ok: true,
    song_id: songId,
    status,
    rights_approved: rightsApproved
  });
}

/* =========================================================
   ENVIO DE ÁUDIO AUTORIZADO AO SUPABASE STORAGE
   ========================================================= */

async function ingestAudio(
  request: Request,
  env: Env
) {
  if (!isAdmin(request, env)) {
    return json({ error: 'Não autorizado.' }, 401);
  }

  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return json({
      error: 'Não foi possível ler o formulário enviado.'
    }, 400);
  }

  const songId = String(form.get('song_id') || '');
  const file = form.get('file');

  const rightsConfirmation =
    String(form.get('rights_confirmation') || '');

  const sourceProvider = String(
    form.get('source_provider') ||
    'authorized_rightsholder_delivery'
  ).slice(0, 120);

  const sourceReference = String(
    form.get('source_reference') || ''
  ).slice(0, 500);

  if (!songId || !(file instanceof File)) {
    return json({
      error: 'Envie song_id e file.'
    }, 400);
  }

  if (rightsConfirmation !== 'confirmed') {
    return json({
      error: 'Confirmação de autorização obrigatória.'
    }, 400);
  }

  if (
    file.size <= 0 ||
    file.size > MAX_AUDIO_BYTES
  ) {
    return json({
      error: 'Arquivo vazio ou maior que 45 MB.'
    }, 413);
  }

  if (!ALLOWED_AUDIO_TYPES.has(file.type)) {
    return json({
      error: 'Formato de áudio não permitido.'
    }, 415);
  }

  const songResponse = await dbRequest(
    env,
    `songs?id=eq.${encodeURIComponent(songId)}&select=id,artist_id,rights_approved,status`
  );

  if (!songResponse.ok) {
    return json({
      error: 'Falha ao consultar faixa.'
    }, 502);
  }

  const songs = await songResponse.json() as Array<{
    id: string;
    artist_id: string;
    rights_approved: boolean;
    status: string;
  }>;

  const song = songs[0];

  if (!song) {
    return json({
      error: 'Faixa não encontrada.'
    }, 404);
  }

  if (
    !song.rights_approved ||
    !['approved', 'published'].includes(song.status)
  ) {
    return json({
      error: 'A faixa precisa estar aprovada antes do envio do áudio.'
    }, 403);
  }

  const artistResponse = await dbRequest(
    env,
    `artists?id=eq.${encodeURIComponent(song.artist_id)}&select=id,audio_permission_status,is_active`
  );

  if (!artistResponse.ok) {
    return json({
      error: 'Falha ao consultar autorização do artista.'
    }, 502);
  }

  const artists = await artistResponse.json() as Array<{
    id: string;
    audio_permission_status: string;
    is_active: boolean;
  }>;

  const artist = artists[0];

  if (
    !artist ||
    !artist.is_active ||
    artist.audio_permission_status !== 'written_confirmed'
  ) {
    return json({
      error: 'O artista não está habilitado para publicação de áudio.'
    }, 403);
  }

  const extensionMap: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/flac': 'flac',
    'audio/webm': 'webm'
  };

  const extension = extensionMap[file.type];

  if (!extension) {
    return json({
      error: 'Não foi possível identificar a extensão do áudio.'
    }, 415);
  }

  const key = `tracks/${song.artist_id}/${song.id}.${extension}`;

  const uploaded = await storageRequest(
    env,
    key,
    {
      method: 'POST',
      headers: {
        'content-type': file.type,
        'cache-control': 'public, max-age=31536000, immutable',
        'x-upsert': 'true'
      },
      body: file
    }
  );

  if (!uploaded.ok) {
    const storageError = await uploaded.text();

    console.error(
      'Supabase Storage upload failed:',
      uploaded.status,
      storageError
    );

    return json({
      error: 'O Supabase Storage recusou o arquivo. Verifique o bucket music-audio e o limite de tamanho.',
      diagnostic: storageError.slice(0, 1000)
    }, 502);
  }

  const update = await dbRequest(
    env,
    `songs?id=eq.${encodeURIComponent(song.id)}`,
    {
      method: 'PATCH',
      headers: {
        prefer: 'return=representation'
      },
      body: JSON.stringify({
        audio_object_key: key,
        audio_mime_type: file.type,
        audio_bytes: file.size,
        audio_provider: sourceProvider,
        audio_source_reference: sourceReference || null,
        status: 'published',
        published_at: new Date().toISOString()
      })
    }
  );

  if (!update.ok) {
    const updateError = await update.text();

    console.error(
      'Song audio metadata update failed:',
      update.status,
      updateError
    );

    return json({
      error: 'Arquivo armazenado no Supabase, mas falhou a atualização do catálogo.',
      diagnostic: updateError.slice(0, 1000)
    }, 502);
  }

  const updatedSongs = await update.json() as Array<{
    id: string;
  }>;

  if (!updatedSongs.length) {
    return json({
      error: 'O arquivo foi enviado, mas nenhuma faixa foi atualizada no catálogo.'
    }, 409);
  }

  await dbRequest(
    env,
    'ingestion_audit',
    {
      method: 'POST',
      headers: {
        prefer: 'return=minimal'
      },
      body: JSON.stringify({
        song_id: song.id,
        action: 'audio_published',
        actor: 'authorized_ingest',
        details: {
          mime_type: file.type,
          size: file.size,
          source_provider: sourceProvider,
          source_reference: sourceReference || null
        }
      })
    }
  );

  return json({
    ok: true,
    song_id: song.id,
    status: 'published',
    audio_url: new URL(
      `/audio/${encodeStorageKey(key)}`,
      request.url
    ).toString()
  });
}


/* =========================================================
   SINCRONIZAÇÃO DE MP3 ENVIADOS DIRETAMENTE PELO STORAGE
   Identifica artistas cadastrados em qualquer posição do nome do arquivo.
   ========================================================= */

async function syncStorageUploads(env: Env) {
  if (env.MANUAL_UPLOADS_RIGHTS_CONFIRMED !== 'true') {
    return {
      enabled: false,
      imported: 0,
      skipped: 0,
      message: 'Sincronização pausada: configure MANUAL_UPLOADS_RIGHTS_CONFIRMED=true após confirmar que os arquivos enviados têm autorização.'
    };
  }

  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = new Headers({
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'content-type': 'application/json'
  });

  const artistResponse = await dbRequest(
    env,
    'artists?select=id,name,slug&order=name.asc'
  );

  if (!artistResponse.ok) {
    throw new Error(
      `Falha ao listar artistas: ${artistResponse.status} ${await artistResponse.text()}`
    );
  }

  const artists = await artistResponse.json() as Array<{
    id: string;
    name: string;
    slug: string;
  }>;

  const artistAliases: Array<{
    artist: typeof artists[number];
    alias: string;
    normalized: string;
    compact: string;
  }> = [];

  for (const artist of artists) {
    const canonical = normalizeTrackTitle(String(artist.name || '')).replace(/\s+/g, '');
    const aliases = [artist.name, artist.slug];

    // Variações de grafia usadas em nomes de arquivos.
    if (canonical === 'mhrap') aliases.push('MH Rap');
    if (canonical === 'enigma') aliases.push('ENYGMA');
    if (canonical === 'enygma') aliases.push('Enigma');

    for (const alias of aliases) {
      const normalized = normalizeTrackTitle(String(alias || ''));
      const compact = normalized.replace(/\s+/g, '');
      if (compact.length >= 2) {
        artistAliases.push({ artist, alias: String(alias), normalized, compact });
      }
    }
  }

  artistAliases.sort((a, b) => b.compact.length - a.compact.length);

  const objects: Array<{
    name: string;
    id?: string | null;
    metadata?: {
      mimetype?: string;
      size?: number | string;
      contentLength?: number | string;
    } | null;
  }> = [];

  // Percorre a raiz e as subpastas do bucket, preservando a chave completa.
  const pendingPrefixes = [''];
  const visitedPrefixes = new Set<string>();

  while (pendingPrefixes.length) {
    const prefix = pendingPrefixes.shift()!;
    if (visitedPrefixes.has(prefix)) continue;
    visitedPrefixes.add(prefix);

    for (let page = 0; page < 20; page++) {
      const response = await fetch(
        `${base}/storage/v1/object/list/${encodeURIComponent(storageBucket(env))}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            prefix,
            limit: 100,
            offset: page * 100,
            sortBy: { column: 'name', order: 'asc' }
          })
        }
      );

      if (!response.ok) {
        throw new Error(
          `Falha ao listar arquivos do Storage (${prefix || 'raiz'}): ${response.status} ${await response.text()}`
        );
      }

      const pageObjects = await response.json() as typeof objects;

      for (const entry of pageObjects) {
        const fullName = `${prefix}${entry.name}`;

        // Pastas retornadas pelo Storage têm id e metadata vazios.
        if (entry.id == null && !entry.metadata) {
          const folderPrefix = fullName.endsWith('/') ? fullName : `${fullName}/`;
          if (folderPrefix !== prefix) pendingPrefixes.push(folderPrefix);
          continue;
        }

        objects.push({ ...entry, name: fullName });
      }

      if (pageObjects.length < 100) break;
    }
  }

  const mimeByExtension: Record<string, string> = {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    webm: 'audio/webm'
  };

  let imported = 0;
  let skipped = 0;
  const unmatched: string[] = [];
  const errors: Array<{ file: string; error: string }> = [];

  for (const object of objects) {
    const objectName = String(object.name || '');

    if (!objectName) {
      skipped++;
      continue;
    }

    const fileName = objectName.split('/').pop() || '';
    const extension = fileName.split('.').pop()?.toLowerCase() || '';
    const mimeType = mimeByExtension[extension];

    if (!mimeType) {
      skipped++;
      continue;
    }

    const fileBase = fileName.slice(0, -(extension.length + 1));
    const fileParts = fileBase.trim().split(/\s+/);
    const matches: Array<{
      artist: typeof artists[number];
      compact: string;
      start: number;
      end: number;
    }> = [];

    // Compara grupos de palavras sem espaços/pontuação: "MHRAP" = "MH Rap".
    for (const item of artistAliases) {
      for (let start = 0; start < fileParts.length; start++) {
        for (let end = start + 1; end <= Math.min(fileParts.length, start + 6); end++) {
          const candidate = normalizeTrackTitle(fileParts.slice(start, end).join(' '))
            .replace(/\s+/g, '');
          if (candidate === item.compact) {
            matches.push({ artist: item.artist, compact: item.compact, start, end });
          }
        }
      }
    }

    const longestLength = matches[0]?.compact.length || 0;
    const bestMatches = matches.filter(item => item.compact.length === longestLength);
    const matchedArtistIds = new Set(bestMatches.map(item => item.artist.id));

    if (!bestMatches.length || matchedArtistIds.size !== 1) {
      skipped++;
      if (unmatched.length < 30) unmatched.push(objectName);
      continue;
    }

    const matched = bestMatches[bestMatches.length - 1];
    const artist = matched.artist;
    const artistStart = matched.start;
    const artistEnd = matched.end;

    const title = fileParts
      .filter((_, index) => index < artistStart || index >= artistEnd)
      .join(' ')
      .replace(/[()[\]{}.,_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!title) {
      skipped++;
      if (unmatched.length < 30) unmatched.push(objectName);
      continue;
    }

    try {
      const existingResponse = await dbRequest(
        env,
        `songs?select=id&audio_object_key=eq.${encodeURIComponent(objectName)}&limit=1`
      );

      if (!existingResponse.ok) {
        throw new Error(
          `Falha ao verificar duplicidade: ${existingResponse.status} ${await existingResponse.text()}`
        );
      }

      const existing = await existingResponse.json() as Array<{ id: string }>;

      if (existing.length) {
        skipped++;
        continue;
      }

      const audioBytes = Number(
        object.metadata?.size || object.metadata?.contentLength || 0
      ) || null;

      const storedMime = String(object.metadata?.mimetype || mimeType);
      const now = new Date().toISOString();

      const created = await dbRequest(
        env,
        'songs',
        {
          method: 'POST',
          headers: { prefer: 'return=representation' },
          body: JSON.stringify({
            artist_id: artist.id,
            title,
            release_date: null,
            is_new_release: false,
            status: 'published',
            rights_approved: true,
            audio_object_key: objectName,
            audio_mime_type: storedMime,
            audio_bytes: audioBytes,
            audio_provider: 'supabase_storage_manual',
            audio_source_reference: 'Upload manual pelo Supabase Storage',
            published_at: now
          })
        }
      );

      if (!created.ok) {
        throw new Error(
          `Falha ao cadastrar no catálogo: ${created.status} ${await created.text()}`
        );
      }

      const rows = await created.json() as Array<{ id: string }>;

      if (!rows[0]) {
        throw new Error('O Supabase não retornou o registro criado.');
      }

      await dbRequest(
        env,
        'ingestion_audit',
        {
          method: 'POST',
          headers: { prefer: 'return=minimal' },
          body: JSON.stringify({
            song_id: rows[0].id,
            action: 'manual_storage_audio_published',
            actor: 'storage_sync',
            details: {
              file: objectName,
              artist: artist.name,
              title,
              mime_type: storedMime,
              size: audioBytes
            }
          })
        }
      );

      imported++;
    } catch (error) {
      errors.push({
        file: objectName,
        error: String(error).slice(0, 300)
      });
    }
  }

  return {
    enabled: true,
    scanned: objects.length,
    imported,
    skipped,
    unmatched,
    errors,
    synced_at: new Date().toISOString()
  };
}

/* =========================================================
   ENTREGA DO ÁUDIO PRIVADO
   ========================================================= */

async function streamAudio(
  request: Request,
  env: Env,
  key: string
) {
  if (
    !key ||
    key.includes('..') ||
    key.startsWith('/') ||
    key.includes('\\')
  ) {
    return json({
      error: 'Arquivo não encontrado.'
    }, 404);
  }

  const headers = new Headers();

  const range = request.headers.get('range');

  if (range) {
    headers.set('range', range);
  }

  const response = await storageRequest(
    env,
    key,
    {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers
    }
  );

  if (!response.ok) {
    const details = await response.text();

    console.error(
      'Erro ao buscar áudio privado:',
      response.status,
      details
    );

    return json({
      error: response.status === 404
        ? 'Arquivo de áudio não encontrado.'
        : 'Não foi possível carregar o áudio.'
    }, response.status === 404 ? 404 : 502);
  }

  const responseHeaders = new Headers();

  for (const header of [
    'content-type',
    'content-length',
    'content-range',
    'accept-ranges',
    'etag',
    'last-modified'
  ]) {
    const value = response.headers.get(header);

    if (value) {
      responseHeaders.set(header, value);
    }
  }

  responseHeaders.set(
    'cache-control',
    'private, no-store'
  );

  return new Response(
    request.method === 'HEAD' ? null : response.body,
    {
      status: response.status,
      headers: responseHeaders
    }
  );
}

/* =========================================================
   CATÁLOGO DE DESCOBERTA
   ========================================================= */

type GeekArtistConfig = {
  slug: string;
  name: string;
  handle: string;
  channelId?: string;
  aliases: string[];
  description: string;
};

type YTChannel = {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    thumbnails?: Record<string, { url: string }>;
  };
  brandingSettings?: {
    image?: { bannerExternalUrl?: string };
  };
  contentDetails?: {
    relatedPlaylists?: { uploads?: string };
  };
};

type YTSearchItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    thumbnails?: Record<string, { url: string }>;
  };
};

type YTVideo = {
  id: string;
  snippet: {
    title: string;
    description?: string;
    publishedAt: string;
    thumbnails?: Record<string, { url: string }>;
  };
  statistics?: { viewCount?: string };
  contentDetails?: { duration?: string };
  status?: {
    embeddable?: boolean;
    privacyStatus?: string;
  };
};

const GEEK_ARTISTS: GeekArtistConfig[] = [
  {
    slug: '7-minutoz',
    name: '7 MINUTOZ',
    handle: '7minutoz',
    channelId: 'UCe6pKugTDyOPT1Md2DTybbQ',
    aliases: ['Sete Minutos', '7 Minutoz'],
    description: 'Rap geek e música nerd brasileira.'
  },
  {
    slug: 'anirap',
    name: 'Anirap',
    handle: 'AniRap',
    channelId: 'UCXBPFEVfOPPBop4-ICdA0iA',
    aliases: ['AniRap', 'Any Rap'],
    description: 'Rap de anime e cultura pop.'
  },
  {
    slug: 'basara',
    name: 'BASARA',
    handle: 'BasaraMusic',
    channelId: 'UCNVyVWsvo0NBdAvMi111BzQ',
    aliases: ['Basara'],
    description: 'Rap geek, animes e universos de cultura pop.'
  },
  {
    slug: 'blxck',
    name: 'BLXCK',
    handle: 'blxckoficial',
    channelId: 'UC2HoU9eqcVX7vCeavbLrqGw',
    aliases: [],
    description: 'Rap geek, anime e nerdcore.'
  },
  {
    slug: 'crono',
    name: 'Crono',
    handle: 'Chrono0',
    channelId: 'UCIgwOzhDnR0uoT59pJJONxg',
    aliases: ['Chrono'],
    description: 'Rap geek e histórias de anime, games e cultura pop.'
  },
  {
    slug: 'daarui',
    name: 'Daarui',
    handle: 'DaaruiOficial',
    aliases: ['Darui'],
    description: 'Rap geek e produção musical autoral.'
  },
  {
    slug: 'enygma',
    name: 'ENYGMA',
    handle: 'Enygma_Music',
    channelId: 'UCLF8_zKbdb5plxlpZV2KS2Q',
    aliases: ['Enigma', 'Enygma'],
    description: 'Rap geek autoral e narrativas de personagens.'
  },
  {
    slug: 'fabvl',
    name: 'FabvL',
    handle: 'FabvL',
    channelId: 'UCcp1BdbmWa9xEXujKtgQ-VQ',
    aliases: ['Fable', 'Fab VL'],
    description: 'Anime, games e nerdcore.'
  },
  {
    slug: 'henrique-mendonca',
    name: 'Henrique Mendonça',
    handle: 'henriquemendonca',
    channelId: 'UCEUyKlyA1ePwt0cqr24B4iw',
    aliases: ['Rick Mendonça'],
    description: 'Rap geek, anime, games e narrativas originais.'
  },
  {
    slug: 'jhonald',
    name: 'Johnald',
    handle: 'JohnaldMusic',
    aliases: ['Jhonald'],
    description: 'Artista do catálogo BREED MUSIC.'
  },
  {
    slug: 'kaito',
    name: 'Kaito',
    handle: 'KaitoOFC',
    channelId: 'UCV1F-Pmha31LMq5T7E5VeEA',
    aliases: ['Kaito Rapper'],
    description: 'Rap geek de anime, jogos e cultura pop.'
  },
  {
    slug: 'lexclash',
    name: 'LexClash',
    handle: 'LexClash',
    channelId: 'UCnWsKBYR7HHFOWCgLPlUVGA',
    aliases: ['Lex Clash'],
    description: 'Música geek, anime e games.'
  },
  {
    slug: 'm4rkim',
    name: 'M4rkim',
    handle: 'M4rkim',
    channelId: 'UC8F_XIeG-FYJ8ezSB352MYg',
    aliases: ['Marquin'],
    description: 'Rap geek, personagens de anime, séries e games.'
  },
  {
    slug: 'mhrap',
    name: 'MHRAP',
    handle: 'mhrapoficial',
    channelId: 'UC_4PRrKey0iv18cqHuj9CLA',
    aliases: ['MH Rap'],
    description: 'Trap e rap geek brasileiro.'
  },
  {
    slug: 'neko',
    name: 'NEKO',
    handle: 'n3koficial',
    channelId: 'UCiqceYOrM7tM5RYsFCqffUQ',
    aliases: [],
    description: 'Rap geek de anime, jogos e cultura pop.'
  },
  {
    slug: 'novatroop',
    name: 'NovaTroop',
    handle: 'NovatroopOfc',
    channelId: 'UCrSi0uwl1SPyd6-jrLkIVhg',
    aliases: ['Nova Trupe', 'Nova Troop', 'NOVATROOP'],
    description: 'Artista do catálogo BREED MUSIC.'
  },
  {
    slug: 'okabe',
    name: 'Okabe',
    handle: 'OkabeYal',
    channelId: 'UCoS6AP22hg_c7TgJeaMq0tQ',
    aliases: [],
    description: 'Artista do catálogo BREED MUSIC.'
  },
  {
    slug: 'tk-raps',
    name: 'TK RAPS',
    handle: 'TKRAPS',
    channelId: 'UCemKUCHgBD12_p0RkfO-2pw',
    aliases: [],
    description: 'Rap geek de anime, séries e quadrinhos.'
  },
  {
    slug: 'vmz',
    name: 'VMZ',
    handle: 'VMZoficial',
    channelId: 'UCgnKIwH7COU1ellkhepcvEg',
    aliases: [],
    description: 'Rap geek, anime, games e histórias autorais.'
  }
];

function youtubeThumb(
  item: {
    snippet?: {
      thumbnails?: Record<string, { url: string }>;
    };
  }
): string {
  const t = item.snippet?.thumbnails;

  return (
    t?.maxres?.url ||
    t?.high?.url ||
    t?.medium?.url ||
    t?.default?.url ||
    ''
  );
}

function validGeekVideo(v: YTVideo): boolean {
  const title = v.snippet?.title || '';

  const duration =
    parseIsoDuration(v.contentDetails?.duration || '') || 0;

  const excluded =
    /\b(shorts?|live|ao vivo|react|reaction|bastidores|making of|trailer|teaser|entrevista|podcast|vlog|gameplay|an[uú]ncio|announcement|reacting|stream|prévia|preview|pre-save|pré-save)\b/i.test(title);

  return (
    v.status?.privacyStatus === 'public' &&
    v.status?.embeddable !== false &&
    duration >= 60 &&
    duration <= 1200 &&
    !excluded
  );
}

async function getChannelForGeekArtist(
  env: Env,
  artist: GeekArtistConfig
): Promise<YTChannel | null> {
  const result = await youtube<{
    items?: YTChannel[];
  }>(
    env,
    'channels',
    {
      part: 'snippet,brandingSettings,contentDetails',
      forHandle: artist.handle
    }
  );

  return result.items?.[0] || null;
}

async function searchGeekVideos(
  env: Env,
  channelId: string,
  order: 'viewCount' | 'date'
): Promise<YTSearchItem[]> {
  const result = await youtube<{
    items?: YTSearchItem[];
  }>(
    env,
    'search',
    {
      part: 'snippet',
      channelId,
      type: 'video',
      order,
      maxResults: '25',
      videoEmbeddable: 'true',
      videoSyndicated: 'true'
    }
  );

  return result.items || [];
}

async function discoverGeekArtist(env: Env, artist: GeekArtistConfig, channel: YTChannel | null) {
  if (!channel) return { ...artist, avatarUrl: '', bannerUrl: '', tracks: [], catalogStatus: 'channel_not_found' };
  const avatarUrl = youtubeThumb({ snippet: channel.snippet });
  const bannerUrl = channel.brandingSettings?.image?.bannerExternalUrl || '';
  let tracks: Array<{id:string;videoId:string;title:string;subtitle:string;artist:string;anime:string;views:number;date:string;kind:string;thumbnail:string}> = [];
  let catalogStatus = 'partial';
  try {
    const search = await searchGeekVideos(env, channel.id, 'viewCount');
    tracks = (search || []).slice(0,25).map(item => {
      const videoId = item.id?.videoId;
      if (!videoId) return null;
      return {id:`yt-${videoId}`,videoId,title:item.snippet?.title||'',subtitle:artist.name,artist:artist.name,anime:'',views:0,date:item.snippet?.publishedAt?.slice(0,10)||'',kind:'Miniatura oficial do canal',thumbnail:youtubeThumb({snippet:item.snippet})};
    }).filter((track): track is NonNullable<typeof track> => Boolean(track));
    catalogStatus = tracks.length ? 'ready' : 'partial';
  } catch (error) {
    console.warn('Geek video discovery temporarily unavailable:', artist.slug, error);
    catalogStatus = 'temporarily_unavailable';
  }
  return {slug:artist.slug,name:artist.name,handle:artist.handle,aliases:artist.aliases,channelUrl:artist.handle?`https://www.youtube.com/@${artist.handle}`:'',description:artist.description,avatarUrl,bannerUrl,channelTitle:channel.snippet?.title||artist.name,catalogStatus,tracks};
}

async function searchCover(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const title = String(url.searchParams.get('title') || '').trim().replace(/\.mp3\b/gi, ' ').replace(/\b(?:mp3|song|audio)\b/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  const artistName = String(url.searchParams.get('artist') || '').trim().slice(0, 80);
  const normalizedTitle = normalizeTrackTitle(title);

  if (normalizedTitle.length < 3 || !artistName) {
    return json({ error: 'Informe o título e o artista.' }, 400);
  }

  const normalizedArtist = normalizeTrackTitle(artistName).replace(/\s+/g, '');
  const artist = GEEK_ARTISTS.find(config =>
    [config.name, config.slug, config.handle, ...config.aliases]
      .some(alias => normalizeTrackTitle(alias).replace(/\s+/g, '') === normalizedArtist)
  );

  if (!artist) {
    return json({ error: 'Artista não reconhecido para busca de capa.' }, 422);
  }

  const cacheUrl = new URL('/api/cover-search', request.url);
  cacheUrl.search = '';
  cacheUrl.searchParams.set('title', normalizedTitle);
  cacheUrl.searchParams.set('artist', artist.slug);
  const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });
  const cached = await caches.default.match(cacheKey);
  if (cached) return cached;

  // A busca permanece presa ao canal oficial: nunca aceitamos vídeos de outros canais.
  let channel: YTChannel | null = null;
  if (artist.channelId) {
    const result = await youtube<{ items?: YTChannel[] }>(
      env, 'channels',
      { part: 'snippet,brandingSettings', id: artist.channelId }
    );
    channel = result.items?.[0] || null;
  } else {
    channel = await getChannelForGeekArtist(env, artist);
  }

  if (!channel) {
    const response = json({ thumbnail: null, reason: 'official_channel_not_found' }, 200, {
      'cache-control': 'public, max-age=3600'
    });
    await caches.default.put(cacheKey, response.clone());
    return response;
  }

  // O título curto do catálogo é pesquisado sempre junto do nome oficial do artista.
  // Sem aspas para permitir títulos longos com personagem, anime e separadores extras.
  const queryVariants = [`${title} ${artist.name}`];

  const ignoredWords = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'um', 'uma', 'mp3', 'song', 'audio', 'official', 'video', 'lyrics', 'lyric']);
  const titleTokens = normalizedTitle.split(' ').filter(token => !ignoredWords.has(token));

  let match: { videoId: string; title: string; thumbnail: string; score: number } | null = null;

  for (const query of queryVariants) {
    const search = await youtube<{ items?: YTSearchItem[] }>(
      env,
      'search',
      {
        part: 'snippet',
        channelId: channel.id,
        type: 'video',
        q: query,
        maxResults: '25',
        videoEmbeddable: 'true',
        videoSyndicated: 'true'
      }
    );

    const candidates = (search.items || [])
      .map(item => {
        const videoId = item.id?.videoId || '';
        const videoTitle = String(item.snippet?.title || '');
        const normalizedVideoTitle = normalizeTrackTitle(videoTitle);
        const videoTokens = new Set(normalizedVideoTitle.split(' '));
        const phraseMatch = normalizedVideoTitle === normalizedTitle ||
          normalizedVideoTitle.includes(normalizedTitle);
        const allTitleWordsMatch = titleTokens.length > 0 &&
          titleTokens.every(token => videoTokens.has(token));
        const singleWordMatch = titleTokens.length === 1 &&
          titleTokens[0].length >= 4 && videoTokens.has(titleTokens[0]);
        const score = phraseMatch ? 100 : allTitleWordsMatch ? 95 : singleWordMatch ? 90 : 0;
        return { videoId, score };
      })
      .filter(item => item.videoId && item.score >= 90)
      .sort((a, b) => b.score - a.score);

    if (!candidates.length) continue;

    // Valida os melhores candidatos no endpoint de vídeos antes de associar a miniatura.
    const topScore = candidates[0].score;
    const topCandidates = candidates.filter(item => item.score === topScore).slice(0, 5);
    const details = await youtube<{
      items?: Array<{
        id: string;
        snippet: { title: string; publishedAt: string; channelId?: string; thumbnails?: Record<string, { url: string }> };
        contentDetails?: { duration?: string };
        status?: { embeddable?: boolean; privacyStatus?: string };
      }>;
    }>(
      env,
      'videos',
      { part: 'snippet,contentDetails,status', id: topCandidates.map(item => item.videoId).join(',') }
    );

    const verified = (details.items || [])
      .filter(video =>
        video.snippet.channelId === channel.id &&
        validGeekVideo(video as YTVideo)
      )
      .map(video => {
        const normalizedVideoTitle = normalizeTrackTitle(video.snippet.title);
        const videoTokens = new Set(normalizedVideoTitle.split(' '));
        const phraseMatch = normalizedVideoTitle === normalizedTitle ||
          normalizedVideoTitle.includes(normalizedTitle);
        const allTitleWordsMatch = titleTokens.length > 0 &&
          titleTokens.every(token => videoTokens.has(token));
        const singleWordMatch = titleTokens.length === 1 &&
          titleTokens[0].length >= 4 && videoTokens.has(titleTokens[0]);
        const score = phraseMatch ? 100 : allTitleWordsMatch ? 95 : singleWordMatch ? 90 : 0;
        return { video, score };
      })
      .filter(item => item.score >= 90)
      .sort((a, b) => b.score - a.score);

    if (!verified.length) continue;
    if (verified.length > 1 && verified[0].score === verified[1].score) continue;

    const video = verified[0].video;
    const thumbnail = youtubeThumb({ snippet: video.snippet });
    if (!thumbnail) continue;

    match = { videoId: video.id, title: video.snippet.title, thumbnail, score: verified[0].score };
    break;
  }

  const response = json(
    match || { thumbnail: null, reason: 'no_confident_match' },
    200,
    { 'cache-control': match ? 'public, max-age=86400' : 'public, max-age=3600' }
  );
  await caches.default.put(cacheKey, response.clone());
  return response;
}

async function getGeekCatalog(
  request: Request,
  env: Env
): Promise<Response> {
  const cacheKey = new Request(
    new URL('/api/geek-catalog-v3', request.url).toString(),
    { method: 'GET' }
  );

  const cached = await caches.default.match(cacheKey);

  if (cached) return cached;

  const fixedIds = GEEK_ARTISTS
    .map(a => a.channelId)
    .filter((x): x is string => Boolean(x));

  const fixed = fixedIds.length
    ? await youtube<{
        items?: YTChannel[];
      }>(
        env,
        'channels',
        {
          part: 'snippet,brandingSettings',
          id: fixedIds.join(',')
        }
      )
    : { items: [] };

  const channelMap = new Map(
    (fixed.items || []).map(c => [c.id, c])
  );

  const missing = GEEK_ARTISTS.filter(
    a => !a.channelId && a.handle
  );

  const resolved = await Promise.all(
    missing.map(async a => {
      try {
        return {
          slug: a.slug,
          channel: await getChannelForGeekArtist(env, a)
        };
      } catch {
        return {
          slug: a.slug,
          channel: null
        };
      }
    })
  );

  const resolvedMap = new Map(
    resolved.map(x => [x.slug, x.channel])
  );

  const artists = await Promise.all(
    GEEK_ARTISTS.map(async artist => {
      try {
        return await discoverGeekArtist(
          env,
          artist,
          artist.channelId
            ? channelMap.get(artist.channelId) || null
            : resolvedMap.get(artist.slug) || null
        );
      } catch (error) {
        return {
          ...artist,
          avatarUrl: '',
          bannerUrl: '',
          tracks: [],
          catalogStatus: 'temporarily_unavailable',
          error: String(error).slice(0, 180)
        };
      }
    })
  );

  const body = {
    artists,
    updatedAt: new Date().toISOString(),
    source: 'YouTube Data API · official channel uploads'
  };

  const response = json(
    body,
    200,
    { 'cache-control': 'public, max-age=43200' }
  );

  await caches.default.put(
    cacheKey,
    response.clone()
  );

  return response;
}

/* =========================================================
   ROTAS DA API
   ========================================================= */


type LyricsCacheRow = {
  song_id: string;
  catalog_key?: string;
  fetch_status: 'pending' | 'found' | 'not_found' | 'instrumental' | 'temporary_error' | 'permanent_error';
  review_status: 'draft' | 'verified' | 'rejected';
  lyrics_plain: string | null;
  synced_lines: Array<{ t: number; line: string }> | null;
  match_confidence: number | null;
  source_name: string;
  source_url: string | null;
  source_record_id: string | null;
  attribution: string;
  language: string;
  fetched_at: string | null;
  retry_after: string | null;
  last_error: string | null;
  offset_ms: number;
  schema_version: number;
  version_hash: string | null;
  updated_at: string;
};

function lyricsSafeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    const trustedHost = host === 'letras.mus.br' || host.endsWith('.letras.mus.br') ||
      host === 'lrclib.net' || host.endsWith('.lrclib.net');
    if (parsed.protocol !== 'https:' || !trustedHost) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function computeLyricsVersionHash(
  lyricsPlain: string | null,
  syncedLines: Array<{ t: number; line: string }> | null,
  offsetMs: number,
  schemaVersion = 1
): Promise<string> {
  const canonical = JSON.stringify({
    schema_version: schemaVersion,
    lyrics_plain: lyricsPlain,
    synced_lines: syncedLines,
    offset_ms: offsetMs
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readLyricsForTrack(request: Request, env: Env, songId: string): Promise<Response> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(songId)) {
    return json({ error: 'Identificador de música inválido.', status: 'invalid_song_id' }, 400);
  }
  // O Worker usa service_role (bypassa RLS); por isso a elegibilidade da faixa
  // precisa ser validada explicitamente antes de ler qualquer letra.
  const songResponse = await dbRequest(env,
    'songs?select=id,status,rights_approved&id=eq.' + encodeURIComponent(songId) + '&limit=1'
  );
  if (!songResponse.ok) {
    console.error('Lyrics track eligibility lookup failed:', songResponse.status, await songResponse.text());
    return json({ error: 'Não foi possível validar a faixa.', status: 'lyrics_database_error' }, 502);
  }
  const songs = await songResponse.json() as Array<{ id: string; status: string; rights_approved: boolean }>;
  if (!songs[0] || songs[0].status !== 'published' || songs[0].rights_approved !== true) {
    return json({ error: 'Faixa indisponível para entrega de letras.', status: 'song_unavailable' }, 404);
  }
  const response = await dbRequest(env,
    'song_lyrics?select=song_id,catalog_key,fetch_status,review_status,lyrics_plain,synced_lines,source_name,source_url,attribution,language,fetched_at,offset_ms,schema_version,version_hash,updated_at&song_id=eq.' +
    encodeURIComponent(songId) + '&review_status=eq.verified&fetch_status=in.(found,instrumental)&limit=1'
  );
  if (!response.ok) {
    console.error('Lyrics read failed:', response.status, await response.text());
    return json({ error: 'Não foi possível consultar as letras.', status: 'lyrics_database_error' }, 502);
  }
  const rows = await response.json() as LyricsCacheRow[];
  const row = rows[0];
  if (!row) {
    return json({ song_id: songId, status: 'not_available' }, 200, {
      'cache-control': 'private, max-age=10, must-revalidate'
    });
  }
  const schemaVersion = Number(row.schema_version || 1);
  const offsetMs = Number.isInteger(row.offset_ms) ? row.offset_ms : 0;
  const versionHash = row.version_hash || await computeLyricsVersionHash(
    row.lyrics_plain, row.synced_lines, offsetMs, schemaVersion
  );
  const etag = '"' + versionHash + '"';
  const headers = {
    etag,
    'cache-control': 'private, no-cache, must-revalidate'
  };
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  return json({
    ...row,
    offset_ms: offsetMs,
    schema_version: schemaVersion,
    version_hash: versionHash
  }, 200, headers);
}

async function readLetrasSourceToDraft(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: 'Não autorizado.' }, 401);

  let body: { song_id?: string; source_url?: string };
  try { body = await request.json() as typeof body; }
  catch { return json({ error: 'JSON inválido.' }, 400); }

  const songId = String(body.song_id || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(songId)) {
    return json({ error: 'song_id inválido.' }, 400);
  }

  let sourceUrl: URL;
  try {
    sourceUrl = new URL(String(body.source_url || ''));
    if (sourceUrl.protocol !== 'https:' ||
        !['letras.mus.br', 'www.letras.mus.br'].includes(sourceUrl.hostname.toLowerCase()) ||
        sourceUrl.username || sourceUrl.password) {
      throw new Error('invalid source');
    }
  } catch {
    return json({ error: 'Informe uma URL HTTPS de uma página do Letras.mus.br.' }, 400);
  }

  const songResponse = await dbRequest(env,
    'songs?select=id,status,rights_approved,artist:artists(name)&id=eq.' + encodeURIComponent(songId) + '&limit=1'
  );
  if (!songResponse.ok) return json({ error: 'Falha ao validar a faixa no catálogo.' }, 502);
  const songs = await songResponse.json() as Array<{
    id: string;
    status: string;
    rights_approved: boolean;
    artist?: { name: string } | null;
  }>;
  const song = songs[0];
  if (!song || song.status !== 'published' || song.rights_approved !== true) {
    return json({ error: 'A faixa precisa estar publicada e com direitos aprovados.' }, 409);
  }
  let sourceArtistSlug = '';
  try {
    sourceArtistSlug = decodeURIComponent(sourceUrl.pathname.split('/').filter(Boolean)[0] || '');
  } catch {
    return json({ error: 'O endereço da página contém um caminho inválido.' }, 400);
  }
  if (!song.artist?.name ||
      normalizeLetrasArtistSlug(sourceArtistSlug) !== normalizeLetrasArtistSlug(song.artist.name)) {
    return json({ error: 'O artista da URL não corresponde ao artista da faixa selecionada.' }, 409);
  }

  let response: Response;
  try {
    response = await fetch(sourceUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'BREED MUSIC/2.0 (+https://github.com/renatobraum777/breed-music-2.0; authorized lyrics integration)'
      },
      signal: AbortSignal.timeout(12000)
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) return json({ error: 'A fonte redirecionou sem informar destino.' }, 502);
      const redirected = new URL(location, sourceUrl);
      if (redirected.protocol !== 'https:' ||
          !['letras.mus.br', 'www.letras.mus.br'].includes(redirected.hostname.toLowerCase())) {
        return json({ error: 'Redirecionamento para domínio não autorizado foi bloqueado.' }, 502);
      }
      response = await fetch(redirected.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          accept: 'text/html,application/xhtml+xml',
          'user-agent': 'BREED MUSIC/2.0 (+https://github.com/renatobraum777/breed-music-2.0; authorized lyrics integration)'
        },
        signal: AbortSignal.timeout(12000)
      });
    }
  } catch (error) {
    console.error('Letras source fetch failed:', error);
    return json({ error: 'Não foi possível acessar a página do Letras.mus.br.', status: 'source_fetch_failed' }, 502);
  }

  if (!response.ok) {
    return json({
      error: 'Letras.mus.br respondeu com erro HTTP.',
      source_status: response.status,
      status: 'source_http_error'
    }, 502);
  }
  const contentType = response.headers.get('content-type') || '';
  if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    return json({ error: 'A resposta da fonte não é HTML.', status: 'source_content_type_invalid' }, 502);
  }
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > 15 * 1024 * 1024) {
    return json({ error: 'A página excede o limite de 15 MB.', status: 'source_too_large' }, 413);
  }

  const html = await response.text();
  if (html.length > 15 * 1024 * 1024) {
    return json({ error: 'A página excede o limite de 15 MB.', status: 'source_too_large' }, 413);
  }
  const lyrics = extractLetrasOriginal(html);
  if (!lyrics || lyrics.length < 40) {
    return json({
      error: 'Não foi possível localizar um bloco .lyric-original na página.',
      status: 'lyrics_container_not_found'
    }, 422);
  }

  const importRequest = new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify({
      records: [{
        song_id: songId,
        lyrics_plain: lyrics,
        source_name: 'Letras.mus.br',
        source_url: sourceUrl.toString(),
        source_record_id: sourceUrl.pathname.replace(/\/+$/, ''),
        language: 'pt'
      }]
    })
  });
  const imported = await importLyricsBatch(importRequest, env);
  const result = await imported.json().catch(() => ({}));
  return json({
    ...result as Record<string, unknown>,
    source_read: {
      provider: 'Letras.mus.br',
      selector: '.lyric-original',
      extracted_characters: lyrics.length,
      review_status: 'draft'
    }
  }, imported.status);
}

async function listLyricsDrafts(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: 'Não autorizado.' }, 401);
  const response = await dbRequest(env,
    'song_lyrics?select=song_id,fetch_status,lyrics_plain,synced_lines,source_name,source_url,source_record_id,attribution,language,offset_ms,schema_version,version_hash,updated_at&review_status=eq.draft&fetch_status=in.(found,instrumental)&order=updated_at.desc&limit=100'
  );
  if (!response.ok) {
    console.error('Lyrics drafts read failed:', response.status, await response.text());
    return json({ error: 'Não foi possível carregar os rascunhos de letras.' }, 502);
  }
  const rows = await response.json() as LyricsCacheRow[];
  return json(rows);
}

async function importLyricsBatch(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: 'Não autorizado.' }, 401);
  let body: { records?: unknown };
  try { body = await request.json() as typeof body; }
  catch { return json({ error: 'JSON inválido.' }, 400); }
  if (!Array.isArray(body.records) || body.records.length < 1 || body.records.length > 25) {
    return json({ error: 'Envie entre 1 e 25 registros por lote.' }, 400);
  }

  const normalized: Array<Record<string, unknown>> = [];
  const errors: Array<{ index: number; error: string }> = [];
  for (let index = 0; index < body.records.length; index++) {
    const raw = body.records[index];
    if (!raw || typeof raw !== 'object') { errors.push({ index, error: 'Registro inválido.' }); continue; }
    const item = raw as Record<string, unknown>;
    const songId = String(item.song_id || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(songId)) {
      errors.push({ index, error: 'song_id inválido.' }); continue;
    }
    const plain = cleanLyrics(item.lyrics_plain);
    const synced = item.synced_lines !== undefined
      ? validateSyncedLines(item.synced_lines)
      : parseLrcToLines(item.lyrics_lrc);
    const fetchStatus = item.fetch_status === 'instrumental' && !plain && !synced
      ? 'instrumental'
      : plain || synced ? 'found' : null;
    if (!fetchStatus) { errors.push({ index, error: 'Registro precisa conter lyrics_plain, synced_lines/LRC ou estar marcado como instrumental.' }); continue; }
    const confidence = item.match_confidence == null ? null : Number(item.match_confidence);
    if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
      errors.push({ index, error: 'match_confidence deve estar entre 0 e 1.' }); continue;
    }
    const sourceUrl = lyricsSafeUrl(item.source_url);
    if (item.source_url && !sourceUrl) {
      errors.push({ index, error: 'source_url deve usar HTTPS em Letras.mus.br ou LRCLIB.' });
      continue;
    }
    const sourceName = String(item.source_name || 'Letras.mus.br').trim().slice(0, 120);
    const isLrclib = /lrclib/i.test(sourceName) ||
      Boolean(sourceUrl && new URL(sourceUrl).hostname.toLowerCase().endsWith('lrclib.net'));
    if (isLrclib && env.LRCLIB_CONTENT_RIGHTS_CONFIRMED !== 'true') {
      errors.push({ index, error: 'Importação de conteúdo do LRCLIB está desativada até haver autorização específica para essa fonte.' });
      continue;
    }
    const offsetMs = item.offset_ms == null ? 0 : Number(item.offset_ms);
    if (!Number.isInteger(offsetMs) || offsetMs < -30000 || offsetMs > 30000) {
      errors.push({ index, error: 'offset_ms deve ser inteiro entre -30000 e 30000.' });
      continue;
    }
    const schemaVersion = 1;
    const versionHash = await computeLyricsVersionHash(plain, synced, offsetMs, schemaVersion);
    normalized.push({
      song_id: songId,
      fetch_status: fetchStatus,
      lyrics_plain: plain,
      synced_lines: synced,
      offset_ms: offsetMs,
      schema_version: schemaVersion,
      version_hash: versionHash,
      match_confidence: confidence,
      source_name: sourceName,
      source_url: sourceUrl,
      source_record_id: item.source_record_id == null ? null : String(item.source_record_id).slice(0, 240),
      attribution: String(item.attribution || env.LETRAS_ATTRIBUTION || sourceName).slice(0, 240),
      language: String(item.language || 'pt').slice(0, 12),
      fetched_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      retry_after: null,
      last_error: null
    });
  }

  const uniqueRecords = new Map<string, Record<string, unknown>>();
  for (const [index, row] of normalized.entries()) {
    const id = String(row.song_id);
    if (uniqueRecords.has(id)) {
      errors.push({ index, error: 'song_id duplicado neste lote; mantenha apenas um registro por faixa.' });
      continue;
    }
    uniqueRecords.set(id, row);
  }
  const deduplicated = [...uniqueRecords.values()];
  if (!deduplicated.length) return json({ imported: 0, errors }, 422);
  const ids = deduplicated.map(row => String(row.song_id));
  const songsResponse = await dbRequest(env,
    'songs?select=id,status,rights_approved&id=in.(' + ids.map(encodeURIComponent).join(',') + ')'
  );
  if (!songsResponse.ok) return json({ error: 'Falha ao validar faixas no catálogo.' }, 502);
  const songs = await songsResponse.json() as Array<{ id: string; status: string; rights_approved: boolean }>;
  const eligible = new Set(songs.filter(song => song.status === 'published' && song.rights_approved).map(song => song.id));
  const candidates = deduplicated.filter(row => eligible.has(String(row.song_id)));
  for (let i = 0; i < deduplicated.length; i++) {
    if (!eligible.has(String(deduplicated[i].song_id))) errors.push({ index: i, error: 'Faixa inexistente, não publicada ou sem aprovação de direitos.' });
  }
  if (!candidates.length) return json({ imported: 0, errors }, 422);

  const existingResponse = await dbRequest(env,
    'song_lyrics?select=song_id,review_status&song_id=in.(' + candidates.map(row => encodeURIComponent(String(row.song_id))).join(',') + ')'
  );
  if (!existingResponse.ok) return json({ error: 'Falha ao verificar letras existentes.' }, 502);
  const existing = await existingResponse.json() as Array<{ song_id: string; review_status: string }>;
  const protectedIds = new Set(existing.filter(row => row.review_status === 'verified' || row.review_status === 'rejected').map(row => row.song_id));
  const writable = candidates.filter(row => !protectedIds.has(String(row.song_id)));
  const skippedProtected = candidates.length - writable.length;
  if (writable.length) {
    const saved = await dbRequest(env, 'song_lyrics?on_conflict=song_id', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(writable)
    });
    if (!saved.ok) return json({ error: 'Falha ao salvar lote no Supabase.', details: (await saved.text()).slice(0, 500) }, 502);
  }
  return json({ imported: writable.length, skipped_protected: skippedProtected, errors });
}

async function reviewLyrics(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return json({ error: 'Não autorizado.' }, 401);
  let body: { song_id?: string; review_status?: string };
  try { body = await request.json() as typeof body; }
  catch { return json({ error: 'JSON inválido.' }, 400); }
  const songId = String(body.song_id || '');
  const reviewStatus = body.review_status;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(songId) ||
      !['verified', 'rejected', 'draft'].includes(String(reviewStatus))) {
    return json({ error: 'song_id ou review_status inválido.' }, 400);
  }
  const currentResponse = await dbRequest(env,
    'song_lyrics?select=song_id,fetch_status,lyrics_plain,synced_lines&song_id=eq.' + encodeURIComponent(songId) + '&limit=1'
  );
  if (!currentResponse.ok) return json({ error: 'Falha ao consultar letra.' }, 502);
  const rows = await currentResponse.json() as Array<{ song_id: string; fetch_status: string; lyrics_plain: string | null; synced_lines: unknown }>;
  const current = rows[0];
  if (!current) return json({ error: 'Letra não encontrada.' }, 404);
  if (reviewStatus === 'verified' && !['found', 'instrumental'].includes(current.fetch_status)) {
    return json({ error: 'Somente letras encontradas ou instrumentais podem ser verificadas.' }, 409);
  }
  if (reviewStatus === 'verified' && current.fetch_status === 'found' &&
      !current.lyrics_plain && (!Array.isArray(current.synced_lines) || current.synced_lines.length === 0)) {
    return json({ error: 'Letra sem conteúdo não pode ser verificada.' }, 409);
  }
  const updated = await dbRequest(env, 'song_lyrics?song_id=eq.' + encodeURIComponent(songId), {
    method: 'PATCH',
    headers: { prefer: 'return=representation' },
    body: JSON.stringify({ review_status: reviewStatus, updated_at: new Date().toISOString() })
  });
  if (!updated.ok) return json({ error: 'Falha ao atualizar revisão.' }, 502);
  return json({ ok: true, song_id: songId, review_status: reviewStatus });
}

async function route(
  request: Request,
  env: Env
): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(env)
    });
  }

  if (
    url.pathname === '/api/health' &&
    request.method === 'GET'
  ) {
    return json({
      ok: true,
      service: 'BREED MUSIC API',
      mode: 'catalog-and-metadata',
      audio_ingestion: 'supabase-storage',
      audio_bucket: storageBucket(env),
      scheduled_discovery: 'github-actions-or-manual-sync'
    });
  }

  const lyricsMatch = url.pathname.match(/^\/api\/lyrics\/([0-9a-f-]{36})$/i);
  if (lyricsMatch && request.method === 'GET') {
    return readLyricsForTrack(request, env, lyricsMatch[1]);
  }

  if (url.pathname === '/api/admin/lyrics/source-read' && request.method === 'POST') {
    return readLetrasSourceToDraft(request, env);
  }

  if (url.pathname === '/api/admin/lyrics/drafts' && request.method === 'GET') {
    return listLyricsDrafts(request, env);
  }

  if (url.pathname === '/api/admin/lyrics/import' && request.method === 'POST') {
    return importLyricsBatch(request, env);
  }

  if (url.pathname === '/api/admin/lyrics/review' && request.method === 'POST') {
    return reviewLyrics(request, env);
  }

  if (
    url.pathname === '/api/plays' &&
    request.method === 'POST'
  ) {
    return recordPlay(request, env);
  }

  if (
    url.pathname === '/api/catalog' &&
    request.method === 'GET'
  ) {
    return getCatalog(request, env);
  }

  if (url.pathname === '/api/artists' && request.method === 'GET') {
    return getArtistImages(request, env);
  }

  if (url.pathname === '/api/admin/covers/backfill' && request.method === 'POST') {
    return backfillCoverImages(request, env);
  }

  if (
    url.pathname === '/api/cover-search' &&
    request.method === 'GET'
  ) {
    return searchCover(request, env);
  }

  if (
    (
      url.pathname === '/api/geek-catalog' ||
      url.pathname === '/api/geek-catalog-v1'
    ) &&
    request.method === 'GET'
  ) {
    return getGeekCatalog(request, env);
  }

  if (
    url.pathname === '/api/admin/artists' &&
    request.method === 'GET'
  ) {
    return adminArtists(request, env);
  }

  if (
    url.pathname === '/api/admin/artists' &&
    request.method === 'POST'
  ) {
    return createArtist(request, env);
  }

  if (
    url.pathname === '/api/admin/artist' &&
    request.method === 'POST'
  ) {
    return updateArtistConfig(request, env);
  }

  if (
    url.pathname === '/api/admin/candidates' &&
    request.method === 'GET'
  ) {
    return adminCandidates(request, env);
  }

  if (
    url.pathname === '/api/admin/pipeline/tracks' &&
    request.method === 'GET'
  ) {
    return pipelineTracks(request, env);
  }

  if (
    url.pathname === '/api/admin/review' &&
    request.method === 'POST'
  ) {
    return adminReview(request, env);
  }

  if (
    url.pathname === '/api/admin/sync' &&
    request.method === 'POST'
  ) {
    if (!isAdmin(request, env)) {
      return json({ error: 'Não autorizado.' }, 401);
    }

    return json(await syncChannels(env));
  }

  if (
    url.pathname === '/api/admin/sync-storage' &&
    request.method === 'POST'
  ) {
    if (!isAdmin(request, env)) {
      return json({ error: 'Não autorizado.' }, 401);
    }

    return json(await syncStorageUploads(env));
  }

  if (
    url.pathname === '/api/admin/ingest' &&
    request.method === 'POST'
  ) {
    return ingestAudio(request, env);
  }

  if (
    url.pathname.startsWith('/audio/') &&
    ['GET', 'HEAD'].includes(request.method)
  ) {
    const key = decodeURIComponent(
      url.pathname.slice('/audio/'.length)
    );

    return streamAudio(request, env, key);
  }

  return json({
    error: 'Rota não encontrada.'
  }, 404);
}

export default {
  async fetch(
    request: Request,
    env: Env
  ): Promise<Response> {
    try {
      return withCors(
        await route(request, env),
        env
      );
    } catch (error) {
      console.error(error);

      return withCors(
        json({
          error: 'Erro interno da API.'
        }, 500),
        env
      );
    }
  },

  async scheduled(
    controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext
  ) {
    if (controller.cron === '*/10 * * * *') {
      try {
        const result = await syncStorageUploads(env);
        console.log('BREED Storage sync', JSON.stringify(result));
      } catch (error) {
        console.error('BREED Storage sync failed', error);
        throw error;
      }

    }

    if (controller.cron === '0 */12 * * *') {
      try {
        const result = await syncChannels(env);
        console.log('BREED scheduled channel sync', JSON.stringify(result));
      } catch (error) {
        console.error('BREED scheduled channel sync failed', error);
        throw error;
      }
    }
  }
};
