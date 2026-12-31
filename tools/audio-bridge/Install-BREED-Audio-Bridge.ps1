$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$siteOrigin = 'https://breed-music-2-0.renatobraum128.workers.dev'
$port = 8787
$root = Join-Path $env:LOCALAPPDATA 'BREED-Audio-Bridge'
$nodeVersion = '22.24.0'
$nodeFolder = "node-v$nodeVersion-win-x64"
$nodeHome = Join-Path $root $nodeFolder
$nodeExe = Join-Path $nodeHome 'node.exe'
$npmCmd = Join-Path $nodeHome 'npm.cmd'
$cli = Join-Path $root 'node_modules\@ytdlm\ytdlm\bin\ytdlm.js'
$healthUrl = "http://127.0.0.1:$port/health"
$outLog = Join-Path $root 'gateway.out.log'
$errLog = Join-Path $root 'gateway.err.log'

function Step([string]$message) {
  Write-Host ""
  Write-Host "BREED MUSIC > $message" -ForegroundColor Cyan
}
function Get-Health {
  try { return Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3 -Method Get } catch { return $null }
}

try {
  New-Item -ItemType Directory -Path $root -Force | Out-Null

  Step 'Preparando Node.js portatil. Nada e instalado globalmente no Windows.'
  if (-not (Test-Path $nodeExe)) {
    $zip = Join-Path $root "$nodeFolder.zip"
    Invoke-WebRequest -Uri "https://nodejs.org/dist/v$nodeVersion/$nodeFolder.zip" -OutFile $zip -UseBasicParsing
    Expand-Archive -LiteralPath $zip -DestinationPath $root -Force
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
  }
  if (-not (Test-Path $nodeExe) -or -not (Test-Path $npmCmd)) {
    throw 'Nao consegui preparar o Node.js portatil. Verifique a conexao e tente novamente.'
  }

  Step 'Instalando ytdlm (uma unica vez).'
  if (-not (Test-Path $cli)) {
    Push-Location $root
    try {
      & $npmCmd install --no-save --no-audit --no-fund '@ytdlm/ytdlm@1.4.0'
      if ($LASTEXITCODE -ne 0) { throw 'O npm nao conseguiu instalar ytdlm.' }
    } finally { Pop-Location }
  }
  if (-not (Test-Path $cli)) { throw 'O executavel do ytdlm nao foi encontrado apos a instalacao.' }

  Step 'Iniciando o servidor somente em 127.0.0.1.'
  $env:YTDLM_CORS_ORIGIN = $siteOrigin
  $health = Get-Health
  if (-not ($health -and $health.service -eq 'ytdlm')) {
    $arguments = '"' + $cli + '" serve --host 127.0.0.1 --port ' + $port
    Start-Process -FilePath $nodeExe -ArgumentList $arguments -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog | Out-Null
  }

  $health = $null
  for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Seconds 1
    $health = Get-Health
    if ($health -and $health.service -eq 'ytdlm') { break }
  }
  if (-not ($health -and $health.service -eq 'ytdlm')) {
    $details = ''
    if (Test-Path $errLog) { $details = Get-Content $errLog -Tail 20 | Out-String }
    throw "A ponte local nao iniciou. $details"
  }

  Write-Host 'Ponte local ativa: http://127.0.0.1:8787' -ForegroundColor Green
  Step 'Testando a musica Itachi do TK RAPS. O teste le poucos bytes em memoria e nao cria MP3.'
  $testCode = @'
const id = "Mqf03wshWmU";
const url = "http://127.0.0.1:8787/stream?v=" + id + "&guest=1&smooth=1";
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 25000);
try {
  const response = await fetch(url, { signal: controller.signal });
  console.log("Gateway HTTP:", response.status);
  console.log("Formato:", response.headers.get("content-type") || "nao informado");
  if (!response.ok) {
    const detail = await response.text();
    console.error("Resposta:", detail.slice(0, 600));
    process.exitCode = 2;
  } else {
    const reader = response.body?.getReader();
    const first = reader ? await reader.read() : { value: null };
    const bytes = first.value?.byteLength || 0;
    try { await reader?.cancel(); } catch {}
    if (bytes < 1) {
      console.error("O servidor respondeu, mas nao entregou bytes de audio.");
      process.exitCode = 3;
    } else {
      console.log("TESTE PASSOU: " + bytes + " bytes de audio recebidos em memoria.");
      console.log("Nenhum arquivo de musica foi salvo.");
    }
  }
} catch (error) {
  console.error("Falha ao consultar o audio:", error?.message || String(error));
  process.exitCode = 4;
} finally {
  clearTimeout(timer);
}
'@
  & $nodeExe --input-type=module -e $testCode
  $testExit = $LASTEXITCODE

  if ($testExit -eq 0) {
    Step 'Configurando inicializacao automatica do servico no Windows.'
    $startupDir = [Environment]::GetFolderPath('Startup')
    $startupVbs = Join-Path $startupDir 'BREED-Audio-Bridge.vbs'
    $vbs = @"
Set sh = CreateObject("WScript.Shell")
sh.Environment("Process")("YTDLM_CORS_ORIGIN") = "$siteOrigin"
sh.CurrentDirectory = "$root"
sh.Run """$nodeExe"" ""$cli"" serve --host 127.0.0.1 --port $port", 0, False
"@
    Set-Content -LiteralPath $startupVbs -Value $vbs -Encoding ASCII
    Write-Host 'Configuracao concluida. A ponte iniciara automaticamente quando voce entrar no Windows.' -ForegroundColor Green
    Write-Host 'Volte ao Breed Music, atualize a pagina e clique em Play na musica Itachi.' -ForegroundColor Green
  } else {
    Write-Host ''
    Write-Host 'O motor iniciou, mas o teste de audio NAO passou nesta conexao.' -ForegroundColor Yellow
    Write-Host 'A ponte fica disponivel para diagnostico, mas nao foi adicionada a inicializacao automatica.' -ForegroundColor Yellow
    Write-Host 'Se aparecer LOGIN_REQUIRED, o YouTube esta recusando tambem esta conexao.' -ForegroundColor Yellow
    exit $testExit
  }
}
catch {
  Write-Host ''
  Write-Host ('ERRO: ' + $_.Exception.Message) -ForegroundColor Red
  Write-Host 'Nenhum arquivo de musica foi baixado ou enviado ao Supabase.' -ForegroundColor Yellow
  exit 1
}

Write-Host ''
Write-Host 'A ponte continuara ativa ate o Windows ser desligado ou reiniciado.' -ForegroundColor Gray
Read-Host 'Pressione Enter para fechar'
