# Builds ONE chapter alone (with the preamble and the references) into _<name>.pdf, then renders its pages to
# PNG images in tools/pages/<name>/ (p001.png, ...) so they can be looked at. Several chapters can build at
# the same time (each has its own files). Diagrams: build.ps1 -OnlyUml first, or -Uml here.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File docs/report/tools/build-chapter.ps1 chapter3 [-Uml -Prefix c3-]
# A thumbnail sheet of the pages: uv run python -I docs/report/tools/sheet.py docs/report/tools/pages/chapter3 1 24 out.png
param([Parameter(Mandatory = $true)][string]$Name, [switch]$Uml, [string]$Prefix = "")
$ErrorActionPreference = "Continue"  # tectonic and java write notices to stderr
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$tools = Join-Path $env:USERPROFILE "tools"

if ($Uml) {
    $java = Join-Path $env:USERPROFILE ".jdks\jdk-17.0.20.1+1\bin\java.exe"
    $env:GRAPHVIZ_DOT = Join-Path $tools "graphviz\Graphviz-16.1.0-win64\bin\dot.exe"
    $files = Get-ChildItem (Join-Path $root "uml\src") -Filter "$Prefix*.puml"
    & $java "-Djava.awt.headless=true" "-DPLANTUML_LIMIT_SIZE=16384" -jar (Join-Path $tools "plantuml\plantuml.jar") -charset UTF-8 -tpng -o (Join-Path $root "uml\out") ($files | ForEach-Object { $_.FullName })
}

$wrapper = Join-Path $root "_$Name.tex"
@"
\documentclass[12pt,a4paper]{report}
\input{preamble}
\begin{document}
\pagestyle{fancy}
\input{chapters/$Name}
\input{chapters/references}
\end{document}
"@ | Set-Content -Encoding utf8 $wrapper

Push-Location $root
try {
    & (Join-Path $tools "tectonic\tectonic.exe") -X compile --keep-logs "_$Name.tex" 2>&1 |
        Select-String -Pattern "^error|Overfull|! " | Select-Object -First 40 | ForEach-Object { $_.Line }
    if ($LASTEXITCODE -ne 0) { Write-Error "build failed: see _$Name.log"; exit 1 }
} finally {
    Pop-Location
}

$out = Join-Path $root "tools\pages\$Name"
if (Test-Path $out) { Get-ChildItem $out -Filter p*.png | Remove-Item -Force }
node (Join-Path $root "tools\render.cjs") (Join-Path $root "_$Name.pdf") $out 1.0 | Out-Null
$count = (Get-ChildItem $out -Filter p*.png).Count
Write-Host "Built _$Name.pdf: $count pages, images in $out (p001.png ...)"
