#!/usr/bin/env node
/**
 * Descobre candidatos do LRCLIB usando somente o endpoint v2 de metadados.
 * Não busca, exibe, baixa nem importa texto de letras.
 *
 * Entrada: JSON array ou { records: [{ song_id, title, artist, duration_seconds?, album? }] }.
 * Saída: metadados e pontuação para revisão humana.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const args = process.argv.slice(2);
const inputPath = args.find(arg => !arg.startsWith('--'));
const outputArgIndex = args.findIndex(arg => arg === '--output' || arg.startsWith('--output='));
const outputPath = outputArgIndex < 0
  ? null
  : args[outputArgIndex] === '--output'
    ? args[outputArgIndex + 1] || null
    : args[outputArgIndex].slice('--output='.length) || null;
const delayArg = args.find(arg => arg.startsWith('--delay-ms='));
const delayMs = delayArg ? Number(delayArg.split('=')[1]) : 750;
const limitArg = args.find(arg => arg.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.split('=')[1]) : 100;

if (!inputPath) {
  console.error('Uso: node scripts/lrclib-discover.mjs ./catalog-pilot.json [--output=./candidates.json] [--delay-ms=300] [--limit=100]');
  process.exit(2);
}
if (!Number.isInteger(delayMs) || delayMs < 700 || delayMs > 1200) {
  throw new Error('--delay-ms deve ser um inteiro entre 700 e 1200.');
}
if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
  throw new Error('--limit deve estar entre 1 e 500.');
}

const parsed = JSON.parse(await readFile(inputPath, 'utf8'));
const records = Array.isArray(parsed) ? parsed : parsed.records;
if (!Array.isArray(records)) throw new Error('O JSON precisa ser um array ou conter records[].');
const tracks = records.slice(0, limit).map((row, index) => {
  if (!row || typeof row !== 'object') throw new Error('Registro inválido no índice ' + index + '.');
  const title = String(row.title || row.track_name || '').trim();
  const artist = String(row.artist || row.artist_name || '').trim();
  if (!title || !artist) throw new Error('Título e artista são obrigatórios no índice ' + index + '.');
  const durationValue = row.duration_seconds ?? row.duration;
  const duration = Number(durationValue);
  return {
    song_id: row.song_id ? String(row.song_id) : null,
    title,
    artist,
    album: row.album ? String(row.album) : null,
    duration_seconds: Number.isFinite(duration) && duration > 0 ? duration : null
  };
});

const USER_AGENT = 'BREED MUSIC/2.0 (https://github.com/renatobraum777/breed-music-2.0; LRCLIB metadata candidate discovery)';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function retryAfterMs(value) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

function normalize(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const VERSION_PATTERNS = [
  ['live', /\blive\b/],
  ['remix', /\bremix\b/],
  ['acoustic', /\bacoustic\b/],
  ['instrumental', /\binstrumental\b/],
  ['sped-up', /\bsped up\b|\bspeed up\b/],
  ['slowed', /\bslowed\b/],
  ['reverb', /\breverb\b/],
  ['nightcore', /\bnightcore\b/],
  ['demo', /\bdemo\b/],
  ['cover', /\bcover\b/],
  ['karaoke', /\bkaraoke\b/],
  ['radio-edit', /\bradio edit\b/],
  ['extended', /\bextended\b/],
  ['remaster', /\bremaster(?:ed)?\b/]
];

function versionTags(value) {
  const text = normalize(value);
  return VERSION_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([tag]) => tag).sort();
}

function tokenOverlap(a, b) {
  const left = new Set(normalize(a).split(' ').filter(Boolean));
  const right = new Set(normalize(b).split(' ').filter(Boolean));
  if (!left.size || !right.size) return 0;
  const common = [...left].filter(token => right.has(token)).length;
  return (2 * common) / (left.size + right.size);
}

function evaluate(track, candidate) {
  const candidateTitle = String(candidate.trackName || '');
  const candidateArtist = String(candidate.artistName || '');
  const wantedTitle = normalize(track.title);
  const foundTitle = normalize(candidateTitle);
  const wantedArtist = normalize(track.artist);
  const foundArtist = normalize(candidateArtist);

  if (!wantedTitle || !foundTitle || !wantedArtist || !foundArtist) return null;
  const wantedVersions = versionTags(track.title);
  const foundVersions = versionTags(candidateTitle);
  if (wantedVersions.join('|') !== foundVersions.join('|')) return null;

  const titleExact = wantedTitle === foundTitle;
  const titleOverlap = tokenOverlap(track.title, candidateTitle);
  const artistExact = wantedArtist === foundArtist;
  const artistRelated = foundArtist.includes(wantedArtist) || wantedArtist.includes(foundArtist);
  const duration = Number(candidate.duration);
  const hasDuration = Number.isFinite(duration) && duration > 0 &&
    Number.isFinite(track.duration_seconds);
  const durationDiff = hasDuration ? Math.abs(duration - track.duration_seconds) : null;

  if (hasDuration && durationDiff > 2) return null;

  let score = titleExact ? 0.55 : 0.25 + 0.25 * titleOverlap;
  score += artistExact ? 0.30 : artistRelated ? 0.20 : 0;
  if (hasDuration) score += 0.15;
  else score = Math.min(score, 0.84);

  return {
    id: candidate.id,
    track_name: candidateTitle,
    artist_name: candidateArtist,
    album_name: candidate.albumName || null,
    duration_seconds: Number.isFinite(duration) && duration > 0 ? duration : null,
    exact_metadata_match: titleExact && artistExact,
    instrumental: Boolean(candidate.instrumental),
    has_plain_lyrics: Boolean(candidate.hasPlainLyrics),
    has_synced_lyrics: Boolean(candidate.hasSyncedLyrics),
    has_word_sync: Boolean(candidate.hasWordSync),
    duration_difference_seconds: durationDiff,
    confidence: Number(Math.min(1, score).toFixed(4)),
    match_level: score >= 0.85 && hasDuration ? 'high_candidate' : score >= 0.55 ? 'possible_candidate' : 'weak_candidate'
  };
}

async function searchTrack(track) {
  const url = new URL('https://lrclib.net/api/v2/search');
  url.searchParams.set('track_name', track.title);
  url.searchParams.set('artist_name', track.artist);
  if (track.album) url.searchParams.set('album_name', track.album);

  let response;
  for (let attempt = 0; attempt < 2; attempt++) {
    response = await fetch(url, {
      headers: {
        accept: 'application/json',
        'user-agent': USER_AGENT
      },
      signal: AbortSignal.timeout(15000)
    });
    if (response.status !== 429 && response.status !== 503) break;

    const retryHeader = retryAfterMs(response.headers.get('retry-after'));
    const baseDelay = retryHeader ?? (attempt === 0 ? 2000 : 5000);
    const wait = Math.ceil(baseDelay + Math.random() * baseDelay * 0.3);
    await sleep(wait);
  }

  if (!response.ok) {
    const error = new Error('LRCLIB HTTP ' + response.status);
    error.status = response.status;
    error.retry_after = response.headers.get('retry-after');
    throw error;
  }
  const results = await response.json();
  if (!Array.isArray(results)) throw new Error('Resposta v2 inesperada do LRCLIB.');
  return results
    .map(candidate => evaluate(track, candidate))
    .filter(Boolean)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 5);
}

const output = {
  generated_at: new Date().toISOString(),
  source: 'LRCLIB API v2 metadata search',
  input_file: basename(inputPath),
  mode: 'metadata_only_no_lyrics_download',
  records_scanned: tracks.length,
  records: []
};

for (let index = 0; index < tracks.length; index++) {
  const track = tracks[index];
  try {
    const candidates = await searchTrack(track);
    output.records.push({
      song_id: track.song_id,
      requested: track,
      candidates,
      result: candidates.length ? 'candidate_found_review_required' : 'no_candidate'
    });
  } catch (error) {
    output.records.push({
      song_id: track.song_id,
      requested: track,
      candidates: [],
      result: 'lookup_error',
      error: String(error.message || error)
    });
  }
  if (index < tracks.length - 1) await sleep(delayMs);
}

const summary = output.records.reduce((result, record) => {
  result[record.result] = (result[record.result] || 0) + 1;
  return result;
}, {});
output.summary = summary;

const serialized = JSON.stringify(output, null, 2);
if (outputPath) await writeFile(outputPath, serialized + '\n', 'utf8');
console.log(serialized);
console.error('Resumo:', JSON.stringify(summary));
console.error('Nenhum texto de letra foi baixado ou armazenado. Todos os candidatos exigem conferência humana.');
