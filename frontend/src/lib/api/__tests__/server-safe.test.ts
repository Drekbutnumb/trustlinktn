// @vitest-environment node
/**
 * `@/lib/api` is imported by server components (`serverApi`, `unwrap`: README "Server
 * components"). Next refuses to compile a server module whose import graph reaches a file
 * that uses client-only React APIs (`useEffect`, `useSyncExternalStore`, `createContext`...)
 * unless a `"use client"` file stands in between ("You're importing a module that depends on
 * `useEffect` into a React Server Component module").
 *
 * This walks the barrel's real import graph the way the compiler does (value imports and
 * re-exports only, stopping at each `"use client"` boundary) and fails on the first plain
 * module that imports such an API, so the mistake shows up in `pnpm test`, not on the first
 * server page with data.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BARREL = path.join(SRC, "lib/api/index.ts");

/** What Next rejects in a server module (its `react` / `react-dom` lists). */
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
/** Packages a server module may not import at all. */
const CLIENT_ONLY_PACKAGES = new Set(["client-only", "react-dom/client"]);

interface ValueImport {
  readonly from: string;
  /** Imported names (`useEffect`), as written in the source module. */
  readonly names: readonly string[];
  /** Local name of a default / namespace import (`React`), to catch `React.useEffect`. */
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
        imports.push({ from, names: [], namespace: null }); // import "x";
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
      // `import { type A } from "x"` is erased like `import type`.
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
        imports.push({ from, names: [], namespace: null }); // export * from "x";
      }
    }
  }
  return { isClient, text, imports };
}

/** A source file of this app, or `null` for a package / a declaration file. */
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

/** Every module a server component pulls in by importing `entry`. */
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
      // The compiler swaps the file for client references: nothing behind it runs on the server.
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
    // Guards the walk itself: it must really follow the barrel.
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
