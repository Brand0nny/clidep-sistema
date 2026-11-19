@echo off
chcp 65001 >nul
rem Genera el APK de la App movil de CLIDEP.
rem Requisitos: Node.js 20 o mas reciente, Android Studio (trae Java y el SDK de Android) e internet la primera vez.
rem Resultado: instaladores\CLIDEP-App-movil-3.0.0.apk
cd /d "%~dp0"
where node >nul 2>nul || (echo No se encontro Node.js. Instalalo desde https://nodejs.org y vuelve a intentarlo. & pause & exit /b 1)
if not exist node_modules (call npm install || (echo Fallo la instalacion de dependencias. & pause & exit /b 1))
call npm run apk || (pause & exit /b 1)
start "" "%~dp0instaladores"
pause
