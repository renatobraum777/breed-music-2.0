#!/usr/bin/env node
/**
 * Importa um lote normalizado de letras para o Worker do BREED MUSIC.
 * Entrada: JSON { records: [...] } ou array de registros.
 * Por padrão apenas simula; use --apply para persistir.
 */
import { readFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const file = args.find(arg => !arg.startsWith('--'));
if (!file) {
  console.error('Uso: node scripts/lyrics-import.mjs <arquivo.json> [--apply]');
  process.exit(2);
}
const apiBase = (process.env.BREED_API_URL || '').replace(/\/$/, '');
const token = process.env.BREED_INGEST_TOKEN || '';
const parsed = JSON.parse(await readFile(file, 'utf8'));
const records = Array.isArray(parsed) ? parsed : parsed.records;
if (!Array.isArray(records) || records.length === 0) {
  throw new Error('O JSON deve conter um array de registros ou { "records": [...] }.');
}
if (records.length > 500) throw new Error('Limite de segurança: no máximo 500 registros por execução.');
const batches = [];
for (let i = 0; i < records.length; i += 25) batches.push(records.slice(i, i + 25));
const songIds = records
  .filter(row => row && typeof row === 'object')
  .map(row => row.song_id)
  .filter(Boolean);
const duplicateSongIds = songIds.filter((id, index) => songIds.indexOf(id) !== index);
if (duplicateSongIds.length) {
  throw new Error('Há song_id duplicado no arquivo: ' + [...new Set(duplicateSongIds)].join(', '));
}
console.log(JSON.stringify({
  mode: apply ? 'APPLY' : 'DRY_RUN',
  records: records.length,
  batches: batches.length,
  song_ids: songIds
}, null, 2));
if (!apply) {
  console.log('Simulação concluída. Nenhuma requisição foi enviada. Adicione --apply para importar.');
  process.exit(0);
}
if (!apiBase || token.length < 24) {
  throw new Error('Defina BREED_API_URL e BREED_INGEST_TOKEN; o token precisa ter pelo menos 24 caracteres.');
}
for (let index = 0; index < batches.length; index++) {
  const response = await fetch(apiBase + '/api/admin/lyrics/import', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      accept: 'application/json'
    },
    body: JSON.stringify({ records: batches[index] }),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json().catch(() => ({}));
  console.log(JSON.stringify({ batch: index + 1, status: response.status, result }));
  if (!response.ok) throw new Error('Lote ' + (index + 1) + ' falhou com HTTP ' + response.status);
  if (Array.isArray(result.errors) && result.errors.length > 0) {
    throw new Error('Lote ' + (index + 1) + ' foi parcialmente rejeitado: ' + result.errors.length + ' registro(s) com erro.');
  }
  const imported = Number(result.imported) || 0;
  const skippedProtected = Number(result.skipped_protected) || 0;
  if (imported + skippedProtected !== batches[index].length) {
    throw new Error('Lote ' + (index + 1) + ' retornou contagem inesperada: ' +
      imported + ' importado(s), ' + skippedProtected + ' protegido(s), ' +
      batches[index].length + ' esperado(s).');
  }
  if (index < batches.length - 1) await new Promise(resolve => setTimeout(resolve, 1500));
}
