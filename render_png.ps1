Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$htmlPath = "c:\Users\BrianDixon\Documents\Antigravity-Weepers_App\logo_render.html"
$pngPath = "c:\Users\BrianDixon\Documents\Antigravity-Weepers_App\assets\weepers_logo.png"

$wb = New-Object System.Windows.Forms.WebBrowser
$wb.Width = 1024
$wb.Height = 1024
$wb.ScrollBarsEnabled = $false
$wb.Navigate($htmlPath)

$timeout = 0
while ($wb.ReadyState -ne [System.Windows.Forms.WebBrowserReadyState]::Complete -and $timeout -lt 50) {
    Start-Sleep -Milliseconds 100
    [System.Windows.Forms.Application]::DoEvents()
    $timeout++
}

$bmp = New-Object System.Drawing.Bitmap 1024, 1024
$rect = New-Object System.Drawing.Rectangle 0, 0, 1024, 1024
$wb.DrawToBitmap($bmp, $rect)
$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)

$artifactPath = "C:\Users\BrianDixon\.gemini\antigravity\brain\6328da52-b42d-4112-8364-37ac7ac6f94e\weepers_logo.png"
Copy-Item -Force $pngPath $artifactPath
Write-Host "Successfully rendered $pngPath"
