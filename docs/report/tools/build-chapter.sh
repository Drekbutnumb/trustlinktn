#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="" UML=0 PREFIX=""
while [ $# -gt 0 ]; do
  case "$1" in
    --uml) UML=1 ;;
    --prefix) PREFIX="$2"; shift ;;
    -*) echo "usage: docs/report/tools/build-chapter.sh NAME [--uml] [--prefix P]" >&2; exit 2 ;;
    *) NAME="$1" ;;
  esac
  shift
done
[ -n "$NAME" ] || { echo "usage: docs/report/tools/build-chapter.sh NAME [--uml] [--prefix P]" >&2; exit 2; }

if [ "$UML" -eq 1 ]; then
  export GRAPHVIZ_DOT="${GRAPHVIZ_DOT:-$(command -v dot)}"
  "${JAVA:-java}" -Djava.awt.headless=true -DPLANTUML_LIMIT_SIZE=16384 -jar "${PLANTUML_JAR:-$HOME/tools/plantuml/plantuml.jar}" \
    -charset UTF-8 -tpng -o "$ROOT/uml/out" "$ROOT"/uml/src/"$PREFIX"*.puml
fi

cat >"$ROOT/_$NAME.tex" <<EOF
\documentclass[12pt,a4paper]{report}
\input{preamble}
\begin{document}
\pagestyle{fancy}
\input{chapters/$NAME}
\input{chapters/references}
\end{document}
EOF

cd "$ROOT"
"${TECTONIC:-tectonic}" -X compile --keep-logs "_$NAME.tex" 2>&1 | grep -E '^error|Overfull|! ' | head -40
if [ "${PIPESTATUS[0]}" -ne 0 ]; then
  echo "build failed: see _$NAME.log" >&2
  exit 1
fi

out="$ROOT/tools/pages/$NAME"
mkdir -p "$out"
rm -f "$out"/p*.png
node "$ROOT/tools/render.cjs" "$ROOT/_$NAME.pdf" "$out" 1.0 >/dev/null
count=$(find "$out" -name 'p*.png' | wc -l)
echo "Built _$NAME.pdf: $count pages, images in $out (p001.png ...)"
