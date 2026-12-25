# Euforia Robô Redes 0.6.2 (24/12/2026): instala uma CÓPIA SEPARADA só das redes (TikTok, Instagram, LinkedIn).
# Não fecha, não troca e não mexe no Euforia Robô do YouTube que está rodando, nem nos logins dele.
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$origem = Join-Path $env:LOCALAPPDATA 'EuforiaRobo\app'
$destino = Join-Path $env:LOCALAPPDATA 'EuforiaRoboRedes\app'
Write-Host ''
Write-Host 'Euforia Robô Redes 0.6.2' -ForegroundColor DarkYellow
if (-not (Test-Path $origem)) { throw "Não achei o Euforia Robô em $origem" }

# 1) Copia o app atual (só lê; o robô do YouTube segue rodando)
Write-Host '1/4 Copiando o app (pode levar 1 minuto)...'
if (Test-Path $destino) { Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($destino) } | ForEach-Object { $_.CloseMainWindow() | Out-Null }; Start-Sleep 3 }
robocopy $origem $destino /E /R:3 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null

# 2) Acha a pasta do código dentro da cópia e troca pelos arquivos novos
$pkg = Get-ChildItem $destino -Recurse -Filter package.json -Depth 4 | Where-Object { $_.FullName -notmatch 'node_modules' -and (Get-Content $_.FullName -Raw) -match '"euforia-robo"' } | Select-Object -First 1
if (-not $pkg) { throw 'Não achei os arquivos do robô dentro da cópia' }
$codigo = $pkg.DirectoryName
if (-not (Test-Path (Join-Path $codigo 'node_modules\playwright-core'))) { throw 'A cópia não tem o playwright-core; chame o Claude' }
Write-Host "2/4 Atualizando o código em $codigo"
Copy-Item (Join-Path $aqui 'arquivos-do-app\*') $codigo -Recurse -Force

# 3) Atalho na área de trabalho com o ícone da Euforia
$exe = Get-ChildItem $destino -Filter *.exe | Where-Object { $_.Name -notmatch 'Uninstall|Desinstalar|squirrel' } | Sort-Object Length -Descending | Select-Object -First 1
if (-not $exe) { throw 'Não achei o .exe na cópia' }
Write-Host '3/4 Criando o atalho "Euforia Robô Redes" na área de trabalho'
$ws = New-Object -ComObject WScript.Shell
$atalho = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Euforia Robô Redes.lnk'))
$atalho.TargetPath = $exe.FullName
$atalho.WorkingDirectory = $destino
$atalho.IconLocation = (Join-Path $codigo 'build\icon.ico')
$atalho.Save()

# 4) Abre
Write-Host '4/4 Abrindo o Euforia Robô Redes'
Start-Process $exe.FullName
Write-Host ''
Write-Host 'Pronto. O robô do YouTube não foi tocado.' -ForegroundColor Green
Start-Sleep 6
