# Pipeline de áudio autorizado

O pipeline é dividido em duas fases:

1. Cloudflare Worker / YouTube Data API: descobre os uploads dos canais ativos e grava apenas metadados como candidatos no Supabase.
2. GitHub Actions: consulta a fila de faixas aprovadas, processa somente as elegíveis para áudio e envia o MP3 ao endpoint seguro `/api/admin/ingest`.

A autorização informada pelo proprietário é tratada como premissa de configuração. O sistema, por segurança, começa com canais inativos e auto-publicação desativada. A pessoa administradora precisa ativar cada artista; pode aprovar cada faixa manualmente ou ativar aprovação automática por canal. O classificador inicial usa categoria do YouTube, duração e termos do título; ele é heurístico, não um modelo de IA e pode errar. A revisão manual continua disponível.

O pipeline `automation/run_pipeline.py` executa `yt-dlp` e FFmpeg no runner do GitHub para adquirir apenas o fluxo de áudio e convertê-lo em MP3. Não usa cookies de conta, login, bypass de DRM, paywall ou controles de acesso. Conteúdo não acessível para o processamento falha sem publicação. O script não recebe credenciais de usuário do YouTube.

O Worker valida novamente:
- `rights_approved=true` na faixa;
- artista ativo;
- `audio_permission_status='written_confirmed'`;
- arquivo com tipo de áudio permitido;
- tamanho até 45 MB.

Depois grava no bucket `music-audio`, atualiza a faixa para `published` e registra proveniência em `ingestion_audit`.

## Cota e confiabilidade

GitHub Actions gratuito tem cota mensal, não é um servidor 24/7. A execução é programada a cada doze horas e processa até duas faixas por rodada. O início de um job agendado pode atrasar em períodos de demanda. Supabase Free também tem limite de espaço e transferência. Se a cota for excedida, o processamento para até a cota renovar ou o usuário optar por um plano diferente.
