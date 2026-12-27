#!/usr/bin/env node
/**
 * Busca conteúdo LRCLIB somente para candidatos com título, artista e duração
 * rigorosamente coincidentes. Gera lote de importação em rascunho e relatório
 * sem letras; não publica nada diretamente.
 */
import { readFile, writeFile } from 'node:fs/promises';
import {
  chooseExactCandidate,
  validateLyricsDetail,
  makeImportRecord,
  parseCliArgs
} from './lrclib-fetch-core.mjs';

const options = parseCliArgs(process.argv.slice(2));
if (!options.inputPath) {
  console.error('Uso: node scripts/lrclib-fetch.mjs ./lrclib-candidates.json [--output=./lrclib-import.json] [--report-output=./lrclib-fetch-report.json] [--delay-ms=750] [--limit=500]');
  process.exit(2);
}
if (!Number.isInteger(options.delayMs) || options.delayMs < 700 || options.delayMs > 1200) {
  throw new Error('--delay-ms deve ser um inteiro entre 700 e 1200.');
}
if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 500) {
  throw new Error('--limit deve estar entre 1 e 500.');
}

const parsed = JSON.parse(await readFile(options.inputPath, 'utf8'));
const sourceRecords = Array.isArray(parsed) ? parsed : parsed.records;
if (!Array.isArray(sourceRecords)) throw new Error('O arquivo de candidatos precisa conter records[].');

const USER_AGENT = 'BREED MUSIC/2.0 (https://github.com/renatobraum777/breed-music-2.0; authorized LRCLIB lyrics import)';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function retryAfterMs(value) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

async function getLyrics(id) {
  const url = 'https://lrclib.net/api/get/' + encodeURIComponent(String(id));
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(20000)
    });
    if (response.status === 429 || response.status === 503 || response.status >= 500) {
      if (attempt === 3) throw new Error('LRCLIB HTTP ' + response.status + ' after retries');
      const headerDelay = retryAfterMs(response.headers.get('retry-after'));
      const baseDelay = headerDelay ?? (1000 * (attempt + 1));
      await sleep(Math.ceil(baseDelay + Math.random() * baseDelay * 0.3));
      continue;
    }
    if (!response.ok) throw new Error('LRCLIB HTTP ' + response.status);
    const contentType = response.headers.get('content-type') || '';
    if (!/application\\/(?:[a-z0-9.+-]*\\+)?json/i.test(contentType)) {
      throw new Error('LRCLIB returned a non-JSON content type');
    }
    return response.json();
  }
  throw new Error('LRCLIB retry limit reached');
}

const importRecords = [];
const report = {
  generated_at: new Date().toISOString(),
  source: 'LRCLIB GET /api/get/{id}',
  mode: 'strict_exact_matches_only',
  scanned: 0,
  ready_to_import: 0,
  skipped: 0,
  errors: 0,
  records: []
};

for (const record of sourceRecords.slice(0, options.limit)) {
  report.scanned++;
  const requested = record?.requested || {};
  const songId = requested.song_id || record?.song_id || null;
  const selection = chooseExactCandidate(record);
  if (!selection.candidate) {
    report.skipped++;
    report.records.push({
      song_id: songId,
      title: requested.title || null,
      artist: requested.artist || null,
      status: 'skipped_for_manual_review',
      reason: selection.reason
    });
    continue;
  }

  try {
    const detail = await getLyrics(selection.candidate.id);
    const validationError = validateLyricsDetail(requested, selection.candidate, detail);
    if (validationError) {
      report.skipped++;
      report.records.push({
        song_id: songId,
        title: requested.title || null,
        artist: requested.artist || null,
        candidate_id: selection.candidate.id,
        status: 'skipped_for_manual_review',
        reason: validationError
      });
    } else {
      importRecords.push(makeImportRecord(requested, selection.candidate, detail));
      report.ready_to_import++;
      report.records.push({
        song_id: songId,
        title: requested.title || null,
        artist: requested.artist || null,
        candidate_id: selection.candidate.id,
        status: detail.instrumental === true && !detail.plainLyrics && !detail.syncedLyrics
          ? 'instrumental_draft'
          : 'lyrics_draft_ready',
        has_plain_lyrics: Boolean(detail.plainLyrics),
        has_synced_lyrics: Boolean(detail.syncedLyrics)
      });
    }
  } catch (error) {
    report.errors++;
    report.records.push({
      song_id: songId,
      title: requested.title || null,
      artist: requested.artist || null,
      candidate_id: selection.candidate.id,
      status: 'fetch_error',
      reason: String(error.message || error).slice(0, 240)
    });
  }

  if (report.scanned < Math.min(sourceRecords.length, options.limit)) {
    await sleep(options.delayMs);
  }
}

report.skipped += report.scanned - report.ready_to_import - report.errors - report.skipped;
const importPayload = {
  generated_at: report.generated_at,
  source: 'LRCLIB',
  mode: 'draft_import_only',
  records: importRecords
};
await writeFile(options.outputPath, JSON.stringify(importPayload, null, 2) + '\n', 'utf8');
await writeFile(options.reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(JSON.stringify({
  scanned: report.scanned,
  ready_to_import: report.ready_to_import,
  skipped: report.skipped,
  errors: report.errors,
  import_file: options.outputPath,
  report_file: options.reportPath
}, null, 2));
console.log('Somente correspondências exatas foram preparadas. Os registros continuam como rascunhos até revisão administrativa.');
