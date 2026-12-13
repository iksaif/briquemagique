@echo off
chcp 65001 >nul
title BriqueMagique - Assistant Lego et Duplo 0-Touch
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERREUR] Node.js ^(v20+^) n'est pas installe ou absent du PATH.
  echo Telechargez-le sur https://nodejs.org/
  pause
  exit /b 1
)

echo Demarrage de BriqueMagique...
node src\server.mjs --open
pause
