# Instala o agente "Linha do PC" (Linha da diretoria) no PC do Henrique.
# Uso (PowerShell, na pasta deste arquivo):  .\instalar.ps1 -Url "<endereço do fluxo>" -Token "<token>"
# Só observa: não muda nada no trabalho do PC. Abre sozinho quando o Windows liga.
param([Parameter(Mandatory=$true)][string]$Url, [Parameter(Mandatory=$true)][string]$Token)
$ErrorActionPreference = "Stop"
$dest = Join-Path $env:LOCALAPPDATA "EuforiaLinhaPC"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -Force (Join-Path $PSScriptRoot "linha_pc.py") $dest

# config (mantém o que já existir)
$cfgPath = Join-Path $dest "config.json"
$cfg = [ordered]@{ url = $Url; token = $Token }
($cfg | ConvertTo-Json) | Out-File -Encoding utf8 $cfgPath

# python e psutil (psutil é opcional; deixa o agente mais leve)
$py = (Get-Command pythonw -ErrorAction SilentlyContinue).Source
if (-not $py) { $py = (Get-Command python -ErrorAction SilentlyContinue).Source }
if (-not $py) { throw "Python não encontrado" }
$pyc = $py -replace "pythonw.exe$", "python.exe"
try { & $pyc -m pip install --user --quiet psutil } catch { Write-Host "psutil não instalado (segue sem ele)" }

# abrir com o Windows (pasta Inicializar), sem janela
$startup = [Environment]::GetFolderPath("Startup")
$pyw = $pyc -replace "python.exe$", "pythonw.exe"
$vbs = 'CreateObject("WScript.Shell").Run """{0}"" ""{1}""", 0, False' -f $pyw, "$dest\linha_pc.py"
Set-Content -Encoding ASCII (Join-Path $startup "Euforia Linha do PC.vbs") $vbs

# para a versão antiga (se houver) e liga a nova
Get-CimInstance Win32_Process -Filter "Name like 'pythonw%'" | Where-Object { $_.CommandLine -like "*linha_pc.py*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process -WindowStyle Hidden $pyw -ArgumentList "`"$dest\linha_pc.py`""
Start-Sleep 3
& $pyc "$dest\linha_pc.py" --uma
Write-Host "Linha do PC instalada em $dest"
