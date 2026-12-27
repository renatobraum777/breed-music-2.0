# Recursos do Multiverso e do player

Esta etapa foi adicionada à PR #21 sem substituir os módulos anteriores.

## AniList

- Consulta GraphQL sob demanda ao abrir o dossiê de um personagem já presente nos cards do Multiverso.
- A busca usa o nome do personagem e solicita somente dados de personagem e obras de anime relacionadas.
- A resposta fica em memória durante a sessão; não há coleta em massa nem espelhamento do catálogo AniList.
- A arte principal já aprovada pelo BREED permanece intacta. A imagem AniList, quando disponível, aparece apenas como referência complementar.
- Dubladores não são consultados nem exibidos.
- A API pode limitar ou ficar indisponível; nesses casos, o dossiê local continua funcional.

## Dossiê expandido

O modal atual ganhou as categorias OVERVIEW, PROFILE, ABILITIES, EQUIPMENT, STATUS, RELATIONSHIPS, QUOTES e SOUNDTRACK. VOICE aparece somente quando há pelo menos uma gravação cadastrada para o personagem.

Equipamentos e relações iniciais foram cadastrados editorialmente para os 18 personagens existentes. Campos ainda sem dados mostram um estado vazio, em vez de inventar atributos ou frases. Qualquer futuro ranking de STATUS deve ser identificado como avaliação editorial BREED, nunca como estatística oficial.

## VOICE

A aba VOICE permanece visível em todos os dossiês, mas a biblioteca está intencionalmente vazia nesta etapa. Nenhum áudio externo ou URL provisória é carregado. O estado vazio informa que ainda não há gravações verificadas cadastradas.

Quando a curadoria for retomada, os clipes serão adicionados em `breed-character-voice.js` após conferência de idioma, conteúdo e reprodução. A prioridade será áudio original em japonês e, quando disponível, português brasileiro. A interface continuará limitada a oito gravações por personagem e usará elementos de áudio independentes do player musical.


## SOUNDTRACK

A seção usa embeds oficiais do Spotify dentro do dossiê, sem abrir uma janela separada do serviço. O usuário escolhe uma faixa na lista do próprio card; o embed carrega essa música e mantém seus controles de reprodução. Os botões anterior/próxima percorrem a seleção, e o player não assume nem interrompe a sessão musical principal do BREED.

O catálogo atual tem seleções para os oito animes dos personagens cadastrados: Jujutsu Kaisen, Attack on Titan, Berserk, Chainsaw Man, Demon Slayer, Bleach, One Piece e Nanatsu no Taizai. A lista tem até três faixas por anime; algumas franquias ainda têm menos de três enquanto a curadoria é ampliada. Cada ID foi conferido por título e artista nas páginas públicas do Spotify antes de entrar no catálogo. Algumas seleções estão identificadas explicitamente como cover/versão alternativa.

O Spotify pode exigir interação do usuário e/ou uma conta compatível para reprodução integral. Não há promessa de autoplay ao abrir o dossiê. A seleção inicial é carregada no embed, mas a reprodução começa quando o usuário aperta play.

## Sleep Timer

- Presets de 15, 30, 45 e 60 minutos.
- Opção de pausar ao fim da faixa atual.
- Cancelamento do temporizador.
- Atua somente sobre o áudio do player principal.
- Não interfere em VOICE nem em outras fontes independentes.

## Shuffle por vibe

As categorias são inferidas automaticamente por palavras-chave do título e artista, com suporte a descrição/tags se esses campos forem fornecidos no futuro. Uma faixa pode pertencer a mais de uma vibe. A fila inclui somente faixas publicadas com áudio reproduzível; o shuffle cria uma ordem aleatória e entrega a reprodução ao player principal.

A classificação atual é heurística de metadados, não análise acústica do arquivo. Categorias e regras podem ser refinadas depois.

## Limitações desta entrega

- VOICE: player independente e clipes diretos cadastrados para Gojo, Denji, Inosuke, Megumi, Aizen e Ichigo; ampliar a biblioteca e validar a estabilidade das fontes.
- SOUNDTRACK: embeds Spotify e seleção de faixas dentro do dossiê para os oito animes; parte dos animes ainda tem menos de três seleções.
- Dossiês: categorias implementadas; status e citações permanecem vazios até revisão editorial específica.
