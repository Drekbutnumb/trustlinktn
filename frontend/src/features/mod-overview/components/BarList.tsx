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
        <ul className="m-0 mt-1.5 list-none p-0">
          {rows.map((r) => (
            <li
              key={r.key}
              className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_44px] items-center gap-2.5 py-[6px]"
            >
              {r.href ? (
                <Link
                  href={r.href}
                  className="truncate text-[13px] text-text no-underline hover:underline"
                >
                  {r.label}
                </Link>
              ) : (
                <span className="truncate text-[13px]">{r.label}</span>
              )}
              <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-line2">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${Math.max(3, (r.n / most) * 100)}%`, background: color }}
                />
              </span>
              <span className="text-end font-mono text-[11.5px] text-muted">{r.n}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-2 text-[13px] text-muted">{empty}</p>
      )}
    </div>
  );
}
