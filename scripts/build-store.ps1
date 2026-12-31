$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$version = (Get-Content -Raw "$root/package.json" | ConvertFrom-Json).version
$config = Get-Content -Raw "$root/src-tauri/tauri.conf.json" | ConvertFrom-Json
$exe = Get-Item "$root/src-tauri/target/release/dewdrop.exe"
if ($version -notmatch '^\d+\.\d+\.\d+$' -or $config.version -ne $version -or
    $exe.VersionInfo.ProductVersion -ne $version -or
    $exe.VersionInfo.ProductName -ne 'Dewdrop') { throw 'Expected a matching production build.' }
if ($env:STORE_RELEASE_TAG -and $env:STORE_RELEASE_TAG -cne "v$version") { throw 'Unexpected release tag.' }
$v = [version]$version
if ($v.Major -ge 65535 -or $v.Minor -gt 65535 -or $v.Build -gt 65535) { throw 'MSIX version overflow.' }
$packageVersion = "$($v.Major+1).$($v.Minor).$($v.Build).0"
foreach ($key in 'STORE_IDENTITY_NAME','STORE_PUBLISHER','STORE_PUBLISHER_DISPLAY_NAME','STORE_DISPLAY_NAME') {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($key))) { throw "Missing $key" }
}
$makeAppx = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\makeappx.exe' |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
if (!$makeAppx) { throw 'Install the Windows SDK with MakeAppx.' }
$out = "$root/src-tauri/target/store"
& python "$root/scripts/verify-windows-branding.py" "$root/src-tauri/icons/icon.ico" $exe.FullName
if ($LASTEXITCODE) { throw 'Embedded application icon verification failed.' }
$stage = "$out/stage-$([guid]::NewGuid())"
New-Item -Type Directory -Path "$stage/Assets" -Force | Out-Null
Copy-Item -LiteralPath $exe.FullName -Destination "$stage/dewdrop.exe"
foreach ($asset in 'StoreLogo','Square150x150Logo','Square44x44Logo') {
    Copy-Item -LiteralPath "$root/src-tauri/icons/$asset.png" -Destination "$stage/Assets"
}
# Windows uses target-size, unplated assets for packaged taskbar icons.
# Without the resource index the shell can fall back to an accent-colored tile.
$makePri = Join-Path $makeAppx.DirectoryName 'makepri.exe'
if (!(Test-Path -LiteralPath $makePri)) { throw 'Install the Windows SDK with MakePri.' }
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Image]::FromFile("$root/src-tauri/icons/icon.png")
$sizes = 16,20,24,30,32,36,40,44,48,60,64,72,80,96,256
try {
    foreach ($size in $sizes) {
        $icon = [System.Drawing.Bitmap]::new($size, $size)
        $graphics = [System.Drawing.Graphics]::FromImage($icon)
        try {
            $graphics.InterpolationMode = 'HighQualityBicubic'
            $graphics.PixelOffsetMode = 'HighQuality'
            $graphics.DrawImage($source, 0, 0, $size, $size)
            if ($icon.GetPixel(0,0).A -ne 0) { throw 'Expected transparent icon corners.' }
            foreach ($variant in '', '_altform-unplated', '_altform-lightunplated') {
                $icon.Save("$stage/Assets/Square44x44Logo.targetsize-$size$variant.png", [System.Drawing.Imaging.ImageFormat]::Png)
            }
        } finally {
            $graphics.Dispose()
            $icon.Dispose()
        }
    }
} finally {
    $source.Dispose()
}
[xml]$xml = Get-Content -Raw "$PSScriptRoot/AppxManifest.xml"
$xml.Package.Identity.SetAttribute('Name',$env:STORE_IDENTITY_NAME)
$xml.Package.Identity.SetAttribute('Publisher',$env:STORE_PUBLISHER)
$xml.Package.Identity.SetAttribute('Version',$packageVersion)
$xml.Package.Properties.DisplayName = $env:STORE_DISPLAY_NAME
$xml.Package.Properties.PublisherDisplayName = $env:STORE_PUBLISHER_DISPLAY_NAME
$xml.Package.Applications.Application.VisualElements.SetAttribute('DisplayName',$env:STORE_DISPLAY_NAME)
$xml.Save("$stage/AppxManifest.xml")
$configPath = "$out/pri-$([guid]::NewGuid()).xml"
& $makePri createconfig /cf $configPath /dq en-US /o
if ($LASTEXITCODE) { throw 'Creating PRI configuration failed.' }
& $makePri new /pr $stage /cf $configPath /mn "$stage/AppxManifest.xml" /of "$stage/resources.pri" /o
if ($LASTEXITCODE) { throw 'Indexing Store resources failed.' }
& $makePri dump /if "$stage/resources.pri" /of "$configPath.dump.xml" /o
if ($LASTEXITCODE) { throw 'Reading the resource index failed.' }
$index = Get-Content -Raw "$configPath.dump.xml"
foreach ($size in $sizes) {
    foreach ($variant in 'unplated', 'lightunplated') {
        if (!$index.Contains("Square44x44Logo.targetsize-${size}_altform-$variant.png")) {
            throw "Missing taskbar asset in PRI for $size ($variant)."
        }
    }
}
& $makeAppx.FullName pack /d $stage /p "$out/Dewdrop.msix" /o
if ($LASTEXITCODE) { throw 'MSIX validation or packaging failed.' }
$verify = "$out/verify-$([guid]::NewGuid())"
& $makeAppx.FullName unpack /p "$out/Dewdrop.msix" /d $verify
if ($LASTEXITCODE) { throw 'MSIX extraction failed.' }
if ((Get-FileHash "$verify/dewdrop.exe").Hash -ne (Get-FileHash $exe.FullName).Hash) {
    throw 'Packaged executable differs from the production build.'
}
if ((Get-FileHash "$verify/resources.pri").Hash -ne (Get-FileHash "$stage/resources.pri").Hash) {
    throw 'Packaged resource index mismatch.'
}
Write-Host "Dewdrop $version packaged as $packageVersion"
Get-FileHash "$out/Dewdrop.msix"
