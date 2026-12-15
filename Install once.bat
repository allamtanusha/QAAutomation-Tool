@echo off
title Install PAMB QA tools
cd /d "%~dp0"
set "PY=python"
python -c "import sys" >nul 2>&1
if errorlevel 1 set "PY=py -3"
%PY% -c "import sys" >nul 2>&1
if errorlevel 1 (
  echo.
  echo Python was not found on this PC. Ask IT to install Python 3.11 for you.
  pause
  exit /b 1
)
%PY% -m pip install --user openpyxl playwright
if errorlevel 1 (
  echo.
  echo The Python packages did not install. You can still tell Tanusha the error text in this window.
  pause
  exit /b 1
)
%PY% -m playwright install chromium
if errorlevel 1 (
  echo.
  echo Chromium was not downloaded. The pages still open. Automatic runs and screenshots need Chromium.
)
echo.
echo Installed. No admin rights are required.
echo Double-click Start Test Tool or Start Defect Tool.
pause
