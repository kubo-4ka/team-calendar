@echo off
rem Start Team Calendar on http://localhost:8793/ and open it in an Edge app window.
rem Uses Node.js if installed, otherwise PowerShell. Also works from a NAS folder.
pushd "%~dp0.."
where node >nul 2>nul
if %errorlevel%==0 (
  start "Team Calendar server" /min node tools\serve.js 8793
) else (
  start "Team Calendar server" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8793
)
timeout /t 2 >nul
start "" msedge --app=http://localhost:8793/ --window-size=1400,900
