import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseExactCandidate,
  validateLyricsDetail,
  makeImportRecord,
  parseCliArgs
} from './lrclib-fetch-core.mjs';

const requested = {
  song_id: '5cf114ea-4f0e-4308-9380-a1497ff1f2fc',
  title: 'New Gen (Blue Lock)',
  artist: 'M4rkim',
  duration_seconds: 214
};

const candidate = {
  id: 12345,
  track_name: 'New Gen Blue Lock',
  artist_name: 'M4RKIM',
  duration_seconds: 214,
  confidence: 1,
  match_level: 'high_candidate'
};

test('selects only a unique exact title, artist and duration candidate', () => {
  const result = chooseExactCandidate({
    requested,
    candidates: [candidate]
  });
  assert.equal(result.reason, null);
  assert.equal(result.candidate.id, 12345);
});

test('rejects artist substring matches, missing durations and ambiguous exact candidates', () => {
  const relatedArtist = { ...candidate, artist_name: 'M4rkim feat. Outro Artista' };
  assert.equal(chooseExactCandidate({ requested, candidates: [relatedArtist] }).candidate, null);
  assert.equal(chooseExactCandidate({
    requested: { ...requested, duration_seconds: null },
    candidates: [candidate]
  }).reason, 'missing_exact_match_metadata');
  assert.equal(chooseExactCandidate({
    requested,
    candidates: [candidate, { ...candidate, id: 12346 }]
  }).reason, 'multiple_exact_candidates_need_review');
});

test('validates LRCLIB detail metadata and duration before preparing lyrics', () => {
  const detail = {
    id: 12345,
    trackName: 'New Gen Blue Lock',
    artistName: 'M4rkim',
    duration: 215,
    plainLyrics: 'Texto fictício de teste, sem letra protegida.',
    syncedLyrics: '[00:01.00] Linha fictícia um\n[00:02.00] Linha fictícia dois',
    instrumental: false
  };
  assert.equal(validateLyricsDetail(requested, candidate, detail), null);
  assert.equal(validateLyricsDetail(requested, candidate, { ...detail, artistName: 'Outro artista' }), 'returned_artist_mismatch');
  assert.equal(validateLyricsDetail(requested, candidate, { ...detail, duration: 220 }), 'returned_duration_mismatch');
  assert.equal(validateLyricsDetail(requested, candidate, { ...detail, plainLyrics: null, syncedLyrics: null, instrumental: true }), 'lyrics_text_missing');
});

test('builds an LRCLIB import record without changing it from draft status', () => {
  const detail = {
    id: 12345,
    trackName: requested.title,
    artistName: requested.artist,
    duration: 214,
    plainLyrics: 'Texto fictício de teste.',
    syncedLyrics: '[00:01.00] Linha fictícia',
    instrumental: false
  };
  const record = makeImportRecord(requested, candidate, detail);
  assert.equal(record.song_id, requested.song_id);
  assert.equal(record.source_name, 'LRCLIB');
  assert.equal(record.source_url, 'https://lrclib.net/api/get/12345');
  assert.equal(record.lyrics_lrc, detail.syncedLyrics);
  assert.equal(record.lyrics_plain, detail.plainLyrics);
  assert.equal(Object.hasOwn(record, 'review_status'), false);
});

test('parses both separated and equals CLI output arguments', () => {
  assert.equal(parseCliArgs(['catalog.json', '--output', 'out.json']).outputPath, 'out.json');
  assert.equal(parseCliArgs(['catalog.json', '--output=out.json']).outputPath, 'out.json');
});
