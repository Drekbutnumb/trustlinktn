"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { PRIVATE_LINES, type PrivateSet } from "../data";
import type { Check } from "../rules";
import { MASK_STRIPES, Rule } from "./parts";

/**
 * The right column: the dispute card exactly as it will be published (a store, a delivery
 * company), or the private report's card (a number, a buyer, an agent: never public); then the
 * checklist "Avant l'envoi".
 */
export function SidePanel({
  isPrivate,
  privateSet,
  name,
  title,
  text,
  numbers,
  facts,
  proofs,
  checks,
}: {
  isPrivate: boolean;
  privateSet: PrivateSet;
  name: string | null;
  title: string;
  text: string;
  numbers: string[];
  facts: { k: string; v: string }[];
  proofs: number;
  checks: Check[];
}) {
  const t = useTranslations("claim");
  const ok = checks.filter((c) => c.state === "ok").length;
  // the text as the public reads it: the numbers it holds are masked
  const parts = splitNumbers(text.length > 260 ? `${text.slice(0, 260)}…` : text, numbers);

  return (
    <aside
      aria-label={t("preview.aria")}
      className="border-s border-line2 bg-input/40 p-4 max-[1000px]:border-s-0 max-[1000px]:border-t"
    >
      {/* the card and the checklist follow the form while it scrolls (beside it, on a wide screen) */}
      <div className="flex flex-col gap-3 min-[1001px]:sticky min-[1001px]:top-4">
        <div className="flex items-center gap-2.5">
          <span className="flex-1">
            <Rule tone="muted">{isPrivate ? t("preview.kPrivate") : t("preview.k")}</Rule>
          </span>
          <span className="text-[12px] text-faint">{t("preview.live")}</span>
        </div>

        {isPrivate ? (
          <div
            className="rounded-xl border border-dashed border-line-hi bg-panel p-4"
            data-testid="claim-private"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-hi text-muted"
              >
                <Icon name="lock" size={18} strokeWidth={2.2} />
              </span>
              <div>
                <div className="font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint">
                  {t("private.k")}
                </div>
                <div className="font-display text-[18px] font-bold">{t("private.title")}</div>
              </div>
            </div>
            <ul className="m-0 mt-3 flex list-none flex-col border-t border-line2 p-0">
              {PRIVATE_LINES[privateSet].map((key) => (
                <li key={key} className="border-b border-line2 py-2.5 text-[13px] leading-[1.5]">
                  <strong>{t(`private.${privateSet}.${key}.k` as never)}</strong>{" "}
                  <span className="text-muted">{t(`private.${privateSet}.${key}.v` as never)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div
            className="rounded-xl border border-dashed border-line-hi bg-panel p-4"
            style={{ boxShadow: "inset 3px 0 0 var(--line-hi)" }}
            data-testid="claim-preview"
          >
            <div className="flex items-center gap-2.5 border-b border-line2 pb-2.5">
              <strong className="min-w-0 flex-1 truncate text-[15px]">
                {name ?? t("preview.noTarget")}
              </strong>
              <span className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-dashed border-line-hi px-2 text-[12px] font-bold text-muted">
                <Icon name="clock" size={12} strokeWidth={2.4} />
                {t("preview.state")}
              </span>
            </div>
            <p className="mt-2.5 mb-0 text-[13px] font-bold text-buyer">{t("preview.buyer")}</p>
            <strong className="mt-1 block font-display text-[17px] leading-[1.25]">
              {title || "—"}
            </strong>
            {facts.length > 0 ? (
              <div
                className="mt-2.5 grid rounded-md border border-line2"
                style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}
              >
                {facts.map((f, i) => (
                  <div
                    key={f.k}
                    className={cn("min-w-0 px-2.5 py-2", i > 0 && "border-s border-line2")}
                  >
                    <div className="font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint">
                      {f.k}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] font-semibold">{f.v}</div>
                  </div>
                ))}
              </div>
            ) : null}
            <p className="mt-2 mb-0 line-clamp-5 text-[13.5px] leading-[1.6] text-text-soft">
              {parts.length === 0
                ? "…"
                : parts.map((part, i) =>
                    part.masked ? (
                      <span
                        key={i}
                        role="img"
                        aria-label={t("preview.maskedNumber")}
                        className={cn(
                          "inline-block h-3.5 w-[84px] rounded-bar align-[-2px]",
                          MASK_STRIPES,
                        )}
                      />
                    ) : (
                      <span key={i}>{part.text}</span>
                    ),
                  )}
            </p>
            {proofs > 0 ? (
              <p className="mt-2 mb-0 flex items-center gap-1.5 text-[12px] text-muted">
                <Icon name="eyeOff" size={12} strokeWidth={2.4} />
                {t("preview.proofs", { n: proofs })}
              </p>
            ) : null}
            <p className="mt-2 mb-0 border-t border-line2 pt-2 text-[12px] text-muted">
              {t("preview.foot")}
            </p>
          </div>
        )}

        <div className="rounded-xl border border-line bg-panel p-4" data-testid="claim-checklist">
          <div className="font-mono text-[11px] font-semibold tracking-[0.14em] text-faint">
            {t("checks.k", { n: ok, of: checks.length })}
          </div>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
            {checks.map((c) => (
              <li key={c.key} className="flex items-center gap-2 text-[13.5px]">
                <span
                  className={
                    c.state === "ok"
                      ? "text-green"
                      : c.state === "warn"
                        ? "text-warn-text"
                        : "text-faint"
                  }
                >
                  {c.state === "ok" ? "✓" : c.state === "warn" ? "!" : "·"}
                </span>
                <span className={c.state === "ok" ? "" : "font-bold"}>
                  {t(`checks.${c.key}`, { n: c.n ?? 0 })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}

/** The text cut around the numbers it holds (each shown masked, as the public sees it). */
export function splitNumbers(text: string, numbers: readonly string[]) {
  if (!text) return [];
  const out: { text: string; masked: boolean }[] = [];
  let rest = text;
  while (rest) {
    let at = -1;
    let hit = "";
    for (const n of numbers) {
      const i = rest.indexOf(n);
      if (i >= 0 && (at < 0 || i < at)) {
        at = i;
        hit = n;
      }
    }
    if (at < 0) {
      out.push({ text: rest, masked: false });
      break;
    }
    if (at > 0) out.push({ text: rest.slice(0, at), masked: false });
    out.push({ text: hit, masked: true });
    rest = rest.slice(at + hit.length);
  }
  return out;
}
