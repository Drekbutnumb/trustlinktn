"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Icon, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

import { dayParts, progressOf, STEPS, type OrderLike } from "../rules";

/** One moment of an order, the same way everywhere on its page: "jeu. 15/10" and "19:35" (the
 * app's time zone, the page's language). */
export function useStamp() {
  const format = useFormatter();
  return (iso: string) => {
    const d = new Date(iso);
    return {
      day: format.dateTime(d, { weekday: "short", day: "2-digit", month: "2-digit" }),
      time: format.dateTime(d, { hour: "2-digit", minute: "2-digit" }),
    };
  };
}

/** The icon of a step not reached yet (drawing orders-desktop: the parcel, the seal, the truck, home). */
const STEP_ICONS: IconName[] = ["orders", "verify", "orders", "truck", "home"];
const KEY = ["pending_confirmation", "confirmed", "shipped", "delivered", "received"];

/** The five steps of the route line (solid = done, the current one in red, dots = left). */
export function RouteLine({
  order,
  times,
  big,
  due,
}: {
  order: OrderLike;
  /** When each step happened (status → ISO), when known. */
  times?: Record<string, string | null | undefined>;
  /** The one-order page: bigger nodes with their icons, the full times, the moving dashes. */
  big?: boolean;
  /** The expected day (ISO date), written under the last step while it is not reached. */
  due?: string | null;
}) {
  const t = useTranslations("orders.steps");
  const format = useFormatter();
  const p = progressOf(order);
  if (big) return <BigRoute order={order} times={times} due={due} />;
  return (
    <ol
      className="m-0 grid list-none grid-cols-5 p-0"
      aria-label={t("aria")}
      data-testid="route-line"
    >
      {STEPS.map((s, i) => {
        const done = i < p.done;
        const current = i === p.current;
        const at = times?.[KEY[i]];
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

/** The route of the one-order page (drawing orders-desktop): a dashed line for what is left, a solid
 * one for what is done, moving dashes where the parcel is; each node with its icon, its time under. */
function BigRoute({
  order,
  times,
  due,
}: {
  order: OrderLike;
  times?: Record<string, string | null | undefined>;
  due?: string | null;
}) {
  const t = useTranslations("orders.steps");
  const format = useFormatter();
  const p = progressOf(order);
  const pct = [0, 0, 20, 40, 60, 80][p.done] ?? 0;
  const moving = !p.ended && p.current >= 1 && p.current <= 3;
  const dueDay = dayParts(due);
  const stamp = useStamp();
  return (
    <ol className="relative m-0 flex list-none p-0" aria-label={t("aria")} data-testid="route-line">
      <span
        aria-hidden
        className="absolute inset-x-[10%] top-[15px] h-0.5 bg-[repeating-linear-gradient(90deg,var(--line-hi)_0_5px,transparent_5px_10px)]"
      />
      <span
        aria-hidden
        className="absolute start-[10%] top-[15px] h-0.5 rounded-bar bg-text"
        style={{ width: `${pct}%` }}
      />
      {moving ? (
        <svg
          aria-hidden
          className="absolute top-[15px] h-0.5 overflow-visible"
          style={{ insetInlineStart: `${10 + 20 * (p.done - 1)}%`, width: "20%" }}
        >
          <line
            x1="0"
            y1="1"
            x2="100%"
            y2="1"
            stroke="var(--text)"
            strokeWidth="2"
            strokeDasharray="6 4"
            className="motion-safe:tl-dash"
          />
        </svg>
      ) : null}
      {STEPS.map((s, i) => {
        const done = i < p.done && i !== p.current;
        const current = i === p.current;
        const at = times?.[KEY[i]];
        const when = done
          ? at
            ? stamp(at)
            : ""
          : current
            ? t("now")
            : i === 4 && dueDay
              ? t("due", {
                  day: format.dateTime(dueDay.date, { weekday: "short", day: "2-digit" }),
                })
              : "";
        return (
          <li
            key={s}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-[7px] px-1 text-center"
          >
            <span
              className={cn(
                "relative z-10 box-border grid size-8 place-items-center rounded-full",
                done
                  ? "bg-text text-bg"
                  : current
                    ? "border-2 border-red bg-bg text-red-text"
                    : "border border-line-hi bg-bg text-faint",
              )}
            >
              <Icon name={done ? "check" : STEP_ICONS[i]} size={15} strokeWidth={done ? 3 : 2.1} />
            </span>
            <span
              className={cn(
                "text-[12px] leading-[1.25]",
                current ? "font-bold" : "font-semibold",
                !done && !current && "text-faint",
              )}
            >
              {t(s)}
            </span>
            {/* the day and the time on two lines: side by side, five steps' dates ran together */}
            <span className="min-h-[14px] font-mono text-[10.5px] leading-[1.3] text-faint">
              {typeof when === "string" ? (
                when
              ) : (
                <>
                  <span className="block">{when.day}</span>
                  <span className="block">{when.time}</span>
                </>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The big day on the parcel label ("LIVRÉ ? 01 JEU. oct."). */
export function DayStub({
  iso,
  label,
  big,
  tone = "warn",
}: {
  iso: string | null | undefined;
  label: string;
  /** The one-order page: the big day beside the dashed tear line. */
  big?: boolean;
  /** The kicker's colour (drawing: red while the parcel moves, amber to answer, faint after). */
  tone?: "warn" | "red" | "faint";
}) {
  const format = useFormatter();
  const d = dayParts(iso);
  const toneCls =
    tone === "red" ? "text-red-text" : tone === "faint" ? "text-faint" : "text-warn-text";
  if (big)
    return (
      <div className="flex shrink-0 flex-col justify-center border-s-[1.5px] border-dashed border-line-hi ps-[18px]">
        <span
          className={cn(
            "font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase",
            toneCls,
          )}
        >
          {label}
        </span>
        {d ? (
          <span className="mt-2 flex items-baseline gap-2">
            <strong className="font-display text-[46px] leading-[0.9] font-bold tracking-[-0.03em]">
              {d.day}
            </strong>
            <span className="flex flex-col gap-px">
              <span className="font-display text-[15px] font-bold uppercase">
                {format.dateTime(d.date, { weekday: "short" })}
              </span>
              <span className="text-[12px] text-muted">
                {format.dateTime(d.date, { month: "short" })}
              </span>
            </span>
          </span>
        ) : (
          <strong className="mt-2 font-display text-[22px] text-muted">—</strong>
        )}
      </div>
    );
  return (
    <div className="flex flex-col items-start">
      <span className={cn("font-mono text-[10.5px] tracking-[0.12em] uppercase", toneCls)}>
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
