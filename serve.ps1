# Tiny static server for Wayline. Needs nothing installed. Listens on this computer only.
param([int]$Port = 5173, [switch]$Open)
$root = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') + '\'
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.svg'='image/svg+xml'; '.png'='image/png'; '.webmanifest'='application/manifest+json'; '.json'='application/json'; '.md'='text/plain; charset=utf-8' }
$http = New-Object Net.HttpListener
$http.Prefixes.Add("http://localhost:$Port/")
try { $http.Start() } catch { Write-Host "Port $Port is busy. Try: powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 5180"; exit 1 }
Write-Host "Wayline is running at http://localhost:$Port/   (close this window to stop)"
if ($Open) { Start-Process "http://localhost:$Port/" }
while ($http.IsListening) {
  $ctx = $http.GetContext(); $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if (-not $rel) { $rel = 'index.html' }
    $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
    if ($file.StartsWith($root, 'OrdinalIgnoreCase') -and [IO.File]::Exists($file)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      if (-not $type) { $type = 'application/octet-stream' }
      $res.ContentType = $type
      $res.Headers.Add('Cache-Control', 'no-cache')
      $res.ContentLength64 = $bytes.Length
      if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
    } else { $res.StatusCode = 404 }
  } catch { } finally { try { $res.Close() } catch { } }
}
