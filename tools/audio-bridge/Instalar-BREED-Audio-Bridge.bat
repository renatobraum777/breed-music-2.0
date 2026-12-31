@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-BREED-Audio-Bridge.ps1"
if errorlevel 1 (
  echo.
  echo A configuracao nao foi concluida. Leia a mensagem acima.
  pause
)
endlocal
