#!/usr/bin/env node
/**
 * Coletor local em lote do Letras.mus.br para o BREED MUSIC.
 *
 * Executa na máquina do operador, não no Cloudflare Worker. Consulta o
 * catálogo público do BREED, deriva URLs canônicas artista/faixa, lê páginas
 * HTTPS do Letras com identificação e intervalo conservador, extrai somente
 * .lyric-original e gera JSON de rascunhos. Não publica letras.
 *
 * Uso:
 *   BREED_API_URL=https://breed-music-api... node scripts/letras-batch-collector.mjs
 *   node scripts/letras-batch-collector.mjs --api https://... --limit 50
 *
 * A gravação no Supabase continua separada:
 *   BREED_API_URL=... BREED_INGEST_TOKEN=... node scripts/lyrics-import.mjs ./lyrics-batch.json --apply
 */
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { extractLetrasOriginal, normalizeLetrasArtistSlug } from '../cloudflare/src/lyrics-core.mjs';

const USER_AGENT = 'BREED MUSIC/2.0 (+https://github.com/renatobraum777/breed-music-2.0; authorized lyrics catalog collector)';
const ALLOWED_HOSTS = new Set(['letras.mus.br', 'www.letras.mus.br']);
const DEFAULT_DELAY_MS = 1400;
const MAX_PAGE_BYTES = 15 * 1024 * 1024;

export function slugifyLetras(value) {
  return normalizeLetrasArtistSlug(String(value || ''));
}

export function buildTrackUrl(artist, title) {
  const artistSlug = slugifyLetras(artist);
  const titleSlug = slugifyLetras(title);
  if (!artistSlug || !titleSlug) throw new Error('Artista ou título não gera um slug válido.');
  return new URL('/' + encodeURIComponent(artistSlug) + '/' + encodeURIComponent(titleSlug) + '/', 'https://www.letras.mus.br').toString();
}

function safeRedirect(currentUrl, location) {
  let target;
  try { target = new URL(location, currentUrl); }
  catch { return { error: 'redirect_invalid_url' }; }
  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname.toLowerCase()) || target.username || target.password) {
    return { error: 'redirect_blocked' };
  }
  return { url: target.toString() };
}

async function sleep(ms) {
  await new Promise(resolveSleep => setTimeout(resolveSleep, ms));
}

function retryDelay(response, attempt) {
  const header = Number(response.headers.get('retry-after'));
  if (Number.isFinite(header) && header > 0) return Math.min(60000, header * 1000);
  return Math.min(30000, 1500 * (2 ** attempt));
}

export async function fetchLetrasPage(url, fetchImpl = fetch) {
  let currentUrl = new URL(url);
  if (currentUrl.protocol !== 'https:' || !ALLOWED_HOSTS.has(currentUrl.hostname.toLowerCase())) {
    return { ok: false, status: 'invalid_source_url' };
  }
  const visited = new Set([currentUrl.toString()]);
  let redirects = 0;

  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      const timeout = AbortSignal.timeout(18000);
      for (let hop = 0; hop <= 4; hop++) {
        response = await fetchImpl(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            accept: 'text/html,application/xhtml+xml',
            'accept-language': 'pt-BR,pt;q=0.9,en;q=0.7',
            'user-agent': USER_AGENT
          },
          signal: timeout
        });
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        if (hop === 4) return { ok: false, status: 'redirect_limit', source_status: response.status, redirects };
        const location = response.headers.get('location');
        if (!location) return { ok: false, status: 'redirect_without_location', source_status: response.status, redirects };
        const next = safeRedirect(currentUrl.toString(), location);
        if (next.error) return { ok: false, status: next.error, source_status: response.status, redirects };
        if (visited.has(next.url)) return { ok: false, status: 'redirect_loop', source_status: response.status, redirects };
        visited.add(next.url);
        currentUrl = new URL(next.url);
        redirects++;
      }
    } catch (error) {
      return { ok: false, status: error?.name === 'TimeoutError' ? 'timeout' : 'network_error', detail: error?.name || 'unknown', redirects };
    }

    if (response.status === 429 || response.status === 503) {
      if (attempt < 2) {
        await sleep(retryDelay(response, attempt));
        continue;
      }
    }
    if (!response.ok) {
      return { ok: false, status: 'source_http_error', source_status: response.status, final_url: currentUrl.toString(), redirects };
    }
    const contentType = response.headers.get('content-type') || '';
    if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
      return { ok: false, status: 'invalid_content_type', content_type: contentType, redirects };
    }
    const declaredBytes = Number(response.headers.get('content-length') || 0);
    if (declaredBytes > MAX_PAGE_BYTES) return { ok: false, status: 'page_too_large', redirects };
    const html = await response.text();
    if (new TextEncoder().encode(html).byteLength > MAX_PAGE_BYTES) return { ok: false, status: 'page_too_large', redirects };
    return { ok: true, html, final_url: currentUrl.toString(), source_status: response.status, redirects };
  }
  return { ok: false, status: 'retry_exhausted', redirects };
}

function decodeHtml(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&nbsp;/gi, ' ');
}

function pageTitle(html) {
  const og = html.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["'][^>]*>/i)
    || html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["'][^>]*>/i);
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return decodeHtml(og?.[1] || title?.[1] || '').replace(/\s+/g, ' ').trim();
}

function sameArtistPath(url, artist) {
  try {
    const parsed = new URL(url);
    const slug = decodeURIComponent(parsed.pathname.split('/').filter(Boolean)[0] || '');
    return slugifyLetras(slug) === slugifyLetras(artist);
  } catch {
    return false;
  }
}

function sameTrackPath(url, title) {
  try {
    const parsed = new URL(url);
    const slug = decodeURIComponent(parsed.pathname.split('/').filter(Boolean)[1] || '');
    return slugifyLetras(slug) === slugifyLetras(title);
  } catch {
    return false;
  }
}

export function extractTrackDraft(html, song, sourceUrl) {
  const lyrics = extractLetrasOriginal(html);
  if (!lyrics || lyrics.length < 40) return { ok: false, status: 'lyrics_container_not_found' };
  if (!sameArtistPath(sourceUrl, song.artist.name)) return { ok: false, status: 'artist_slug_mismatch' };
  if (!sameTrackPath(sourceUrl, song.title)) return { ok: false, status: 'track_slug_mismatch' };

  return {
    ok: true,
    record: {
      song_id: song.id,
      lyrics_plain: lyrics,
      source_name: 'Letras.mus.br',
      source_url: sourceUrl,
      source_record_id: new URL(sourceUrl).pathname.replace(/\/+$/, ''),
      language: 'pt',
      offset_ms: 0
    },
    diagnostics: {
      page_title: pageTitle(html),
      extracted_characters: lyrics.length,
      synchronized: false
    }
  };
}

async function readCatalog(apiBase, fetchImpl = fetch) {
  const response = await fetchImpl(apiBase.replace(/\/+$/, '') + '/api/catalog', {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error('BREED /api/catalog respondeu HTTP ' + response.status + '.');
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('A API do BREED não retornou uma lista de faixas.');
  return data.filter(song =>
    song && song.id && song.title && song.artist?.name &&
    song.status === 'published'
  );
}

export async function collectCatalog({ apiBase, limit = 500, delayMs = DEFAULT_DELAY_MS, fetchImpl = fetch, onProgress = () => {} }) {
  const catalog = await readCatalog(apiBase, fetchImpl);
  const selected = catalog.slice(0, Math.max(1, Math.min(500, Number(limit) || 500)));
  const records = [];
  const report = { catalog_published: catalog.length, checked: 0, collected: 0, skipped: 0, failures: [] };

  for (const song of selected) {
    report.checked++;
    const candidateUrl = buildTrackUrl(song.artist.name, song.title);
    const fetched = await fetchLetrasPage(candidateUrl, fetchImpl);
    if (!fetched.ok) {
      report.skipped++;
      report.failures.push({ song: song.title, artist: song.artist.name, status: fetched.status, source_status: fetched.source_status || null });
      onProgress({ checked: report.checked, total: selected.length, song: song.title, status: fetched.status });
      if (report.checked < selected.length) await sleep(delayMs);
      continue;
    }

    const extracted = extractTrackDraft(fetched.html, song, fetched.final_url);
    if (!extracted.ok) {
      report.skipped++;
      report.failures.push({ song: song.title, artist: song.artist.name, status: extracted.status, source_status: fetched.source_status });
    } else {
      records.push(extracted.record);
      report.collected++;
    }
    onProgress({ checked: report.checked, total: selected.length, song: song.title, status: extracted.status || 'draft_created' });
    if (report.checked < selected.length) await sleep(delayMs);
  }

  return {
    records,
    report: {
      ...report,
      failures: report.failures.slice(0, 200),
      note: 'Todos os registros gerados são rascunhos. Nenhuma letra foi publicada ou enviada ao Supabase.'
    }
  };
}

function readArg(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

async function main() {
  const apiBase = readArg('--api', process.env.BREED_API_URL);
  if (!apiBase) throw new Error('Defina BREED_API_URL ou informe --api com a URL do Worker.');
  const output = resolve(readArg('--output', './lyrics-batch.json'));
  const limit = Number(readArg('--limit', '500'));
  const delayMs = Number(readArg('--delay-ms', String(DEFAULT_DELAY_MS)));
  if (!Number.isFinite(delayMs) || delayMs < 1000 || delayMs > 30000) {
    throw new Error('--delay-ms deve ficar entre 1000 e 30000 ms para evitar sobrecarga na fonte.');
  }
  console.log('Lendo catálogo publicado do BREED e procurando páginas correspondentes no Letras...');
  const result = await collectCatalog({
    apiBase,
    limit,
    delayMs,
    onProgress: item => console.log('[' + item.checked + '/' + item.total + '] ' + item.song + ': ' + item.status)
  });
  const payload = { records: result.records, report: result.report };
  await writeFile(output, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ output, ...result.report }, null, 2));
  console.log('Para gravar os rascunhos, execute separadamente scripts/lyrics-import.mjs com --apply.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error('Coleta interrompida:', error.message);
    process.exitCode = 1;
  });
}
