"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { asPictured, cancelMine, confirmMine, notReceived, received } from "../../api";
import { buyerTodo } from "../../flow";
import { timeLeft } from "../../rules";
import { useLeftWords } from "../extras";
import { TODO_TEXT, TODO_TITLE, type OrderDeps } from "./types";
import { AnotherDay, ReviewBox } from "./widgets";

export function BuyerTodo({
  deps,
  now,
  total,
  dueIn,
}: {
  deps: OrderDeps;
  now: number;
  total: string;
  dueIn: string | null;
}) {
  const t = useTranslations("orders");
  const format = useFormatter();
  const leftWords = useLeftWords();
  const { o, view, busy, act, toClaim, reload } = deps;
  const todo = buyerTodo(o);
  if (todo.kind === "confirm")
    return (
      <div data-testid="confirm-mine-box">
        <p className={TODO_TITLE}>{t("todo.typed.title", { store: o.store?.name ?? "" })}</p>
        <p className={TODO_TEXT}>{t("todo.typed.text")}</p>
        <div className="mt-3.5 flex flex-wrap items-center gap-3">
          <Button
            disabled={busy}
            onClick={() => void act(() => confirmMine(o.id))}
            data-testid="confirm-mine"
          >
            {t("todo.typed.button")}
          </Button>
          <span className="text-[13px] text-muted">{t("todo.typed.notMine")}</span>
        </div>
      </div>
    );
  if (todo.kind === "cancel") {
    const left = timeLeft(o.confirm_by, now);
    return (
      <>
        <p className={TODO_TITLE}>{t("todo.cancelTitle")}</p>
        {left ? (
          <p className={cn(TODO_TEXT, "flex items-center gap-1.5")} data-testid="confirm-left">
            <Icon name="timer" size={15} className="shrink-0 text-warn-text" />
            {left.past
              ? t("todo.left.storePast")
              : t("todo.left.storeHas", { left: leftWords(left) })}
          </p>
        ) : null}
        <p className={TODO_TEXT}>{t("todo.cancelText")}</p>
        <Button
          variant="secondary"
          className="mt-3.5"
          disabled={busy}
          onClick={() => void act(() => cancelMine(o.id))}
          data-testid="cancel-order"
        >
          {t("todo.cancel")}
        </Button>
      </>
    );
  }
  if (todo.kind === "received")
    return (
      <>
        <p className={TODO_TITLE}>{t("todo.receivedTitle")}</p>
        <p className={TODO_TEXT}>{t("todo.receivedText")}</p>
        <div className="mt-3.5 flex gap-2">
          <Button
            disabled={busy}
            onClick={() => void act(() => received(o.id))}
            data-testid="received-yes"
          >
            {t("todo.yesReceived")}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => toClaim(() => notReceived(o.id), "store")}
            data-testid="received-no"
          >
            {t("todo.notReceived")}
          </Button>
        </div>
      </>
    );
  if (todo.kind === "asPictured")
    return (
      <>
        <p className={TODO_TITLE}>{t("todo.asPicturedTitle")}</p>
        <div className="mt-3.5 flex gap-2">
          <Button
            disabled={busy}
            onClick={() => void act(() => asPictured(o.id, true))}
            data-testid="as-pictured-yes"
          >
            {t("todo.yes")}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => toClaim(() => asPictured(o.id, false), "store")}
            data-testid="as-pictured-no"
          >
            {t("todo.no")}
          </Button>
        </div>
      </>
    );
  if (todo.kind === "onTheWay")
    return (
      <>
        {todo.prepare ? (
          <>
            <p className={TODO_TITLE}>
              {t("one.prepareTitle", { total, when: dueIn ?? t("one.when.atDelivery") })}
            </p>
            <p className={TODO_TEXT}>{t("one.prepareText")}</p>
          </>
        ) : (
          <p className={TODO_TITLE}>{t(`todo.wait.${view.sentence}`)}</p>
        )}
        {todo.anotherDay ? (
          <p className="m-0 mt-2.5 text-[13.5px] text-muted" data-testid="another-day-pending">
            {t("another.pending", {
              day: format.dateTime(new Date(`${todo.anotherDay}T12:00:00`), {
                weekday: "long",
                day: "2-digit",
                month: "2-digit",
              }),
            })}
          </p>
        ) : (
          <div className="mt-1.5">
            <AnotherDay orderId={o.id} onSent={reload} />
          </div>
        )}
      </>
    );
  if (todo.kind === "review")
    return (
      <>
        <p className={TODO_TITLE}>{t(`todo.wait.${view.sentence}`)}</p>
        <ReviewBox orderId={o.id} reviewed={todo.reviewed} />
      </>
    );
  return <p className={TODO_TITLE}>{t(`todo.wait.${view.sentence}`)}</p>;
}
