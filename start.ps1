param([ValidateRange(1024, 65535)][int]$Port = 5173)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$runDirectory = Join-Path $PSScriptRoot '.run'
$runFile = Join-Path $runDirectory 'dev-server.json'
$lockFile = Join-Path $runDirectory 'dev-server.lock'
$lock = $null
$server = $null
$recorded = $false

try {
    [System.IO.Directory]::CreateDirectory($runDirectory) | Out-Null
    try { $lock = [System.IO.File]::Open($lockFile, 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { throw 'Một lệnh start/stop khác đang chạy. Hãy chờ rồi thử lại.' }
    if (Test-Path -LiteralPath $runFile) { throw 'Đã có phiên chạy được ghi nhận. Chạy stop.ps1 trước khi mở phiên mới.' }
    $node = (Get-Command node -ErrorAction Stop).Source
    $vite = Join-Path $PSScriptRoot 'frontend\node_modules\vite\bin\vite.js'
    if (-not (Test-Path -LiteralPath $vite)) { throw 'Chưa có Vite. Chạy setup.ps1 trước.' }
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
    try { $listener.Start() } catch { throw "Cổng $Port đang được dùng. Dừng ứng dụng dùng cổng này hoặc chọn -Port khác." }
    finally { $listener.Stop() }
    $arguments = '"' + $vite + '" --host 127.0.0.1 --port ' + $Port + ' --strictPort'
    $server = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory (Join-Path $PSScriptRoot 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runDirectory 'dev-server.stdout.log') -RedirectStandardError (Join-Path $runDirectory 'dev-server.stderr.log')
    $record = @{ pid = $server.Id; port = $Port; started_at = $server.StartTime.ToUniversalTime().ToString('o'); executable = $node; vite_path = $vite; root = $PSScriptRoot }
    $json = $record | ConvertTo-Json
    [System.IO.File]::WriteAllText($runFile, $json, (New-Object System.Text.UTF8Encoding($false)))
    $recorded = $true
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $server.Refresh()
        if ($server.HasExited) { throw 'Vite đã thoát. Xem .run/dev-server.stderr.log.' }
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 1
            if ($response.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) { throw 'Vite chưa sẵn sàng. Xem log trong .run/ và chạy stop.ps1 trước khi thử lại.' }
    Write-Host "Ứng dụng đang chạy tại http://127.0.0.1:$Port/ (PID $($server.Id)). Dừng bằng stop.ps1."
    try { Start-Process "http://127.0.0.1:$Port/" }
    catch { Write-Host 'Không tự mở được trình duyệt; hãy mở địa chỉ ở trên.' }
    exit 0
} catch {
    if ($server -and -not $recorded) {
        $server.Refresh()
        if (-not $server.HasExited) { Stop-Process -Id $server.Id -ErrorAction SilentlyContinue }
    }
    Write-Host ('Lỗi khởi động: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
