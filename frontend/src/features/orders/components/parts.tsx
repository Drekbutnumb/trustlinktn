"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { dayParts, progressOf, STEPS, type OrderLike } from "../rules";

/** The five steps of the route line (solid = done, the current one in red, dots = left). */
export function RouteLine({
  order,
  times,
}: {
  order: OrderLike;
  /** When each step happened (status → ISO), when known. */
  times?: Record<string, string | null | undefined>;
}) {
  const t = useTranslations("orders.steps");
  const format = useFormatter();
  const p = progressOf(order);
  const key = ["pending_confirmation", "confirmed", "shipped", "delivered", "received"];
  return (
    <ol
      className="m-0 grid list-none grid-cols-5 p-0"
      aria-label={t("aria")}
      data-testid="route-line"
    >
      {STEPS.map((s, i) => {
        const done = i < p.done;
        const current = i === p.current;
        const at = times?.[key[i]];
        return (
          <li key={s} className="relative flex flex-col items-center text-center">
            {i > 0 ? (
              <span
                aria-hidden
                className={cn(
                  "absolute top-3 right-1/2 left-[-50%] border-t-2",
                  i <= p.done - 1 ? "border-text" : "border-dotted border-line-hi",
                )}
              />
            ) : null}
            <span
              className={cn(
                "relative z-10 grid size-6 place-items-center rounded-full border-2 bg-bg",
                done && !current
                  ? "border-text bg-text text-bg"
                  : current
                    ? "border-red text-red"
                    : "border-line-hi",
              )}
            >
              {done && !current ? <Icon name="check" size={12} strokeWidth={3} /> : null}
            </span>
            <span className={cn("mt-1 text-[11.5px] font-bold", !done && !current && "text-muted")}>
              {t(s)}
            </span>
            {at ? (
              <span className="font-mono text-[10.5px] text-muted">
                {format.dateTime(new Date(at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                })}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The big day on the parcel label ("LIVRÉ ? 01 JEU. oct."). */
export function DayStub({ iso, label }: { iso: string | null | undefined; label: string }) {
  const format = useFormatter();
  const d = dayParts(iso);
  return (
    <div className="flex flex-col items-start">
      <span className="font-mono text-[10.5px] tracking-[0.12em] text-warn-text uppercase">
        {label}
      </span>
      {d ? (
        <span className="flex items-baseline gap-1.5">
          <strong className="font-display text-[38px] leading-none">{d.day}</strong>
          <span className="font-mono text-[11px] uppercase">
            {format.dateTime(d.date, { weekday: "short" })}
            <span className="block text-muted">{format.dateTime(d.date, { month: "short" })}</span>
          </span>
        </span>
      ) : (
        <strong className="font-display text-[22px] text-muted">—</strong>
      )}
    </div>
  );
}
