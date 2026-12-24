# Euforia Cronos: instala em %LOCALAPPDATA%\EuforiaCronos, cria o atalho e abre. Não mexe no Euforia Robô.
# Se a versão antiga ("Navegador Euforia", 0.1.0) estiver no PC, fecha, tira os atalhos e o "abrir com o Windows" dela.
# Os logins e o aceite passam sozinhos para o Euforia Cronos na primeira abertura.
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $env:LOCALAPPDATA 'EuforiaCronos\app'
$antigo = Join-Path $env:LOCALAPPDATA 'NavegadorEuforia'
Write-Host ''
Write-Host 'Euforia Cronos' -ForegroundColor DarkYellow
function Abertos { Get-Process | Where-Object { $_.Path -and ($_.Path.StartsWith($destino) -or $_.Path.StartsWith($antigo)) } }
# Pede para fechar, como clicar no X. Nunca fecha à força: pode ter um envio no meio.
Abertos | ForEach-Object { $_.CloseMainWindow() | Out-Null }
for ($i = 0; $i -lt 20 -and (Abertos); $i++) { Start-Sleep 1 }
if (Abertos) {
  Write-Host 'O Euforia Cronos ainda está aberto. Termine o que estiver enviando, feche e rode o INSTALAR de novo.' -ForegroundColor Yellow
  exit 1
}
Write-Host '1/4 Copiando o navegador...'
robocopy (Join-Path $aqui 'app') $destino /MIR /R:3 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Write-Host 'Não deu para copiar os arquivos. Reinicie o PC e rode o INSTALAR de novo.' -ForegroundColor Red; exit 1 }
$exe = Join-Path $destino 'Euforia Cronos.exe'
Write-Host '2/4 Tirando a versão antiga (Navegador Euforia), se houver'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
(Get-ItemProperty $run -ErrorAction SilentlyContinue).PSObject.Properties | Where-Object { "$($_.Value)" -like '*NavegadorEuforia*' } | ForEach-Object { Remove-ItemProperty $run -Name $_.Name -ErrorAction SilentlyContinue }
foreach ($pasta in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  Remove-Item (Join-Path $pasta 'Navegador Euforia.lnk') -ErrorAction SilentlyContinue
}
if (Test-Path $antigo) { Remove-Item $antigo -Recurse -Force -ErrorAction SilentlyContinue }
Write-Host '3/4 Criando o atalho na área de trabalho e no menu Iniciar'
$ws = New-Object -ComObject WScript.Shell
foreach ($pasta in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  $a = $ws.CreateShortcut((Join-Path $pasta 'Euforia Cronos.lnk')); $a.TargetPath = $exe; $a.WorkingDirectory = $destino; $a.IconLocation = "$exe,0"; $a.Save()
}
Write-Host '4/4 Abrindo'
Start-Process $exe
Write-Host 'Pronto.' -ForegroundColor Green
Start-Sleep 4
