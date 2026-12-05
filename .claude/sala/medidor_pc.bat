@echo off
cd /d "%~dp0"
python -m pip show psutil >nul 2>&1 || python -m pip install psutil
python medidor_pc.py
pause
