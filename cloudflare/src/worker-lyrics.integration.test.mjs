import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.ts';

const SONG_ID = '5cf114ea-4f0e-4308-9380-a1497ff1f2fc';
const SUPABASE_ORIGIN = 'https://supabase.test';
const SOURCE_URL = 'https://www.letras.mus.br/m4rkim/new-gen-blue-lock/';
const SOURCE_HTML = `
<!doctype html><html><body>
  <div class="lyric-original">
    <p>[Parte A]<br>Linha de teste um com conteúdo suficiente<br>Linha de teste dois</p>
    <p>[Refrão]<br>Este é um refrão fictício de teste</p>
    <div class="viewFractions"><i>elemento auxiliar que deve ser removido</i></div>
  </div>
</body></html>`;

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers }
  });
}

function harness() {
  const state = { lyric: null, sourceReads: 0, dbWrites: 0 };
  const fetchMock = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = String(init.method || 'GET').toUpperCase();

    if (url.origin === SUPABASE_ORIGIN) {
      const path = url.pathname + url.search;

      if (url.pathname === '/rest/v1/songs' && path.includes('select=id,title,duration_seconds,artist:artists(name)')) {
        return jsonResponse([{
          id: SONG_ID,
          title: 'New Gen (Blue Lock)',
          duration_seconds: 214,
          artist: { name: 'M4rkim' }
        }, {
          id: '90a1e5af-8c45-4bb4-beb9-7f2f02c6e5e4',
          title: 'Faixa sem duração cadastrada',
          duration_seconds: null,
          artist: { name: 'M4rkim' }
        }]);
      }
      if (url.pathname === '/rest/v1/songs' && path.includes('artist:artists(name)')) {
        return jsonResponse([{
          id: SONG_ID,
          status: 'published',
          rights_approved: true,
          artist: { name: 'M4rkim' }
        }]);
      }
      if (url.pathname === '/rest/v1/songs') {
        return jsonResponse([{ id: SONG_ID, status: 'published', rights_approved: true }]);
      }
      if (url.pathname === '/rest/v1/song_lyrics' && method === 'GET' &&
          path.includes('select=song_id,review_status')) {
        return jsonResponse(state.lyric ? [{
          song_id: state.lyric.song_id,
          review_status: state.lyric.review_status
        }] : []);
      }
      if (url.pathname === '/rest/v1/song_lyrics' && method === 'GET' &&
          path.includes('select=song_id,fetch_status,lyrics_plain,synced_lines')) {
        return jsonResponse(state.lyric ? [{
          song_id: state.lyric.song_id,
          fetch_status: state.lyric.fetch_status,
          lyrics_plain: state.lyric.lyrics_plain,
          synced_lines: state.lyric.synced_lines
        }] : []);
      }
      if (url.pathname === '/rest/v1/song_lyrics' && method === 'GET' &&
          path.includes('review_status=eq.draft')) {
        return jsonResponse(state.lyric?.review_status === 'draft' ? [state.lyric] : []);
      }
      if (url.pathname === '/rest/v1/song_lyrics' && method === 'GET' &&
          path.includes('review_status=eq.verified')) {
        return jsonResponse(state.lyric?.review_status === 'verified' ? [state.lyric] : []);
      }
      if (url.pathname === '/rest/v1/song_lyrics' && method === 'POST') {
        const body = JSON.parse(init.body);
        state.lyric = { ...body[0], id: 'lyrics-row-1', review_status: 'draft' };
        state.dbWrites++;
        return new Response(null, { status: 201 });
      }
      if (url.pathname === '/rest/v1/song_lyrics' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        if (state.lyric) state.lyric = { ...state.lyric, ...body };
        state.dbWrites++;
        return jsonResponse(state.lyric ? [state.lyric] : []);
      }
      throw new Error('Unexpected mocked Supabase request: ' + method + ' ' + path);
    }

    if (url.hostname === 'www.letras.mus.br') {
      state.sourceReads++;
      return new Response(SOURCE_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' }
      });
    }

    throw new Error('Unexpected outbound request: ' + url.toString());
  };

  return { state, fetchMock };
}

function env() {
  return {
    SUPABASE_URL: SUPABASE_ORIGIN,
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
    YOUTUBE_API_KEY: 'test-youtube',
    INGEST_TOKEN: 'breed-test-admin-token-2026-safe',
    PUBLIC_ORIGIN: 'https://breed.test'
  };
}

function adminRequest(path, body, token = 'breed-test-admin-token-2026-safe') {
  return new Request('https://worker.test' + path, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

test('lyrics discovery catalog is admin-only and returns metadata without touching lyric records', async t => {
  const { state, fetchMock } = harness();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  t.after(() => { globalThis.fetch = originalFetch; });

  const unauthorized = await worker.fetch(
    new Request('https://worker.test/api/admin/lyrics/catalog'),
    env()
  );
  assert.equal(unauthorized.status, 401);

  const shortTokenEnv = { ...env(), INGEST_TOKEN: 'short-token' };
  const shortTokenRequest = new Request('https://worker.test/api/admin/lyrics/catalog', {
    headers: { authorization: 'Bearer short-token' }
  });
  const shortTokenResponse = await worker.fetch(shortTokenRequest, shortTokenEnv);
  assert.equal(shortTokenResponse.status, 401);

  const authorized = await worker.fetch(
    new Request('https://worker.test/api/admin/lyrics/catalog', {
      headers: { authorization: 'Bearer breed-test-admin-token-2026-safe' }
    }),
    env()
  );
  assert.equal(authorized.status, 200);
  const payload = await authorized.json();
  assert.equal(payload.mode, 'metadata_only');
  assert.equal(payload.records_count, 2);
  assert.deepEqual(payload.records[0], {
    song_id: SONG_ID,
    title: 'New Gen (Blue Lock)',
    artist: 'M4rkim',
    duration_seconds: 214
  });
  assert.deepEqual(payload.records[1], {
    song_id: '90a1e5af-8c45-4bb4-beb9-7f2f02c6e5e4',
    title: 'Faixa sem duração cadastrada',
    artist: 'M4rkim',
    duration_seconds: null
  });
  assert.equal(state.dbWrites, 0);
  assert.equal(state.sourceReads, 0);
});

test('source-read imports an authorized Letras page as a persistent draft, then review unlocks verified reading', async t => {
  const { state, fetchMock } = harness();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  t.after(() => { globalThis.fetch = originalFetch; });

  const importedResponse = await worker.fetch(
    adminRequest('/api/admin/lyrics/source-read', { song_id: SONG_ID, source_url: SOURCE_URL }),
    env()
  );
  assert.equal(importedResponse.status, 200);
  const imported = await importedResponse.json();
  assert.equal(imported.imported, 1);
  assert.equal(imported.source_read.review_status, 'draft');
  assert.equal(state.sourceReads, 1);
  assert.equal(state.dbWrites, 1);
  assert.equal(state.lyric.review_status, 'draft');
  assert.match(state.lyric.lyrics_plain, /Linha de teste um/);
  assert.doesNotMatch(state.lyric.lyrics_plain, /viewFractions|elemento auxiliar/);
  assert.equal(state.lyric.source_url, SOURCE_URL);

  const draftsResponse = await worker.fetch(
    new Request('https://worker.test/api/admin/lyrics/drafts', {
      headers: { authorization: 'Bearer breed-test-admin-token-2026-safe' }
    }),
    env()
  );
  assert.equal(draftsResponse.status, 200);
  const drafts = await draftsResponse.json();
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].song_id, SONG_ID);

  const publicBeforeReview = await worker.fetch(
    new Request('https://worker.test/api/lyrics/' + SONG_ID),
    env()
  );
  assert.equal(publicBeforeReview.status, 200);
  assert.equal((await publicBeforeReview.json()).status, 'not_available');

  const reviewResponse = await worker.fetch(
    adminRequest('/api/admin/lyrics/review', { song_id: SONG_ID, review_status: 'verified' }),
    env()
  );
  assert.equal(reviewResponse.status, 200);
  assert.equal(state.lyric.review_status, 'verified');

  const publicAfterReview = await worker.fetch(
    new Request('https://worker.test/api/lyrics/' + SONG_ID),
    env()
  );
  assert.equal(publicAfterReview.status, 200);
  const publicPayload = await publicAfterReview.json();
  assert.equal(publicPayload.review_status, 'verified');
  assert.equal(publicPayload.fetch_status, 'found');
  assert.match(publicPayload.lyrics_plain, /Linha de teste dois/);
  const etag = publicAfterReview.headers.get('etag');
  assert.match(etag, /^"[0-9a-f]{64}"$/);

  const notModified = await worker.fetch(
    new Request('https://worker.test/api/lyrics/' + SONG_ID, {
      headers: { 'if-none-match': etag }
    }),
    env()
  );
  assert.equal(notModified.status, 304);
});

test('source-read rejects missing admin authorization and mismatched artist without fetching the page', async t => {
  const { state, fetchMock } = harness();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  t.after(() => { globalThis.fetch = originalFetch; });

  const unauthorized = await worker.fetch(
    adminRequest('/api/admin/lyrics/source-read', { song_id: SONG_ID, source_url: SOURCE_URL }, 'wrong-token'),
    env()
  );
  assert.equal(unauthorized.status, 401);

  const mismatch = await worker.fetch(
    adminRequest('/api/admin/lyrics/source-read', {
      song_id: SONG_ID,
      source_url: 'https://www.letras.mus.br/outro-artista/faixa/'
    }),
    env()
  );
  assert.equal(mismatch.status, 409);
  assert.equal(state.sourceReads, 0);
  assert.equal(state.dbWrites, 0);
});

test('LRCLIB batch import does not require an extra environment flag and saves an authorized catalog track as draft', async t => {
  const { state, fetchMock } = harness();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  t.after(() => { globalThis.fetch = originalFetch; });

  const response = await worker.fetch(
    adminRequest('/api/admin/lyrics/import', {
      records: [{
        song_id: SONG_ID,
        lyrics_plain: 'Letra fictícia autorizada para teste, sem conteúdo protegido.',
        source_name: 'LRCLIB',
        source_url: 'https://lrclib.net/api/get/123',
        source_record_id: '123',
        match_confidence: 0.99
      }]
    }),
    env()
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.imported, 1);
  assert.equal(payload.errors.length, 0);
  assert.equal(state.dbWrites, 1);
  assert.equal(state.lyric.review_status, 'draft');
  assert.equal(state.lyric.source_name, 'LRCLIB');
  assert.equal(state.lyric.source_url, 'https://lrclib.net/api/get/123');
});
