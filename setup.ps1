$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

try {
    $pythonCommand = $null
    $pythonPrefix = @()
    foreach ($candidate in @('py', 'python')) {
        if (Get-Command $candidate -ErrorAction SilentlyContinue) {
            $candidatePrefix = @()
            if ($candidate -eq 'py') { $candidatePrefix = @('-3') }
            $version = & $candidate @candidatePrefix -c 'import sys; print(chr(46).join(map(str, sys.version_info[:2])))' 2>$null
            if ($LASTEXITCODE -eq 0 -and [version]($version | Select-Object -Last 1) -ge [version]'3.12') {
                $pythonCommand = $candidate
                $pythonPrefix = $candidatePrefix
                break
            }
        }
    }
    if (-not $pythonCommand) { throw 'Cần Python 3.12 trở lên. Cài từ https://www.python.org/downloads/windows/ rồi mở lại PowerShell.' }
    if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw 'Cần Node.js 20 trở lên và npm. Cài bản LTS từ https://nodejs.org/ rồi mở lại PowerShell.'
    }
    $nodeVersion = & node -p 'process.versions.node'
    if ($LASTEXITCODE -ne 0 -or [version]$nodeVersion -lt [version]'20.0') { throw 'Node.js quá cũ; cần phiên bản 20 trở lên.' }
    $venvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $venvPython)) {
        Write-Host 'Đang tạo môi trường Python riêng trong .venv...'
        & $pythonCommand @pythonPrefix -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Không tạo được .venv.' }
    }
    & $venvPython -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)'
    if ($LASTEXITCODE -ne 0) { throw '.venv hiện có dùng Python quá cũ; hãy đổi tên thư mục này rồi chạy setup.ps1 lại.' }
    & $venvPython -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Không cài được requirements.txt. Kiểm tra mạng và thông báo pip ở trên.' }
    Push-Location -LiteralPath (Join-Path $PSScriptRoot 'frontend')
    try {
        & npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci thất bại. Kiểm tra mạng và thông báo npm ở trên.' }
    } finally { Pop-Location }
    $frontendEnv = Join-Path $PSScriptRoot 'frontend\.env.local'
    if (-not (Test-Path -LiteralPath $frontendEnv)) {
        $lines = @(Get-Content -LiteralPath (Join-Path $PSScriptRoot '.env.example') -Encoding UTF8 | Where-Object { $_ -match '^VITE_[A-Z0-9_]+=' })
        [System.IO.File]::WriteAllLines($frontendEnv, [string[]]$lines, (New-Object System.Text.UTF8Encoding($false)))
        Write-Host 'Đã tạo frontend/.env.local. Điền URL Supabase và khóa anon công khai theo DEPLOYMENT.md.'
    } else {
        Write-Host 'Giữ nguyên frontend/.env.local hiện có.'
    }
    Write-Host 'Hoàn tất. Đọc DEPLOYMENT.md để chuẩn bị Supabase, rồi nhấp đúp Start.bat để mở ứng dụng.'
    exit 0
} catch {
    Write-Host ('Lỗi thiết lập: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
