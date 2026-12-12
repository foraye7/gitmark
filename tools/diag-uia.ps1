param(
    [string]$Edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    [string]$ProfileDir = "$env:TEMP\tm-uia-diag"
)

$OutputEncoding = [Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Get-EdgeWindows {
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $cond = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ClassNameProperty, "Chrome_WidgetWin_1")
    return $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
}

if (Test-Path $ProfileDir) { Remove-Item $ProfileDir -Recurse -Force -ErrorAction SilentlyContinue }

$proc = Start-Process -FilePath $Edge -ArgumentList @(
    "--user-data-dir=$ProfileDir",
    "--no-first-run",
    "--no-default-browser-check",
    "--new-window",
    "edge://extensions/"
) -PassThru

Start-Sleep -Seconds 6

$win = $null
foreach ($w in Get-EdgeWindows) {
    try {
        $n = $w.Current.Name
        $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($w.Current.ProcessId)" -ErrorAction SilentlyContinue).CommandLine
        $iso = if ($cmd -like "*tm-uia-diag*") { "ISOLATED" } else { "user-profile" }
        Write-Output ("窗口: [{0}] pid={1} {2}" -f $n, $w.Current.ProcessId, $iso)
        if ($n -match "扩展" -and $iso -eq "ISOLATED") { $win = $w }
    } catch {}
}

if (-not $win) { Write-Output "没找到独立的扩展页窗口"; exit 1 }

Write-Output "---- 扩展页内元素 ----"
$all = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants,
    [System.Windows.Automation.Condition]::TrueCondition)
$i = 0
foreach ($el in $all) {
    try {
        $name = $el.Current.Name
        $type = $el.Current.ControlType.ProgrammaticName -replace "ControlType\.", ""
        $aid = $el.Current.AutomationId
        if ($name) {
            Write-Output ("{0}`t{1}`t{2}" -f $type, $name, $aid)
        }
    } catch {}
    $i++
    if ($i -gt 900) { break }
}
Write-Output "---- 结束 ----"
