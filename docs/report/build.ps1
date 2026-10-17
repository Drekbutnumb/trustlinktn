# Builds the report: every UML diagram (PlantUML + Graphviz) to uml/out/*.png, then main.pdf (Tectonic).
# Usage (from anywhere): powershell -NoProfile -ExecutionPolicy Bypass -File docs/report/build.ps1 [-OnlyUml] [-OnlyPdf]
# Tools (downloaded 2026-10-17 with the user's OK): C:\Users\<you>\tools\{plantuml,graphviz,tectonic}, Java 17 in
# C:\Users\<you>\.jdks. Overleaf builds main.tex as it is (the PNGs of uml/out must be uploaded with it).
param([switch]$OnlyUml, [switch]$OnlyPdf)
$ErrorActionPreference = "Continue"  # tectonic and java write notices to stderr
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
    # one JVM for all of them; -charset for the French words
    # PLANTUML_LIMIT_SIZE: the default 4096 px cuts large diagrams at 300 dpi
    & $java "-Djava.awt.headless=true" "-DPLANTUML_LIMIT_SIZE=16384" -jar $plantuml -charset UTF-8 -tpng -o $out ($files | ForEach-Object { $_.FullName })
    if ($LASTEXITCODE -ne 0) { Write-Error "PlantUML failed ($LASTEXITCODE)"; exit 1 }
}

if (-not $OnlyUml) {
    Push-Location $here
    try {
        & $tectonic -X compile --keep-logs main.tex
        if ($LASTEXITCODE -ne 0) { Write-Error "Tectonic failed ($LASTEXITCODE)"; exit 1 }
        Write-Host "Built $(Join-Path $here 'main.pdf')"
    } finally {
        Pop-Location
    }
}
