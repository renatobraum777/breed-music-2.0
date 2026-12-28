import test from 'node:test';
import assert from 'node:assert/strict';
import { findCoverVideo } from './covers-core.mjs';

const v = (title) => ({ title });

test('ignora .Mp3 e (1) no título salvo', () => {
  const videos = [v('O Rei Voltou | Rap do Aizen'), v('Outra música')];
  assert.equal(findCoverVideo('O Rei Voltou .MP3 (1)', videos), videos[0]);
});
test('não escolhe quando há ambiguidade', () => {
  assert.equal(findCoverVideo('Berserk MP3', [v('Rap do Berserk 1'), v('Rap do Berserk 2')]), null);
});
test('não associa correspondência parcial', () => {
  assert.equal(findCoverVideo('Sonhos Escuridao', [v('Sonhos | Rap')]), null);
});
test('não aceita título de uma palavra curta', () => {
  assert.equal(findCoverVideo('Eva', [v('Eva | Rap')]), null);
});
