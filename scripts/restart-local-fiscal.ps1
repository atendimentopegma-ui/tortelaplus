$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path -Parent $PSScriptRoot
$nodeExecutable = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
foreach ($entry in @(@('servidor','start-local-fiscal-server.js'),@('agente','start-local-fiscal-agent.js'))) {
  $pidFile = Join-Path $projectDirectory ('data-local/' + $entry[0] + '-pid.txt')
  if (Test-Path -LiteralPath $pidFile) {
    $localProcessId = [int](Get-Content -LiteralPath $pidFile)
    $localProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$localProcessId"
    if ($localProcess) {
      if ($localProcess.Name -ne 'node.exe' -or -not $localProcess.CommandLine.Contains($entry[1])) { throw 'PID nao corresponde ao servidor local esperado. Nenhum processo sera encerrado.' }
      Stop-Process -Id $localProcessId -Force
      Wait-Process -Id $localProcessId -Timeout 10 -ErrorAction SilentlyContinue
    }
  }
}
$bridgeDirectory = Join-Path $projectDirectory 'runtime/fiscal/Bridge/'
Get-CimInstance Win32_Process -Filter "Name='TortelaFiscalLocal.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($bridgeDirectory,[System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
foreach ($entry in @(@('agente','start-local-fiscal-agent.js'),@('servidor','start-local-fiscal-server.js'))) {
  $newLocalProcess = Start-Process -FilePath $nodeExecutable -ArgumentList @('scripts/' + $entry[1]) -WorkingDirectory $projectDirectory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $projectDirectory ('data-local/' + $entry[0] + '-stdout.log')) -RedirectStandardError (Join-Path $projectDirectory ('data-local/' + $entry[0] + '-stderr.log')) -PassThru
  $newLocalProcess.Id | Set-Content -LiteralPath (Join-Path $projectDirectory ('data-local/' + $entry[0] + '-pid.txt'))
}
Write-Host 'Somente os processos locais Tortela foram reiniciados. Aplicacao: http://127.0.0.1:4176. Agente: porta 4186.'
