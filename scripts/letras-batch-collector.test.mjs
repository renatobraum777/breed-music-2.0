import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackUrl,
  collectCatalog,
  extractTrackDraft,
  fetchLetrasPage,
  slugifyLetras
} from './letras-batch-collector.mjs';

const song = {
  id: '5cf114ea-4f0e-4308-9380-a1497ff1f2fc',
  title: 'New Gen (Blue Lock)',
  artist: { name: 'M4RKIM' },
  status: 'published'
};

const fixture = '<html><head><title>M4RKIM - New Gen (Blue Lock)</title></head><body><div class="lyric-original"><p>Linha de teste um<br>Linha de teste dois<br>Linha de teste três<br>Linha de teste quatro</p></div></body></html>';

test('gera URL canônica usando acentos e pontuação normalizados', () => {
  assert.equal(slugifyLetras('M4RKIM'), 'm4rkim');
  assert.equal(buildTrackUrl('M4RKIM', 'New Gen (Blue Lock)'), 'https://www.letras.mus.br/m4rkim/new-gen-blue-lock/');
});

test('só aceita letra quando artista e título correspondem ao caminho', () => {
  const good = extractTrackDraft(fixture, song, 'https://www.letras.mus.br/m4rkim/new-gen-blue-lock/');
  assert.equal(good.ok, true);
  assert.equal(good.record.song_id, song.id);
  assert.match(good.record.lyrics_plain, /Linha de teste quatro/);

  const wrongArtist = extractTrackDraft(fixture, song, 'https://www.letras.mus.br/outro-artista/new-gen-blue-lock/');
  assert.equal(wrongArtist.status, 'artist_slug_mismatch');

  const wrongTitle = extractTrackDraft(fixture, song, 'https://www.letras.mus.br/m4rkim/outra-musica/');
  assert.equal(wrongTitle.status, 'track_slug_mismatch');
});

test('segue canonicalização HTTPS dentro do domínio permitido', async () => {
  const calls = [];
  const fakeFetch = async url => {
    calls.push(url);
    if (calls.length === 1) return new Response(null, { status: 301, headers: { location: 'https://www.letras.mus.br/m4rkim/new-gen-blue-lock/' } });
    return new Response(fixture, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  const result = await fetchLetrasPage('https://letras.mus.br/m4rkim/new-gen-blue-lock/', fakeFetch);
  assert.equal(result.ok, true);
  assert.equal(result.redirects, 1);
  assert.equal(result.final_url, 'https://www.letras.mus.br/m4rkim/new-gen-blue-lock/');
});

test('bloqueia redirect para domínio externo', async () => {
  const fakeFetch = async () => new Response(null, { status: 302, headers: { location: 'https://example.com/steal' } });
  const result = await fetchLetrasPage('https://www.letras.mus.br/m4rkim/new-gen-blue-lock/', fakeFetch);
  assert.equal(result.ok, false);
  assert.equal(result.status, 'redirect_blocked');
});

test('consulta catálogo e gera somente rascunhos com correspondência exata', async () => {
  const calls = [];
  const fakeFetch = async url => {
    calls.push(String(url));
    if (String(url).endsWith('/api/catalog')) {
      return new Response(JSON.stringify([song, { ...song, id: 'd9f4c7b6-8a2e-4c11-8d3f-1a2b3c4d5e6f', title: 'Outra Música' }]), {
        status: 200, headers: { 'content-type': 'application/json' }
      });
    }
    if (String(url).includes('/m4rkim/new-gen-blue-lock/')) {
      return new Response(fixture, { status: 200, headers: { 'content-type': 'text/html' } });
    }
    return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  };
  const result = await collectCatalog({ apiBase: 'https://breed.example', limit: 10, delayMs: 0, fetchImpl: fakeFetch });
  assert.equal(result.records.length, 1);
  assert.equal(result.report.collected, 1);
  assert.equal(result.report.skipped, 1);
  assert.equal(result.records[0].song_id, song.id);
  assert.equal(calls.length, 3);
});
