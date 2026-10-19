import type { DisputeCard } from "./web/api";
import { STAT_CELLS, type StatCell } from "./web/data";

export function statCells(compact: boolean): readonly StatCell[] {
  return compact
    ? STAT_CELLS.filter((c) => c.key === "deliveredRate" || c.key === "avgDays")
    : STAT_CELLS;
}

export function inRows<T>(cells: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < cells.length; i += Math.max(1, columns)) {
    rows.push(cells.slice(i, i + Math.max(1, columns)));
  }
  return rows;
}

export type CompanyFailure = "missing" | "limited" | "error";

export function failureOf(status: number): CompanyFailure {
  return status === 404 ? "missing" : status === 429 ? "limited" : "error";
}

export function appendDisputes(shown: readonly DisputeCard[], page: readonly DisputeCard[]) {
  const seen = new Set(shown.map((d) => d.case_number));
  return [...shown, ...page.filter((d) => !seen.has(d.case_number))];
}
