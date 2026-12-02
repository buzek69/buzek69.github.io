# Creates "Bring Sally Up Trainer" (and a matching Stop shortcut) on the desktop.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot   # this script lives in local/
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell

function New-Shortcut($name, $target, $arguments, $description, $icon, $windowStyle) {
    $path = Join-Path $desktop "$name.lnk"
    $lnk = $shell.CreateShortcut($path)
    $lnk.TargetPath = $target
    $lnk.Arguments = $arguments
    $lnk.WorkingDirectory = $root
    $lnk.Description = $description
    $lnk.IconLocation = $icon
    $lnk.WindowStyle = $windowStyle   # 1 = normal, 7 = minimized
    $lnk.Save()
    Write-Host "Created: $path"
}

$icons = "$env:SystemRoot\System32\imageres.dll"
New-Shortcut 'Bring Sally Up Trainer' (Join-Path $root 'start.bat') '' 'Start the Bring Sally Up Trainer' "$icons,190" 7
New-Shortcut 'Stop Bring Sally Up Trainer' (Join-Path $root 'start.bat') '--stop' 'Stop the Bring Sally Up Trainer server' "$icons,98" 7
