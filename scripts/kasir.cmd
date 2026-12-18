@echo off
setlocal
rem Use a separate Chrome profile so silent printing stays in the cashier window.
set "shop=%~1"
if not defined shop set "shop=https://mulindah.vercel.app"
for %%D in ("%ProgramFiles%" "%ProgramFiles(x86)%" "%LocalAppData%") do (
  if exist "%%~D\Google\Chrome\Application\chrome.exe" (
    start "" "%%~D\Google\Chrome\Application\chrome.exe" --user-data-dir="%LocalAppData%\Mulindah\Kasir" --no-first-run --kiosk-printing --app="%shop%"
    exit /b 0
  )
)
echo Google Chrome tidak ditemukan. Pasang Chrome untuk cetak nota otomatis.
pause
exit /b 1
