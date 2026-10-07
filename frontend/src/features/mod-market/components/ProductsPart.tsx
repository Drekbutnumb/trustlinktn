"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { EmptyState, Icon, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { cn } from "@/lib/utils";

import { decideProduct, removeProduct, type ReviewItem, type ReviewPage } from "../api";
import {
  decisionForKey,
  decisionsFor,
  matches,
  moveCursor,
  nextAfter,
  type CaseFacts,
  type DecisionDef,
} from "../data";
import { DecisionBar } from "./DecisionBar";
import { DecisionDialog } from "./DecisionDialog";
import {
  Denied,
  ErrorLine,
  RowsSkeleton,
  isForbidden,
  useErrorText,
  useNow,
  useStatusWord,
} from "./parts";
import { QueuePanel } from "./Queue";
import { ReviewCase } from "./ReviewCase";
import { ReviewRow } from "./Rows";
import { useCatalogue } from "./useCatalogue";
import { useQueueKeys } from "./useQueueKeys";

/**
 * "Produits à vérifier": products of a sensitive category the store sent for a first look (or
 * again after a refusal), oldest first, with their photos and sheet. Approve, refuse with a written
 * reason (the store can edit and send it again), or take it down for good.
 */
export function ProductsPart({
  page,
  error,
  openId,
  wide,
  onOpenId,
  onChanged,
  onHelp,
}: {
  page: ReviewPage | null;
  error: unknown;
  openId: string | null;
  wide: boolean;
  onOpenId: (id: string | null) => void;
  onChanged: () => void;
  onHelp: () => void;
}) {
  const t = useTranslations("modMarket");
  const errorText = useErrorText();
  const word = useStatusWord();
  const names = useCatalogue();
  const now = useNow();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DecisionDef | null>(null);
  // decided here: out of the list at once, before the queue answers again
  const [decidedOn, setDecidedOn] = useState<{ page: ReviewPage | null; ids: string[] }>({
    page: null,
    ids: [],
  });
  const decided = useMemo(() => (decidedOn.page === page ? decidedOn.ids : []), [decidedOn, page]);

  const rows = useMemo(
    () =>
      (page?.items ?? []).filter(
        (p) =>
          !decided.includes(p.id) &&
          matches(q, [
            p.name,
            p.store.name,
            p.store.handle,
            names.category(p.category_code),
            ...p.hashtags,
          ]),
      ),
    [page, q, decided, names],
  );
  const keys = useMemo(() => rows.map((p) => p.id), [rows]);
  const current = openId ?? (wide ? (keys[0] ?? null) : null);
  const cursorKey = cursor && keys.includes(cursor) ? cursor : current;
  const item: ReviewItem | null = page?.items.find((p) => p.id === current) ?? null;
  const facts: CaseFacts | null = item
    ? { kind: "review", status: "review", openReports: 0, canDecide: true }
    : null;
  const defs = decisionsFor(facts);

  useEffect(() => {
    document
      .querySelector('[data-testid="review-row"][data-cursor="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [cursorKey]);

  useQueueKeys({
    enabled: dialog === null,
    onNav: (action) => {
      if (action === "next" || action === "prev") {
        const i = moveCursor(
          keys.length,
          keys.indexOf(cursorKey ?? ""),
          action === "next" ? 1 : -1,
        );
        setCursor(keys[i] ?? null);
      } else if (action === "open") {
        if (cursorKey) onOpenId(cursorKey);
      } else if (action === "back") {
        onOpenId(null);
      } else if (action === "filter") {
        input.current?.focus();
      } else if (action === "refresh") {
        onChanged();
      } else if (action === "help") {
        onHelp();
      }
    },
    onKey: (key) => {
      const def = decisionForKey(facts, key);
      if (!def) return false;
      setDialog(def);
      return true;
    },
  });

  const submit = async (def: DecisionDef, reason: string) => {
    if (!item) return;
    const out =
      def.id === "takeDown"
        ? await removeProduct(item.id, reason)
        : await decideProduct(item.id, {
            decision: def.id === "approve" ? "approve" : "refuse",
            reason: reason || null,
          });
    toast.success(t(`decisions.${def.id}.done`), {
      description: t("done.product", {
        name: item.name,
        from: word("review"),
        to: word(out.status),
      }),
    });
    const next = nextAfter(keys, current);
    setDialog(null);
    setDecidedOn({ page, ids: [...decided, item.id] });
    refreshModCounts();
    onChanged();
    onOpenId(next && next !== current ? next : null);
  };

  const total = page?.total ?? 0;
  const shown = page?.items.length ?? 0;

  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]"
      data-testid="mod-market-products"
    >
      <QueuePanel
        label={t("list.productsAria")}
        q={q}
        onQ={setQ}
        inputRef={input}
        className={cn(openId && "max-lg:hidden")}
        testId="review-queue"
        note={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="clock" size={12} />
              {t("list.oldestFirst")}
            </span>
            {page ? (
              <span data-testid="review-total">
                {shown < total ? t("list.of", { shown, total }) : t("list.total", { n: total })}
              </span>
            ) : null}
          </span>
        }
      >
        {error && !page ? (
          <div className="p-3.5">
            {isForbidden(error) ? (
              <Denied />
            ) : (
              <ErrorLine text={errorText(error)} onRetry={onChanged} />
            )}
          </div>
        ) : !page ? (
          <RowsSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            size="sm"
            align="start"
            className="m-3.5"
            title={q ? t("list.empty.filtered.title") : t("list.empty.products.title")}
            text={q ? t("list.empty.filtered.text") : t("list.empty.products.text")}
            data-testid="review-empty"
          />
        ) : (
          <ul className="m-0 list-none p-0" data-testid="review-rows">
            {rows.map((p) => (
              <ReviewRow
                key={p.id}
                item={p}
                active={p.id === current}
                cursor={p.id === cursorKey && p.id !== current}
                now={now}
                onOpen={() => {
                  setCursor(p.id);
                  onOpenId(p.id);
                }}
              />
            ))}
          </ul>
        )}
      </QueuePanel>

      <div className={cn("min-w-0", !openId && "max-lg:hidden")}>
        {openId ? (
          <button
            type="button"
            onClick={() => onOpenId(null)}
            className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-[13px] font-bold text-text lg:hidden"
            data-testid="case-back"
          >
            <Icon name="arrowLeft" size={14} className="rtl:-scale-x-100" />
            {t("back")}
          </button>
        ) : null}
        {item ? (
          <ReviewCase
            key={item.id}
            item={item}
            bar={<DecisionBar facts={facts} defs={defs} onPick={setDialog} />}
          />
        ) : page && current ? (
          <EmptyState
            size="md"
            title={t("case.notInQueue.title")}
            text={t("case.notInQueue.text")}
            data-testid="review-not-in-queue"
          />
        ) : page && rows.length === 0 ? (
          <EmptyState
            size="md"
            icon={<Icon name="shieldCheck" size={20} />}
            title={t("case.clear.title")}
            text={t("case.clear.text")}
          />
        ) : page ? (
          <EmptyState size="md" title={t("case.pick.title")} text={t("case.pick.text")} />
        ) : null}
      </div>

      <DecisionDialog
        def={dialog}
        subject={item?.name ?? ""}
        onClose={() => setDialog(null)}
        onSubmit={submit}
        errorText={errorText}
      />
    </div>
  );
}
