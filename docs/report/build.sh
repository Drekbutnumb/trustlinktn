#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ONLY_UML=0 ONLY_PDF=0 NO_BREAK_CHECK=0
for arg in "$@"; do
  case "$arg" in
    --only-uml) ONLY_UML=1 ;;
    --only-pdf) ONLY_PDF=1 ;;
    --no-break-check) NO_BREAK_CHECK=1 ;;
    *) echo "usage: docs/report/build.sh [--only-uml] [--only-pdf] [--no-break-check]" >&2; exit 2 ;;
  esac
done

JAVA="${JAVA:-java}"
PLANTUML_JAR="${PLANTUML_JAR:-$HOME/tools/plantuml/plantuml.jar}"
TECTONIC="${TECTONIC:-tectonic}"
export GRAPHVIZ_DOT="${GRAPHVIZ_DOT:-$(command -v dot)}"

if [ "$ONLY_PDF" -eq 0 ]; then
  mkdir -p "$HERE/uml/out"
  files=("$HERE"/uml/src/*.puml)
  echo "UML: ${#files[@]} diagrams"
  if ! "$JAVA" -Djava.awt.headless=true -DPLANTUML_LIMIT_SIZE=16384 -jar "$PLANTUML_JAR" -charset UTF-8 -tpng -o "$HERE/uml/out" "${files[@]}"; then
    echo "PlantUML failed" >&2
    exit 1
  fi
fi

if [ "$ONLY_UML" -eq 0 ]; then
  cd "$HERE"
  text="${TMPDIR:-/tmp}/trustlinktn-report-text.json"
  report="${TMPDIR:-/tmp}/trustlinktn-report-breaks.txt"
  for round in 1 2 3 4 5 6; do
    if ! "$TECTONIC" -X compile --keep-logs main.tex; then
      echo "Tectonic failed" >&2
      exit 1
    fi
    [ "$NO_BREAK_CHECK" -eq 1 ] && break
    node "$HERE/tools/pdf-text.cjs" main.pdf "$text"
    uv run --no-project python -I "$HERE/tools/check-breaks.py" "$text" "$report" && break
    if [ "$round" -eq 6 ]; then
      echo "Headings still stranded after $round rounds: see $report" >&2
      exit 1
    fi
    if ! uv run --no-project python -I "$HERE/tools/fix-breaks.py" "$report"; then
      echo "Could not fix the stranded headings: see $report" >&2
      exit 1
    fi
  done
  echo "Built $HERE/main.pdf"
fi
