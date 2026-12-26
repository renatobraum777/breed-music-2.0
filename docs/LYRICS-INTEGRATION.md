# Integração automática de letras — BREED MUSIC 2.0

## Implementação incluída nesta branch

- A tela expandida do player inclui uma área de letras, sem formulário de edição, colagem ou sincronização manual.
- Ao iniciar uma faixa publicada, o frontend consulta `GET /api/lyrics/:songId`.
- O Worker verifica primeiro a tabela `public.song_lyrics`; resultados já armazenados não geram nova consulta ao provedor.
- Quando não existe cache válido, o Worker consulta o endpoint autorizado configurado em Cloudflare e salva a resposta.
- Além da busca ao tocar, um cron já existente do Worker verifica a cada 10 minutos as músicas publicadas sem cache e processa até duas por execução, até preencher o catálogo atual.
- O frontend prioriza LRC, destaca a linha atual e rola automaticamente. Letras sem timestamps aparecem como texto estático.
- Resultados sem letra são armazenados por 24 horas. Falhas temporárias não são registradas como ausência definitiva.
- Media Session fornece metadados, play/pause, anterior/próxima e busca de posição em navegadores e dispositivos compatíveis.

## Migração Supabase

A migração `supabase/migrations/20261226_song_lyrics.sql` cria a tabela com RLS. Leitura pública fica restrita a letras encontradas/instrumentais vinculadas a músicas publicadas e aprovadas. Escrita é reservada ao papel `service_role` do Worker.

## Configuração manual do Cloudflare

No Worker `breed-music-api`, configure os secrets pelo painel **Settings → Variables and Secrets** ou pelo terminal na pasta `cloudflare/`:

```bash
npx wrangler secret put LETRAS_API_URL
npx wrangler secret put LETRAS_API_TOKEN
```

`LETRAS_API_TOKEN` só é necessário se o provedor exigir autenticação. `LETRAS_ATTRIBUTION` é opcional e pode ser uma variável comum com o crédito a exibir.

Configure:

- `LETRAS_API_URL`: endpoint HTTPS oficial fornecido/autorizado pela Letras. Não use a página inicial do site; é necessário um endpoint de integração.
- `LETRAS_API_TOKEN`: token, se exigido pela integração.
- `LETRAS_ATTRIBUTION`: opcional; padrão `Letras.mus.br`.

O contrato implementado faz GET com `track_name`, `artist_name` e `duration` (quando conhecida). A resposta precisa ser JSON com `plainLyrics` e/ou `syncedLyrics` no formato LRC. Também são aceitos aliases `lyrics`, `text`, `lrc`, `plain_lyrics` e `synced_lyrics`. Campos de identificação opcionais: `trackName`, `artistName`, `url`/`sourceUrl`, `instrumental` e `language`.

**O endereço exato do endpoint e o formato oficial da resposta não estão disponíveis no repositório nem no histórico técnico recuperável.** Não foi inventado um endpoint público. Até configurar um endpoint real compatível, a API retorna `provider_not_configured` e o áudio continua tocando normalmente.

Configure tokens apenas como secrets do Worker. Nunca coloque token no frontend, no GitHub ou em variáveis públicas.

## Limites

- Nenhuma letra é gerada artificialmente.
- A sincronização depende de a fonte autorizada fornecer timestamps LRC.
- Sem timestamps, o site mostra texto estático.
- Sem resultado, informa indisponibilidade e tenta novamente após 24 horas.
- YouTube não é usado como fonte de letras nem como player.
- Media Session depende do suporte do navegador/sistema operacional; não garante reprodução em segundo plano em todos os navegadores móveis.

## Testes pendentes para ativação completa

1. Confirmar o endpoint e o contrato de resposta com a Letras.
2. Configurar os secrets acima no Cloudflare.
3. Publicar o Worker a partir desta branch ou do merge aprovado.
4. Testar uma faixa com LRC, uma faixa com texto simples, uma faixa sem letra e uma falha de provedor.
