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

O registro está em \`breed-character-voice.js\`, no objeto global \`BREED_CHARACTER_VOICE\`. Cada item pode conter:

- \`src\`: URL HTTPS do áudio;
- \`title\`: nome curto da gravação;
- \`language\`: por exemplo, \`ja\` ou \`pt-BR\`;
- \`kind\`: por exemplo, \`frase\`, \`risada\`, \`combate\` ou \`reação\`.

Exemplo de estrutura (não é um áudio real):

\`\`\`js
window.BREED_CHARACTER_VOICE = {
  gojo: [
    { src: "https://exemplo.invalid/gojo-01.mp3", title: "Reação", language: "ja", kind: "reação" }
  ]
};
\`\`\`

A interface limita a oito gravações por personagem e usa elementos de áudio independentes do player musical. O repositório ainda não contém gravações de personagens: por isso, VOICE permanece oculto até que arquivos verificáveis e apropriados sejam adicionados. Nenhum áudio foi inventado ou copiado de soundboards.

## SOUNDTRACK

A categoria usa embeds oficiais do Spotify quando há IDs de faixas confirmadas, com controles anterior/próxima entre as seleções e play/pause dentro do próprio embed. Há seleções verificadas para Jujutsu Kaisen, Attack on Titan, Berserk, Chainsaw Man, Demon Slayer e Bleach. Para One Piece e Nanatsu no Taizai, e para ampliar a seleção dos demais animes, permanecem atalhos de busca Spotify até a confirmação de IDs adequados. O embed é visível e compacto; não usa YouTube IFrame e não interfere no player principal.

A integração usa o embed oficial de 152 px recomendado pelo Spotify. Pré-visualizações do iTunes não foram usadas: a documentação da Apple restringe os previews promocionais ao contexto de promoção de conteúdo da loja, não ao uso como entretenimento independente.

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

- VOICE: estrutura e player independente implementados, mas sem arquivos de áudio reais no repositório.
- SOUNDTRACK: embeds Spotify e navegação entre faixas implementados para os animes com IDs confirmados; os demais ainda exibem links de pesquisa.
- Dossiês: categorias implementadas; status e citações permanecem vazios até revisão editorial específica.
