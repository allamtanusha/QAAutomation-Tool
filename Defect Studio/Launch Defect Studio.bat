@echo off
title Defect Studio
cd /d "%~dp0"
set URL=http://127.0.0.1:8765/
set "PY=python"
python -c "import sys" >nul 2>&1
if errorlevel 1 set "PY=py -3"

%PY% -c "import urllib.request; urllib.request.urlopen('%URL%', timeout=2)" >nul 2>&1
if errorlevel 1 (
  start "Defect Studio" /D "%~dp0" cmd /k "%PY% server.py"
)

set /a TRIES=0
:wait
set /a TRIES+=1
%PY% -c "import urllib.request; urllib.request.urlopen('%URL%', timeout=2)" >nul 2>&1
if not errorlevel 1 goto open
if %TRIES% lss 25 (
  ping -n 2 127.0.0.1 >nul
  goto wait
)
echo.
echo Defect Studio did not start. Read the other black window, then send that text to Tanusha.
pause
exit /b 1

:open
start "" "%URL%"
