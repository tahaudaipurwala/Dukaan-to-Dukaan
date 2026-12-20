#Requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$failCount = 0

function Write-Check {
    param([string]$Name,[string]$Status,[string]$Details)
    $color = 'Green'
    if ($Status -eq 'WARN') { $color = 'Yellow' }
    if ($Status -eq 'FAIL') { $color = 'Red' }
    Write-Host ("[{0,-4}] {1,-22} {2}" -f $Status, $Name, $Details) -ForegroundColor $color
}

Write-Host ""
Write-Host "Dukaan-to-Dukaan - Windows 11 Environment Check" -ForegroundColor Cyan
Write-Host "------------------------------------------------" -ForegroundColor Cyan

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($null -eq $nodeCmd) {
    Write-Check -Name 'Node.js' -Status 'FAIL' -Details 'Not found on PATH. Install Node.js 22 LTS or newer.'
    $failCount++
} else {
    $nodeVersion = (& node -v).Trim()
    if ($nodeVersion -match '^v(\d+)\.') {
        $nodeMajor = [int]$Matches[1]
        if ($nodeMajor -ge 22) {
            Write-Check -Name 'Node.js' -Status 'PASS' -Details "$nodeVersion ($($nodeCmd.Source))"
        } else {
            Write-Check -Name 'Node.js' -Status 'FAIL' -Details "$nodeVersion found; Node.js >= 22 is required."
            $failCount++
        }
    } else {
        Write-Check -Name 'Node.js' -Status 'FAIL' -Details "Could not parse version string: $nodeVersion"
        $failCount++
    }
}

$npmCmd = Get-Command npm -ErrorAction SilentlyContinue
if ($null -eq $npmCmd) {
    Write-Check -Name 'npm' -Status 'FAIL' -Details 'Not found on PATH.'
    $failCount++
} else {
    $npmVersion = (& npm -v).Trim()
    Write-Check -Name 'npm' -Status 'PASS' -Details "v$npmVersion ($($npmCmd.Source))"
}

$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if ($null -eq $gitCmd) {
    Write-Check -Name 'Git' -Status 'FAIL' -Details 'Not found on PATH. Install Git for Windows.'
    $failCount++
} else {
    $gitVersion = (& git --version).Trim()
    Write-Check -Name 'Git' -Status 'PASS' -Details "$gitVersion ($($gitCmd.Source))"
}

$chromePaths = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Chromium\Application\chrome.exe"
)
$foundChrome = $null
foreach ($candidate in $chromePaths) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { $foundChrome = $candidate; break }
}
if ($null -eq $foundChrome) {
    $chromeCmd = Get-Command chrome -ErrorAction SilentlyContinue
    if ($null -ne $chromeCmd) { $foundChrome = $chromeCmd.Source }
}
if ($null -eq $foundChrome) {
    $chromiumCmd = Get-Command chromium -ErrorAction SilentlyContinue
    if ($null -ne $chromiumCmd) { $foundChrome = $chromiumCmd.Source }
}
if ($null -eq $foundChrome) {
    Write-Check -Name 'Chrome / Chromium' -Status 'FAIL' -Details 'Executable not found in standard paths or PATH.'
    $failCount++
} else {
    Write-Check -Name 'Chrome / Chromium' -Status 'PASS' -Details $foundChrome
}

$codeCmd = Get-Command code -ErrorAction SilentlyContinue
if ($null -eq $codeCmd) {
    Write-Check -Name 'VS Code CLI (code)' -Status 'WARN' -Details 'Not on PATH (GUI still works; enable Shell Command in VS Code).'
} else {
    $codeLines = @(& code --version)
    $codeVersion = if ($codeLines.Count -gt 0) { $codeLines[0].Trim() } else { 'detected' }
    Write-Check -Name 'VS Code CLI (code)' -Status 'PASS' -Details "$codeVersion ($($codeCmd.Source))"
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$extClone = Join-Path $repoRoot 'external\agentic-web-reference'
if (Test-Path -LiteralPath (Join-Path $extClone '.git')) {
    Write-Check -Name 'Reference Clone' -Status 'PASS' -Details $extClone
} else {
    Write-Check -Name 'Reference Clone' -Status 'WARN' -Details 'Not cloned yet.'
}

Write-Host "------------------------------------------------" -ForegroundColor Cyan
if ($failCount -gt 0) {
    Write-Host "Result: $failCount mandatory check(s) FAILED." -ForegroundColor Red
    exit 1
} else {
    Write-Host "Result: All mandatory Windows 11 checks PASSED." -ForegroundColor Green
    exit 0
}
