# Navegador Euforia: instala em %LOCALAPPDATA%\NavegadorEuforia, cria o atalho e abre. Não mexe no Euforia Robô.
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $env:LOCALAPPDATA 'NavegadorEuforia\app'
Write-Host ''
Write-Host 'Navegador Euforia' -ForegroundColor DarkYellow
Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($destino) } | ForEach-Object { $_.CloseMainWindow() | Out-Null }
Start-Sleep 2
Write-Host '1/3 Copiando o navegador...'
robocopy (Join-Path $aqui 'app') $destino /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
$exe = Join-Path $destino 'Navegador Euforia.exe'
Write-Host '2/3 Criando o atalho na área de trabalho e no menu Iniciar'
$ws = New-Object -ComObject WScript.Shell
foreach ($pasta in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  $a = $ws.CreateShortcut((Join-Path $pasta 'Navegador Euforia.lnk')); $a.TargetPath = $exe; $a.WorkingDirectory = $destino; $a.IconLocation = "$exe,0"; $a.Save()
}
Write-Host '3/3 Abrindo'
Start-Process $exe
Write-Host 'Pronto.' -ForegroundColor Green
Start-Sleep 4
