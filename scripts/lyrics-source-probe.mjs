#!/usr/bin/env node
/**
 * Diagnóstico estrutural de uma página do Letras.mus.br.
 * Aceita uma única URL HTTPS ou um HTML salvo localmente.
 * Nunca executa scripts do HTML, percorre links ou persiste conteúdo coletado.
 */
import { readFile, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const args = process.argv.slice(2);
const localFlag = args.indexOf('--html');
const localPath = localFlag >= 0 ? args[localFlag + 1] : null;
const target = localFlag >= 0
  ? null
  : args.find(arg => !arg.startsWith('--'));

if (localFlag >= 0 && !localPath) {
  console.error('Informe o caminho do HTML depois de --html.');
  process.exit(2);
}
if (!localPath && !target) {
  console.error('Uso: node scripts/lyrics-source-probe.mjs <URL HTTPS do Letras.mus.br>');
  console.error('  ou: node scripts/lyrics-source-probe.mjs --html ./pagina-salva.html');
  process.exit(2);
}

let html = '';
let inputMode = '';
let requestedUrl = null;
let finalUrl = null;
let httpStatus = null;
let contentType = 'text/html (arquivo local)';
let fileName = null;

if (localPath) {
  const absolutePath = resolve(localPath);
  const details = await stat(absolutePath);
  const maxBytes = 15 * 1024 * 1024;
  if (!details.isFile()) throw new Error('O caminho informado não é um arquivo.');
  if (details.size <= 0 || details.size > maxBytes) {
    throw new Error('O HTML precisa ter conteúdo e respeitar o limite de 15 MB.');
  }
  html = await readFile(absolutePath, 'utf8');
  inputMode = 'local_file';
  fileName = basename(absolutePath);
} else {
  let url;
  try {
    url = new URL(target);
    if (url.protocol !== 'https:' || !/(^|\\.)letras\\.mus\\.br$/i.test(url.hostname)) {
      throw new Error('Use uma URL HTTPS pertencente a letras.mus.br.');
    }
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }

  const response = await fetch(url, {
    headers: {
      accept: 'text/html,application/xhtml+xml',
      'user-agent': 'BREED MUSIC/2.0 (+https://github.com/renatobraum777/breed-music-2.0; one-request integration diagnostic)'
    },
    signal: AbortSignal.timeout(12000),
    redirect: 'follow'
  });
  html = await response.text();
  inputMode = 'single_https_request';
  requestedUrl = url.toString();
  finalUrl = response.url;
  httpStatus = response.status;
  contentType = response.headers.get('content-type');
}

const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
  .map(match => match[1]);
const endpoints = [...new Set(
  [...html.matchAll(/(?:https?:\\/\\/[^"'\\s<>]+|["']\\/(?:api|graphql|search|ajax|letra)[^"'\\s<>]*)/gi)]
    .map(match => match[0].replace(/^["']|["']$/g, ''))
)].slice(0, 80);
const markers = [...new Set(
  [...html.matchAll(/(?:__NEXT_DATA__|__NUXT__|application\\/ld\\+json|graphql|api\\/|lyrics|letra)/gi)]
    .map(match => match[0])
)];
console.log(JSON.stringify({
  input_mode: inputMode,
  file_name: fileName,
  requested_url: requestedUrl,
  final_url: finalUrl,
  http_status: httpStatus,
  content_type: contentType,
  bytes: Buffer.byteLength(html),
  title: html.match(/<title[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1]?.replace(/\\s+/g, ' ').trim() || null,
  script_sources: scripts.slice(0, 80),
  endpoint_candidates: endpoints,
  structural_markers: markers,
  note: localPath
    ? 'HTML local analisado sem executar scripts ou fazer chamadas de rede.'
    : 'Diagnóstico de uma única página. Candidatos precisam de validação; não são tratados automaticamente como API estável.'
}, null, 2));
