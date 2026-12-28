# Letras no BREED MUSIC 2.0 — arquitetura v2

## Objetivos e limites

1. O player consulta somente o cache revisado do Supabase. Nunca busca letras em provedores durante a reprodução.
2. O Supabase é a fonte única de verdade das letras que o BREED MUSIC publica.
3. A representação sincronizada canônica é synced_lines: JSONB com { "t": milissegundos, "line": texto }. LRC é aceito na entrada e convertido para esse formato.
4. Todo conteúdo importado começa em review_status = 'draft'. A entrega pública exige revisão verified.
5. Falhas temporárias, ausência de correspondência e rejeição editorial são estados diferentes.
6. Coletores e ferramentas de descoberta ficam fora do player e executam em lotes pequenos.
7. O conteúdo de uma fonte não herda automaticamente direitos concedidos para outra fonte.

## Configuração do Cloudflare Workers Builds

O Worker da API usa `cloudflare/wrangler.toml`, cujo nome é `breed-music-api`. O Worker estático do site usa o `wrangler.toml` da raiz, cujo nome é `breed-music-2-0`. No Cloudflare, cada projeto precisa usar a raiz correspondente ao seu Wrangler; o nome do Worker no painel deve coincidir com o campo `name` da configuração encontrada nessa raiz.

Para o projeto **breed-music-api**, em Workers & Pages → breed-music-api → Settings → Builds, configure:
- Root directory: `/cloudflare/`
- Build command: `npm run build`
- Deploy command: `npm run deploy`
- Preview command: `npm run preview`

O projeto da API não deve usar a raiz `/`, pois ela contém o Wrangler do site estático (`breed-music-2-0`). O diretório `cloudflare - Copia` é apenas um espelho de compatibilidade; a raiz canônica é `/cloudflare`. Essas opções de Git/CI são armazenadas pelo Cloudflare Workers Builds e não podem ser corrigidas apenas editando o Wrangler ou o código do repositório.

### Token administrativo compartilhado

O segredo `INGEST_TOKEN` do Worker Cloudflare e o segredo `BREED_INGEST_TOKEN` do GitHub Actions precisam ter exatamente o mesmo valor e pelo menos 24 caracteres. O pipeline de áudio existente já valida esse tamanho mínimo; o fluxo de letras e o Worker agora também o exigem. Ao trocar o token, atualize os dois segredos, sem publicar o valor no repositório, em comentários ou no chat.

## Componentes

### 1. Diagnóstico de Letras.mus.br

scripts/lyrics-source-probe.mjs faz um diagnóstico estrutural de uma única página:

- URL: faz uma única requisição HTTPS para letras.mus.br com User-Agent identificado.
- Arquivo local: analisa HTML salvo, sem requisições de rede e sem executar scripts.

Comandos:

    node scripts/lyrics-source-probe.mjs "https://www.letras.mus.br/ARTISTA/MUSICA/"
    node scripts/lyrics-source-probe.mjs --html ./pagina-salva.html

A ferramenta lista scripts referenciados, marcadores estruturais e possíveis URLs/endpoints encontrados no HTML. Esses itens são pistas para inspeção, não uma API presumidamente estável. O probe não percorre páginas, não baixa letras e não escreve no banco.

### 2. Adaptador HTML do Letras.mus.br

scripts/letras-adapter.mjs transforma um HTML salvo da página autorizada em um lote JSON compatível com scripts/lyrics-import.mjs. Ele é offline: não faz chamadas HTTP, não executa JavaScript da página e não escreve no banco. Procura blocos inequívocos em atributos/estruturas de letra conhecidos. O seletor `.lyric-original` foi confirmado no HTML real da página piloto M4RKIM – New Gen (Blue Lock), e tem prioridade; também são aceitos data-lyrics-container, itemprop=lyrics, cnt-letra e classes/IDs alternativos, além de JSON-LD com a propriedade lyrics. O adaptador remove o bloco auxiliar `.viewFractions`, preserva as quebras `<br>` e separa parágrafos `<p>`. Se houver ambiguidade ou nenhum bloco compatível, falha sem produzir registro.

Exemplo:

    node scripts/letras-adapter.mjs \\
      --html ./new-gen-blue-lock.html \\
      --song-id UUID-DA-FAIXA \\
      --url "https://www.letras.mus.br/m4rkim/new-gen-blue-lock/" \\
      --artist "M4RKIM" \\
      --title "New Gen (Blue Lock)" \\
      --output ./new-gen-draft.json

O resultado inclui apenas lyrics_plain, source_name, source_url, source_record_id e metadados de diagnóstico. A importação continua separada, em dry-run por padrão; quando aplicada, o Worker cria draft. O adaptador não inventa timestamps nem converte texto estático em letra sincronizada. A lista de seletores ainda precisa ser validada contra o HTML atual da página piloto antes de ser considerada pronta para ingestão em lote.

### 3. Rota legada de leitura do Letras.mus.br (fora do fluxo padrão)

O Worker expõe `POST /api/admin/lyrics/source-read`, protegido pelo mesmo Bearer `INGEST_TOKEN` da ingestão administrativa. O corpo contém `song_id` e `source_url`. A rota:

- aceita somente HTTPS em `letras.mus.br` ou `www.letras.mus.br`;
- valida que a faixa exista, esteja publicada, tenha `rights_approved = true` e que o artista do primeiro segmento da URL corresponda ao artista cadastrado;
- faz uma única leitura da página (com no máximo um redirecionamento para o mesmo domínio), User-Agent identificado, timeout de 12 segundos e limite de 15 MB;
- extrai `.lyric-original`, remove `.viewFractions`, preserva `<br>` e parágrafos e encaminha o resultado ao importador existente;
- cria somente `review_status = 'draft'`. Não cria timestamps nem publica a letra.

Exemplo de corpo JSON:

    {
      "song_id": "UUID-DA-FAIXA",
      "source_url": "https://www.letras.mus.br/m4rkim/new-gen-blue-lock/"
    }

A rota não é um proxy aberto: exige autenticação administrativa e restringe host, faixa e artista. Se o Letras bloquear a requisição do Worker, a rota retorna diagnóstico de falha sem criar um registro.

Esta rota permanece no Worker por compatibilidade com registros e fluxos antigos, mas a interface atual de Gestão não a utiliza mais. O acesso ao Letras.mus.br foi retirado do fluxo padrão após respostas HTTP 403. A automação atual consulta o LRCLIB; a Gestão mantém apenas a correção/importação manual de LRC ou texto estático.

Como as páginas de letras fornecem texto sem timestamps, a Gestão também oferece um sincronizador manual para rascunhos vinculados a uma faixa com áudio reproduzível: o administrador reproduz o áudio, marca cada linha no instante em que ela começa, corrige marcações individuais quando necessário e salva `synced_lines` como rascunho. A rotina valida que todas as linhas tenham tempos, que sigam a ordem do texto e que não ultrapassem a duração do áudio. O ajuste fino `offset_ms` é mantido. Isso gera timestamps medidos no áudio real, sem inventar tempos ou depender de outro provedor. Faixas sem áudio continuam podendo exibir texto estático, mas não mostram a ferramenta de sincronização.

### 3. Descoberta de candidatos no LRCLIB

scripts/lrclib-discover.mjs usa exclusivamente GET /api/v2/search do LRCLIB para comparar metadados (título, artista, álbum e duração quando disponível).

Exemplo de entrada:

    {
      "records": [
        {
          "song_id": "UUID-DA-FAIXA",
          "title": "Nome da música",
          "artist": "Nome do artista",
          "duration_seconds": 214,
          "album": "Álbum (opcional)"
        }
      ]
    }

Execução:

    node scripts/lrclib-discover.mjs ./catalog-pilot.json --output=./lrclib-candidates.json

A busca é sequencial, identifica o cliente no User-Agent, aplica intervalo configurável entre 700 e 1200 ms (padrão 750 ms) para permanecer abaixo do limite conservador do cliente identificado e respeita Retry-After em respostas 429/503, com jitter. A comparação normaliza caixa, acentos e pontuação, mas preserva marcadores de versão relevantes (Live, Remix, Acoustic, Instrumental, Sped Up, Slowed, Reverb, Remaster etc.). Quando as duas durações existem, uma diferença superior a dois segundos elimina o candidato.

**Importante:** a API v2 beta retorna somente metadados e indicadores de disponibilidade. O descobridor não baixa texto. A segunda etapa `scripts/lrclib-fetch.mjs` chama `GET /api/get/{id}` somente para um candidato único com título e artista normalizados exatamente iguais. Quando o catálogo BREED possui duração, ela também exige diferença de até dois segundos. Quando a duração está ausente no catálogo, exige um único candidato exato e compara a duração do resultado de busca LRCLIB com a duração retornada pelo endpoint de detalhe (diferença máxima de dois segundos). Se houver versões/candidatos duplicados, duração ausente na fonte ou divergência, a faixa fica fora da importação. A documentação e o contrato do endpoint beta podem mudar: https://lrclib.net/docs

A importação de registros do LRCLIB não exige uma variável adicional de ambiente. O fluxo mantém as validações de administrador, faixa publicada e aprovada no catálogo, origem HTTPS permitida, formato do conteúdo e revisão editorial antes da exibição pública. A equipe do BREED MUSIC é responsável por garantir que cada letra selecionada esteja autorizada para o uso pretendido.

O endpoint administrativo autenticado `GET /api/admin/lyrics/catalog` fornece ao coletor somente ID interno, título, artista e duração (quando cadastrada) de faixas publicadas com aprovação de direitos. O catálogo atual pode ter duração ausente; nesse caso a rotina aplica a validação substituta descrita acima, sem gravar ou inventar a duração da música no Supabase. Ele não consulta a tabela de letras nem retorna texto. O workflow `.github/workflows/lyrics-discovery.yml` usa os segredos já empregados pelo pipeline de áudio (`BREED_API_URL` e `BREED_INGEST_TOKEN`), executa a descoberta, busca o conteúdo apenas para correspondências exatas e importa o resultado como rascunho no Supabase. O relatório publicado como artefato contém metadados e estados, não o texto das letras. A execução é manual ou semanal. Nada é publicado automaticamente no player.

### 4. Importação e revisão

scripts/lyrics-import.mjs importa JSON normalizado em lotes de até 25 registros, com intervalo de 1,5 s. O modo padrão é dry-run. Só envia dados com --apply. O workflow LRCLIB executa primeiro a simulação e depois importa correspondências exatas como `draft`; a aprovação continua sendo feita pela fila administrativa, nunca por pontuação automática.

A área Gestão oferece a fila de rascunhos abastecida pelo pipeline LRCLIB e um formulário de correção/importação manual de LRC ou texto estático. A interface não apresenta mais um campo de URL do Letras.mus.br. O pipeline LRCLIB abastece a fila somente com correspondências estritas, sem marcar `review_status = verified`. Um passo opcional sincroniza texto estático usando o áudio da própria faixa e marcações manuais por linha. O formulário manual registra a fonte/crédito informado, usando “Edição manual BREED MUSIC” como padrão, sem atribuir indevidamente texto manual a Letras.mus.br. Depois de salvar, os rascunhos ficam numa fila consultada no Worker por rota administrativa autenticada; a prévia e o link da fonte continuam acessíveis mesmo após atualizar a página. O carregamento das três áreas administrativas é independente: uma falha na fila de letras não impede a exibição dos artistas e das músicas pendentes. O formulário:

- associa o texto a uma faixa publicada;
- aceita um ajuste de sincronização em milissegundos;
- guarda o material como rascunho;
- apresenta uma prévia para conferência;
- só libera a letra depois de uma confirmação explícita de revisão.

O token administrativo continua somente na memória da página; não é gravado em localStorage ou embutido no JavaScript público. A validação do importador agora também faz o workflow falhar quando um lote retorna rejeições parciais, em vez de marcar a execução como integralmente concluída.

Exemplo de lote normalizado:

    {
      "records": [
        {
          "song_id": "UUID-DA-FAIXA",
          "lyrics_lrc": "[00:12.50] Primeira linha\n[00:18.40] Segunda linha",
          "offset_ms": 120,
          "source_name": "Edição manual BREED MUSIC",
          "language": "pt"
        }
      ]
    }

Também são aceitos lyrics_plain ou synced_lines. Nunca envie review_status para forçar aprovação. Registros já verificados ou rejeitados são protegidos contra sobrescrita pelo importador; para substituir conteúdo, retorne explicitamente a revisão para rascunho.

### Arquivos de migração e histórico Supabase

Os nomes dos arquivos de migração usam os mesmos identificadores de versão já registrados no projeto:

- `20261226151721_create_song_lyrics_cache.sql`
- `20261226155805_song_lyrics_v1_normalized_schema.sql`
- `20261226160056_song_lyrics_v1_index_cleanup.sql`
- `20261226161408_song_lyrics_v2_versioning.sql`

Essas versões já foram aplicadas no projeto Supabase principal e confirmadas no histórico `supabase_migrations.schema_migrations`. Os arquivos ficam no repositório para reproduzir a evolução do schema em ambientes novos; não devem ser reaplicados manualmente no projeto já provisionado.

### 5. Modelo Supabase

public.song_lyrics mantém uma linha por song_id. catalog_key é gerada a partir do UUID interno da faixa.

Campos relevantes:

- lyrics_plain: letra sem sincronização.
- synced_lines: array JSONB de { t: milissegundos, line: texto }.
- offset_ms: ajuste global entre -30000 e +30000 ms. Positivo desloca a exibição para mais tarde; negativo adianta.
- schema_version: versão do formato canônico dos dados.
- version_hash: SHA-256 do conteúdo canônico, versão de schema e offset.
- fetch_status: pending, found, not_found, instrumental, temporary_error ou permanent_error.
- review_status: draft, verified ou rejected.
- match_confidence: pontuação de correspondência entre 0 e 1, que nunca basta isoladamente para publicar.
- source_name, source_url, source_record_id, attribution, language, fetched_at, retry_after, last_error.

A política RLS permite SELECT público somente para registros verificados, encontrados/instrumentais, ligados a uma música publicada com rights_approved = true. Escrita é reservada ao Worker com service_role.

### 6. Player, cache e sincronização

GET /api/lyrics/:songId é somente leitura e confirma novamente que a faixa está publicada e aprovada antes de consultar letras, pois o Worker usa service_role e ignora RLS.

Para letras verificadas, a rota devolve ETag baseado em version_hash e exige revalidação. O navegador envia If-None-Match; conteúdo igual responde 304 e conteúdo alterado retorna nova versão e novo ETag. A chave local passou para v2, o TTL local é de até uma hora, mas o player revalida ao carregar a faixa, então o TTL não é usado como prova de atualidade. Respostas 403/404/410 apagam imediatamente a cópia local; erros de rede mantêm a última cópia somente até ela expirar. Respostas sem letra não ficam em cache local.

O player exibe estados distintos: carregando, sincronizada, texto estático, instrumental, indisponível, erro e cópia local desatualizada. Estados internos de rascunho/rejeição não são expostos na rota pública.

Para sincronização:

- A linha fica ativa quando audio.currentTime * 1000 >= t + offset_ms.
- Clicar numa linha sincronizada posiciona o áudio naquele ponto.
- A rolagem automática pausa quando a pessoa interage com a área da letra e oferece “Voltar para a linha atual”.
- requestAnimationFrame roda somente enquanto o áudio está tocando e o player expandido está aberto; a linha ativa é localizada por busca binária, evitando percorrer a letra inteira a cada quadro.
- timeupdate continua atualizando os controles de progresso e a Media Session.

## Falhas e retentativas

- Erros de rede, timeout, HTTP 429 e 5xx são falhas operacionais; não devem virar not_found.
- not_found só pode ser gravado após uma resposta válida da fonte que indique ausência.
- last_error descreve a falha sem apagar uma coleta válida anterior.
- retry_after controla a próxima tentativa de coleta.
- A rota pública do player não consulta provedores externos e não dispara coleta.

## Piloto e sequência recomendada

1. Publicar a versão do Worker que contém o endpoint autenticado de catálogo metadata-only.
2. Executar a descoberta LRCLIB para o catálogo publicado e revisar candidatos por título, artista, versão e duração.
3. Buscar conteúdo somente para correspondências únicas e exatas; preparar importação em lotes de até 25 registros.
4. Conferir cada rascunho na Gestão e, quando necessário, ajustar timestamps usando o áudio real.
5. Liberar letras verificadas e testar no player o clique para seek, pausa de rolagem, retorno à linha atual, cache/ETag e estados de erro.

Nenhuma faixa ou letra é publicada automaticamente por uma correspondência aproximada.
