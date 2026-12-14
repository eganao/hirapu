@echo off
rem hirapu - backup launcher (use this only when hirapu.exe does not start).
rem A black PowerShell window opens. Close that window to quit the app.
cd /d "%~dp0.."
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
