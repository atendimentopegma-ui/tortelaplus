param([string]$NodePath='C:\Program Files\nodejs\node.exe', [string]$ProjectPath=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
$ProjectPath=(Resolve-Path -LiteralPath $ProjectPath).Path
$launcher=Join-Path $ProjectPath 'scripts\start-store-fiscal-agent.js'
$config=Join-Path $ProjectPath 'config\store-agent.json'
if(-not(Test-Path -LiteralPath $NodePath)){throw 'Node.js nao encontrado.'}
if(-not(Test-Path -LiteralPath $config)){throw 'Prepare config\store-agent.json antes de instalar.'}
if(-not(Test-Path -LiteralPath $launcher)){throw 'Inicializador nao encontrado.'}
$action=New-ScheduledTaskAction -Execute $NodePath -Argument ('"'+$launcher+'"') -WorkingDirectory $ProjectPath
$trigger=New-ScheduledTaskTrigger -AtLogOn -User ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
$settings=New-ScheduledTaskSettingsSet -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'TortelaPlus-FiscalAgent' -Action $action -Trigger $trigger -Settings $settings -Description 'Agente fiscal local Tortela; inicia apos login no Windows e reinicia se falhar.' -Force | Out-Null
Write-Host 'Inicializacao configurada para o proximo login. Nenhum processo existente foi encerrado.'
