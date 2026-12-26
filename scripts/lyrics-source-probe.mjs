#!/usr/bin/env node
/**
 * One-request diagnostic for Letras.mus.br public HTML.
 * Does not crawl, download lyric bodies, or persist anything.
 */
const target = process.argv[2];
if (!target) {
  console.error('Uso: node scripts/lyrics-source-probe.mjs <URL HTTPS do Letras.mus.br>');
  process.exit(2);
}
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
const html = await response.text();
const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(match => match[1]);
const endpoints = [...new Set(
  [...html.matchAll(/(?:https?:\\/\\/[^"'\\s<>]+|["']\\/(?:api|graphql|search|ajax|letra)[^"'\\s<>]*)/gi)]
    .map(match => match[0].replace(/^["']|["']$/g, ''))
)].slice(0, 80);
const markers = [...new Set(
  [...html.matchAll(/(?:__NEXT_DATA__|__NUXT__|application\\/ld\\+json|graphql|api\\/|lyrics|letra)/gi)]
    .map(match => match[0])
)];
console.log(JSON.stringify({
  requested_url: url.toString(),
  final_url: response.url,
  http_status: response.status,
  content_type: response.headers.get('content-type'),
  bytes: Buffer.byteLength(html),
  title: html.match(/<title[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1]?.replace(/\\s+/g, ' ').trim() || null,
  script_sources: scripts.slice(0, 80),
  endpoint_candidates: endpoints,
  structural_markers: markers,
  note: 'Diagnóstico de uma única página. Candidatos precisam de validação; não são tratados automaticamente como API estável.'
}, null, 2));
