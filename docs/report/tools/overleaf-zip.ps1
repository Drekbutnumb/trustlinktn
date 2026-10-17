# Packs what Overleaf needs to compile the report (pdfLaTeX works: main.tex is the main file) into
# docs/report/overleaf.zip: main.tex, preamble.tex, frontmatter/, chapters/, figures/ and the rendered diagrams
# uml/out/ (Overleaf does not run PlantUML). Usage: powershell -NoProfile -File docs/report/tools/overleaf-zip.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ("overleaf-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    foreach ($item in "main.tex", "preamble.tex", "frontmatter", "chapters", "figures") {
        Copy-Item -Recurse (Join-Path $root $item) (Join-Path $stage $item)
    }
    New-Item -ItemType Directory -Path (Join-Path $stage "uml") | Out-Null
    Copy-Item -Recurse (Join-Path $root "uml\out") (Join-Path $stage "uml\out")
    Get-ChildItem $stage -Recurse -Force -Filter ".placeholders" | Remove-Item -Force
    $zip = Join-Path $root "overleaf.zip"
    if (Test-Path $zip) { Remove-Item -Force $zip }
    Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip
    Write-Host "Wrote $zip"
} finally {
    Remove-Item -Recurse -Force $stage
}
