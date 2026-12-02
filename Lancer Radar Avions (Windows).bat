@echo off
rem Double-clique sur ce fichier pour lancer Radar Avions (Windows).
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js n'est pas installe sur cet ordinateur.
  echo  1. Va sur https://nodejs.org
  echo  2. Telecharge la version LTS et installe-la
  echo  3. Double-clique de nouveau sur ce fichier.
  echo.
  pause
  exit /b 1
)
set OPEN_BROWSER=1
node server.js
pause
