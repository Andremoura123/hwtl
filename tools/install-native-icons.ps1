param(
  [string]$Src = "C:\Users\am922\Downloads\3c0989247bbb45c3a49612a43e4fd403979eda5c\Output\Exports\Phoenix\Content\UI\Icons",
  [string]$Dst = "C:\Users\am922\Downloads\hogwts legacy\resources\hcrp-escmenu\ui\icons\native",
  [int]$Size = 128
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

function Get-Key([string]$name) {
  $n = $name -replace '^UI_T_', ''
  $n = $n -replace '^(Item_|Icons_|COL_)', ''
  $n = $n -replace '_Drawing$', ''
  return ($n.ToLower() -replace '[^a-z0-9]', '')
}

# Ordem = prioridade (o primeiro que ocupar uma chave vence).
# GadgetWheel tem o icone "real" de pocoes sem icone em Potions (ex.: Thunderbrew = AutoDamagePotion).
$folders = @('Items','Potions','Ingredients','Plants','Seeds','Misc','Nurture','Generated','QuestItems','MiscValuable','Beasts','GadgetWheel','Collections')
# Icones usados pelas lojas (catalog.json -> nativeIcon) que ficam fora das pastas acima
# ou caem no filtro. Textura -> nome do arquivo. Aplicados antes de tudo.
$extra = [ordered]@{
  'UI_T_AutoDamagePotion_Meter' = 'autodamagepotion'
  'UI_T_AesopsSilverBook'       = 'aesopssilverbook'
  'UI_T_RewardCostume'          = 'rewardcostume'
  'UI_T_Item_BroomHouse'        = 'broomhouse'
  'UI_T_Broom_Upgrade1'         = 'broomupgrade1'
  'UI_T_Broom_Upgrade2'         = 'broomupgrade2'
  'UI_T_Broom_Upgrade3'         = 'broomupgrade3'
  # Vassouras do jogo cuja textura tem outro nome.
  'UI_T_Broom8'                 = 'broomflyingclass1'
  'UI_T_Broom9'                 = 'broomflyingclass2'
  'UI_T_Broom10'                = 'broomflyingclass3'
  'UI_T_Store_20_DarkBroom'     = 'broominfiltrator'
}
$skip = 'Biome_|_(Dwiz|Hbgst|Hgbst|Mzoo|Potnr)$|Palette|^UI_T_Sanc_|TransfigureBed|House_|_Large(_HL)?$|PlayerStat|StatIcon|GearSlot|Locked|ButtonEmpty|buttonBack|Loading_Icon|Error_Texture|SortIcon|TimeCost|UnknownFact|^UI_T_None$|Reward|Galleons|Knuts|Sickle|Empty_|_Collections$|Offspring|_[FM]_|Female_|Category_|CreatureHappiness|Beast_None|Beast_OutofRange'
# Montarias: ids do jogo -> textura.
$aliases = @{
  'UI_T_Mount_Hippogriff_M_Default' = 'hippogriffmount'
  'UI_T_Mount_Onyxhippogriff'       = 'onyxhippogriffmount'
  'UI_T_Thestral_M_Default'         = 'thestralmount'
}

New-Item -ItemType Directory -Force -Path $Dst | Out-Null
$taken = @{}
$report = New-Object System.Collections.Generic.List[string]

function Save-Icon([System.IO.FileInfo]$file, [string]$key, [string]$origin) {
  if (-not $key -or $taken.ContainsKey($key)) { return }
  $out = Join-Path $Dst "$key.png"
  $img = [System.Drawing.Image]::FromFile($file.FullName)
  try {
    if ($img.Width -le $Size -and $img.Height -le $Size) {
      Copy-Item $file.FullName $out -Force
    } else {
      $scale = [Math]::Min($Size / $img.Width, $Size / $img.Height)
      $w = [int][Math]::Round($img.Width * $scale); $h = [int][Math]::Round($img.Height * $scale)
      $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
      $g.DrawImage($img, 0, 0, $w, $h)
      $g.Dispose()
      $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
    }
  } finally { $img.Dispose() }
  $taken[$key] = $true
  $report.Add("$key;$origin")
}

$allFiles = Get-ChildItem $Src -Recurse -File -Filter *.png
foreach ($name in $extra.Keys) {
  $file = $allFiles | Where-Object { $_.BaseName -eq $name } | Select-Object -First 1
  if ($file) { Save-Icon $file $extra[$name] "extra/$name" } else { Write-Warning "Textura nao encontrada: $name" }
}

foreach ($folder in $folders) {
  $dir = Join-Path $Src $folder
  if (-not (Test-Path $dir)) { continue }
  foreach ($file in Get-ChildItem $dir -Recurse -File -Filter *.png) {
    $base = $file.BaseName
    $keys = @()
    if ($aliases.ContainsKey($base)) { $keys += $aliases[$base] }
    if ($folder -eq 'Beasts') {
      if ($keys.Count -eq 0) { continue }
    } elseif ($folder -eq 'GadgetWheel') {
      if ($base -notmatch '_Meter$') { continue }
      $keys += Get-Key ($base -replace '_Meter$', '')
    } elseif ($folder -eq 'Collections') {
      if ($base -notmatch '_Drawing$') { continue }
      $keys += Get-Key $base
    } else {
      if ($base -match $skip) { continue }
      $keys += Get-Key $base
    }
    foreach ($key in $keys) { Save-Icon $file $key "$folder/$base" }
  }
}

$report | Set-Content (Join-Path $env:TEMP "hcrp-icon-map.csv")

# Lojas: copia os icones usados no catalog.json (nativeIcon) para a UI do hcrp-economy.
$resources = Split-Path (Split-Path (Split-Path $Dst))
$resources = Split-Path $resources
$catalogFile = Join-Path $resources "hcrp-economy\catalog.json"
$shopDst = Join-Path $resources "hcrp-economy\ui\icons\native"
if (Test-Path $catalogFile) {
  New-Item -ItemType Directory -Force -Path $shopDst | Out-Null
  Get-ChildItem $shopDst -Filter *.png -ErrorAction SilentlyContinue | Remove-Item -Force
  $catalog = Get-Content $catalogFile -Raw -Encoding UTF8 | ConvertFrom-Json
  $copied = 0
  foreach ($entry in $catalog.items) {
    if (-not $entry.nativeIcon) { continue }
    $file = Join-Path $Dst "$($entry.nativeIcon).png"
    if (Test-Path $file) { Copy-Item $file $shopDst -Force; $copied++ }
    else { Write-Warning "Loja: icone '$($entry.nativeIcon)' do item '$($entry.id)' nao existe." }
  }
  "Lojas: $copied icone(s) copiados para hcrp-economy/ui/icons/native"
}
$total = (Get-ChildItem $Dst -Filter *.png | Measure-Object Length -Sum)
"Instalados: $($taken.Count) icones, {0:N1} MB" -f ($total.Sum / 1MB)
