/**
 * The delivery screens' own small rules on the phone (the website's rules are shared in
 * `./web/rules.ts`; tested in `__tests__/delivery.test.ts`). Facts only: nothing here grades a
 * company.
 */
import type { DisputeCard } from "./web/api";
import { STAT_CELLS, type StatCell } from "./web/data";

/** The stat cells a card shows: the list's two (rate and time), or all six on a company. */
export function statCells(compact: boolean): readonly StatCell[] {
  return compact
    ? STAT_CELLS.filter((c) => c.key === "deliveredRate" || c.key === "avgDays")
    : STAT_CELLS;
}

/** Cells in rows of `columns` (the phone's grid: two per row, three on a company). */
export function inRows<T>(cells: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < cells.length; i += Math.max(1, columns)) {
    rows.push(cells.slice(i, i + Math.max(1, columns)));
  }
  return rows;
}

/** One company's facts could not be read: unknown, too many searches, or another error. */
export type CompanyFailure = "missing" | "limited" | "error";

export function failureOf(status: number): CompanyFailure {
  return status === 404 ? "missing" : status === 429 ? "limited" : "error";
}

/** The next page of a company's disputes after the ones on screen (a case shown once). */
export function appendDisputes(shown: readonly DisputeCard[], page: readonly DisputeCard[]) {
  const seen = new Set(shown.map((d) => d.case_number));
  return [...shown, ...page.filter((d) => !seen.has(d.case_number))];
}
