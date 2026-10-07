"use client";

import { Link } from "@/i18n";

/** Counts as bars (the longest is full), as "Ma boutique › Analyse" draws them. */
export function BarList({
  title,
  rows,
  color = "var(--tint)",
  empty,
  testId,
}: {
  title: string;
  rows: { key: string; label: string; n: number; href?: string }[];
  color?: string;
  empty: string;
  testId?: string;
}) {
  const most = Math.max(1, ...rows.map((r) => r.n));
  const total = rows.reduce((n, r) => n + r.n, 0);
  return (
    <div className="rounded-xl border border-line bg-panel px-4 py-3.5" data-testid={testId}>
      <div className="flex items-baseline gap-2">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {title}
        </p>
        <span className="flex-1" />
        <span className="font-mono text-[11px] font-bold text-text">{total}</span>
      </div>
      {rows.length ? (
        <ul className="m-0 mt-1.5 flex list-none flex-col gap-2 p-0">
          {rows.map((r) => (
            <li key={r.key} className="min-w-0">
              <div className="flex items-baseline gap-2.5">
                {r.href ? (
                  <Link
                    href={r.href}
                    title={r.label}
                    className="min-w-0 flex-1 truncate text-[13px] text-text no-underline hover:underline"
                  >
                    {r.label}
                  </Link>
                ) : (
                  <span title={r.label} className="min-w-0 flex-1 truncate text-[13px]">
                    {r.label}
                  </span>
                )}
                <span className="shrink-0 font-mono text-[11.5px] text-muted">{r.n}</span>
              </div>
              <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line2">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${Math.max(3, (r.n / most) * 100)}%`, background: color }}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-2 text-[13px] text-muted">{empty}</p>
      )}
    </div>
  );
}
