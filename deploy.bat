@echo off
setlocal

rem ============================================================
rem  company-analysis deploy (GitHub Pages, serves main /docs)
rem  Double-click after editing to publish the site.
rem
rem  Steps:
rem    1. Refresh the cache stamp (?v=) of docs/.
rem    2. Run the tests (Node.js). Stops here if a test fails.
rem    3. Stop if a user name or a user folder path is found (public repo).
rem    4. Commit with the GitHub noreply address and push to main.
rem
rem  This script does not rebuild the data. To update the data, run
rem  C:\stock_analysis\tools\sync_public_company_data.py first.
rem  If the data changed, rebuild the expected values of the tests too
rem  (see README.md).
rem
rem  Site:    https://minnanosaiban.github.io/company-analysis/
rem  Actions: https://github.com/minnanosaiban/company-analysis/actions
rem ============================================================

set PYTHONUTF8=1

rem Never publish a personal address: always commit as the GitHub noreply user.
set "GIT_AUTHOR_NAME=minnanosaiban"
set "GIT_AUTHOR_EMAIL=146227264+minnanosaiban@users.noreply.github.com"
set "GIT_COMMITTER_NAME=%GIT_AUTHOR_NAME%"
set "GIT_COMMITTER_EMAIL=%GIT_AUTHOR_EMAIL%"

echo === Deploy company-analysis to GitHub Pages ===
cd /d "%~dp0"
echo Current: %CD%

set BRANCH=
for /f %%b in ('git branch --show-current') do set BRANCH=%%b
if not "%BRANCH%"=="main" (
    echo [ERROR] The current branch is "%BRANCH%", not main. Nothing was pushed.
    pause
    exit /b 1
)

echo === Refresh the cache stamp ===
python tools\stamp_version.py
if errorlevel 1 (
    echo [ERROR] tools\stamp_version.py failed. Nothing was pushed.
    pause
    exit /b 1
)

echo === Test ===
node tests\logic.test.mjs
if errorlevel 1 goto test_failed
node tests\charts.test.mjs
if errorlevel 1 goto test_failed
node tests\export.test.mjs
if errorlevel 1 goto test_failed

echo === Check for personal info ===
git add -A
git grep --cached -I -n -i -E "m[u]kai|[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9_.-]+" -- . ":!.github/workflows/privacy-check.yml"
if not errorlevel 1 (
    echo [ERROR] The lines above may contain personal info. Nothing was pushed.
    pause
    exit /b 1
)

echo === Commit ^& Push to GitHub, main ===
git commit -m "Update company-analysis" || echo No changes to commit

rem Stop if a commit that is not on origin/main yet has another address.
git log origin/main..HEAD --format="%%ae%%n%%ce" | findstr /v /c:"@users.noreply.github.com" >nul
if not errorlevel 1 (
    echo [ERROR] A commit that is not pushed yet has a personal address. Nothing was pushed.
    echo         Check: git log origin/main..HEAD --format="%%h %%ae %%ce %%s"
    pause
    exit /b 1
)

rem Push only when there is something new.
set AHEAD=
for /f %%n in ('git rev-list --count origin/main..HEAD 2^>nul') do set AHEAD=%%n
if "%AHEAD%"=="0" (
    echo Nothing new to push.
    goto done
)

set TRIES=0
:do_push
set /a TRIES+=1
rem From the 2nd try, use HTTP/1.1 (network or HTTP/2 hiccups).
if %TRIES% equ 1 git push -u origin main
if %TRIES% gtr 1 git -c http.version=HTTP/1.1 push -u origin main
if %errorlevel% equ 0 goto pushed
if %TRIES% lss 3 (
    echo [WARN] Push failed on try %TRIES% of 3. Trying again in 5 seconds.
    %SystemRoot%\System32\timeout.exe /t 5 /nobreak >nul
    goto do_push
)
echo [ERROR] Git push failed 3 times. Your commit is saved on this PC. Run this again later.
pause
exit /b 1

:pushed
echo Pushed. The site is updated in a minute or two.
echo   https://github.com/minnanosaiban/company-analysis/actions

:done
echo === Done ===
pause
exit /b 0

:test_failed
echo [ERROR] A test failed. Nothing was pushed.
pause
exit /b 1
