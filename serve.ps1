# Weepers local web server (Windows PowerShell, no install needed)
# Usage:  powershell -ExecutionPolicy Bypass -File .\serve.ps1  [-Port 8080]
# Serves this folder on http://localhost only. Press Ctrl+C to stop.
param([int]$Port = 8080)

$root = (Resolve-Path $PSScriptRoot).Path
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Weepers running at http://localhost:$Port/  (Ctrl+C to stop)"

$types = @{
  ".html" = "text/html; charset=utf-8"; ".css" = "text/css; charset=utf-8";
  ".js" = "application/javascript; charset=utf-8"; ".json" = "application/json";
  ".svg" = "image/svg+xml"; ".jpg" = "image/jpeg"; ".jpeg" = "image/jpeg"; ".png" = "image/png"
}

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $response = $context.Response
    try {
      $localPath = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
      if ($localPath -eq "/") { $localPath = "/index.html" }
      $filePath = [System.IO.Path]::GetFullPath((Join-Path $root $localPath.TrimStart('/')))

      # Refuse anything outside this folder (e.g. /../../Windows/...)
      if (-not $filePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or
          -not (Test-Path $filePath -PathType Leaf)) {
        $response.StatusCode = 404
      } else {
        $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
        $response.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { "application/octet-stream" }
        $bytes = [System.IO.File]::ReadAllBytes($filePath)
        $response.ContentLength64 = $bytes.Length
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      $response.StatusCode = 500
    } finally {
      $response.Close()
    }
  }
} finally {
  $listener.Stop()
}
