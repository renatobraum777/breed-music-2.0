# Letras no BREED MUSIC 2.0 — arquitetura v1

## Princípios

1. O player nunca consulta Letras.mus.br.
2. O Supabase é a fonte única de verdade das letras.
3. A sincronização é armazenada somente em `synced_lines` (JSONB). LRC é formato de entrada/saída, não uma segunda fonte persistida.
4. Toda ingestão começa em `review_status = 'draft'`. A entrega pública exige `verified`.
5. Falhas de rede, rate limit ou indisponibilidade não são interpretadas como ausência de letra nem como rejeição editorial.
6. O coletor é um processo separado do Worker de entrega e pode ser executado em lotes pequenos.

## Camadas

### 1. Coleta e importação

O repositório inclui dois utilitários Node sem dependências externas:

- `scripts/lyrics-source-probe.mjs`: faz uma única requisição diagnóstica a uma URL HTTPS de `letras.mus.br`, com User-Agent identificado. Informa status HTTP, URL final, tipo de conteúdo, scripts e candidatos de endpoints/estrutura. Não percorre o site, não coleta letras e não grava dados.
- `scripts/lyrics-import.mjs`: importa um JSON normalizado em lotes de até 25 registros, com intervalo de 1,5 s entre lotes. Por padrão executa dry-run; exige `--apply` para enviar.

A existência de API pública/estável ou de HTML estável ainda precisa ser confirmada por uma execução do diagnóstico a partir de uma rede que consiga acessar o domínio. O ambiente de execução desta sessão não conseguiu resolver o domínio externo; portanto, nenhum endpoint foi presumido ou inventado. Até validar o contrato técnico, a ingestão recebe dados normalizados por arquivo, inclusive letras inseridas/revisadas manualmente.

Exemplo de arquivo de importação:

```json
{
  "records": [
    {
      "song_id": "UUID-DA-FAIXA-NO-SUPABASE",
      "lyrics_plain": "Texto da letra...",
      "synced_lines": [
        { "t": 12500, "line": "Primeira linha" },
        { "t": 18400, "line": "Segunda linha" }
      ],
      "match_confidence": 0.91,
      "source_name": "Letras.mus.br",
      "source_url": "https://www.letras.mus.br/artista/nome-da-musica/",
      "source_record_id": "identificador-da-fonte",
      "language": "pt"
    }
  ]
}
```

Também é aceito `lyrics_lrc` no lugar de `synced_lines`; o Worker converte LRC para o formato JSONB canônico. Nunca envie `review_status` para forçar aprovação. O importador cria registros novos como draft e preserva registros já verificados/rejeitados.

### 2. Supabase

A tabela `public.song_lyrics` tem uma linha por `song_id`. `catalog_key` é gerada de forma determinística a partir do UUID interno da faixa (`breed:<song_id>`), evitando uma segunda chave editável que possa divergir.

Campos principais:

- `lyrics_plain`: texto sem sincronização.
- `synced_lines`: JSONB com objetos `{ "t": milissegundos, "line": texto }`.
- `fetch_status`: `pending`, `found`, `not_found`, `instrumental`, `temporary_error` ou `permanent_error`.
- `review_status`: `draft`, `verified` ou `rejected`.
- `match_confidence`: estimativa entre 0 e 1, nunca suficiente isoladamente para publicar.
- `source_name`, `source_url`, `source_record_id`, `attribution`, `language`.
- `fetched_at`, `retry_after`, `last_error`.

A política RLS pública permite somente SELECT de registros verificados, encontrados/instrumentais, vinculados a músicas publicadas e com direitos aprovados. Escrita é reservada a `service_role`.

### 3. Entrega no player

`GET /api/lyrics/:songId` faz somente leitura no Supabase e retorna apenas registros verificados. Não faz chamada externa, não inicia coleta e não atualiza o cache. Respostas negativas são curtas para evitar cache prolongado de uma faixa que ainda está em revisão.

O frontend guarda letras verificadas no cache local por 1 hora, limitando a janela de dados após eventual despublicação/revisão. Ao receber JSONB, converte milissegundos para segundos para destacar a linha atual. Se não houver `synced_lines`, mostra `lyrics_plain` como texto estático.

## Comandos

Diagnóstico de uma página (sem crawling):

```bash
node scripts/lyrics-source-probe.mjs "https://www.letras.mus.br/"
```

Simular a importação:

```bash
node scripts/lyrics-import.mjs ./lyrics-pilot.json
```

Enviar o lote após revisar o dry-run:

```bash
BREED_API_URL="https://SEU-WORKER" BREED_INGEST_TOKEN="SEU_TOKEN" node scripts/lyrics-import.mjs ./lyrics-pilot.json --apply
```

O token deve ser fornecido por variável de ambiente local/secret manager, nunca commitado. O Worker usa o secret já existente `INGEST_TOKEN`; não é necessário criar um token novo.

Marcar uma faixa como verificada após checagem do lote-piloto:

```bash
curl -X POST "$BREED_API_URL/api/admin/lyrics/review" \
  -H "Authorization: Bearer $BREED_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"song_id":"UUID-DA-FAIXA","review_status":"verified"}'
```

Para rejeitar ou voltar a rascunho, use `rejected` ou `draft`. O endpoint valida se existe conteúdo antes de aceitar `verified`.

## Lote-piloto

Começar com 20–30 faixas variadas, incluindo títulos semelhantes, personagens, versões, remixes e mashups. Conferir manualmente cada correspondência. Usar os resultados para calibrar critérios de confiança; ausência de ISRC ou duração não deve forçar uma aprovação automática. Nenhuma faixa entra em entrega pública antes da revisão.

## Falhas e retentativas

- Erros de rede/timeout/HTTP 429/5xx são falhas operacionais; não devem gerar `not_found`.
- `not_found` só pode ser gravado após uma resposta válida da fonte que indique ausência.
- `last_error` descreve a falha sem apagar uma coleta válida anterior.
- `retry_after` controla a próxima tentativa do coletor.
- O endpoint público de letras não tem permissão nem código para consultar o provedor.

## O que falta validar antes da coleta automática

1. Executar o probe em uma página de artista e uma página de música representativa.
2. Confirmar se existe endpoint/feed documentado ou estrutura HTML estável e permitida para o coletor.
3. Implementar um adaptador específico para a fonte observada, com timeout, backoff, rate limit e correspondência por artista/título/versão.
4. Rodar o lote-piloto, revisar os resultados e só então automatizar a aprovação dos casos inequívocos.

Nenhum endpoint da Letras foi inventado. A arquitetura já está preparada para receber um adaptador real sem acoplar o player à fonte externa.
