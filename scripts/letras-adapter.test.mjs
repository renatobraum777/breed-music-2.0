import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('extrai lyric-original, preserva parágrafos e ignora viewFractions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'breed-lyrics-'));
  try {
    const htmlPath = join(directory, 'fixture.html');
    const outputPath = join(directory, 'draft.json');
    const fixture = [
      '<main>',
      '<div class="lyric-original">',
      '<p>[Personagem A]<br>Linha de teste um<br>Linha de teste dois</p>',
      '<p>[Todos]<br>Refrão de teste</p>',
      '<div class="viewFractions"><i data-event="viewability_lyric"></i></div>',
      '</div>',
      '</main>'
    ].join('');
    await writeFile(htmlPath, fixture, 'utf8');

    const result = spawnSync(process.execPath, [
      resolve('scripts/letras-adapter.mjs'),
      '--html', htmlPath,
      '--song-id', '5cf114ea-4f0e-4308-9380-a1497ff1f2fc',
      '--url', 'https://www.letras.mus.br/m4rkim/new-gen-blue-lock/',
      '--artist', 'M4RKIM',
      '--title', 'New Gen (Blue Lock)',
      '--output', outputPath
    ], { encoding: 'utf8' });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const payload = JSON.parse(await readFile(outputPath, 'utf8'));
    const record = payload.records[0];

    assert.equal(payload.adapter.selected_by, '.lyric-original');
    assert.match(record.lyrics_plain, /\[Personagem A\]\nLinha de teste um\nLinha de teste dois/);
    assert.match(record.lyrics_plain, /\n\n\[Todos\]\nRefrão de teste/);
    assert.doesNotMatch(record.lyrics_plain, /viewability_lyric|viewFractions/);
    assert.equal(payload.adapter.review_status, 'draft');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
