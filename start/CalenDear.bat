@echo off
rem Starts CalenDear (Windows). In the release folder this file sits next to the package calendear-*.whl;
rem in the repository it takes the service from backend\ and the app from prototype\dist.
rem Only uv (https://docs.astral.sh/uv/) is needed: it sets up Python and all packages in the user folder.
rem Further arguments are passed on to "calendear serve", e.g. --host 0.0.0.0 for the phone.
setlocal
set "HERE=%~dp0"
set "PATH=%USERPROFILE%\.local\bin;%USERPROFILE%\.cargo\bin;%PATH%"

where uv >nul 2>nul
if not errorlevel 1 goto have_uv
echo CalenDear needs the helper program uv ^(by Astral^) once. It sets up Python and everything else
echo for CalenDear in your user folder; nothing is installed system-wide.
set /p "ANSWER=Install uv now? [Y/n] "
if /i "%ANSWER%"=="n" goto cancelled
if /i "%ANSWER%"=="no" goto cancelled
powershell -NoProfile -ExecutionPolicy ByPass -Command "irm https://astral.sh/uv/install.ps1 | iex"
where uv >nul 2>nul
if errorlevel 1 goto failed

:have_uv
set "FROM="
set "STATIC="
set "REFRESH="
for %%f in ("%HERE%calendear-*.whl") do set "FROM=%%~ff"
if defined FROM goto start
if not exist "%HERE%..\backend\pyproject.toml" goto missing
set "FROM=%HERE%..\backend"
set "STATIC=--static "%HERE%..\prototype\dist""
rem in the repository: rebuild changed code every time
set "REFRESH=--reinstall-package calendear"

:start
echo Starting CalenDear. The first start downloads about 150 MB and takes a few minutes.
uvx --python 3.12 %REFRESH% --from "%FROM%" --with pillow-heif calendear serve %STATIC% %*
goto done

:cancelled
echo Cancelled. To install uv yourself: https://docs.astral.sh/uv/
goto done

:failed
echo uv could not be installed. Please install it yourself: https://docs.astral.sh/uv/
goto done

:missing
echo The CalenDear package ^(calendear-*.whl^) is missing next to this file.

:done
pause
endlocal
