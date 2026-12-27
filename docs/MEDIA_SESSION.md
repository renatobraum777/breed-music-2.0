# Media Session API do BREED MUSIC

## Decisões aprovadas

- Metadados simples: título da música, artista e capa.
- Controles do sistema: reproduzir/pausar, faixa anterior e próxima.
- Escopo: somente o áudio do player principal do BREED MUSIC.
- Compatibilidade: ampla, com detecção de recursos e degradação elegante quando a API não estiver disponível.

## Implementação

A integração reutiliza o elemento `Audio` já controlado pelo player principal em `app.js`. Ela não cria outro player nem inicia uma segunda reprodução.

Quando suportado pelo navegador, `navigator.mediaSession` recebe `MediaMetadata` com título, artista e artwork. O álbum é omitido conforme a decisão de manter metadados simples.

São registrados apenas os handlers `play`, `pause`, `previoustrack` e `nexttrack`. Handlers de busca (`seekto`, `seekbackward` e `seekforward`) são removidos/não registrados; a integração também não publica a linha do tempo por `setPositionState`.

VOICE e SOUNDTRACK não devem registrar nem substituir a sessão de mídia principal. Se forem adicionados futuramente, deverão manter reprodução e controles independentes, sem assumir `navigator.mediaSession`.

## Compatibilidade e fallback

A integração verifica a existência de `navigator.mediaSession`, `setActionHandler` e `MediaMetadata`, e protege chamadas que podem não ser suportadas pelo navegador. A ausência da API não impede o funcionamento do player interno.

A validação manual deverá priorizar Chrome e Edge no Windows e Chrome no Android, além de verificar que outros navegadores sem suporte continuam reproduzindo normalmente.

## Fora do escopo

- Controles de avanço/retrocesso e busca pela linha do tempo.
- Metadados de álbum.
- Controle de VOICE ou SOUNDTRACK pela sessão do sistema.
- Criação de um segundo elemento de áudio.
