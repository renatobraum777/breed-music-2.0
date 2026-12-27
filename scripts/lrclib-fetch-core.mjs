const normalize = value => String(value || '')
  .normalize('NFKD')
  .replace(/[\\u0300-\\u036f]/g, '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\\s+/g, ' ');

export function chooseExactCandidate(record) {
  const requested = record?.requested || {};
  const title = normalize(requested.title);
  const artist = normalize(requested.artist);
  const requestedDuration = Number(requested.duration_seconds);
  if (!title || !artist || !Number.isFinite(requestedDuration) || requestedDuration <= 0) {
    return { candidate: null, reason: 'missing_exact_match_metadata' };
  }

  const strict = (Array.isArray(record?.candidates) ? record.candidates : []).filter(candidate => {
    const id = Number(candidate?.id);
    const duration = Number(candidate?.duration_seconds);
    return Number.isSafeInteger(id) && id > 0 &&
      normalize(candidate.track_name) === title &&
      normalize(candidate.artist_name) === artist &&
      Number.isFinite(duration) && Math.abs(duration - requestedDuration) <= 2 &&
      candidate.match_level === 'high_candidate' &&
      Number(candidate.confidence) >= 0.999;
  });

  if (strict.length === 0) {
    return { candidate: null, reason: 'no_single_exact_title_artist_duration_match' };
  }
  if (strict.length > 1) {
    return { candidate: null, reason: 'multiple_exact_candidates_need_review' };
  }
  return { candidate: strict[0], reason: null };
}

export function validateLyricsDetail(requested, candidate, detail) {
  if (!detail || typeof detail !== 'object') return 'invalid_lyrics_payload';
  if (Number(detail.id) !== Number(candidate.id)) return 'record_id_mismatch';
  if (normalize(detail.trackName) !== normalize(requested.title)) return 'returned_title_mismatch';
  if (normalize(detail.artistName) !== normalize(requested.artist)) return 'returned_artist_mismatch';

  const wantedDuration = Number(requested.duration_seconds);
  const foundDuration = Number(detail.duration);
  if (!Number.isFinite(wantedDuration) || wantedDuration <= 0 ||
      !Number.isFinite(foundDuration) || foundDuration <= 0 ||
      Math.abs(foundDuration - wantedDuration) > 2) {
    return 'returned_duration_mismatch';
  }

  const plain = typeof detail.plainLyrics === 'string' ? detail.plainLyrics.trim() : '';
  const synced = typeof detail.syncedLyrics === 'string' ? detail.syncedLyrics.trim() : '';
  if (!plain && !synced && detail.instrumental !== true) return 'lyrics_text_missing';
  return null;
}

export function makeImportRecord(requested, candidate, detail) {
  const record = {
    song_id: String(requested.song_id),
    source_name: 'LRCLIB',
    source_url: 'https://lrclib.net/api/get/' + encodeURIComponent(String(candidate.id)),
    source_record_id: String(candidate.id),
    attribution: 'LRCLIB',
    language: 'und',
    offset_ms: 0,
    match_confidence: Number(candidate.confidence)
  };
  const plain = typeof detail.plainLyrics === 'string' ? detail.plainLyrics.trim() : '';
  const synced = typeof detail.syncedLyrics === 'string' ? detail.syncedLyrics.trim() : '';
  if (plain) record.lyrics_plain = plain;
  if (synced) record.lyrics_lrc = synced;
  if (!plain && !synced && detail.instrumental === true) record.fetch_status = 'instrumental';
  return record;
}

export function parseCliArgs(args) {
  const inputPath = args.find(arg => !arg.startsWith('--'));
  const readOption = name => {
    const index = args.findIndex(arg => arg === name || arg.startsWith(name + '='));
    if (index < 0) return null;
    return args[index] === name ? (args[index + 1] || null) : args[index].slice(name.length + 1) || null;
  };
  return {
    inputPath,
    outputPath: readOption('--output') || './lrclib-import.json',
    reportPath: readOption('--report-output') || './lrclib-fetch-report.json',
    delayMs: Number(readOption('--delay-ms') || 750),
    limit: Number(readOption('--limit') || 500)
  };
}
