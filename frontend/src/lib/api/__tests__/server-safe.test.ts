// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BARREL = path.join(SRC, "lib/api/index.ts");

const CLIENT_ONLY_APIS: Record<string, ReadonlySet<string>> = {
  react: new Set([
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
  ]),
  "react-dom": new Set(["flushSync", "unstable_batchedUpdates", "useFormState", "useFormStatus"]),
};
const CLIENT_ONLY_PACKAGES = new Set(["client-only", "react-dom/client"]);

interface ValueImport {
  readonly from: string;
  readonly names: readonly string[];
  readonly namespace: string | null;
}

interface ScannedModule {
  readonly isClient: boolean;
  readonly text: string;
  readonly imports: readonly ValueImport[];
}

function scan(file: string): ScannedModule {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const first = source.statements[0];
  const isClient =
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client";

  const imports: ValueImport[] = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const from = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      if (!clause) {
        imports.push({ from, names: [], namespace: null });
        continue;
      }
      if (clause.isTypeOnly) continue;
      const bindings = clause.namedBindings;
      const names =
        bindings && ts.isNamedImports(bindings)
          ? bindings.elements
              .filter((element) => !element.isTypeOnly)
              .map((element) => (element.propertyName ?? element.name).text)
          : [];
      const namespace =
        bindings && ts.isNamespaceImport(bindings)
          ? bindings.name.text
          : (clause.name?.text ?? null);
      if (names.length === 0 && namespace === null) continue;
      imports.push({ from, names, namespace });
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      !statement.isTypeOnly
    ) {
      const from = statement.moduleSpecifier.text;
      const clause = statement.exportClause;
      if (clause && ts.isNamedExports(clause)) {
        const names = clause.elements
          .filter((element) => !element.isTypeOnly)
          .map((element) => (element.propertyName ?? element.name).text);
        if (names.length > 0) imports.push({ from, names, namespace: null });
      } else {
        imports.push({ from, names: [], namespace: null });
      }
    }
  }
  return { isClient, text, imports };
}

function resolveLocal(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(fromFile), specifier);
  else return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (/\.tsx?$/.test(candidate) && existsSync(candidate)) return candidate;
  }
  if (existsSync(`${base}.d.ts`) || /\.(json|css)$/.test(base)) return null;
  throw new Error(`cannot resolve "${specifier}" from ${fromFile}`);
}

function clientOnlyUses(module: ScannedModule): string[] {
  const found: string[] = [];
  for (const entry of module.imports) {
    if (CLIENT_ONLY_PACKAGES.has(entry.from)) found.push(`"${entry.from}"`);
    const apis = CLIENT_ONLY_APIS[entry.from];
    if (!apis) continue;
    for (const name of entry.names) if (apis.has(name)) found.push(name);
    if (entry.namespace) {
      for (const api of apis) {
        if (new RegExp(`\\b${entry.namespace}\\.${api}\\b`).test(module.text)) {
          found.push(`${entry.namespace}.${api}`);
        }
      }
    }
  }
  return found;
}

const rel = (file: string) => path.relative(SRC, file).replaceAll("\\", "/");

function walkServerGraph(entry: string) {
  const serverModules: string[] = [];
  const clientBoundaries: string[] = [];
  const violations: string[] = [];
  const seen = new Set<string>();
  const queue = [entry];
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const scanned = scan(file);
    if (scanned.isClient) {
      clientBoundaries.push(rel(file));
      continue;
    }
    serverModules.push(rel(file));
    const uses = clientOnlyUses(scanned);
    if (uses.length > 0) {
      violations.push(`${rel(file)} uses ${uses.join(", ")} without "use client"`);
    }
    for (const entryImport of scanned.imports) {
      const target = resolveLocal(file, entryImport.from);
      if (target) queue.push(target);
    }
  }
  return { serverModules, clientBoundaries, violations };
}

describe("@/lib/api barrel", () => {
  const graph = walkServerGraph(BARREL);

  it("can be imported by a server component (no client-only React API outside a boundary)", () => {
    expect(graph.violations).toEqual([]);
  });

  it("keeps the plain modules plain and the hooks behind their boundary", () => {
    expect(graph.serverModules).toEqual(
      expect.arrayContaining([
        "lib/api/index.ts",
        "lib/api/client.ts",
        "lib/api/errors.ts",
        "lib/api/resource.ts",
        "lib/auth/session.ts",
      ]),
    );
    expect(graph.clientBoundaries).toContain("lib/api/hooks.ts");
  });

  it("still exports serverApi, createResource and useResource", async () => {
    const barrel = await import("../index");
    expect(typeof barrel.serverApi).toBe("function");
    expect(typeof barrel.createResource).toBe("function");
    expect(typeof barrel.useResource).toBe("function");
  });
});
