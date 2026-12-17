@echo off
net session >nul 2>&1
if errorlevel 1 (
  echo Please right-click this file and choose "Run as administrator".
  pause
  exit /b 1
)

netsh advfirewall firewall delete rule name="CDCMS Backend API" >nul 2>&1
netsh advfirewall firewall delete rule name="CDCMS Web Portal" >nul 2>&1
netsh advfirewall firewall delete rule name="CDCMS Android Discovery" >nul 2>&1

netsh advfirewall firewall add rule name="CDCMS Backend API" dir=in action=allow protocol=TCP localport=3000 profile=private
netsh advfirewall firewall add rule name="CDCMS Web Portal" dir=in action=allow protocol=TCP localport=5173 profile=private
netsh advfirewall firewall add rule name="CDCMS Android Discovery" dir=in action=allow protocol=UDP localport=41234 profile=private

echo.
echo Windows Firewall rules added for Private Wi-Fi networks (TCP 3000, TCP 5173, UDP 41234).
echo.
echo Current Windows network profile(s):
powershell -NoProfile -Command "Get-NetConnectionProfile | Format-Table Name,NetworkCategory -AutoSize" 2>nul
echo If your Wi-Fi shows "Public" above, open Settings - Network ^& internet - Wi-Fi,
echo click your Wi-Fi network, and switch Network profile type to "Private network".
echo.
pause
