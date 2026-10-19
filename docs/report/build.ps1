param([switch]$OnlyUml, [switch]$OnlyPdf, [switch]$NoBreakCheck)
$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$tools = Join-Path $env:USERPROFILE "tools"
$java = Join-Path $env:USERPROFILE ".jdks\jdk-17.0.20.1+1\bin\java.exe"
$plantuml = Join-Path $tools "plantuml\plantuml.jar"
$env:GRAPHVIZ_DOT = Join-Path $tools "graphviz\Graphviz-16.1.0-win64\bin\dot.exe"
$tectonic = Join-Path $tools "tectonic\tectonic.exe"

if (-not $OnlyPdf) {
    $src = Join-Path $here "uml\src"
    $out = Join-Path $here "uml\out"
    New-Item -ItemType Directory -Force $out | Out-Null
    $files = Get-ChildItem $src -Filter *.puml
    Write-Host "UML: $($files.Count) diagrams"
    & $java "-Djava.awt.headless=true" "-DPLANTUML_LIMIT_SIZE=16384" -jar $plantuml -charset UTF-8 -tpng -o $out ($files | ForEach-Object { $_.FullName })
    if ($LASTEXITCODE -ne 0) { Write-Error "PlantUML failed ($LASTEXITCODE)"; exit 1 }
}

if (-not $OnlyUml) {
    Push-Location $here
    try {
        $text = Join-Path ([System.IO.Path]::GetTempPath()) "trustlinktn-report-text.json"
        $report = Join-Path ([System.IO.Path]::GetTempPath()) "trustlinktn-report-breaks.txt"
        for ($round = 1; $round -le 6; $round++) {
            & $tectonic -X compile --keep-logs main.tex
            if ($LASTEXITCODE -ne 0) { Write-Error "Tectonic failed ($LASTEXITCODE)"; exit 1 }
            if ($NoBreakCheck) { break }
            node (Join-Path $here "tools\pdf-text.cjs") main.pdf $text
            uv run --no-project python -I (Join-Path $here "tools\check-breaks.py") $text $report
            if ($LASTEXITCODE -eq 0) { break }
            if ($round -eq 6) { Write-Error "Headings still stranded after $round rounds: see $report"; exit 1 }
            uv run --no-project python -I (Join-Path $here "tools\fix-breaks.py") $report
            if ($LASTEXITCODE -ne 0) { Write-Error "Could not fix the stranded headings: see $report"; exit 1 }
        }
        Write-Host "Built $(Join-Path $here 'main.pdf')"
    } finally {
        Pop-Location
    }
}
