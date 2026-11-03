@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=3000"
set "URL=http://localhost:3000"
set "HEALTH_URL=http://127.0.0.1:3000/api/health"
set "NODE_EXE=node"
set "NPM_CMD=npm"

if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if exist "%ProgramFiles%\nodejs\npm.cmd" set "NPM_CMD=%ProgramFiles%\nodejs\npm.cmd"

if not exist "web-server.js" (
  echo ERROR: web-server.js was not found.
  echo Place this BAT file in the GlassScores-Web-App folder beside web-server.js.
  pause
  exit /b 1
)

"%NODE_EXE%" --version >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js was not found. Install Node.js 20 or newer.
  pause
  exit /b 1
)

if not exist "node_modules\hls.js\dist\hls.min.js" (
  echo Installing Glass Scores web dependencies...
  call "%NPM_CMD%" install
  if errorlevel 1 (
    echo ERROR: Dependency installation failed.
    pause
    exit /b 1
  )
)

echo.
echo ============================================
echo   GLASS SCORES - STARTING WEB APP
echo ============================================
echo.

rem If Glass Scores is already responding on port 3000, reuse it.
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing '%HEALTH_URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch { }; exit 1" >nul 2>&1
if not errorlevel 1 goto OPEN_APP

echo Starting the Glass Scores server on port %PORT%...
start "Glass Scores Web Server" /min cmd /k ""%NODE_EXE%" "%~dp0web-server.js""

echo Waiting for the server to become ready...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$deadline = (Get-Date).AddSeconds(30); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -UseBasicParsing '%HEALTH_URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch { }; Start-Sleep -Milliseconds 500 }; exit 1"
if errorlevel 1 (
  echo.
  echo ERROR: Glass Scores did not respond on port %PORT%.
  echo Check the minimized 'Glass Scores Web Server' window for the error.
  echo If another program is using port 3000, close it and try again.
  pause
  exit /b 1
)

:OPEN_APP
echo Glass Scores is ready. Opening your browser...
start "" "%URL%"
echo.
echo You can close this launcher window. The server will keep running.
echo To stop Glass Scores, close the minimized 'Glass Scores Web Server' window.
exit /b 0
