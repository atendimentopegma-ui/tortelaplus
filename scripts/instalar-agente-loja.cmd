@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js antes de continuar.
  exit /b 1
)
node "%~dp0install-store-startup.js"
if errorlevel 1 exit /b 1
echo Instalacao local preparada. Consulte a mensagem acima.
