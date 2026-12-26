#!/usr/bin/env node
/**
 * Adaptador conservador de HTML do Letras.mus.br para o contrato
 * normalizado de ingestão do BREED MUSIC.
 *
 * Offline: não faz rede, não executa JavaScript e não grava no Supabase.
 * A entrada deve ser uma página obtida por meio autorizado.
 */
import { readFile, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const value = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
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

if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(songId)) {
  throw new Error('--song-id precisa ser um UUID válido.');
}

const parsedUrl = new URL(sourceUrl);
if (parsedUrl.protocol !== 'https:' || !/(^|\.)letras\.mus\.br$/i.test(parsedUrl.hostname)) {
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
    .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([\da-f]+);/gi, (_, number) => String.fromCodePoint(parseInt(number, 16)));
}

function plainText(fragment) {
  const withoutAuxiliary = fragment
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<div\b(?=[^>]*\bclass=["'][^"']*\bviewFractions\b[^"']*["'])[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<(script|style|noscript|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  return decodeEntities(withoutAuxiliary
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<\/(div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[\t\u00a0 ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function attrs(tag) {
  const result = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

// Tokenizador HTML mínimo com balanceamento de tags. Scripts nunca são executados.
function elements(source) {
  const tokens = [...source.matchAll(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>|[^<]+/gi)];
  const stack = [];
  const found = [];
  const voidTags = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);

  for (const match of tokens) {
    const token = match[0];
    if (token.startsWith('<!--')) continue;

    if (/^<\//.test(token)) {
      const name = token.match(/^<\/([a-z0-9:-]+)/i)?.[1]?.toLowerCase();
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

    if (voidTags.has(name) || /\/>$/.test(token)) continue;
    stack.push(node);
  }

  return found;
}

function extractJsonLd(source) {
  const blocks = [...source.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const block of blocks) {
    try {
      const data = JSON.parse(decodeEntities(block[1]));
      const queue = Array.isArray(data) ? [...data] : [data];
      while (queue.length) {
        const item = queue.shift();
        if (!item || typeof item !== 'object') continue;
        if (Array.isArray(item)) {
          queue.push(...item);
          continue;
        }
        if (typeof item.lyrics === 'string' && item.lyrics.trim()) return item.lyrics.trim();
        if (item['@graph']) queue.push(item['@graph']);
      }
    } catch {
      // JSON-LD inválido não é fonte de letra.
    }
  }
  return null;
}

const candidates = elements(html);
const selectors = [
  // Confirmado no HTML real da página piloto M4RKIM – New Gen (Blue Lock).
  ['.lyric-original', node => (node.attrs.class || '').split(/\s+/).includes('lyric-original')],
  ['data-lyrics-container', node => node.attrs['data-lyrics-container'] === 'true'],
  ['itemprop=lyrics', node => node.attrs.itemprop?.toLowerCase() === 'lyrics'],
  ['.cnt-letra', node => (node.attrs.class || '').split(/\s+/).includes('cnt-letra')],
  ['#lyric', node => node.attrs.id === 'lyric'],
  ['#lyrics', node => node.attrs.id === 'lyrics'],
  ['.lyrics', node => (node.attrs.class || '').split(/\s+/).includes('lyrics')],
  ['.lyrics-content', node => (node.attrs.class || '').split(/\s+/).includes('lyrics-content')]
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
    const longest = [...matches].sort((a, b) => b.text.length - a.text.length);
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
    extracted = plainText(jsonLdLyrics.replace(/\n/g, '<br>'));
    selectedBy = 'JSON-LD:lyrics';
  }
}

if (!extracted || extracted.length < 40) {
  throw new Error('Não foi possível identificar um bloco de letra inequívoco. Nenhum registro foi criado.');
}

const record = {
  records: [{
    song_id: songId,
    lyrics_plain: extracted,
    source_name: 'Letras.mus.br',
    source_url: parsedUrl.toString(),
    source_record_id: parsedUrl.pathname.replace(/\/+$/, ''),
    language: 'pt'
  }],
  adapter: {
    name: 'letras-mus-br-html',
    version: 2,
    selected_by: selectedBy,
    extracted_characters: extracted.length,
    review_status: 'draft',
    note: 'Conteúdo extraído como texto estático; conferir faixa, artista e letra na Gestão antes de verificar.'
  },
  expected_track: {
    artist: expectedArtist,
    title: expectedTitle
  }
};

const output = JSON.stringify(record, null, 2) + '\n';
if (outputPath) {
  await writeFile(resolve(outputPath), output, 'utf8');
  console.log('Registro normalizado salvo. Estado: draft. Nenhuma chamada ao Supabase foi feita.');
} else {
  process.stdout.write(output);
}
