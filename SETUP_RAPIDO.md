# BREED MUSIC 2.0 — configuração rápida

## 1. Banco
- Faça backup.
- Execute `supabase/schema.sql`.
- Se for substituir o catálogo antigo, execute `supabase/reset_catalog_v2.sql`.
- Preserve o bucket `music-audio` já existente.

## 2. Worker
Na pasta `cloudflare/`, configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `YOUTUBE_API_KEY` e `INGEST_TOKEN` como secrets no Cloudflare. Publique com `npx wrangler deploy`.

## 3. Frontend
Edite `config.js` com a URL do Worker e defina `CATALOG_MODE: "live"`. Publique a raiz desta pasta no Cloudflare Pages ou GitHub Pages.

## 4. GitHub Actions
Adicione `BREED_API_URL` e `BREED_INGEST_TOKEN` em `Settings → Secrets and variables → Actions`. O workflow já está no projeto e tem execução agendada a cada doze horas.

## 5. Canais
Em `Gestão`, conecte e confirme os canais. Ative a automação somente nos artistas cobertos pela autorização correspondente. Marquin fica pendente até confirmar o canal oficial.

## Observação
O player só reproduz faixas que já tenham arquivo publicado no bucket `music-audio`. O catálogo de demonstração não contém músicas em áudio. A configuração das contas e o primeiro teste real de ponta a ponta ainda precisam ser feitos nos seus serviços; este pacote não altera suas contas automaticamente.
