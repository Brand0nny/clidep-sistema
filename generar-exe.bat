@echo off
chcp 65001 >nul
rem Genera el instalador (.exe) del Sistema CLIDEP para Windows.
rem Requisitos: Node.js 20 o más reciente (https://nodejs.org) e internet la primera vez.
rem Resultado: carpeta "instaladores" con
rem   Sistema-CLIDEP-Instalador-3.0.0.exe   (instalador con accesos directos)
rem   Sistema-CLIDEP-Portable-3.0.0.exe     (se abre sin instalar)
cd /d "%~dp0"
where node >nul 2>nul || (echo No se encontro Node.js. Instalalo desde https://nodejs.org y vuelve a intentarlo. & pause & exit /b 1)
echo.
echo [1/2] Instalando dependencias (solo tarda la primera vez)...
call npm install || (echo Fallo la instalacion de dependencias. & pause & exit /b 1)
echo.
echo [2/2] Compilando y empaquetando...
call npm run exe || (echo Fallo el empaquetado. & pause & exit /b 1)
echo.
echo Listo. Los archivos .exe estan en la carpeta "instaladores".
start "" "%~dp0instaladores"
pause
