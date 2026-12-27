# Reproduções próprias do BREED MUSIC

O ranking usa apenas faixas cadastradas e reproduzidas dentro do BREED MUSIC. Não usa visualizações do YouTube nem inclui faixas externas ao catálogo.

## Ativação
1. No Supabase, abra o SQL Editor e execute `supabase/manual/song-play-analytics.sql`.
2. Publique a atualização de `cloudflare/src/index.ts` no Worker atual.
3. Publique os arquivos atualizados do frontend.

Até o SQL ser instalado, o Worker usa a consulta antiga do catálogo e a reprodução continua funcionando; a contagem fica desativada.

## Regra de contagem
O navegador registra uma reprodução após 30 segundos de áudio efetivamente tocado. Saltos de busca não contam. Um UUID por evento evita contagem duplicada pela repetição da mesma requisição.

A página inicial seleciona uma faixa por artista entre as músicas publicadas no catálogo do BREED. A contagem começa do zero após a ativação, sem gerar histórico retroativo.
