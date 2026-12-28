@echo off
setlocal EnableExtensions

cd /d "%~dp0"
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

REM --- Load configured ports from .env if available ---
set "CLIENT_PORT=3000"
set "SERVER_PORT=5000"
if exist ".env" (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
        if /I "%%A"=="CLIENT_PORT" if not "%%B"=="" set "CLIENT_PORT=%%B"
        if /I "%%A"=="SERVER_PORT" if not "%%B"=="" set "SERVER_PORT=%%B"
    )
)

echo [INFO] Stopping all CampusOS servers in: %PROJECT_DIR%

REM --- 1. Stop and remove Docker Compose containers (data volumes preserved) ---
where docker >nul 2>&1
if errorlevel 1 (
    echo [INFO] Docker CLI not found in PATH; skipping container shutdown.
    goto :stop_node
)

docker info >nul 2>&1
if errorlevel 1 (
    echo [INFO] Docker daemon is not running; skipping container shutdown.
    goto :stop_node
)

echo [INFO] Stopping Docker Compose services - data volumes are preserved...
docker compose down --remove-orphans
if errorlevel 1 (
    echo [WARN] docker compose down returned an error; attempting docker compose stop...
    docker compose stop
)

:stop_node
REM --- 2. Stop local Node/Vite/Worker processes belonging to this project ---
echo [INFO] Stopping local Node.js / Vite / worker processes for CampusOS...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$proj = $env:PROJECT_DIR; $escaped = [regex]::Escape($proj); $targets = Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine -match $escaped }; if ($targets) { foreach ($p in $targets) { Write-Host ('[INFO] Stopping PID ' + $p.ProcessId + ': ' + $p.CommandLine); Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } } else { Write-Host '[INFO] No local CampusOS Node.js processes found.' }"

REM --- 3. Report whether configured ports are still in use ---
echo [INFO] Checking ports %CLIENT_PORT% and %SERVER_PORT%...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports = @([int]$env:CLIENT_PORT, [int]$env:SERVER_PORT); foreach ($port in $ports) { $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue; if ($conns) { foreach ($c in $conns) { $proc = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; $name = if ($proc) { $proc.ProcessName } else { 'unknown' }; Write-Host ('[WARN] Port ' + $port + ' is still held by PID ' + $c.OwningProcess + ' (' + $name + ').') } } else { Write-Host ('[OK] Port ' + $port + ' is free.') } }"

echo [OK] All CampusOS servers stopped. Data volumes were preserved.
exit /b 0
