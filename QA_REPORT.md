# BREED MUSIC 2.0 — relatório de QA

Data: 22/12/2026

## Resultado da validação local

| Verificação | Resultado | Observação |
|---|---|---|
| Sintaxe de `app.js` | Aprovada | `node --check` |
| Sintaxe de `artists.seed.js`, `catalog.seed.js` e `config.js` | Aprovada | `node --check` |
| Compilação TypeScript do Cloudflare Worker | Aprovada | `tsc --noEmit` e compilação para os testes simulados |
| Sintaxe Python do pipeline | Aprovada | `py_compile` |
| Workflow do GitHub Actions | Aprovado | YAML parseado |
| HTML | Aprovado | 25 IDs únicos e referências locais válidas |
| CSS | Aprovado | 277 regras parseadas sem erro sintático |
| API Worker com mocks | Aprovada | Health, catálogo, fila autenticada e ingestão simulada no Supabase |
| Segurança da fila | Aprovada | Uma faixa-semente sem vídeo oficial não pode ser aprovada |
| Cadastro de artista | Aprovado | Endpoint cria artista como inativo e com autorização pendente |
| Remoção do artista solicitado | Aprovada | Não aparece na lista de artistas ou faixas do pacote |
| Diretório inicial | Aprovado | Henrique Mendonça, M4rkim, Basara e Marquin |

## Limites que permanecem

- Não houve deploy nas contas reais do usuário. As chaves e tokens não foram fornecidos nem inseridos no pacote.
- Não houve teste real da YouTube Data API nem leitura de canais com uma chave do usuário.
- Não houve execução real de `yt-dlp` contra um vídeo autorizado. O executável não está instalado neste ambiente; o GitHub Actions o instala ao executar o workflow.
- Não houve upload real no bucket Supabase do usuário. O teste de ingestão foi simulado com respostas mockadas.
- Não houve reprodução de uma faixa real no navegador. O player HTML5 está ligado ao `audio_url` retornado pela API, mas o catálogo inicial não contém arquivos de áudio. As 15 faixas iniciais são metadados para reconciliação, não MP3.
- A inspeção visual end-to-end em navegador não foi concluída neste ambiente; a execução do Chromium foi bloqueada pela política do ambiente de teste.
- O classificador inicial é heurístico (categoria, título, duração e termos excluídos), não um modelo de IA. Pode exigir revisão humana para evitar falsos positivos.
- Os títulos iniciais são referências para reconciliar com os canais; não são confirmação de que o vídeo correspondente já foi encontrado nem de que existe áudio armazenado.

## Antes de declarar produção

1. Fazer backup do banco antes de executar `supabase/reset_catalog_v2.sql` (opcional, mas destrutivo para os registros antigos das tabelas de catálogo).
2. Executar `supabase/schema.sql` e confirmar que o bucket existente `music-audio` está público para leitura.
3. Publicar o Cloudflare Worker e configurar seus secrets.
4. Configurar `config.js` com a URL do Worker.
5. Conectar o GitHub e criar os dois Actions secrets descritos no README.
6. Confirmar canais oficiais e habilitar somente os artistas cobertos pela autorização aplicável.
7. Executar uma sincronização, revisar/aprovar uma faixa e testar a ingestão de uma faixa autorizada.
8. Confirmar que a faixa aparece no catálogo e toca no navegador em desktop e celular.

**Conclusão:** a base de código e os fluxos simulados passaram pelas verificações realizadas. O pacote é uma versão de desenvolvimento pronta para configuração, não um serviço já publicado e com músicas reais tocando. A validação de ponta a ponta depende das contas e credenciais externas.


---

## Revisão BREED MUSIC refresh — 25/12/2026

Escopo realizado na branch `breed-refresh-2026`:

- Diretório frontend substituído por 19 nomes canônicos.
- Catálogo local de demonstração limpo; a fonte de faixas continua sendo `/api/catalog` no Worker e o Supabase.
- Normalização de variações de ditado atualizada para reduzir perfis duplicados.
- Página de artistas usa avatares retornados pelo Worker e, como alternativa, miniaturas de faixas públicas.
- Catálogo do Worker retorna miniatura oficial quando existe `source_video_id`.
- Dock/elementos visíveis de reprodução do YouTube removidos do layout principal.
- Player expandido adicionado sem criar uma segunda instância de áudio.
- Imagem enviada pelo usuário (Luffy Gear 5) aplicada ao destaque principal com animação CSS discreta.
- Vídeo MP4 enviado pelo usuário não foi incorporado: os quadros não puderam ser inspecionados para confirmar que mostram um personagem de anime, então foi mantido fora do site.

### Verificações desta revisão

| Verificação | Resultado | Observação |
|---|---|---|
| Sintaxe JavaScript de `app.js`, `artists.seed.js`, `catalog.seed.js` e `config.js` | Aprovada | Compilação sintática no runtime JavaScript |
| HTML | Verificação estrutural básica aprovada | Nova folha CSS presente; scripts antigos e dock YouTube removidos; player expandido presente |
| CSS | Verificação estrutural básica aprovada | Chaves balanceadas |
| Catálogo local | Aprovado | `BREED_SEED` vazio; faixas reais continuam vindo da API |
| Banco Supabase e Storage | Não alterados | Nenhum registro ou arquivo foi apagado |
| Teste visual em navegador | Pendente | Não foi possível executar navegador nesta sessão |
| Compilação/bundle do Worker | Aprovada | GitHub Actions run `51831234300`; `wrangler deploy --dry-run` concluiu com sucesso, sem publicar |
| Teste real de avatares, capas e áudio | Pendente | Depende da versão publicada do Worker, da API do YouTube e dos registros reais no Supabase |
| Teste visual em navegador | Pendente | Não foi possível executar navegador nesta sessão |
| Deploy | Não executado | Alterações permanecem isoladas na branch `breed-refresh-2026` |

A branch principal `main` não foi alterada por esta revisão. O reset SQL destrutivo não foi executado.


### Ajustes finais após o primeiro QA

- Corrigido o caminho do arquivo do Luffy: o conteúdo é WebP, então foi adicionada a cópia `assets/luffy-gear-5.webp` e o hero passou a usar a extensão correta. O arquivo original enviado ao repositório foi mantido.
- Corrigido o uso de `querySelectorAll` para atualizar os controles duplicados do player compacto e expandido.
- A reprodução iniciada por um card abre o player expandido automaticamente.
- Os controles de progresso, volume, favorito, anterior/próxima, aleatório e repetir continuam compartilhando a mesma instância de áudio.
- Verificação estática final: JavaScript principal e seeds passaram; 19 artistas foram encontrados; seed local vazio; HTML referencia a nova folha visual; CSS com chaves balanceadas; Worker mantém rota de áudio e sincronização de uploads.
- O workflow do Worker foi executado com sucesso como dry-run; não houve deploy real.
