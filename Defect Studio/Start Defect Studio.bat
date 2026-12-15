@echo off
title Defect Studio
cd /d "%~dp0"
python server.py
if errorlevel 1 (
  echo.
  echo Python could not start Defect Studio.
  pause
)
