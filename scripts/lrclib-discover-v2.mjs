#!/usr/bin/env node
/**
 * BREED MUSIC - descoberta conservadora de candidatos LRCLIB.
 * Somente metadados via /api/v2/search. Nunca baixa letras nem grava no Supabase.
 *
 * Uso:
 * node scripts/lrclib-discover-v2.mjs ./catalog-sem-letras.json --output ./candidatos-letras.json
 */
import { readFile, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const inputPath = args.find(x => !x.startsWith('--'));
const getArg = (name, fallback) => {
  const i = args.findIndex(x => x.startsWith(name + '='));
  return i < 0 ? fallback : x.slice(name.length + 1);
};
const outputPath = getArg('--output', './candidatos-letras.json');
const delayMs = Number(getArg('--delay-ms', '800'));
const limit = Number(getArg('--limit', '500'));

if (!inputPath) throw new Error('Informe o JSON de entrada.');
if (!Number.isInteger(delayMs) || delayMs < 700 || delayMs > 1500) throw new Error('--delay-ms deve ficar entre 700 e 1500.');
if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('--limit deve ficar entre 1 e 500.');

const parsed = JSON.parse(await readFile(inputPath, 'utf8'));
const rows = parsed && !Array.isArray(parsed) ? parsed.records : null;
const protectedCatalog = parsed && !Array.isArray(parsed) && Array.isArray(parsed.protected_catalog)
  ? parsed.protected_catalog : [];
if (!Array.isArray(rows)) throw new Error('Entrada deve ser um objeto JSON com records[].');
if (protectedCatalog.length === 0) {
  throw new Error('Catálogo de proteção ausente/vazio. Não vou pesquisar sem a lista de letras verificadas.');
}

function normalize(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' e ')
    .replace(/\.(mp3|wav|flac|m4a)$/i, '')
    .replace(/\b(mp3|audio|official audio|official video|lyrics video)\b/gi, ' ')
    .replace(/[()[\]{}_,.:;!?'"“”‘’]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function cleanTitle(s) {
  return String(s || '')
    .replace(/\.(mp3|wav|flac|m4a)$/i, '')
    .replace(/\s*[-_]+\s*(mp3|audio)\s*$/i, '')
    .replace(/\s+(mp3|audio)\s*$/i, '')
    .replace(/\s+/g, ' ').trim();
}
function variants(title) {
  const cleaned = cleanTitle(title);
  const out = [cleaned];
  // Remove only file-name suffix noise, not character/edition identifiers.
  const noFeature = cleaned.replace(/\s+(ft\.?|feat\.?)\s+.*$/i, '').trim();
  if (noFeature && noFeature !== cleaned) out.push(noFeature);
  const beforeSeparator = cleaned.split(/\s+[-|_]\s+/)[0]?.trim();
  if (beforeSeparator && beforeSeparator.length >= 4 && beforeSeparator !== cleaned) out.push(beforeSeparator);
  return [...new Set(out.filter(x => x.length >= 3))].slice(0, 3);
}
function similarity(a, b) {
  const A = new Set(normalize(a).split(' ').filter(Boolean));
  const B = new Set(normalize(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const token of A) if (B.has(token)) common++;
  return (2 * common) / (A.size + B.size);
}
function versionTags(s) {
  const n = normalize(s);
  return ['live','remix','acoustic','instrumental','sped up','slowed','reverb','nightcore','demo','cover','karaoke','remaster']
    .filter(tag => n.includes(tag)).sort();
}
function protectedMatch(track) {
  const title = normalize(cleanTitle(track.title));
  const artist = normalize(track.artist);
  return protectedCatalog.filter(row => {
    const protectedTitle = normalize(cleanTitle(row.title));
    const protectedArtist = normalize(row.artist);
    if (!title || !artist || !protectedTitle || !protectedArtist) return false;
    const titleScore = similarity(title, protectedTitle);
    const artistScore = similarity(artist, protectedArtist);
    return (title === protectedTitle && artist === protectedArtist) ||
      (titleScore >= 0.82 && artistScore >= 0.80);
  }).map(row => ({ song_id: row.song_id || row.id || null, title: row.title, artist: row.artist }));
}
function protectedCandidateMatch(candidate) {
  const title = normalize(candidate.trackName || '');
  const artist = normalize(candidate.artistName || '');
  return protectedCatalog.filter(row => {
    const protectedTitle = normalize(cleanTitle(row.title));
    const protectedArtist = normalize(row.artist);
    if (!title || !artist || !protectedTitle || !protectedArtist) return false;
    const titleScore = similarity(title, protectedTitle);
    const artistScore = similarity(artist, protectedArtist);
    return (title === protectedTitle && artist === protectedArtist) ||
      (titleScore >= 0.82 && artistScore >= 0.80);
  }).map(row => ({ song_id: row.song_id || row.id || null, title: row.title, artist: row.artist }));
}
function evaluate(track, candidate) {
  const titleScore = similarity(cleanTitle(track.title), candidate.trackName || '');
  const artistScore = similarity(track.artist, candidate.artistName || '');
  const exactTitle = normalize(cleanTitle(track.title)) === normalize(candidate.trackName);
  const exactArtist = normalize(track.artist) === normalize(candidate.artistName);
  const requestedVersions = versionTags(track.title);
  const candidateVersions = versionTags(candidate.trackName || '');
  if (requestedVersions.join('|') !== candidateVersions.join('|')) return null;
  // Never promote a title-only resemblance when the artist is unrelated.
  if (titleScore < 0.55 || artistScore < 0.45) return null;
  const hasDuration = Number.isFinite(Number(track.duration_seconds)) && Number(track.duration_seconds) > 0 &&
    Number.isFinite(Number(candidate.duration)) && Number(candidate.duration) > 0;
  const durationDiff = hasDuration ? Math.abs(Number(track.duration_seconds) - Number(candidate.duration)) : null;
  if (hasDuration && durationDiff > 2) return null;
  let confidence = 0.62 * titleScore + 0.30 * artistScore + (hasDuration ? 0.08 : 0);
  if (exactTitle) confidence += 0.06;
  if (exactArtist) confidence += 0.04;
  confidence = Math.min(1, confidence);
  return {
    lrclib_id: candidate.id,
    title: candidate.trackName,
    artist: candidate.artistName,
    album: candidate.albumName || null,
    duration_seconds: candidate.duration != null && Number.isFinite(Number(candidate.duration)) ? Number(candidate.duration) : null,
    has_plain_lyrics: Boolean(candidate.hasPlainLyrics),
    has_synced_lyrics: Boolean(candidate.hasSyncedLyrics),
    instrumental: Boolean(candidate.instrumental),
    title_similarity: Number(titleScore.toFixed(3)),
    artist_similarity: Number(artistScore.toFixed(3)),
    duration_difference_seconds: durationDiff,
    confidence: Number(confidence.toFixed(3)),
    classification: confidence >= 0.88 && hasDuration ? 'strong_candidate_review' :
      confidence >= 0.72 ? 'possible_candidate_review' : 'weak_candidate_review'
  };
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const USER_AGENT = 'BREED MUSIC/2.0 (https://github.com/renatobraum777/breed-music-2.0; metadata-only lyric discovery)';
async function search(title, artist) {
  const url = new URL('https://lrclib.net/api/v2/search');
  url.searchParams.set('track_name', title);
  url.searchParams.set('artist_name', artist);
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
    if (response.status !== 429 && response.status !== 503) break;
    const retry = Number(response.headers.get('retry-after'));
    await sleep(Number.isFinite(retry) && retry > 0 ? retry * 1000 + 500 : 2500 * (attempt + 1));
  }
  if (!response.ok) throw new Error('LRCLIB HTTP ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Resposta inesperada do LRCLIB.');
  return data;
}

const tracks = rows.slice(0, limit).map((row, i) => {
  const title = String(row.title || row.track_name || '').trim();
  const artist = String(row.artist || row.artist_name || '').trim();
  if (!title || !artist) throw new Error('Título/artista ausente no registro ' + i);
  return { song_id: row.song_id || row.id || null, title, artist,
    duration_seconds: row.duration_seconds ?? row.duration ?? null,
    search_variants: variants(title) };
});
const report = { generated_at: new Date().toISOString(), source: 'LRCLIB /api/v2/search',
  mode: 'metadata_only_no_lyrics_download_no_database_writes', total_tracks: tracks.length,
  protected_catalog_count: protectedCatalog.length, records: [] };

for (let i = 0; i < tracks.length; i++) {
  const track = tracks[i];
  const protectedMatches = protectedMatch(track);
  if (protectedMatches.length) {
    report.records.push({ song_id: track.song_id, requested: { title: track.title, artist: track.artist },
      candidates: [], result: 'blocked_existing_verified_lyrics', protected_matches: protectedMatches, errors: [] });
    console.log((i + 1) + '/' + tracks.length + ' ' + track.artist + ' - ' + track.title + ': BLOQUEADA (já existe letra verificada)');
    continue;
  }
  const found = new Map();
  const blockedCandidates = new Map();
  const errors = [];
  for (const variant of track.search_variants) {
    try {
      const results = await search(variant, track.artist);
      for (const item of results) {
        const match = evaluate(track, item);
        if (!match) continue;
        const protectedMatchesForCandidate = protectedCandidateMatch(item);
        if (protectedMatchesForCandidate.length) {
          blockedCandidates.set(match.lrclib_id, { candidate: match, protected_matches: protectedMatchesForCandidate });
          continue;
        }
        const previous = found.get(match.lrclib_id);
        if (!previous || match.confidence > previous.confidence) {
          found.set(match.lrclib_id, { ...match, matched_query: variant });
        }
      }
    } catch (error) { errors.push({ query: variant, error: String(error.message || error) }); }
    await sleep(delayMs);
  }
  const candidates = [...found.values()].sort((a,b) => b.confidence - a.confidence).slice(0, 8);
  report.records.push({ song_id: track.song_id, requested: { title: track.title, artist: track.artist },
    candidates,
    blocked_candidates: [...blockedCandidates.values()],
    result: candidates.length ? 'review_required' : blockedCandidates.size ? 'blocked_candidate_matches_verified' : errors.length ? 'lookup_error' : 'not_found',
    errors });
  console.log((i + 1) + '/' + tracks.length + ' ' + track.artist + ' - ' + track.title + ': ' + candidates.length + ' candidato(s)');
}
report.summary = report.records.reduce((a, r) => { a[r.result] = (a[r.result] || 0) + 1; return a; }, {});
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log('Relatório salvo em ' + outputPath);
console.log('Somente metadados. Nenhuma letra foi baixada, importada ou alterada.');
