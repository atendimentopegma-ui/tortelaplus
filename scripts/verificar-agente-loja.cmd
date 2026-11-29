@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale a versao LTS oficial antes de continuar.
  pause
  exit /b 1
)
node "%~dp0check-store-fiscal-installation.js"
pause
