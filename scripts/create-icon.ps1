$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$ProjectRoot=Split-Path -Parent $PSScriptRoot
$Output=Join-Path $ProjectRoot '.build\ryadom.ico'
New-Item -ItemType Directory -Path (Split-Path -Parent $Output) -Force | Out-Null

function New-RoundedPath([float]$x,[float]$y,[float]$w,[float]$h,[float]$r) {
  $p=New-Object System.Drawing.Drawing2D.GraphicsPath
  $d=$r*2
  $p.AddArc($x,$y,$d,$d,180,90)
  $p.AddArc($x+$w-$d,$y,$d,$d,270,90)
  $p.AddArc($x+$w-$d,$y+$h-$d,$d,$d,0,90)
  $p.AddArc($x,$y+$h-$d,$d,$d,90,90)
  $p.CloseFigure()
  return $p
}

$sizes=@(16,24,32,48,64,128,256)
$images=@()
foreach($size in $sizes) {
  $bmp=New-Object System.Drawing.Bitmap($size,$size,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g=[System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode=[System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $s=$size/128.0
  $bg=New-RoundedPath (0) (0) $size $size (30*$s)
  $brush=New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(244,245,255))
  $g.FillPath($brush,$bg)
  $brush.Dispose();$bg.Dispose()

  $red=New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(207,74,74),[Math]::Max(1.4,8*$s))
  $red.LineJoin=[System.Drawing.Drawing2D.LineJoin]::Round
  $edge=New-RoundedPath (4*$s) (4*$s) (120*$s) (120*$s) (26*$s)
  $g.DrawPath($red,$edge);$edge.Dispose();$red.Dispose()
  $black=New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(32,33,42),[Math]::Max(1.2,5*$s))
  $black.StartCap=[System.Drawing.Drawing2D.LineCap]::Round
  $black.EndCap=[System.Drawing.Drawing2D.LineCap]::Round
  $monitor=New-RoundedPath (20*$s) (31*$s) (57*$s) (40*$s) (8*$s)
  $g.DrawPath($black,$monitor);$monitor.Dispose()
  $g.DrawLine($black,37*$s,80*$s,59*$s,80*$s)
  $g.DrawLine($black,48*$s,71*$s,48*$s,80*$s)
  $black.Dispose()

  $bubble=New-Object System.Drawing.Drawing2D.GraphicsPath
  $x0=72*$s;$y0=19*$s;$bw=37*$s;$bh=27*$s;$rad=9*$s
  $bubble.AddArc($x0,$y0,$rad*2,$rad*2,180,90)
  $bubble.AddArc($x0+$bw-$rad*2,$y0,$rad*2,$rad*2,270,90)
  $bubble.AddArc($x0+$bw-$rad*2,$y0+$bh-$rad*2,$rad*2,$rad*2,0,90)
  $bubble.AddLine($x0+17*$s,$y0+$bh,$x0+9*$s,$y0+$bh+8*$s)
  $bubble.AddLine($x0+9*$s,$y0+$bh+8*$s,$x0+9*$s,$y0+$bh)
  $bubble.AddArc($x0,$y0+$bh-$rad*2,$rad*2,$rad*2,90,90)
  $bubble.CloseFigure()
  $fill=New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(84,99,232))
  $outline=New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(32,33,42),[Math]::Max(1.2,4*$s))
  $outline.LineJoin=[System.Drawing.Drawing2D.LineJoin]::Round
  $g.FillPath($fill,$bubble);$g.DrawPath($outline,$bubble)
  $fill.Dispose();$outline.Dispose();$bubble.Dispose()

  $white=New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(247,247,255))
  foreach($cx in @(82,92,102)) {
    $w=[Math]::Max(1.0,5*$s)
    $g.FillEllipse($white,($cx*$s)-$w/2,(35*$s)-$w/2,$w,$w)
  }
  $white.Dispose();$g.Dispose()
  $ms=New-Object System.IO.MemoryStream
  $bmp.Save($ms,[System.Drawing.Imaging.ImageFormat]::Png)
  $images+=,$ms.ToArray()
  $ms.Dispose();$bmp.Dispose()
}

$fs=[System.IO.File]::Create($Output)
$bw=New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0);$bw.Write([UInt16]1);$bw.Write([UInt16]$sizes.Count)
$offset=6+16*$sizes.Count
for($i=0;$i -lt $sizes.Count;$i++){
  $size=$sizes[$i];$bytes=$images[$i]
  $dim=if($size -ge 256){0}else{$size}
  $bw.Write([Byte]$dim);$bw.Write([Byte]$dim);$bw.Write([Byte]0);$bw.Write([Byte]0)
  $bw.Write([UInt16]1);$bw.Write([UInt16]32)
  $bw.Write([UInt32]$bytes.Length);$bw.Write([UInt32]$offset)
  $offset+=$bytes.Length
}
foreach($bytes in $images){$bw.Write($bytes)}
$bw.Flush();$bw.Dispose();$fs.Dispose()
Write-Host "Icon: $Output ($($sizes -join ', ') px)"
