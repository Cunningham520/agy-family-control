@echo off
setlocal DisableDelayedExpansion
title AGY Family Control - Restarting Antigravity
echo Restarting Antigravity...
set "WORKER=%~dp0..\..\dist\hooks\sync-detached.mjs"
set "JOB=%~1"
if "%JOB%"=="" if exist "%LOCALAPPDATA%\agy-family-control\state\relaunch-job.json" set "JOB=%LOCALAPPDATA%\agy-family-control\state\relaunch-job.json"
if "%JOB%"=="" set "JOB=%USERPROFILE%\.gemini\antigravity\plugin_data\agy-family-control\relaunch-job.json"
if not exist "%JOB%" exit /b 2
if not exist "%WORKER%" exit /b 3
set "AGY_RELAUNCH_FROM_CMD=1"
where node.exe >nul 2>&1
if not errorlevel 1 goto :run_node
if exist "%APPDATA%\Antigravity\bin\agy-node.exe" goto :run_agynode_exe
if exist "%APPDATA%\Antigravity\bin\agy-node.cmd" goto :run_agynode_cmd
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" goto :run_local_agy
if exist "%ProgramFiles%\Antigravity\Antigravity.exe" goto :run_prog_agy
if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" goto :run_prog86_agy
exit /b 1

:run_node
node.exe "%WORKER%" --action relaunch-worker "%JOB%"
if not errorlevel 1 exit /b 0
if not exist "%JOB%" exit /b %ERRORLEVEL%
if exist "%APPDATA%\Antigravity\bin\agy-node.exe" goto :run_agynode_exe
if exist "%APPDATA%\Antigravity\bin\agy-node.cmd" goto :run_agynode_cmd
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" goto :run_local_agy
if exist "%ProgramFiles%\Antigravity\Antigravity.exe" goto :run_prog_agy
if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" goto :run_prog86_agy
exit /b 1

:run_agynode_exe
"%APPDATA%\Antigravity\bin\agy-node.exe" "%WORKER%" --action relaunch-worker "%JOB%"
exit /b %ERRORLEVEL%

:run_agynode_cmd
call "%APPDATA%\Antigravity\bin\agy-node.cmd" "%WORKER%" --action relaunch-worker "%JOB%"
exit /b %ERRORLEVEL%

:run_local_agy
set "ELECTRON_RUN_AS_NODE=1"
"%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" "%WORKER%" --action relaunch-worker "%JOB%"
exit /b %ERRORLEVEL%

:run_prog_agy
set "ELECTRON_RUN_AS_NODE=1"
"%ProgramFiles%\Antigravity\Antigravity.exe" "%WORKER%" --action relaunch-worker "%JOB%"
exit /b %ERRORLEVEL%

:run_prog86_agy
set "ELECTRON_RUN_AS_NODE=1"
"%ProgramFiles(x86)%\Antigravity\Antigravity.exe" "%WORKER%" --action relaunch-worker "%JOB%"
exit /b %ERRORLEVEL%
