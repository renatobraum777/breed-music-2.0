import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanLyrics,
  parseLrcToLines,
  validateSyncedLines,
  extractLetrasOriginal,
  normalizeLetrasArtistSlug,
  resolveLetrasRedirect
} from './lyrics-core.mjs';

test('extracts .lyric-original preserving paragraphs and line breaks', () => {
  const html = '<main><div class="lyric-original"><p>[Parte A]<br>Linha um<br>Linha dois</p><p>[Refrão]<br>Teste &amp; aprovação</p><div class="viewFractions"><i>auxiliar</i></div></div></main>';
  const result = extractLetrasOriginal(html);
  assert.match(result, /\[Parte A\]\nLinha um\nLinha dois/);
  assert.match(result, /\n\n\[Refrão\]\nTeste & aprovação/);
  assert.doesNotMatch(result, /auxiliar|viewFractions/);
});

test('does not extract a generic container or unrelated page text', () => {
  assert.equal(extractLetrasOriginal('<div class="lyrics">texto qualquer</div>'), null);
  assert.equal(extractLetrasOriginal('<div class="lyric-original">curto</div>'), 'curto');
});

test('decodes valid HTML entities without throwing on invalid numeric entities', () => {
  const result = extractLetrasOriginal('<div class="lyric-original"><p>A &lt; B &amp; C &#x1F3B5; &#99999999;</p></div>');
  assert.equal(result, 'A < B & C 🎵 �');
});

test('parses LRC decimals, duplicate timestamps and sorts by time', () => {
  const result = parseLrcToLines('[00:12.5][00:14.25]Linha A\n[00:09.005]Linha B\n[00:60.00]inválida');
  assert.deepEqual(result, [
    { t: 9005, line: 'Linha B' },
    { t: 12500, line: 'Linha A' },
    { t: 14250, line: 'Linha A' }
  ]);
});

test('rejects invalid synchronized line structures', () => {
  assert.equal(validateSyncedLines('not-an-array'), null);
  assert.equal(validateSyncedLines([{ t: -1, line: 'x' }]), null);
  assert.equal(validateSyncedLines([{ t: 100, line: '' }]), null);
  assert.deepEqual(validateSyncedLines([{ t: 2000, line: 'B' }, { t: 1000, line: 'A' }]), [
    { t: 1000, line: 'A' }, { t: 2000, line: 'B' }
  ]);
});

test('normalizes artist names into Letras URL slugs', () => {
  assert.equal(normalizeLetrasArtistSlug('M4rkim'), 'm4rkim');
  assert.equal(normalizeLetrasArtistSlug('João & Maria'), 'joao-maria');
});

test('normalizes line endings and trims imported text', () => {
  assert.equal(cleanLyrics('  A\r\nB\rC  '), 'A\nB\nC');
});


test('allows canonical Letras redirects and relative locations', () => {
  assert.deepEqual(
    resolveLetrasRedirect('https://letras.mus.br/vmz/', 'https://www.letras.mus.br/vmz/'),
    { url: 'https://www.letras.mus.br/vmz/' }
  );
  assert.deepEqual(
    resolveLetrasRedirect('https://www.letras.mus.br/vmz/', '/vmz/musica/'),
    { url: 'https://www.letras.mus.br/vmz/musica/' }
  );
});

test('blocks unsafe Letras redirects and redirect loops', () => {
  assert.deepEqual(
    resolveLetrasRedirect('https://letras.mus.br/a/', 'http://letras.mus.br/a/'),
    { error: 'blocked_destination' }
  );
  assert.deepEqual(
    resolveLetrasRedirect('https://letras.mus.br/a/', 'https://evil.example/a/'),
    { error: 'blocked_destination' }
  );
  assert.deepEqual(
    resolveLetrasRedirect('https://letras.mus.br/a/', 'https://user:pass@www.letras.mus.br/a/'),
    { error: 'blocked_destination' }
  );
  assert.deepEqual(
    resolveLetrasRedirect('https://letras.mus.br/a/', 'https://www.letras.mus.br/a/', ['https://www.letras.mus.br/a/']),
    { error: 'redirect_loop' }
  );
});
