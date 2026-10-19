import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const ts = createRequire(join(root, "frontend/package.json"))("typescript");

const DRY = process.argv.includes("--dry-run");
const SYNC_MARK = "SYNCED FROM frontend/";
const KEEP = /^\/\/\/\s*<(reference|amd)|^\/\*\s*(global|globals|exported)\s|@ts-|eslint|prettier-ignore|@vitest-environment|@jest-environment|@jsx|[#@]__PURE__|webpack|istanbul|c8 ignore|biome-ignore|@refresh|@license|@preserve/;
const KEEP_JS = /@type\s*\{|@typedef|@param\s*\{|@returns?\s*\{|@satisfies|@template/;

const kindOf = (file) => {
  const ext = extname(file).toLowerCase();
  if (ext === ".tsx") return ts.ScriptKind.TSX;
  if (ext === ".ts") return ts.ScriptKind.TS;
  if (ext === ".jsx") return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
};

function tokensOf(sf) {
  const out = [];
  const visit = (node) => {
    const kids = node.getChildren(sf);
    if (kids.length === 0) {
      out.push(node);
      return;
    }
    for (const k of kids) visit(k);
  };
  visit(sf);
  return out;
}

function plan(file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kindOf(file));
  const isJs = /\.(m|c)?jsx?$/i.test(file);
  const cuts = [];
  const seen = new Set();
  let prev = null;
  for (const tok of tokensOf(sf)) {
    if (tok.kind === ts.SyntaxKind.JsxText || tok.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces) {
      prev = tok;
      continue;
    }
    const ranges = [
      ...(prev ? (ts.getTrailingCommentRanges(text, prev.end) ?? []) : []),
      ...(ts.getLeadingCommentRanges(text, tok.pos) ?? []),
    ];
    for (const r of ranges) {
      if (seen.has(r.pos)) continue;
      seen.add(r.pos);
      const body = text.slice(r.pos, r.end);
      if (KEEP.test(body) || (isJs && KEEP_JS.test(body))) continue;
      const parent = tok.parent;
      if (
        tok.kind === ts.SyntaxKind.CloseBraceToken &&
        parent &&
        parent.kind === ts.SyntaxKind.JsxExpression &&
        !parent.expression
      ) {
        cuts.push({ from: parent.getStart(sf), to: parent.end, jsx: true });
        continue;
      }
      if (tok.kind === ts.SyntaxKind.CloseBraceToken && prev && prev.kind === ts.SyntaxKind.OpenBraceToken) continue;
      cuts.push({ from: r.pos, to: r.end, jsx: false });
    }
    prev = tok;
  }
  return { sf, cuts };
}

function apply(text, cuts) {
  const spans = [];
  for (const c of cuts) {
    let lineStart = text.lastIndexOf("\n", c.from - 1) + 1;
    let lineEnd = text.indexOf("\n", c.to);
    if (lineEnd === -1) lineEnd = text.length;
    const before = text.slice(lineStart, c.from);
    const after = text.slice(c.to, lineEnd);
    if (before.trim() === "" && after.trim() === "") {
      spans.push([lineStart, Math.min(lineEnd + 1, text.length)]);
    } else if (after.trim() === "") {
      let s = c.from;
      while (s > lineStart && (text[s - 1] === " " || text[s - 1] === "\t")) s -= 1;
      spans.push([s, c.to]);
    } else {
      let e = c.to;
      if (text[e] === " " && (c.from === lineStart || /\s/.test(text[c.from - 1]))) e += 1;
      spans.push([c.from, e]);
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([...s]);
  }
  let out = "";
  let at = 0;
  for (const [a, b] of merged) {
    out += text.slice(at, a);
    at = b;
  }
  out += text.slice(at);
  return out;
}

const emit = (file, text) =>
  ts.transpileModule(text, {
    fileName: file,
    compilerOptions: {
      removeComments: true,
      jsx: ts.JsxEmit.Preserve,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: false,
      isolatedModules: true,
    },
    reportDiagnostics: false,
  }).outputText;

const norm = (s) => s.replace(/\{\s*\}/g, "").replace(/\s+/g, " ").trim();

const files = readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean);
const stats = { changed: 0, unchanged: 0, errors: [], by_ext: {} };
for (const rel of files) {
  const path = join(root, rel);
  const text = readFileSync(path, "utf8");
  if (text.slice(0, 300).includes(SYNC_MARK)) continue;
  let next;
  try {
    const { sf, cuts } = plan(rel, text);
    if (cuts.length === 0) {
      stats.unchanged += 1;
      continue;
    }
    next = apply(text, cuts);
    const after = ts.createSourceFile(rel, next, ts.ScriptTarget.Latest, true, kindOf(rel));
    if ((after.parseDiagnostics?.length ?? 0) > (sf.parseDiagnostics?.length ?? 0)) {
      stats.errors.push(`${rel}: syntax error after stripping`);
      continue;
    }
    if (!rel.endsWith(".d.ts") && norm(emit(rel, text)) !== norm(emit(rel, next))) {
      stats.errors.push(`${rel}: the compiled code changed`);
      continue;
    }
  } catch (err) {
    stats.errors.push(`${rel}: ${err.message}`);
    continue;
  }
  if (next === text) {
    stats.unchanged += 1;
    continue;
  }
  stats.changed += 1;
  const ext = extname(rel).toLowerCase();
  stats.by_ext[ext] = (stats.by_ext[ext] ?? 0) + 1;
  if (!DRY) writeFileSync(path, next);
}
process.stdout.write(JSON.stringify(stats));
