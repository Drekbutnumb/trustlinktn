// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const COMPONENTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FOLDERS = ["ui", "brand", "motion", "theme"] as const;

const CLIENT_ONLY_APIS = new Set([
  "Component",
  "PureComponent",
  "createContext",
  "useActionState",
  "useDeferredValue",
  "useEffect",
  "useEffectEvent",
  "useImperativeHandle",
  "useInsertionEffect",
  "useLayoutEffect",
  "useOptimistic",
  "useReducer",
  "useRef",
  "useState",
  "useSyncExternalStore",
  "useTransition",
]);

interface Scanned {
  readonly file: string;
  readonly isClient: boolean;
  readonly uses: readonly string[];
}

function scan(file: string): Scanned {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const first = source.statements[0];
  const isClient =
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client";

  const uses = new Set<string>();
  const namespaces = new Set<string>();

  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "react"
    ) {
      continue;
    }
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    if (clause.name) namespaces.add(clause.name.text);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        const imported = (element.propertyName ?? element.name).text;
        if (!element.isTypeOnly && CLIENT_ONLY_APIS.has(imported)) uses.add(imported);
      }
    }
  }

  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      namespaces.has(node.expression.text) &&
      CLIENT_ONLY_APIS.has(node.name.text)
    ) {
      uses.add(`${node.expression.text}.${node.name.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  return { file, isClient, uses: Array.from(uses).sort() };
}

const rel = (file: string) => path.relative(COMPONENTS, file).replaceAll("\\", "/");

function sourceFiles(folder: string): string[] {
  const dir = path.join(COMPONENTS, folder);
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"),
    )
    .map((entry) => path.join(dir, entry.name));
}

describe("shared components: server / client boundary", () => {
  const scanned = FOLDERS.flatMap((folder) => sourceFiles(folder).map(scan));

  it("finds the source files of every folder", () => {
    for (const folder of FOLDERS) {
      expect(scanned.some((entry) => rel(entry.file).startsWith(`${folder}/`))).toBe(true);
    }
  });

  it('marks every file that uses a client-only React API with "use client"', () => {
    const violations = scanned
      .filter((entry) => entry.uses.length > 0 && !entry.isClient)
      .map((entry) => `${rel(entry.file)} uses ${entry.uses.join(", ")} without "use client"`);
    expect(violations).toEqual([]);
  });

  it("really sees the APIs (guards the scan itself)", () => {
    const byName = new Map(scanned.map((entry) => [rel(entry.file), entry]));
    expect(byName.get("ui/key-value.tsx")?.uses).toContain("React.createContext");
    expect(byName.get("ui/key-value.tsx")?.isClient).toBe(true);
    expect(byName.get("ui/error-boundary.tsx")?.uses).toContain("React.Component");
    expect(byName.get("motion/usePrefersReducedMotion.ts")?.uses).toContain("useSyncExternalStore");
    expect(byName.get("ui/card.tsx")?.uses).toEqual([]);
    expect(byName.get("ui/tooltip.tsx")?.uses).toEqual([]);
  });

  it("keeps the brand pieces server-safe: no client-only API, no directive needed", () => {
    const brand = scanned.filter((entry) => rel(entry.file).startsWith("brand/"));
    expect(brand.filter((entry) => entry.uses.length > 0).map((entry) => rel(entry.file))).toEqual(
      [],
    );
  });
});
