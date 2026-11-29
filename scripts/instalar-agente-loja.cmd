@echo off
set "TORTELA_NODE=%~dp0..\runtime\node\node.exe"
if not exist "%TORTELA_NODE%" (
  echo Runtime oficial do Node.js nao encontrado no pacote. Nao continue.
  pause
  exit /b 1
)
"%TORTELA_NODE%" "%~dp0install-store-startup.js" --start
if errorlevel 1 (
  echo Instalacao nao concluiu. Preserve esta janela para conferir o erro.
  pause
  exit /b 1
)
echo Agente iniciado. O PDV continua com o tipo de comprovante ja configurado.
pause
