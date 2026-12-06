# Recorta as telas de carregamento do jogo (exportadas pelo FModel) em retrato
# para os cards da tela de spawn: resources/hcrp-spawn/ui/img/<id>.jpg
#
# Para trocar a imagem de um destino, mude a linha dele em $cards:
#   Source = textura exportada, Cx/Cy = centro do recorte (0..1),
#   H = altura do recorte em fracao da altura da imagem.
param(
  [string]$Exports = "C:\Users\am922\Downloads\3c0989247bbb45c3a49612a43e4fd403979eda5c\Output\Exports\Phoenix\Content\UI"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$dst = Join-Path (Split-Path -Parent $PSScriptRoot) "resources\hcrp-spawn\ui\img"
New-Item -ItemType Directory -Force -Path $dst | Out-Null

$cards = @(
  @{ Id = 'last';      Source = 'LoadingScreen\UI_T_LoadingScreen_Hogwarts5.png';  Cx = 0.47; Cy = 0.50; H = 0.78 }
  @{ Id = 'hogwarts';  Source = 'LoadingScreen\UI_T_LoadingScreen_Hogwarts4.png';  Cx = 0.60; Cy = 0.50; H = 0.78 }
  @{ Id = 'hogsmeade'; Source = 'LoadingScreen\UI_T_LoadingScreen_Hogsmeade4.png'; Cx = 0.40; Cy = 0.52; H = 0.78 }
  @{ Id = 'expresso';  Source = 'Icons\Lore\UI_T_LORE_Overland_HogsmeadeStation.png'; Cx = 0.50; Cy = 0.50; H = 0.68 }
)

$outW = 460; $outH = 654   # retrato 1 : 1.42 (igual ao card)
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$params = New-Object System.Drawing.Imaging.EncoderParameters(1)
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]86)

foreach ($c in $cards) {
  $file = Join-Path $Exports $c.Source
  if (-not (Test-Path $file)) { Write-Warning "Nao encontrada: $file"; continue }
  $img = [System.Drawing.Image]::FromFile($file)
  try {
    $cropH = $img.Height * $c.H
    $cropW = $cropH * ($outW / $outH)
    $x = [Math]::Max(0, [Math]::Min($img.Width - $cropW, $img.Width * $c.Cx - $cropW / 2))
    $y = [Math]::Max(0, [Math]::Min($img.Height - $cropH, $img.Height * $c.Cy - $cropH / 2))
    $bmp = New-Object System.Drawing.Bitmap($outW, $outH)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $outW, $outH)), [float]$x, [float]$y, [float]$cropW, [float]$cropH, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $out = Join-Path $dst "$($c.Id).jpg"
    $bmp.Save($out, $jpeg, $params)
    $bmp.Dispose()
    "{0,-10} <- {1} ({2} KB)" -f $c.Id, (Split-Path $c.Source -Leaf), [int]((Get-Item $out).Length / 1KB)
  } finally { $img.Dispose() }
}
