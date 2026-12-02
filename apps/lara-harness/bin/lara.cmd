@echo off
rem Lara Harness su Windows: avvia il web UI e apre il browser.
rem Uso: lara.cmd [--port 8080] [--no-open] [--data CARTELLA] [--info]
setlocal
set "DIR=%~dp0"
if exist "%DIR%node.exe" (
  "%DIR%node.exe" "%DIR%lara.js" %*
) else (
  node "%DIR%lara.js" %*
)
endlocal
