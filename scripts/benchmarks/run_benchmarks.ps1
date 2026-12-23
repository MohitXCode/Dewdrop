param(
    [string[]]$Scenarios = @("A","B","C","D","E","F","G","H","I","J","K","L","M","combined"),
    [int]$SettleSeconds = 5,
    [int]$CpuWindowSeconds = 3,
    [ValidateSet("json","csv")]
    [string]$Format = "json",
    [string]$OutputPath = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$exe = Join-Path $repoRoot "src-tauri\target\qa\dewdrop-qa.exe"
if (-not (Test-Path $exe)) {
    throw "Isolated QA binary not found at $exe. Run 'pnpm qa:build' first."
}

$seedPy = Join-Path $PSScriptRoot "seed_qa_db.py"
$qaDir = Join-Path $env:APPDATA "app.dewdrop.desktop.qa"
$tempTemplate = Join-Path $env:TEMP ("dewdrop-qa-template-" + [guid]::NewGuid().ToString("N") + ".db")

function Get-ChildTreePids {
    param([int]$RootPid)
    $all = Get-CimInstance Win32_Process -Filter "Name='dewdrop-qa.exe' OR Name='msedgewebview2.exe'"
    $byParent = @{}
    foreach ($p in $all) {
        $ppid = [int]$p.ParentProcessId
        if (-not $byParent.ContainsKey($ppid)) { $byParent[$ppid] = @() }
        $byParent[$ppid] += $p
    }
    $result = @()
    $queue = New-Object System.Collections.Queue
    $queue.Enqueue($RootPid)
    $seen = @{}
    while ($queue.Count -gt 0) {
        $curr = $queue.Dequeue()
        if ($seen.ContainsKey($curr)) { continue }
        $seen[$curr] = $true
        foreach ($proc in $all) {
            if ([int]$proc.ProcessId -eq $curr) { $result += $proc }
        }
        if ($byParent.ContainsKey($curr)) {
            foreach ($child in $byParent[$curr]) { $queue.Enqueue([int]$child.ProcessId) }
        }
    }
    return $result
}

try {
    # Initialize clean 015 template DB in isolated QA dir
    Get-Process -Name "dewdrop-qa" -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Milliseconds 400
    Remove-Item (Join-Path $qaDir "dewdrop.db*") -Force -ErrorAction SilentlyContinue
    $initProc = Start-Process -FilePath $exe -PassThru
    Start-Sleep -Seconds 6
    Stop-Process -Id $initProc.Id -Force
    Start-Sleep -Milliseconds 400
    python -c "import sqlite3, os; c=sqlite3.connect(os.path.join(os.environ['APPDATA'],'app.dewdrop.desktop.qa','dewdrop.db')); c.execute('PRAGMA wal_checkpoint(TRUNCATE)'); c.close()"
    Copy-Item (Join-Path $qaDir "dewdrop.db") $tempTemplate -Force

    $Scenarios = @($Scenarios | ForEach-Object { $_ -split "," } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    $results = @()
    $logicalCores = (Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors

    foreach ($s in $Scenarios) {
        Get-Process -Name "dewdrop-qa" -ErrorAction SilentlyContinue | Stop-Process -Force
        Start-Sleep -Milliseconds 400

        python $seedPy --template $tempTemplate --scenario $s
        if ($LASTEXITCODE -ne 0) { throw "Failed seeding scenario $s" }

        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $proc = Start-Process -FilePath $exe -PassThru
        for ($i = 0; $i -lt 100; $i++) {
            $children = Get-ChildTreePids -RootPid $proc.Id
            if ($children.Count -ge 2) { break }
            Start-Sleep -Milliseconds 50
        }
        $startupMs = $sw.ElapsedMilliseconds

        Start-Sleep -Seconds $SettleSeconds
        $procs1 = Get-ChildTreePids -RootPid $proc.Id
        $cpu1 = @{}
        foreach ($p in $procs1) { $cpu1[[int]$p.ProcessId] = ([double]$p.KernelModeTime + [double]$p.UserModeTime) }
        Start-Sleep -Seconds $CpuWindowSeconds
        $procs2 = Get-ChildTreePids -RootPid $proc.Id

        $rustWs = 0L; $rustPriv = 0L; $rustHandles = 0; $rustThreads = 0; $rustCpu = 0.0
        $wvCount = 0; $wvWs = 0L; $wvPriv = 0L; $wvHandles = 0; $wvThreads = 0; $wvCpu = 0.0
        foreach ($p in $procs2) {
            $pidInt = [int]$p.ProcessId
            $t2 = ([double]$p.KernelModeTime + [double]$p.UserModeTime)
            $t1 = if ($cpu1.ContainsKey($pidInt)) { $cpu1[$pidInt] } else { $t2 }
            $pct = ((($t2 - $t1) / 10000000.0) / ($CpuWindowSeconds * $logicalCores)) * 100.0
            if ($p.Name -eq "dewdrop-qa.exe") {
                $rustWs += [long]$p.WorkingSetSize; $rustPriv += [long]$p.PrivatePageCount
                $rustHandles += [int]$p.HandleCount; $rustThreads += [int]$p.ThreadCount; $rustCpu += $pct
            } else {
                $wvCount++; $wvWs += [long]$p.WorkingSetSize; $wvPriv += [long]$p.PrivatePageCount
                $wvHandles += [int]$p.HandleCount; $wvThreads += [int]$p.ThreadCount; $wvCpu += $pct
            }
        }

        $row = [PSCustomObject]@{
            Scenario = $s
            RustWsMB = [math]::Round($rustWs / 1MB, 2)
            RustPrivMB = [math]::Round($rustPriv / 1MB, 2)
            RustHandles = $rustHandles
            RustThreads = $rustThreads
            RustCpuPct = [math]::Round($rustCpu, 2)
            Wv2Procs = $wvCount
            Wv2WsSumMB = [math]::Round($wvWs / 1MB, 2)
            Wv2PrivSumMB = [math]::Round($wvPriv / 1MB, 2)
            Wv2SharedEstMB = [math]::Round([math]::Max(0, $wvWs - $wvPriv) / 1MB, 2)
            Wv2Handles = $wvHandles
            Wv2Threads = $wvThreads
            Wv2CpuPct = [math]::Round($wvCpu, 2)
            StartupMs = $startupMs
        }
        $results += $row
        Get-Process -Name "dewdrop-qa" -ErrorAction SilentlyContinue | Stop-Process -Force
    }

    $outputText = if ($Format -eq "csv") {
        ($results | ConvertTo-Csv -NoTypeInformation) -join "`n"
    } else {
        $results | ConvertTo-Json -Depth 3
    }
    if ($OutputPath) {
        Set-Content -Path $OutputPath -Value $outputText -Encoding UTF8
    } else {
        Write-Output $outputText
    }
} finally {
    Get-Process -Name "dewdrop-qa" -ErrorAction SilentlyContinue | Stop-Process -Force
    Remove-Item $tempTemplate -Force -ErrorAction SilentlyContinue
}
