@echo off
setlocal
set "INSTALLER_URL=https://raw.githubusercontent.com/renatobraum777/breed-music-2.0/a0bb5bcfa7f42d9f3664b0f479f93a82841be83f/tools/audio-bridge/Install-BREED-Audio-Bridge.ps1"
set "INSTALLER_PATH=%TEMP%\Install-BREED-Audio-Bridge.ps1"

echo Baixando o instalador oficial da ponte local BREED MUSIC...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; Invoke-WebRequest -UseBasicParsing -Uri '%INSTALLER_URL%' -OutFile '%INSTALLER_PATH%'; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File '%INSTALLER_PATH%'; exit $LASTEXITCODE"
if errorlevel 1 (
  echo.
  echo A configuracao nao foi concluida. Leia a mensagem acima.
  pause
)
endlocal
