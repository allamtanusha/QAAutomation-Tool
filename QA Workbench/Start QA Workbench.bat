@echo off
title QA Workbench
cd /d "%~dp0"
python server.py
if errorlevel 1 (
  echo.
  echo Python could not start QA Workbench.
  pause
)
