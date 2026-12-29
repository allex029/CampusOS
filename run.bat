@echo off
setlocal EnableExtensions

cd /d "%~dp0"

set "CMD=%~1"
if "%CMD%"=="" set "CMD=start"

if /I "%CMD%"=="help" goto :usage
if /I "%CMD%"=="-h" goto :usage
if /I "%CMD%"=="--help" goto :usage

if /I "%CMD%"=="test" goto :test

REM --- Check Docker CLI ---
where docker >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker CLI not found in PATH.
    echo         Please install Docker Desktop: https://www.docker.com/products/docker-desktop/
    exit /b 1
)

REM --- Check Docker Daemon ---
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker daemon is not running.
    echo         Please start Docker Desktop and try again.
    exit /b 1
)

if /I "%CMD%"=="start" goto :start
if /I "%CMD%"=="stop" goto :stop
if /I "%CMD%"=="logs" goto :logs
if /I "%CMD%"=="status" goto :status
if /I "%CMD%"=="reset" goto :reset

echo [ERROR] Unknown command: %CMD%
echo.
goto :usage

:ensure_env
if not exist ".env" (
    if not exist ".env.example" (
        echo [ERROR] Neither .env nor .env.example was found.
        exit /b 1
    )
    copy /Y ".env.example" ".env" >nul
    echo [INFO] Created .env from .env.example.
    echo [INFO] Please fill in your Groq API key and Firebase settings, save, and re-run run.bat.
    start "" notepad ".env"
    exit /b 2
)
exit /b 0

:load_ports
set "CLIENT_PORT=3000"
set "SERVER_PORT=5000"
if exist ".env" (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
        if /I "%%A"=="CLIENT_PORT" if not "%%B"=="" set "CLIENT_PORT=%%B"
        if /I "%%A"=="SERVER_PORT" if not "%%B"=="" set "SERVER_PORT=%%B"
    )
)
exit /b 0

:start
call :ensure_env
set "ENV_RC=%ERRORLEVEL%"
if "%ENV_RC%"=="2" exit /b 0
if not "%ENV_RC%"=="0" exit /b %ENV_RC%
call :load_ports

echo [INFO] Building and starting CampusOS stack...
docker compose up --build -d --remove-orphans
if errorlevel 1 (
    echo [ERROR] Failed to start Docker Compose stack.
    docker compose ps
    docker compose logs --tail=80
    exit /b 1
)

echo [INFO] Waiting for server (http://localhost:%SERVER_PORT%/api/v1/health) and client (http://localhost:%CLIENT_PORT%/healthz)...
set /a ELAPSED=0
set /a TIMEOUT=180

:wait_loop
set "SERVER_OK=0"
set "CLIENT_OK=0"

curl.exe -fsS --max-time 3 "http://localhost:%SERVER_PORT%/api/v1/health" >nul 2>&1
if not errorlevel 1 set "SERVER_OK=1"

curl.exe -fsS --max-time 3 "http://localhost:%CLIENT_PORT%/healthz" >nul 2>&1
if not errorlevel 1 set "CLIENT_OK=1"

if "%SERVER_OK%"=="1" if "%CLIENT_OK%"=="1" goto :ready

if %ELAPSED% GEQ %TIMEOUT% (
    echo.
    echo [ERROR] Timed out after %TIMEOUT%s waiting for CampusOS to become healthy.
    echo --- Container status ---
    docker compose ps
    echo --- Recent logs ---
    docker compose logs --tail=100
    exit /b 1
)

<nul set /p =.
timeout /t 3 /nobreak >nul
set /a ELAPSED+=3
goto :wait_loop

:ready
echo.
echo [OK] CampusOS is running!
echo      Client: http://localhost:%CLIENT_PORT%
echo      API:    http://localhost:%SERVER_PORT%/api/v1/health
echo      Ready:  http://localhost:%SERVER_PORT%/api/v1/ready
start "" "http://localhost:%CLIENT_PORT%"
exit /b 0

:stop
echo [INFO] Stopping CampusOS containers...
docker compose stop
exit /b %ERRORLEVEL%

:logs
echo [INFO] Streaming logs (Ctrl+C to exit)...
docker compose logs -f --tail=100
exit /b %ERRORLEVEL%

:status
docker compose ps
exit /b %ERRORLEVEL%

:test
where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js / npm not found in PATH.
    exit /b 1
)
echo [INFO] Running server lint and tests...
pushd server
call npm run lint
if errorlevel 1 (
    popd
    exit /b 1
)
call npm test
if errorlevel 1 (
    popd
    exit /b 1
)
popd

echo [INFO] Running client lint and tests...
pushd client
call npm run lint
if errorlevel 1 (
    popd
    exit /b 1
)
call npm test
if errorlevel 1 (
    popd
    exit /b 1
)
popd

echo [OK] All server and client checks passed.
exit /b 0

:reset
echo [WARNING] This will stop all containers and DELETE all CampusOS data volumes
echo           (MongoDB documents, uploaded PDFs, Redis queues, Chroma vectors, HF cache).
set /p "CONFIRM=Are you sure you want to continue? (Y/N): "
if /I not "%CONFIRM%"=="Y" (
    echo [INFO] Reset cancelled.
    exit /b 0
)
echo [INFO] Removing containers and volumes...
docker compose down -v --remove-orphans
exit /b %ERRORLEVEL%

:usage
echo Usage: run.bat [command]
echo.
echo Commands:
echo   start   (default) Build and start the stack, wait for health, open browser
echo   stop              Stop running containers without removing data
echo   logs              Follow combined container logs
echo   status            Show container status and health
echo   test              Run server and client lint + test suites locally
echo   reset             Stop stack and delete all named volumes (asks Y/N)
echo   help              Show this help message
exit /b 0
