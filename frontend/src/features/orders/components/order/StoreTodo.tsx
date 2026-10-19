"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";

import { refusedAtDoor, storeAction, storeCancel, wentWell } from "../../api";
import { DECLINE_REASONS, RETURN_REASONS, STORE_CANCEL_REASONS } from "../../data";
import { storeTodo, type StoreStep } from "../../flow";
import { claimFromOrder, timeLeft } from "../../rules";
import { useLeftWords } from "../extras";
import type { OrderDeps } from "./types";
import { DayProposal } from "./widgets";

const SELECT = "h-10 rounded-md border border-line bg-input px-2 text-[13px] text-text";
const REPORT_LINK =
  "inline-flex h-9 items-center rounded-md border border-line-hi px-3 text-[13px] font-bold text-text no-underline hover:bg-panel2";

export function StoreTodo({
  deps,
  now,
  tracking,
  onTracking,
}: {
  deps: OrderDeps;
  now: number;
  tracking: string;
  onTracking: (value: string) => void;
}) {
  const { o, reload } = deps;
  const todo = storeTodo(o);
  return (
    <>
      {todo.proposal ? (
        <DayProposal
          orderId={o.id}
          day={todo.proposal.day}
          note={todo.proposal.note}
          onDone={reload}
        />
      ) : null}
      <StoreSteps
        deps={deps}
        step={todo.step}
        now={now}
        tracking={tracking}
        onTracking={onTracking}
      />
    </>
  );
}

function StoreSteps({
  deps,
  step,
  now,
  tracking,
  onTracking,
}: {
  deps: OrderDeps;
  step: StoreStep;
  now: number;
  tracking: string;
  onTracking: (value: string) => void;
}) {
  const t = useTranslations("orders");
  const leftWords = useLeftWords();
  const { o, view, busy, act, toClaim } = deps;
  const [reason, setReason] = useState<(typeof DECLINE_REASONS)[number]>("out_of_stock");
  const [backReason, setBackReason] = useState<(typeof RETURN_REASONS)[number]>("unreachable");
  const [cancelReason, setCancelReason] =
    useState<(typeof STORE_CANCEL_REASONS)[number]>("out_of_stock");
  if (step.kind === "shipped")
    return (
      <>
        <p className="m-0 mt-1 font-bold">{t("todo.shippedTitle")}</p>
        <p className="m-0 text-[13px] text-muted">{t("todo.shippedText")}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() => void act(() => storeAction(o.id, "delivered"))}
            data-testid="store-delivered"
          >
            {t("todo.delivered")}
          </Button>
          <select
            value={backReason}
            onChange={(e) => setBackReason(e.target.value as (typeof RETURN_REASONS)[number])}
            aria-label={t("todo.backWhy")}
            className={SELECT}
          >
            {RETURN_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`back.${r}`)}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void act(() => storeAction(o.id, "returned", { note: `reason: ${backReason}` }))
            }
            data-testid="store-returned"
          >
            {t("todo.cameBack")}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void act(() => refusedAtDoor(o.id))}
            data-testid="store-refused"
          >
            {t("todo.refused")}
          </Button>
        </div>
      </>
    );
  if (step.kind === "confirm") {
    const left = timeLeft(o.confirm_by, now);
    return (
      <>
        <p className="m-0 mt-1 font-bold">{t("todo.confirmTitle")}</p>
        <p
          className="m-0 flex items-center gap-1.5 text-[13px] text-muted"
          data-testid={left ? "confirm-left" : undefined}
        >
          {left ? <Icon name="timer" size={14} className="shrink-0 text-warn-text" /> : null}
          {left
            ? left.past
              ? t("todo.left.youPast")
              : t("todo.left.youHave", { left: leftWords(left) })
            : t("todo.confirmText")}
        </p>
        <div className="mt-2 flex gap-2">
          <Button
            disabled={busy}
            onClick={() => void act(() => storeAction(o.id, "confirm"))}
            data-testid="store-confirm"
          >
            {t("todo.confirm")}
          </Button>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value as (typeof DECLINE_REASONS)[number])}
            aria-label={t("todo.declineWhy")}
            className={SELECT}
          >
            {DECLINE_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`decline.${r}`)}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void act(() => storeAction(o.id, "decline", { reason }))}
          >
            {t("todo.decline")}
          </Button>
        </div>
      </>
    );
  }
  if (step.kind === "confirmed") {
    const { moves, mode: kind } = step;
    return (
      <>
        <p className="m-0 mt-1 font-bold">
          {kind ? t(`todo.mode.${kind}.title`) : t("todo.shipTitle")}
        </p>
        <p className="m-0 text-[13px] text-muted">
          {kind ? t(`todo.mode.${kind}.text`) : t("todo.shipText")}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {moves.ship ? (
            <>
              <input
                value={tracking}
                onChange={(e) => onTracking(e.target.value)}
                placeholder={t("todo.trackingPh")}
                aria-label={t("todo.trackingPh")}
                className="h-10 min-w-56 flex-1 rounded-md border border-line bg-input px-3 font-mono text-[13px] text-text"
                data-testid="tracking-input"
              />
              <Button
                disabled={busy}
                onClick={() =>
                  void act(() => storeAction(o.id, "ship", { tracking_number: tracking || null }))
                }
                data-testid="store-ship"
              >
                {t("todo.ship")}
              </Button>
            </>
          ) : null}
          {moves.handOver ? (
            <Button
              variant={moves.ship ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => void act(() => storeAction(o.id, "delivered"))}
              data-testid="store-handed-over"
            >
              {moves.handOver === "to_buyer" ? t("todo.handedToBuyer") : t("todo.handedOver")}
            </Button>
          ) : null}
          {moves.notPickedUp ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => storeAction(o.id, "not-picked-up"))}
              data-testid="store-not-picked-up"
            >
              {t("todo.notPickedUp")}
            </Button>
          ) : null}
        </div>
        {moves.pickupWaits ? (
          <p className="m-0 mt-2 text-[12.5px] text-muted" data-testid="pickup-waits">
            {t("todo.mode.pickup.wait")}
          </p>
        ) : null}
        {moves.cancel ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line2 pt-3">
            <select
              value={cancelReason}
              onChange={(e) =>
                setCancelReason(e.target.value as (typeof STORE_CANCEL_REASONS)[number])
              }
              aria-label={t("todo.cancelWhy")}
              className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
            >
              {STORE_CANCEL_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`storeCancel.${r}`)}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => storeCancel(o.id, cancelReason))}
              data-testid="store-cancel"
            >
              {t("todo.storeCancel")}
            </Button>
          </div>
        ) : null}
      </>
    );
  }
  if (step.kind === "howItWent")
    return (
      <>
        <p className="m-0 mt-1 font-bold">{t("todo.wentTitle")}</p>
        <div className="mt-2 flex gap-2">
          <Button
            disabled={busy}
            onClick={() => void act(() => wentWell(o.id, true))}
            data-testid="went-well-yes"
          >
            {t("todo.yes")}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => toClaim(() => wentWell(o.id, false), "buyer")}
            data-testid="went-well-no"
          >
            {t("todo.aProblem")}
          </Button>
        </div>
      </>
    );
  if (step.kind === "report")
    return (
      <>
        <p className="m-0 mt-1 text-[13.5px]">{t(`todo.waitStore.${view.sentence}`)}</p>
        <p className="m-0 mt-1 text-[12.5px] leading-normal text-muted">{t("todo.reportNote")}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Link
            href={claimFromOrder(o.id, "buyer")}
            className={REPORT_LINK}
            data-testid="report-buyer"
          >
            {t("todo.reportBuyer")}
          </Link>
          {step.company ? (
            <Link
              href={claimFromOrder(o.id, "company")}
              className={REPORT_LINK}
              data-testid="report-company"
            >
              {t("todo.reportCompany")}
            </Link>
          ) : null}
        </div>
      </>
    );
  return <p className="m-0 mt-1 text-[13.5px]">{t(`todo.waitStore.${view.sentence}`)}</p>;
}
