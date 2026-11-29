param([switch]$StoreReady)
$ErrorActionPreference = 'Stop'
$bridgeRoot = $PSScriptRoot
$buildOut = Join-Path $bridgeRoot 'build'
New-Item -ItemType Directory -Force -Path $buildOut | Out-Null
$acbrPaths = (Get-ChildItem -LiteralPath 'C:/componentes/ACBr/Fontes' -Directory -Recurse).FullName
$searchPaths = ($acbrPaths + 'C:/componentes/ACBr/Lib/Delphi/LibD29/Win32') -join ';'
$compileArgs = @('-B','-Q','-NSSystem;System.Win;Xml;Data;Datasnap;Web;Soap;Winapi;Vcl',('-U"' + $searchPaths + '"'),'-I"C:/componentes/ACBr/Fontes/ACBrComum"',('-R"' + $searchPaths + '"'),('-NU"' + $buildOut + '"'),('-E"' + $buildOut + '"'),'TortelaFiscalLocal.dpr')
Set-Content -LiteralPath (Join-Path $bridgeRoot 'compile.rsp') -Value $compileArgs
if ($StoreReady) { Add-Content -LiteralPath (Join-Path $bridgeRoot 'compile.rsp') -Value '-DSTORE_READY' }
Push-Location $bridgeRoot
try {
  & 'C:/Program Files (x86)/Embarcadero/Studio/23.0/bin/dcc32.exe' '@compile.rsp' *> compile.log
  if ($LASTEXITCODE -ne 0) { Get-Content compile.log -Tail 15; throw 'Compilacao fiscal falhou.' }
  $destination = Join-Path $bridgeRoot '../../runtime/fiscal/Bridge'
  New-Item -ItemType Directory -Force -Path $destination | Out-Null
  $targetName = if ($StoreReady) { 'TortelaFiscalStore.exe' } else { 'TortelaFiscalLocal.exe' }
  Copy-Item -LiteralPath (Join-Path $buildOut 'TortelaFiscalLocal.exe') -Destination (Join-Path $destination $targetName) -Force
  Copy-Item -Path 'C:/componentes/ACBr/DLLs/OpenSSL/1.1.1.10/X86/*.dll' -Destination $destination -Force
  Copy-Item -Path 'C:/componentes/ACBr/DLLs/LibXml2/x86/*.dll' -Destination $destination -Force
  Get-Content compile.log -Tail 1
} finally { Pop-Location }
