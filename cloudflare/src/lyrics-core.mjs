/**
 * Núcleo puro de tratamento de letras usado pelo Worker.
 * Mantido sem dependências do Cloudflare para permitir testes com node:test.
 */

/** @param {unknown} value */
export function cleanLyrics(value) {
  if (typeof value !== 'string') return null;
  const result = value.replace(/\r\n?/g, '\n').trim().slice(0, 100000);
  return result || null;
}

/** @param {unknown} value @returns {Array<{t:number,line:string}>|null} */
export function parseLrcToLines(value) {
  const text = cleanLyrics(value);
  if (!text) return null;
  const output = [];
  const tag = /\[(\d{1,2}):(\d{2})(?:[.](\d{1,3}))?\]/g;
  for (const raw of text.split('\n')) {
    const matches = [...raw.matchAll(tag)];
    if (!matches.length) continue;
    const line = raw.replace(tag, '').trim();
    if (!line) continue;
    for (const match of matches) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = Number(String(match[3] || '0').padEnd(3, '0'));
      if (seconds > 59) continue;
      output.push({ t: (minutes * 60 + seconds) * 1000 + fraction, line });
    }
  }
  output.sort((a, b) => a.t - b.t);
  return output.length ? output : null;
}

/** @param {unknown} value @returns {Array<{t:number,line:string}>|null} */
export function validateSyncedLines(value) {
  if (!Array.isArray(value) || value.length > 10000) return null;
  const lines = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const candidate = /** @type {Record<string, unknown>} */ (item);
    const t = Number(candidate.t);
    const line = cleanLyrics(candidate.line);
    if (!Number.isSafeInteger(t) || t < 0 || !line || line.length > 2000) return null;
    lines.push({ t, line });
  }
  lines.sort((a, b) => a.t - b.t);
  return lines.length ? lines : null;
}

/** @param {string} value */
export function normalizeLetrasArtistSlug(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Extrai apenas o conteúdo inequívoco de .lyric-original. @param {string} html */
export function extractLetrasOriginal(html) {
  if (typeof html !== 'string' || !html) return null;
  const tokenPattern = /<!--[\s\S]*?-->|<\/?([a-z][a-z0-9:-]*)\b[^>]*>/gi;
  let match;
  let contentStart = -1;
  let divDepth = 0;
  let inner = '';

  while ((match = tokenPattern.exec(html))) {
    const token = match[0];
    if (token.startsWith('<!--')) continue;
    const tagName = (match[1] || '').toLowerCase();
    const isClosing = /^<\//.test(token);

    if (contentStart < 0) {
      if (tagName !== 'div' || isClosing) continue;
      const classMatch = token.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const classNames = (classMatch?.[1] || classMatch?.[2] || '').split(/\s+/);
      if (!classNames.includes('lyric-original')) continue;
      contentStart = tokenPattern.lastIndex;
      divDepth = 1;
      continue;
    }

    if (tagName !== 'div') continue;
    if (isClosing) {
      divDepth--;
      if (divDepth === 0) {
        inner = html.slice(contentStart, match.index);
        break;
      }
    } else if (!/\/>$/.test(token)) {
      divDepth++;
    }
  }

  if (!inner) return null;

  const decode = value => value
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_all, n) => {
      const point = Number(n);
      return point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : '\uFFFD';
    })
    .replace(/&#x([\da-f]+);/gi, (_all, n) => {
      const point = parseInt(n, 16);
      return point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : '\uFFFD';
    });

  return decode(inner
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<div\b(?=[^>]*\bclass=["'][^"']*\bviewFractions\b[^"']*["'])[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<(script|style|noscript|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<\/(div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[\t\u00a0 ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() || null;
}


/**
 * Valida um redirect do Letras sem permitir saída do domínio autorizado,
 * downgrade para HTTP, credenciais embutidas ou ciclos.
 * @param {string} currentUrl
 * @param {string} location
 * @param {Iterable<string>} visitedUrls
 * @returns {{url:string}|{error:string}}
 */
export function resolveLetrasRedirect(currentUrl, location, visitedUrls = []) {
  let target;
  try {
    target = new URL(location, currentUrl);
  } catch {
    return { error: 'invalid_url' };
  }
  if (target.protocol !== 'https:' ||
      !['letras.mus.br', 'www.letras.mus.br'].includes(target.hostname.toLowerCase()) ||
      target.username || target.password) {
    return { error: 'blocked_destination' };
  }
  if (new Set(visitedUrls).has(target.toString())) {
    return { error: 'redirect_loop' };
  }
  return { url: target.toString() };
}
