# Disposable Windows runner only: never replace a developer's installation.
$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true") { throw "Run only on a disposable GitHub-hosted runner." }
$root = Join-Path $env:LOCALAPPDATA "ZhiKe"
if (Test-Path $root) { throw "Existing profile" }
$setup = (Resolve-Path "$PSScriptRoot/../dist/ZhiKe-Windows-x64-Setup.exe").Path
function Install-ZhiKe {
    $p = Start-Process $setup -ArgumentList "/S" -PassThru -Wait
    if ($p.ExitCode -ne 0) { throw "Installer failed" }
}
Install-ZhiKe
Set-Content "$root/.env" "MODE=demo" -Encoding ascii
New-Item "$root/data" -ItemType Directory | Out-Null
Set-Content "$root/data/probe" "keep"
Install-ZhiKe
$program = "$root/program"
foreach ($f in @("runtime/pythonw.exe", "native/windows/ZhiKe.exe", "VERSION", "app.py")) {
    if (!(Test-Path "$program/$f")) { throw "Missing $f" }
}
if (Get-ChildItem $program -Recurse -Force | Where-Object { $_.Name -in @("pytest","tests","__pycache__",".local-browsers") -or $_.Extension -eq ".pyc" }) {
    throw "Development files in installer"
}
python "$PSScriptRoot/check_payload.py" "$program" windows
if ($LASTEXITCODE) { throw "Installed application mismatch" }
Push-Location $root
& "$program/runtime/python.exe" -B "$PSScriptRoot/check_upgrade.py" "$program"
if ($LASTEXITCODE) { throw "Upgrade verification failed" }
& "$program/runtime/python.exe" -B -c 'import app; from documents import reader; reader();print(app.student.VERSION)'
if ($LASTEXITCODE) { throw "Embedded Python failed" }
& "$program/runtime/python.exe" -B "$PSScriptRoot/check_login.py"
if ($LASTEXITCODE) { throw "Login window failed" }
Pop-Location
$p = Start-Process "$root/Uninstall.exe" -ArgumentList "/S" -Wait -PassThru
if ($p.ExitCode -or (Test-Path $program) -or (Get-Content "$root/data/probe") -ne "keep" -or (Get-Content "$root/.env") -ne "MODE=demo") { throw "Uninstall or upgrade failed" }
