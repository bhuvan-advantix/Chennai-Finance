@echo off
REM iOS Build Script for Chennai Finance Mobile App (Windows)
REM This script builds the iOS app using EAS CLI

setlocal enabledelayedexpansion

echo.
echo ==========================================
echo Building iOS App for Chennai Finance
echo ==========================================
echo.

REM Get the directory where this script is located
set SCRIPT_DIR=%~dp0
cd /d "%SCRIPT_DIR%apps\mobile"

echo Step 1: Checking dependencies...
npm list expo eas-cli >nul 2>&1
if %errorlevel% neq 0 (
    echo Installing dependencies...
    call npm install
)

echo.
echo Step 2: Cleaning cache...
if exist ".expo" rmdir /s /q ".expo" 2>nul
if exist "node_modules\.cache" rmdir /s /q "node_modules\.cache" 2>nul

echo.
echo Step 3: Building iOS app...
echo.
echo Choose build type:
echo   1 - Preview (internal distribution - for testing)
echo   2 - Production (App Store distribution)
echo.

set /p BUILD_CHOICE="Enter choice (1 or 2): "

if "%BUILD_CHOICE%"=="1" (
    echo Building Preview iOS app...
    call npx eas-cli build --platform ios --profile preview --clear-cache
    set BUILD_TYPE=preview
) else if "%BUILD_CHOICE%"=="2" (
    echo Building Production iOS app...
    call npx eas-cli build --platform ios --profile production --clear-cache
    set BUILD_TYPE=production
) else (
    echo Invalid choice. Building preview...
    call npx eas-cli build --platform ios --profile preview --clear-cache
    set BUILD_TYPE=preview
)

echo.
echo ==========================================
echo iOS Build Complete!
echo ==========================================
echo.
echo Build Type: !BUILD_TYPE!
echo App Bundle: com.chennaifinance.mobile
echo Location: %SCRIPT_DIR%apps\mobile
echo.
echo Your iOS build is processing on EAS servers.
echo You can download it from the EAS dashboard:
echo   https://dashboard.expo.dev
echo.
echo Next steps:
echo   1. Go to https://dashboard.expo.dev
echo   2. Select your project: 'mobile'
echo   3. Find your completed build
echo   4. For Preview: Download the .ipa file
echo   5. For Production: Use Xcode to submit to App Store
echo.
echo ==========================================
echo.

endlocal
