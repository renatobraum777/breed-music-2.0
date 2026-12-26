# Executar a coleta do Letras pela rede local

## Por que existe este fluxo

A execução em GitHub-hosted runners recebeu HTTP 403 em todas as 236 páginas testadas. O coletor não deve tentar contornar esse bloqueio com proxies ou disfarce de identidade. O workflow **BREED MUSIC lyrics automation** executa o mesmo coletor em um runner instalado no próprio PC do proprietário do BREED MUSIC, usando a conexão normal da máquina.

## Preparação única (Windows)

1. Abra o repositório `renatobraum777/breed-music-2.0` no GitHub.
2. Entre em **Settings → Actions → Runners → New self-hosted runner**.
3. Selecione **Windows** e **x64**.
4. Siga os comandos de instalação exibidos pelo próprio GitHub em uma pasta como `C:\\actions-runner`. O token de registro exibido é temporário; não o envie em mensagens nem o coloque no repositório.
5. Durante a configuração, adicione o rótulo personalizado `breed-music`, mantendo os rótulos padrão `self-hosted`, `Windows` e `X64`.
6. Mantenha o runner ativo no PC. Para o primeiro teste, execute `run.cmd` no terminal do runner. Depois, se desejar, configure-o como serviço seguindo as instruções oficiais do GitHub.

**Segurança:** instale esse runner somente em um computador que você controla e mantenha-o vinculado apenas a este repositório. Não execute workflows de pull requests de terceiros nesse runner. O workflow deste projeto é disparado manualmente ou após atualização da branch de automação e usa o segredo `BREED_INGEST_TOKEN` já guardado nas GitHub Actions Secrets; o valor nunca é exibido nem gravado no lote.

## Executar a coleta

Depois que o PR #18 estiver integrado à branch padrão e o runner aparecer como **Idle** em Settings → Actions → Runners:

1. Abra **Actions → BREED MUSIC lyrics automation**.
2. Clique em **Run workflow**.
3. Use o limite padrão de 500 para verificar todo o catálogo publicado.
4. Acompanhe as etapas **Collect Letras pages into drafts** e **Import collected drafts**.

A coleta é sequencial, respeita intervalo de 1,4 s e cria apenas rascunhos. O importador envia lotes de até 25. A etapa não publica letras automaticamente; a revisão administrativa continua necessária.

## Resultado esperado e limites

- Se o acesso local ao Letras responder 200, as páginas com correspondência exata de artista e título viram rascunhos no Supabase.
- Se o Letras também responder 403 a partir da rede local, o fluxo para de ser repetido às cegas: será necessário usar o método técnico de acesso/exportação fornecido pelo titular.
- Faixas sem página correspondente ou com slug diferente permanecem no relatório, sem associação aproximada.
- As letras coletadas são estáticas. Timestamps e sincronização com áudio continuam sendo uma etapa separada.
