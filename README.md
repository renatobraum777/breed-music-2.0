# BREED MUSIC 2.0

Plataforma de catálogo geek com identidade escura em roxo-neon, mascote pantera, perfis de artistas, busca, favoritos, playlists, histórico e player HTML5. O player reproduz arquivos de áudio publicados no bucket `music-audio` do Supabase; não incorpora vídeo do YouTube.

## O que já vem no pacote

- Frontend responsivo em HTML/CSS/JavaScript, sem etapa de build.
- Identidade visual própria em preto, grafite e roxo, com navegação inspirada em bibliotecas musicais modernas.
- Destaque animado do Luffy Gear 5 a partir da imagem enviada ao repositório.
- Diretório inicial com 19 artistas e nomes canônicos, incluindo 7 MINUTOZ, Anirap, BASARA, BLXCK, CHRONO, Daarui, ENYGMA, FabvL, Henrique Mendonça, Jhonald, Kaito, LexClash, M4rkim, MHRAP, NEKO, NovaTroop, Okabe, TK RAPS e VMZ.
- Catálogo de músicas carregado do Supabase; o arquivo local de demonstração não injeta mais os 15 títulos antigos.
- Cards de artistas com avatar do canal oficial quando disponível e miniatura de música como alternativa; páginas individuais de artista e capas por miniaturas oficiais quando houver ID de vídeo.
- Player persistente na parte inferior e player expandido, ambos usando a mesma instância de áudio HTML5.
- Busca, filtros, favoritos, histórico, playlists e navegação responsiva.
- Cloudflare Worker como API segura entre o site, YouTube Data API e Supabase.
- GitHub Actions como rotina programada, dentro da cota gratuita do GitHub.
- Pipeline de áudio separado que processa somente faixas já aprovadas no painel e envia os MP3 ao Supabase Storage.
- Classificador inicial por regras (categoria, título e duração); não usa um modelo de IA externo e pode exigir revisão humana.
- Nenhuma service-role key ou token administrativo no navegador.

## O que NÃO está ativo ainda

O pacote é uma entrega de código pronta para configuração e testes locais. Ele não foi publicado nas suas contas, pois não temos acesso autenticado ao seu Supabase, Cloudflare ou GitHub nesta sessão. A descoberta de metadados e a reprodução de um arquivo já publicado podem ser testadas após configurar o backend; não afirmamos que há áudio online disponível antes dessa etapa.

## Requisitos

- Conta Supabase (reaproveite o projeto existente).
- Conta Cloudflare (Workers Free).
- Conta GitHub com Actions ativado.
- Chave da YouTube Data API v3.
- A autorização específica necessária para cada artista/faixa, conforme declarada pelo proprietário.

## Começar localmente

```bash
python -m http.server 8080
```

Abra `http://localhost:8080`. O modo inicial é `demo`, com metadados de exemplo e sem áudio. O player só inicia faixas que tenham um `audio_url` publicado.

## Configuração Supabase

1. Faça backup do banco atual antes de mexer no catálogo.
2. No SQL Editor do Supabase, execute `supabase/schema.sql`.
3. **Não execute `supabase/reset_catalog_v2.sql` no projeto que já contém seus uploads.** Esse script apaga registros de `artists`, `songs` e `ingestion_audit`. A atualização visual do frontend não precisa desse reset e mantém os registros e arquivos do Storage intactos.
4. Confirme que o bucket `music-audio` existe e está público para leitura, como foi configurado anteriormente. O Worker grava com a chave `service_role` no servidor.
5. Nunca coloque `SUPABASE_SERVICE_ROLE_KEY` no `config.js` nem em GitHub Pages.

## Configuração Cloudflare Worker

Entre em `cloudflare/` e configure secrets:

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put YOUTUBE_API_KEY
npx wrangler secret put INGEST_TOKEN
```

Depois publique:

```bash
npx wrangler deploy
```

Copie a URL do Worker e coloque em `config.js`:

```js
window.BREED_CONFIG = {
  API_BASE_URL: "https://SEU-WORKER.workers.dev",
  CATALOG_MODE: "live"
};
```

Publique o frontend em Cloudflare Pages ou GitHub Pages.

## Habilitar artistas e automação

1. Abra `Gestão` no site e informe o `INGEST_TOKEN` criado no Worker.
2. Confira os perfis do diretório atualizado. Alguns canais têm ID confirmado; outros são resolvidos por identificador público ou permanecem sem avatar até a confirmação.
3. Marque o canal como ativo apenas quando tiver confirmado a fonte e a autorização aplicável.
4. Marque a auto-publicação se quiser que as músicas que passarem pelos filtros do catálogo sejam aprovadas automaticamente. Sem essa opção, os vídeos ficam na fila para revisão.
5. Os nomes exibidos no frontend seguem a lista canônica do BREED MUSIC. A normalização de variações de ditado, como “Marquin” para M4rkim e “Sete Minutos” para 7 MINUTOZ, não cria artistas extras.

## Ativar GitHub Actions

No repositório GitHub, abra `Settings → Secrets and variables → Actions` e crie:

- `BREED_API_URL`: URL HTTPS do Worker.
- `BREED_INGEST_TOKEN`: mesmo token secreto configurado no Worker.

O workflow `.github/workflows/catalog-audio.yml` roda a cada doze horas e também pode ser disparado manualmente em `Actions`. Ele sincroniza os canais e processa até duas faixas elegíveis por execução. O processamento usa `yt-dlp` e FFmpeg sem cookies, login ou opções de contorno de DRM/acesso; use exclusivamente para conteúdos cobertos pela autorização aplicável.

## Limites do plano gratuito

A infraestrutura foi desenhada para começar sem serviço pago dedicado: GitHub Actions, Cloudflare Workers Free e Supabase Free. Isso não significa recursos ilimitados. O GitHub Free informa 2.000 minutos mensais incluídos para runners padrão em repositórios privados; a rotina configurada roda a cada 12 horas, limita cada job a 15 minutos e processa até duas faixas por rodada. Em repositórios públicos, runners padrão são gratuitos, mas o código fica visível. O Supabase Free informa 1 GB de Storage, 500 MB de banco e 5 GB de egress não-cacheado + 5 GB de egress cacheado; projetos gratuitos podem pausar após uma semana sem atividade. Os arquivos estão limitados a 45 MB por faixa, abaixo do máximo de 50 MB no plano Free. A cota da YouTube Data API também deve ser monitorada. Consulte os limites oficiais antes de ampliar o uso.

## Segurança

- Service-role key e `INGEST_TOKEN` apenas em Cloudflare secrets.
- O token administrativo é digitado no painel e fica apenas em memória durante a sessão.
- Canais começam inativos e sem auto-publicação.
- O Worker não publica faixa que não tenha `rights_approved=true`, artista ativo e `audio_permission_status='written_confirmed'`.
- O pipeline só busca faixas aprovadas e ainda sem arquivo de áudio.

## Testes

Consulte `QA_REPORT.md` para os testes realizados e as integrações que ainda dependem de credenciais reais. Teste online end-to-end exige secrets reais, deploy do Worker, schema aplicado e um canal autorizado ativado. Não compartilhe suas chaves no chat; configure diretamente nos painéis dos serviços.



## Adicionar artistas e músicas pelo próprio BREED MUSIC

1. Abra **Gestão** no site e conecte com o token administrativo.
2. Em **Adicionar artista**, informe o nome e cole o link do canal oficial. Confirme a autorização. Opcionalmente, habilite a aprovação automática dos próximos lançamentos musicais encontrados nesse canal.
3. O site cadastra o artista e faz uma primeira sincronização do canal.
4. Para adicionar uma música específica, escolha o artista, cole o link do vídeo e confirme a autorização daquela faixa. O Worker busca título, capa, data e duração pela YouTube Data API; não é necessário enviar MP3.
5. Faixas aprovadas aparecem no catálogo. Quando não há um arquivo armazenado, o player pode usar a ponte local do ytdlm no computador que está executando o Breed Music.

## Ponte local de áudio (Windows)

O YouTube respondeu `LOGIN_REQUIRED` às requisições feitas pelos servidores de teste do GitHub Actions, inclusive para um vídeo público de benchmark. Por isso, a extração por serviços de datacenter não foi considerada confiável. A ponte local executa o gateway ytdlm no próprio computador do usuário, usando sua conexão residencial normal.

Para instalar, baixe e execute o arquivo `tools/audio-bridge/Instalar-BREED-Audio-Bridge.bat`. Ele baixa o instalador PowerShell do próprio repositório, prepara Node.js portátil na pasta do usuário, instala `@ytdlm/ytdlm`, inicia o gateway em `127.0.0.1:8787` e testa a faixa Itachi lendo alguns bytes em memória. Não cria arquivos MP3 nem envia áudio ao Supabase. Só adiciona a inicialização automática do Windows se o teste passar.

O player faz uma verificação de saúde em `http://127.0.0.1:8787/health` e depois transmite pelo endpoint `/stream`. Na primeira reprodução, o Chrome pode pedir permissão de acesso à rede local/loopback; conceda a permissão ao site BREED MUSIC. Essa solicitação deve acontecer quando você clicar em Play, por exigência de segurança do navegador. O gateway escuta somente em loopback, e o CORS é limitado à origem configurada do site.

**Limitações:** o computador precisa estar ligado, conectado à internet e com a ponte em execução. Se o YouTube também responder `LOGIN_REQUIRED` na conexão residencial, essa faixa não poderá tocar por essa fonte; o instalador informa a falha e não marca o teste como concluído. A ponte local é uma experiência de streaming e não garante que todos os vídeos estejam disponíveis.

As confirmações de autorização do artista e da faixa continuam obrigatórias antes de liberar o streaming no catálogo.
