"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { ApiError } from "@/lib/api";
import { storeHref } from "@/lib/routes";

import { decideReviewPhoto, type ReviewPhoto } from "../api";
import {
  ageLevel,
  applyFilter,
  countBy,
  DECISIONS,
  moveBy,
  needsCare,
  nextAfter,
  PHOTO_FILTERS,
  photoKey,
  photoMatches,
  type DecisionId,
  type PhotoFilter,
} from "../data";
import { useQueueKeys, type Queue } from "../hooks";
import { CaseSkeleton } from "./bits";
import { DecisionDialog } from "./DecisionDialog";
import { GoneCase, NoCase, OldestFact, QueueFacts, Split, type LogEntry } from "./layout";
import { PhotoCase } from "./PhotoCase";
import { PhotoQueue } from "./PhotoQueue";
import { PhotoViewer } from "./PhotoViewer";

/** Errors after which the queue is out of date: it reloads by itself. */
const STALE = new Set(["already_decided", "review_photo_not_found", "not_found"]);

/**
 * "Photos d'avis": the review photos waiting for a moderator (GET /moderation/review-photos), one
 * opened at a time; show it once the masking is checked, or hide it with a written reason
 * (POST /moderation/review-photos/{rating_id}/{media_id}). After a decision: a toast with the
 * fact, the list again, the next photo opened.
 */
export function PhotosPart({
  queue,
  selected,
  onOpen,
  onDecided,
  onHelp,
  log,
}: {
  queue: Queue<ReviewPhoto>;
  /** the id in the address (`?id=`), null when none */
  selected: string | null;
  onOpen: (key: string | null) => void;
  onDecided: (e: LogEntry) => void;
  onHelp: () => void;
  log: LogEntry[];
}) {
  const t = useTranslations("modReviews");
  const [filter, setFilter] = useState<PhotoFilter>("all");
  const [q, setQ] = useState("");
  const [zones, setZones] = useState(true);
  const [large, setLarge] = useState(false);
  const [asking, setAsking] = useState<DecisionId | null>(null);

  const rows = queue.rows ?? [];
  const counts = countBy(rows, PHOTO_FILTERS);
  const visible = applyFilter(rows, PHOTO_FILTERS, filter).filter((p) => photoMatches(p, q));
  const ids = visible.map(photoKey);
  const openId = selected ?? ids[0] ?? null;
  const current = rows.find((p) => photoKey(p) === openId) ?? null;
  const group = current ? rows.filter((p) => p.rating_id === current.rating_id) : [];
  const sameStore = current
    ? rows.filter((p) => p.store.name === current.store.name && p.rating_id !== current.rating_id)
        .length
    : 0;

  const focusKey = (key: string | null) => {
    if (!key) return;
    const el = document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };
  const focusedKey = () =>
    (document.activeElement as HTMLElement | null)?.getAttribute?.("data-key") ?? openId;

  useQueueKeys("photos", {
    next: () => focusKey(moveBy(ids, focusedKey(), 1)),
    prev: () => focusKey(moveBy(ids, focusedKey(), -1)),
    open: () => {
      const k = focusedKey();
      if (k) onOpen(k);
    },
    back: () => onOpen(null),
    zones: () => setZones((z) => !z),
    large: () => current && setLarge(true),
    show: () => current && setAsking("show"),
    hide: () => current && setAsking("hide"),
    help: onHelp,
  });

  const decide = async (decision: "show" | "hide", reason: string) => {
    if (!current) return;
    const key = photoKey(current);
    const next = nextAfter(ids, key);
    try {
      const out = await decideReviewPhoto(current.rating_id, current.media_id, decision, reason);
      queue.drop((p) => photoKey(p) === key);
      toast.success(out.state === "hidden" ? t("toast.hidden") : t("toast.shown"), {
        description: current.store.name || undefined,
      });
      onDecided({
        key,
        part: "photos",
        decision,
        label: current.store.name || "—",
        reason: out.reason ?? (reason || null),
        at: new Date().toISOString(),
        href: current.store.slug ? storeHref(current.store.slug) : null,
      });
      refreshModCounts();
      queue.reload();
      setAsking(null);
      onOpen(next);
    } catch (e) {
      if (e instanceof ApiError && STALE.has(e.code)) queue.reload();
      throw e;
    }
  };

  const def = asking ? (DECISIONS.find((d) => d.id === asking) ?? null) : null;
  const oldest = rows[0]?.waiting_since ?? null;
  const late = rows.filter((p) => ageLevel(p.waiting_since, queue.at) === "late").length;
  const care = current ? needsCare(current.check) : false;

  return (
    <div className="flex flex-col gap-3" data-testid="mod-reviews-photos">
      {queue.rows ? (
        <QueueFacts
          facts={[
            {
              icon: "image",
              label: t("facts.waitingPhotos"),
              value: rows.length,
              testId: "fact-waiting",
            },
            ...(oldest
              ? [
                  {
                    icon: "clock" as const,
                    label: t("facts.oldest"),
                    value: <OldestFact at={oldest} now={queue.at} />,
                  },
                ]
              : []),
            {
              icon: "alert",
              label: t("facts.late"),
              value: late,
              tone: late ? "red" : undefined,
            },
            {
              icon: "eyeOff",
              label: t("facts.care"),
              value: counts.care,
              tone: counts.care ? "warn" : undefined,
            },
            {
              icon: "check",
              label: t("facts.decidedHere"),
              value: log.filter((e) => e.part === "photos").length,
              tone: "green",
            },
          ]}
        />
      ) : null}
      <Split
        hasSelection={!!selected}
        testId="photos-split"
        list={
          <PhotoQueue
            queue={queue}
            visible={visible}
            counts={counts}
            filter={filter}
            onFilter={setFilter}
            q={q}
            onQ={setQ}
            current={openId}
            onOpen={onOpen}
            log={log.filter((e) => e.part === "photos")}
          />
        }
        view={
          current ? (
            <PhotoCase
              key={photoKey(current)}
              p={current}
              group={group}
              sameStore={sameStore}
              now={queue.at}
              zones={zones}
              onZones={setZones}
              onLarge={() => setLarge(true)}
              onAsk={setAsking}
              onOpen={onOpen}
              onBack={() => onOpen(null)}
            />
          ) : !queue.rows ? (
            <CaseSkeleton />
          ) : selected ? (
            <GoneCase onFirst={ids[0] ? () => onOpen(ids[0]!) : null} onBack={() => onOpen(null)} />
          ) : (
            <NoCase text={t("photos.nothingOpen")} />
          )
        }
      />
      {current ? (
        <>
          <PhotoViewer
            open={large}
            onOpenChange={setLarge}
            src={current.url ?? current.thumb_url}
            check={current.check}
            zones={zones}
            onZones={setZones}
            title={current.store.name || t("photo.kicker")}
            part="photos"
          />
          <DecisionDialog
            def={def}
            onClose={() => setAsking(null)}
            onConfirm={(reason) => decide(asking === "hide" ? "hide" : "show", reason)}
            subject={
              <span className="flex flex-col gap-0.5">
                <strong>{current.store.name || "—"}</strong>
                <span className="text-muted">
                  {current.order_reference ?? ""}
                  {current.text
                    ? ` · « ${current.text.slice(0, 90)}${current.text.length > 90 ? "…" : ""} »`
                    : ""}
                </span>
              </span>
            }
            facts={
              asking === "hide"
                ? [t("decide.hide.fact1"), t("decide.hide.fact2"), t("decide.final")]
                : [t("decide.show.fact1"), t("decide.show.fact2"), t("decide.final")]
            }
            careLabel={asking === "show" && care ? t("decide.show.care") : null}
          />
        </>
      ) : null}
    </div>
  );
}
