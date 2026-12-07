# Fetch the pinned binary inputs of the Windows installer into a fresh directory and verify each one:
#   gui      the Panel bundle (sunshine-gui.exe + its native plugin), a release asset of the Panel tag pinned in
#            installer-inputs.json; the pinned commit must be the committed Panel submodule, so the GUI and the setup UI
#            built from that submodule (build-setup-ui.ps1) are one Panel build boundary
# A changed hash fails the step: bump installer-inputs.json deliberately, never fetch "latest".
# The WebView2 bootstrapper is not an input: the installer worker downloads it from Microsoft when the Runtime is missing
# (tools/installer_webview2.h), so nothing of Microsoft's is pinned or shipped.
# usage: fetch-installer-inputs.ps1 -Destination <new dir>   -> <dir>/gui/

param([Parameter(Mandatory)][string]$Destination)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$pins = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'installer-inputs.json') | ConvertFrom-Json

function Assert-Digest([string]$Path, [string]$Sha256) {
    $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $Sha256) { throw "sha256 mismatch for ${Path}: expected $Sha256, got $actual" }
}

function Get-PortableGui($Pin, [string]$Zip, [string]$GuiDir) {
    Invoke-WebRequest -Uri $Pin.url -OutFile $Zip -MaximumRetryCount 4 -RetryIntervalSec 5
    if ((Get-Item -LiteralPath $Zip).Length -ne $Pin.size) { throw 'Pinned portable ZIP size mismatch' }
    Assert-Digest $Zip $Pin.sha256
    $archive = [IO.Compression.ZipFile]::OpenRead($Zip)
    try {
        New-Item -ItemType Directory -Path $GuiDir | Out-Null
        foreach ($name in @('sunshine-gui.exe', 'alkaidlab-plugin-stylus.dll')) {
            $member = "Sunshine/assets/gui/$name"
            $entries = @($archive.Entries | Where-Object { $_.FullName.Replace('\', '/') -ceq $member })
            if ($entries.Count -ne 1) { throw "Expected one $member in the pinned portable ZIP" }
            $path = Join-Path $GuiDir $name
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entries[0], $path)
            Assert-Digest $path $Pin.files.$name
        }
    } finally {
        $archive.Dispose()
    }
}

if (Test-Path -LiteralPath $Destination) { throw 'Choose a fresh destination' }
New-Item -ItemType Directory -Path $Destination | Out-Null

# The Panel pin and the committed Panel submodule must agree.
$entry = git -C (Join-Path $PSScriptRoot '..') ls-tree HEAD src_assets/common/sunshine-control-panel
if ($LASTEXITCODE -ne 0 -or $entry -notmatch '^160000 commit ([0-9a-f]{40})\s') { throw 'Unable to resolve the committed Panel submodule' }
if ($Matches[1] -ne $pins.gui.commit) {
    throw "Panel submodule is at $($Matches[1]) but scripts/installer-inputs.json pins the GUI of $($pins.gui.commit) ($($pins.gui.tag)); bump the pin together with the submodule"
}

$guiZip = Join-Path $Destination $pins.gui.asset
$guiDir = Join-Path $Destination 'gui'
$primaryUrl = "https://github.com/$($pins.gui.repository)/releases/download/$($pins.gui.tag)/$($pins.gui.asset)"
try {
    $portable = $null
    try {
        Invoke-WebRequest -Uri $primaryUrl -OutFile $guiZip -MaximumRetryCount 4 -RetryIntervalSec 5
    } catch {
        $portable = $pins.gui.portableFallback
        if ($_.Exception.Response.StatusCode -ne 404 -or !$portable -or $portable.panelCommit -ne $pins.gui.commit) { throw }
    }
    if ($portable) {
        Write-Output "Panel asset returned 404. Fetching its GUI from the pinned Sunshine portable release."
        Get-PortableGui $portable $guiZip $guiDir
    } else {
        Assert-Digest $guiZip $pins.gui.sha256
        Expand-Archive -LiteralPath $guiZip -DestinationPath $guiDir
    }
} finally {
    if (Test-Path -LiteralPath $guiZip) { Remove-Item -LiteralPath $guiZip }
}
foreach ($name in @('sunshine-gui.exe', 'alkaidlab-plugin-stylus.dll')) {
    $file = Get-Item -LiteralPath (Join-Path $Destination "gui/$name")
    if ($file.Length -eq 0) { throw "Empty required GUI file: $name" }
}

Write-Output "GUI $($pins.gui.tag) ($($pins.gui.commit)) verified in $Destination"
