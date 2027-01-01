@echo off
rem Turns the restock bot and its Discord commands OFF, and keeps them off.
rem It stops the two background launchers first (run_forever.bat, run_commands.bat), so nothing restarts them,
rem then the bot itself. Other programs and Command Prompt windows are left alone.
rem To turn the bot back on: double-click start_bot_hidden.vbs (it also starts by itself next time you log in).
cd /d "%~dp0"
echo [%date% %time%] bot turned off with stop_bot.bat >> bot_output.log
powershell -NoProfile -Command "$l = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and ($_.CommandLine -like '*run_forever.bat*' -or $_.CommandLine -like '*run_commands.bat*') }; $l | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; $b = Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(py|pyw|python|pythonw)\.exe$' -and ($_.CommandLine -like '*tcg_bot.py*' -or $_.CommandLine -like '*commands_bot.py*') }; $b | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; if ($l -or $b) { Write-Host 'The bot and its Discord commands are OFF. They stay off until you run start_bot_hidden.vbs or log in again.' } else { Write-Host 'The bot was not running.' }"
echo.
timeout /t 8 >nul
