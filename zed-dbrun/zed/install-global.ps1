param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$tasksSource = Join-Path $scriptDir "tasks.json"
$keymapSource = Join-Path $scriptDir "keymap.json"
$zedDir = Join-Path $env:APPDATA "Zed"

if (-not (Test-Path $zedDir)) {
    New-Item -ItemType Directory -Force -Path $zedDir | Out-Null
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $utf8NoBom)
}

function Merge-JsonArrayFile {
    param(
        [string]$SourcePath,
        [string]$TargetPath,
        [string]$LabelKey = "label"
    )

    $source = Get-Content -Raw -Path $SourcePath | ConvertFrom-Json
    if (-not (Test-Path $TargetPath)) {
        Write-Utf8NoBom -Path $TargetPath -Content (($source | ConvertTo-Json -Depth 20) + "`n")
        Write-Host "Created $TargetPath"
        return
    }

    $existing = Get-Content -Raw -Path $TargetPath | ConvertFrom-Json
    if ($null -eq $existing) { $existing = @() }
    if ($existing -isnot [System.Array]) { $existing = @($existing) }

    $result = New-Object System.Collections.Generic.List[object]
    foreach ($item in $existing) { $result.Add($item) }

    foreach ($item in $source) {
        $key = $item.$LabelKey
        $idx = -1
        for ($i = 0; $i -lt $result.Count; $i++) {
            $existingKey = $result[$i].$LabelKey
            if ($existingKey -and $existingKey -eq $key) { $idx = $i; break }
        }
        if ($idx -ge 0) {
            $result[$idx] = $item
            Write-Host "Updated $($LabelKey): $key"
        } else {
            $result.Add($item)
            Write-Host "Added $($LabelKey): $key"
        }
    }

    $backup = "$TargetPath.bak"
    Copy-Item -Force -Path $TargetPath -Destination $backup
    Write-Utf8NoBom -Path $TargetPath -Content (($result.ToArray() | ConvertTo-Json -Depth 20) + "`n")
    Write-Host "Wrote $TargetPath (backup: $backup)"
}

function Merge-KeymapFile {
    param(
        [string]$SourcePath,
        [string]$TargetPath
    )

    $source = Get-Content -Raw -Path $SourcePath | ConvertFrom-Json
    if (-not (Test-Path $TargetPath)) {
        Write-Utf8NoBom -Path $TargetPath -Content (($source | ConvertTo-Json -Depth 20) + "`n")
        Write-Host "Created $TargetPath"
        return
    }

    $existing = Get-Content -Raw -Path $TargetPath | ConvertFrom-Json
    if ($null -eq $existing) { $existing = @() }
    if ($existing -isnot [System.Array]) { $existing = @($existing) }

    $result = New-Object System.Collections.Generic.List[object]
    foreach ($item in $existing) { $result.Add($item) }

    foreach ($srcBlock in $source) {
        $srcContext = $srcBlock.context
        $idx = -1
        for ($i = 0; $i -lt $result.Count; $i++) {
            if ($result[$i].context -eq $srcContext) { $idx = $i; break }
        }

        if ($idx -ge 0) {
            # Merge bindings into existing context block
            $merged = @{}
            $existingBindings = $result[$i].bindings
            if ($existingBindings) {
                foreach ($prop in $existingBindings.PSObject.Properties) {
                    $merged[$prop.Name] = $prop.Value
                }
            }
            foreach ($prop in $srcBlock.bindings.PSObject.Properties) {
                $merged[$prop.Name] = $prop.Value
                Write-Host "Bound $($prop.Name) in context '$srcContext'"
            }
            $result[$idx] = [pscustomobject]@{
                context  = $srcContext
                bindings = [pscustomobject]$merged
            }
        } else {
            $result.Add($srcBlock)
            Write-Host "Added keymap context block: $srcContext"
        }
    }

    $backup = "$TargetPath.bak"
    Copy-Item -Force -Path $TargetPath -Destination $backup
    Write-Utf8NoBom -Path $TargetPath -Content (($result.ToArray() | ConvertTo-Json -Depth 20) + "`n")
    Write-Host "Wrote $TargetPath (backup: $backup)"
}

$tasksTarget = Join-Path $zedDir "tasks.json"
$keymapTarget = Join-Path $zedDir "keymap.json"

Write-Host "Installing dbrun Zed tasks/keymap into $zedDir"
Write-Host ""
Merge-JsonArrayFile -SourcePath $tasksSource -TargetPath $tasksTarget -LabelKey "label"
Write-Host ""
Merge-KeymapFile -SourcePath $keymapSource -TargetPath $keymapTarget
Write-Host ""
Write-Host "Done. Restart Zed (or reopen) to pick up global tasks/keymap."
Write-Host "Tasks call node directly; ensure node is on PATH and 'npm install' was run in the repo root."
