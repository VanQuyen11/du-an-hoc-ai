$ErrorActionPreference = 'Stop'
$runDirectory = Join-Path $PSScriptRoot '.run'
$runFile = Join-Path $runDirectory 'dev-server.json'
$lock = $null

try {
    if (-not (Test-Path -LiteralPath $runDirectory)) { Write-Host 'Không có máy chủ cần dừng.'; exit 0 }
    try { $lock = [System.IO.File]::Open((Join-Path $runDirectory 'dev-server.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { throw 'Một lệnh start/stop khác đang chạy. Hãy chờ rồi thử lại.' }
    if (-not (Test-Path -LiteralPath $runFile)) { Write-Host 'Không có máy chủ cần dừng.'; exit 0 }
    $record = Get-Content -LiteralPath $runFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ([string]$record.root -ne $PSScriptRoot -or [int]$record.pid -le 0) { throw 'Tệp .run/dev-server.json không hợp lệ; không dừng tiến trình nào.' }
    $process = Get-Process -Id ([int]$record.pid) -ErrorAction SilentlyContinue
    if ($process) {
        $started = $process.StartTime.ToUniversalTime().ToString('o')
        if ($started -ne $record.started_at -or $process.Path -ne $record.executable) {
            throw 'PID đã được dùng lại bởi tiến trình khác. Không dừng tiến trình này; kiểm tra tệp .run/dev-server.json.'
        }
        $details = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.Id)"
        if (-not $details -or $details.CommandLine.IndexOf([string]$record.vite_path, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
            throw 'Lệnh chạy không khớp Vite đã ghi nhận; không dừng tiến trình.'
        }
        & taskkill.exe /PID $process.Id /T /F 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0 -and (Get-Process -Id $process.Id -ErrorAction SilentlyContinue)) { throw 'Không dừng được cây tiến trình đã ghi nhận.' }
    }
    Remove-Item -LiteralPath $runFile
    Write-Host 'Đã dừng phiên Vite được ghi nhận và xóa tệp trạng thái.'
    exit 0
} catch {
    Write-Host ('Lỗi dừng ứng dụng: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
