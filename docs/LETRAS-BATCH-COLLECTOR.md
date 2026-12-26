# Coletor automático de letras do Letras.mus.br

O coletor \`scripts/letras-batch-collector.mjs\` roda localmente com Node 20+ (recomendado Node 22). Ele não depende de endpoint privado: consulta o catálogo público do BREED, deriva o endereço artista/faixa a partir dos metadados e lê as páginas HTTPS públicas do Letras com User-Agent identificado e intervalo mínimo conservador.

## Executar a descoberta

PowerShell:

    $env:BREED_API_URL="https://breed-music-api.renatobraum128.workers.dev"
    node scripts/letras-batch-collector.mjs --limit 100 --output .\lyrics-batch.json

Ou informe a URL diretamente:

    node scripts/letras-batch-collector.mjs --api https://breed-music-api.renatobraum128.workers.dev --limit 100

O processo:
- considera somente faixas publicadas retornadas pelo catálogo;
- cria a URL com o slug normalizado do artista e do título;
- segue até quatro redirecionamentos HTTPS, sempre dentro de letras.mus.br;
- respeita 429/503 com Retry-After e tentativas limitadas;
- extrai somente o bloco inequívoco \`.lyric-original\`;
- exige correspondência exata dos slugs de artista e faixa antes de aceitar a letra;
- registra falhas e faixas sem correspondência no relatório;
- não usa LRCLIB, não inventa timestamps e não publica conteúdo.

## Importar os rascunhos

A descoberta gera \`lyrics-batch.json\`, sem escrever no Supabase. Primeiro revise a quantidade e o relatório. Para enviar os registros como rascunhos:

    $env:BREED_INGEST_TOKEN="TOKEN_ADMINISTRATIVO_CONFIGURADO_NO_WORKER"
    node scripts/lyrics-import.mjs .\lyrics-batch.json --apply

O token deve ser fornecido apenas no terminal local e nunca salvo no repositório, no arquivo JSON ou em mensagens. O importador envia lotes de até 25 e o Worker mantém os estados verificados/rejeitados protegidos.

## Limite operacional honesto

O catálogo e o padrão de URL não garantem que toda música exista no Letras com o mesmo slug. O coletor não faz busca difusa nem escolhe uma letra parecida: nesses casos registra \`track_slug_mismatch\`, \`artist_slug_mismatch\`, 404 ou bloqueio para não associar letra errada. Se o site responder 403 ao IP residencial, a execução local não resolve esse bloqueio por si só; será necessário usar um método de acesso fornecido pelo titular ou uma exportação autorizada. A coleta é sequencial e deliberadamente lenta para não sobrecarregar a origem.

Toda letra coletada entra como rascunho estático. A sincronização com áudio continua sendo uma etapa separada; nenhum timestamp é fabricado.
