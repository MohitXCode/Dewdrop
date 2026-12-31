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
$stage = "$out/stage-$([guid]::NewGuid())"
New-Item -Type Directory -Path "$stage/Assets" -Force | Out-Null
Copy-Item -LiteralPath $exe.FullName -Destination "$stage/dewdrop.exe"
foreach ($asset in 'StoreLogo','Square150x150Logo','Square44x44Logo') {
    Copy-Item -LiteralPath "$root/src-tauri/icons/$asset.png" -Destination "$stage/Assets"
}
[xml]$xml = Get-Content -Raw "$PSScriptRoot/AppxManifest.xml"
$xml.Package.Identity.SetAttribute('Name',$env:STORE_IDENTITY_NAME)
$xml.Package.Identity.SetAttribute('Publisher',$env:STORE_PUBLISHER)
$xml.Package.Identity.SetAttribute('Version',$packageVersion)
$xml.Package.Properties.DisplayName = $env:STORE_DISPLAY_NAME
$xml.Package.Properties.PublisherDisplayName = $env:STORE_PUBLISHER_DISPLAY_NAME
$xml.Package.Applications.Application.VisualElements.SetAttribute('DisplayName',$env:STORE_DISPLAY_NAME)
$xml.Save("$stage/AppxManifest.xml")
& $makeAppx.FullName pack /d $stage /p "$out/Dewdrop.msix" /o
if ($LASTEXITCODE) { throw 'MSIX validation or packaging failed.' }
Write-Host "Dewdrop $version packaged as $packageVersion"
Get-FileHash "$out/Dewdrop.msix"
