# Sincroniza resources/ do projeto para o servidor em C:\ArcaneMPServer\resources\
# Preserva config.json locais do servidor (ex.: lista de admins).
# Usa robocopy /MIR para atualizar os arquivos sem apagar as pastas observadas
# pelo watcher do servidor (Remove-Item + Copy-Item quebrava o hot-reload).

param(
  [string]$ServerRoot = "C:\ArcaneMPServer"
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$srcResources = Join-Path $projectRoot "resources"
$dstResources = Join-Path $ServerRoot "resources"

if (-not (Test-Path $srcResources)) {
  throw "Pasta resources nao encontrada em $srcResources"
}

if (-not (Test-Path $ServerRoot)) {
  throw "Pasta do servidor nao encontrada em $ServerRoot"
}

if (-not (Test-Path $dstResources)) {
  New-Item -ItemType Directory -Path $dstResources -Force | Out-Null
}

# Preserva o config.json atual de hcrp-core se existir no servidor.
$coreConfigDst = Join-Path $dstResources "hcrp-core\config.json"
$savedCoreConfig = $null
if (Test-Path $coreConfigDst) {
  $savedCoreConfig = Get-Content -Path $coreConfigDst -Raw
}

$resources = Get-ChildItem -Path $srcResources -Directory
foreach ($res in $resources) {
  $targetDir = Join-Path $dstResources $res.Name
  if (-not (Test-Path $targetDir)) {
    New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
  }

  # /MIR espelha a origem no destino sem remover a pasta raiz; /XF protege o
  # config.json local do servidor. Exit codes 0-7 sao sucesso.
  $robocopy = Start-Process -FilePath "robocopy.exe" -ArgumentList @(
    "`"$($res.FullName)`"",
    "`"$targetDir`"",
    "/MIR",
    "/XF",
    "config.json",
    "/NFL",
    "/NDL",
    "/NJH",
    "/NJS",
    "/NP"
  ) -Wait -PassThru -NoNewWindow
  if ($robocopy.ExitCode -ge 8) {
    throw "robocopy falhou para $($res.Name) (exit $($robocopy.ExitCode))"
  }
}

if ($null -ne $savedCoreConfig) {
  [System.IO.File]::WriteAllText($coreConfigDst, $savedCoreConfig, [System.Text.UTF8Encoding]::new($false))
}

Write-Output "Sincronizados $($resources.Count) resource(s) para $dstResources (config.json preservado)."
