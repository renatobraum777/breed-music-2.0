#!/usr/bin/env node
/**
 * Adaptador conservador de HTML salvo do Letras.mus.br para o contrato
 * normalizado de ingestão do BREED MUSIC.
 *
 * Não faz rede, não executa JavaScript e não grava no Supabase.
 * O HTML precisa vir de uma coleta autorizada e identificada.
 */
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const htmlPath = value('--html');
const songId = value('--song-id');
const sourceUrl = value('--url');
const expectedArtist = value('--artist');
const expectedTitle = value('--title');
const outputPath = value('--output');

if (!htmlPath || !songId || !sourceUrl || !expectedArtist || !expectedTitle) {
  console.error('Uso: node scripts/letras-adapter.mjs --html pagina.html --song-id UUID --url URL --artist "M4RKIM" --title "New Gen (Blue Lock)" [--output registro.json]');
  process.exit(2);
}

const parsedUrl = new URL(sourceUrl);
if (parsedUrl.protocol !== 'https:' || !/(^|\\.)letras\\.mus\\.br$/i.test(parsedUrl.hostname)) {
  throw new Error('A URL de origem precisa ser HTTPS em letras.mus.br.');
}

const file = resolve(htmlPath);
const info = await stat(file);
if (!info.isFile() || info.size <= 0 || info.size > 15 * 1024 * 1024) {
  throw new Error('HTML inválido ou acima do limite de 15 MB.');
}
const html = await readFile(file, 'utf8');

function decodeEntities(text) {
  return text
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function plainText(fragment) {
  return decodeEntities(fragment
    .replace(/<!--[\\s\\S]*?-->/g, '')
    .replace(/<div\\b(?=[^>]*\\bclass=["'][^"']*\\bviewFractions\\b[^"']*["'])[^>]*>[\\s\\S]*?<\\/div>/gi, '')
    .replace(/<(script|style|noscript|svg|iframe)\\b[^>]*>[\\s\\S]*?<\\/\\1>/gi, '')
    .replace(/<br\\s*\\/?\\s*>/gi, '\\n')
    .replace(/<\\/(p|div|li|h[1-6])\\s*>/gi, '\\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[\\t\\u00a0 ]+/g, ' ')
    .replace(/ *\\n */g, '\\n')
    .replace(/\\n{3,}/g, '\\n\\n')
    .trim();
}

function attrs(tag) {
  const result = {};
  for (const match of tag.matchAll(/([\\w:-]+)\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/g)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

// Tokenizador mínimo com balanceamento de tags: não interpreta nem executa scripts.
function elements(source) {
  const tokens = [...source.matchAll(/<!--[\\s\\S]*?-->|<\\/?[a-z][^>]*>|[^<]+/gi)];
  const stack = [];
  const found = [];
  const voidTags = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  for (const match of tokens) {
    const token = match[0];
    if (token.startsWith('<!--')) continue;
    if (/^<\\//.test(token)) {
      const name = token.match(/^<\\/([a-z0-9:-]+)/i)?.[1]?.toLowerCase();
      if (!name) continue;
      let index = stack.length - 1;
      while (index >= 0 && stack[index].name !== name) index--;
      if (index < 0) continue;
      const node = stack[index];
      node.closeStart = match.index;
      node.inner = source.slice(node.contentStart, node.closeStart);
      node.text = plainText(node.inner);
      found.push(node);
      stack.length = index;
      continue;
    }
    if (!/^<[a-z]/i.test(token)) continue;
    const name = token.match(/^<([a-z0-9:-]+)/i)?.[1]?.toLowerCase();
    if (!name) continue;
    const node = {
      name,
      attrs: attrs(token),
      contentStart: match.index + token.length,
      closeStart: 0,
      inner: '',
      text: ''
    };
    if (voidTags.has(name) || /\\/>$/.test(token)) continue;
    stack.push(node);
  }
  return found;
}

function extractJsonLd(source) {
  const blocks = [...source.matchAll(/<script\\b[^>]*type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi)];
  for (const block of blocks) {
    try {
      const data = JSON.parse(decodeEntities(block[1]));
      const queue = Array.isArray(data) ? [...data] : [data];
      while (queue.length) {
        const item = queue.shift();
        if (!item || typeof item !== 'object') continue;
        if (Array.isArray(item)) { queue.push(...item); continue; }
        if (typeof item.lyrics === 'string' && item.lyrics.trim()) return item.lyrics.trim();
        if (item['@graph']) queue.push(item['@graph']);
      }
    } catch { /* JSON-LD inválido não é fonte de letra. */ }
  }
  return null;
}

const candidates = elements(html);
const selectors = [
  // Seletor confirmado no HTML real da página piloto enviada pelo usuário.
  ['.lyric-original', node => (node.attrs.class || '').split(/\\s+/).includes('lyric-original')],
  ['data-lyrics-container', node => node.attrs['data-lyrics-container'] === 'true'],
  ['itemprop=lyrics', node => node.attrs.itemprop?.toLowerCase() === 'lyrics'],
  ['.cnt-letra', node => (node.attrs.class || '').split(/\\s+/).includes('cnt-letra')],
  ['#lyric', node => node.attrs.id === 'lyric'],
  ['#lyrics', node => node.attrs.id === 'lyrics'],
  ['.lyrics', node => (node.attrs.class || '').split(/\\s+/).includes('lyrics')],
  ['.lyrics-content', node => (node.attrs.class || '').split(/\\s+/).includes('lyrics-content')]
];

let extracted = null;
let selectedBy = null;
for (const [selector, test] of selectors) {
  const matches = candidates.filter(node => test(node) && node.text.length >= 40);
  if (matches.length === 1) {
    extracted = matches[0].text;
    selectedBy = selector;
    break;
  }
  if (matches.length > 1) {
    const longest = [...matches].sort((a,b) => b.text.length - a.text.length);
    if (longest[0].text.length > longest[1].text.length * 1.8) {
      extracted = longest[0].text;
      selectedBy = selector + ' (maior candidato único)';
      break;
    }
  }
}

if (!extracted) {
  const jsonLdLyrics = extractJsonLd(html);
  if (jsonLdLyrics) {
    extracted = plainText(jsonLdLyrics.replace(/\\n/g, '<br>'));
    selectedBy = 'JSON-LD:lyrics';
  }
}

if (!extracted || extracted.length < 40) {
  throw new Error('Não foi possível identificar um bloco de letra inequívoco. Nenhum registro foi criado. Forneça o HTML atual da página para ajustar o seletor.');
}

const record = {
  records: [{
    song_id: songId,
    lyrics_plain: extracted,
    source_name: 'Letras.mus.br',
    source_url: parsedUrl.toString(),
    source_record_id: parsedUrl.pathname.replace(/\\/+$/, ''),
    language: 'pt'
  }],
  adapter: {
    name: 'letras-mus-br-html',
    version: 2,
    selected_by: selectedBy,
    extracted_characters: extracted.length,
    review_status: 'draft',
    note: 'Metadados de faixa informados pelo operador; conferir artista/título e conteúdo na Gestão antes de verificar.'
  },
  expected_track: { artist: expectedArtist, title: expectedTitle }
};

const json = JSON.stringify(record, null, 2);
if (outputPath) {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(resolve(outputPath), json + '\\n', 'utf8');
  console.log('Registro normalizado salvo. Estado: draft. Nenhuma chamada ao Supabase foi feita.');
} else {
  process.stdout.write(json + '\\n');
}
