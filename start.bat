@echo off
title Wayline
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Open
pause
