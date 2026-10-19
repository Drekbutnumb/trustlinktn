"use client";

import { useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";

import { usePresence } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { currentStep, edgeColor, STATES, STATUS_TONE, STEPS } from "../data";
import styles from "../dispute.module.css";
import { originalsWaitForReview, segmentsText, sideStats, type DeadlineLine } from "../rules";
import type { ThreadView } from "../types";

export interface BandProps {
  view: ThreadView;
  /** Time the page was read (ms): the clock counts from it. */
  now: number;
  folded: boolean;
  onFold: (folded: boolean) => void;
  /** A party looks at the public version. */
  asPublic: boolean;
  onAsPublic: (asPublic: boolean) => void;
  /** What the band says about time (rules.deadlineOf). */
  deadline: DeadlineLine;
  /** The public link to share (null: not public yet). */
  shareUrl: string | null;
  /** "Dans une communauté": the community composer on this dispute (null: not offered). */
  communityHref?: string | null;
  followed: boolean;
  onFollow: (() => void) | null;
  saved: boolean;
  onSave: (() => void) | null;
  /** The folded card's "what comes next" box. */
  next: NextStep;
}

/** The folded card's next step (rules.nextStepOf). */
export interface NextStep {
  key: "hidden" | "deal" | "yours" | "waiting" | "waitingModerator" | "ending";
  /** Kicker for an ending (`dispute.ending.k.*`) or the next key. */
  text: string;
  tone: string;
  icon: "padlock" | "deal" | "clock" | "check" | "scale";
  cta: { label: string; red: boolean; run: () => void } | null;
  deal: { accept: () => void; decline: () => void } | null;
  endingTitle?: string;
}

/** "2 j 20 h" before a deadline (null when past or none). */
function countdown(
  until: string | null,
  now: number,
  words: (v: { d: number; h: number }) => string,
) {
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  return words({ d: Math.floor(hours / 24), h: hours % 24 });
}

/**
 * The sticky band (drawing `the band`): the store, the title, the status and the five steps, the
 * public state, the clock, the reader's actions (follow, save, share, Originaux / Vue publique),
 * and the folded card (facts, both sides, the last event, what comes next).
 */
export function Band(props: BandProps) {
  const { view, now, folded, onFold, asPublic, onAsPublic, deadline, next } = props;
  const t = useTranslations("dispute");
  const format = useFormatter();
  const [shareOpen, setShareOpen] = useState(false);
  const share = usePresence(shareOpen && !!props.shareUrl);
  const [copied, setCopied] = useState(false);
  const party = view.viewer === "reporter" || view.viewer === "store";
  const outside = !party;
  const hidden = view.state === "private" && view.viewer !== "reporter";
  const step = currentStep(view);
  const edge = edgeColor(view, asPublic);
  const state = STATES[view.state];
  const clock = countdown(view.turn?.until ?? null, now, (v) => t("band.countdown", v));
  const title = hidden ? t("band.hiddenTitle") : segmentsText(view.title, t("mask.short"));
  const stats = sideStats(view);
  const viewSwitch = party && view.state !== "private";

  const copy = () => {
    if (!props.shareUrl) return;
    void navigator.clipboard
      ?.writeText(props.shareUrl)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  const note = (() => {
    if (view.viewer === "guest") return t("band.note.guest");
    if (!party || hidden) return null;
    if (asPublic) return t("band.note.asPublic");
    const waiting = originalsWaitForReview(view);
    if (view.viewer === "reporter")
      return view.state === "private"
        ? t("band.note.reporterPrivate")
        : waiting
          ? t("band.note.reporterWaiting")
          : t("band.note.reporter");
    return waiting ? t("band.note.storeWaiting") : t("band.note.store");
  })();

  return (
    <div className={styles.band}>
      <div className={styles.bandCard} data-testid="dispute-band">
        <span aria-hidden="true" className={styles.bandEdge} style={{ background: edge }} />

        {/* row 1: what the dispute is, where it stands, and the fold */}
        <div className={styles.bandHead}>
          {view.target ? (
            <>
              <span aria-hidden="true" className={styles.storeMark}>
                {view.target.initials}
              </span>
              <span className="text-[14px] font-bold whitespace-nowrap">{view.target.name}</span>
              {view.target.verified ? (
                <span
                  role="img"
                  aria-label={t("band.verifiedStore")}
                  className="flex shrink-0 text-red-text"
                >
                  <Icon name="verify" size={14} strokeWidth={2.4} />
                </span>
              ) : null}
              <span aria-hidden="true" className={styles.vr} />
            </>
          ) : null}
          <strong className="min-w-0 flex-1 truncate font-display text-[15px] font-bold tracking-[-0.01em]">
            <bdi>{title}</bdi>
          </strong>
          <span className={cn(styles.chip, "h-[26px] text-[12px]")}>
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ background: STATUS_TONE[view.status] }}
            />
            {t(`band.status.${view.status}`)}
          </span>
          <span className="inline-flex items-center gap-2 text-[12px] font-semibold whitespace-nowrap text-muted max-[900px]:hidden">
            <span aria-hidden="true" className="inline-flex items-center gap-1">
              {STEPS.map((key, i) => (
                <span
                  key={key}
                  className="h-1 w-4 rounded-bar"
                  style={{
                    background: i < step ? "var(--text)" : i === step ? edge : "var(--line-hi)",
                  }}
                />
              ))}
            </span>
            {step >= 5
              ? t("band.done")
              : t("band.stepLabel", { n: step + 1, name: t(`band.steps.${STEPS[step]}`) })}
          </span>
          <button
            type="button"
            onClick={() => onFold(!folded)}
            aria-expanded={!folded}
            aria-label={folded ? t("band.unfold") : t("band.fold")}
            title={folded ? t("band.unfold") : t("band.fold")}
            className={cn(
              styles.ghost,
              "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text",
            )}
          >
            <Icon
              name="chevronDown"
              size={16}
              strokeWidth={2.6}
              className={cn("transition-transform duration-normal", !folded && "rotate-180")}
            />
          </button>
        </div>

        {/* row 2: the state, the clock, the reader's actions */}
        <div className="flex flex-wrap items-center gap-2.5 px-3 ps-3.5 pt-2 pb-[9px] text-[13px]">
          <span
            title={t(`band.stateTitle.${view.state}`)}
            className={styles.stateBadge}
            data-border={state.border}
            data-testid="dispute-state"
          >
            <Icon name={state.icon} size={14} strokeWidth={2.4} className={state.iconTone} />
            {t(`band.state.${view.state}`)}
          </span>
          {clock ? (
            <span className={styles.clock}>
              <Icon name="clock" size={13} strokeWidth={2.6} />
              {clock}
            </span>
          ) : null}
          {deadline ? (
            <span className="text-text-soft">
              {t(`deadline.${deadline.key}`, deadlineValues(deadline.values, format))}
            </span>
          ) : null}
          <span className="flex-1" />
          {props.onFollow && view.viewer === "public" && !hidden ? (
            <button
              type="button"
              onClick={props.onFollow}
              aria-pressed={props.followed}
              title={t("band.followTitle")}
              className={cn(
                styles.ghost,
                "inline-flex h-[30px] items-center gap-1.5 rounded-md px-3 text-[12.5px]",
                props.followed && "border-line-hi text-text",
              )}
            >
              {props.followed ? <Icon name="check" size={14} strokeWidth={3} /> : null}
              {props.followed ? t("band.followed") : t("band.follow")}
            </button>
          ) : null}
          {props.onSave && view.viewer !== "guest" && !hidden ? (
            <button
              type="button"
              onClick={props.onSave}
              aria-pressed={props.saved}
              aria-label={props.saved ? t("band.saved") : t("band.save")}
              title={props.saved ? t("band.saved") : t("band.save")}
              className={cn(
                styles.ghost,
                "inline-flex size-[30px] items-center justify-center rounded-md",
                props.saved && "text-text",
              )}
            >
              <Icon
                name="bookmark"
                size={15}
                strokeWidth={2.2}
                fill={props.saved ? "currentColor" : "none"}
              />
            </button>
          ) : null}
          {props.shareUrl ? (
            <button
              type="button"
              onClick={() => {
                setShareOpen((open) => !open);
                setCopied(false);
              }}
              aria-expanded={shareOpen}
              aria-label={t("band.share")}
              title={t("band.shareTitle")}
              className={cn(
                styles.ghost,
                "inline-flex size-[30px] items-center justify-center rounded-md",
              )}
            >
              <Icon name="share" size={15} strokeWidth={2.2} />
            </button>
          ) : null}
          {viewSwitch ? (
            <>
              <span aria-hidden="true" className={styles.vr} />
              <span
                role="group"
                aria-label={t("band.viewGroup")}
                className="inline-flex rounded-pill border border-line p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={!asPublic}
                  onClick={() => onAsPublic(false)}
                  className={styles.seg}
                >
                  {t("band.originals")}
                </button>
                <button
                  type="button"
                  aria-pressed={asPublic}
                  onClick={() => onAsPublic(true)}
                  className={styles.seg}
                >
                  <Icon name="eyeOff" size={12} strokeWidth={2.4} />
                  {t("band.publicView")}
                </button>
              </span>
            </>
          ) : (
            <span
              title={outside ? t("band.viewTitle.outside") : t("band.viewTitle.private")}
              className="ms-1 inline-flex items-center gap-1.5 text-[12px] whitespace-nowrap text-muted"
            >
              <Icon name={outside ? "eyeOff" : "padlock"} size={13} strokeWidth={2.2} />
              {outside
                ? hidden
                  ? t("band.viewTag.notYet")
                  : t("band.viewTag.public")
                : hidden
                  ? t("band.viewTag.hidden")
                  : t("band.viewTag.private")}
            </span>
          )}
        </div>

        {folded ? (
          <FoldedCard
            view={view}
            hidden={hidden}
            next={next}
            stats={stats}
            onUnfold={() => onFold(false)}
          />
        ) : null}

        {share.mounted && props.shareUrl ? (
          <div
            {...share.props}
            role="dialog"
            aria-label={t("band.shareTitle")}
            className={cn(styles.pop, "tl-popover tl-origin-top-end")}
          >
            <span className={styles.k}>{t("band.shareK")}</span>
            <p className="mt-1.5 mb-2.5 text-[13px] leading-[1.5] text-text-soft">
              {t("band.shareText")}
            </p>
            <div
              className="flex h-[38px] items-center rounded-md border border-line bg-input px-2.5 font-mono text-[12px] text-muted"
              dir="ltr"
            >
              <span className="truncate">{props.shareUrl.replace(/^https?:\/\//, "")}</span>
            </div>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={copy}
                className={cn(
                  styles.ghost,
                  "h-9 flex-1 rounded-md border-line-hi text-[13px] text-text",
                )}
              >
                {copied ? t("band.copied") : t("band.copy")}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(props.shareUrl)}`}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  styles.ghost,
                  "inline-flex h-9 flex-1 items-center justify-center rounded-md border-line-hi text-[13px] text-text no-underline",
                )}
              >
                {t("band.whatsapp")}
              </a>
            </div>
            {props.communityHref ? (
              <Link
                href={props.communityHref}
                className={cn(
                  styles.ghost,
                  "mt-2 flex min-h-[46px] w-full items-center gap-2.5 rounded-md border-line-hi px-2.5 py-1.5 text-start text-text no-underline",
                )}
                data-testid="dispute-share-community"
              >
                <Icon name="users" size={16} strokeWidth={2.2} className="shrink-0 text-red-text" />
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-bold">{t("band.community")}</span>
                  <span className="block text-[12px] font-normal text-muted">
                    {party ? t("band.communityMine") : t("band.communityNote")}
                  </span>
                </span>
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
      {note && !folded ? (
        <p className="mx-1.5 mt-2.5 mb-0 flex items-start gap-[7px] text-[12.5px] leading-[1.5] text-muted">
          <Icon name="info" size={14} strokeWidth={2.2} className="mt-0.5 shrink-0" />
          <span>{note}</span>
        </p>
      ) : null}
    </div>
  );
}

function deadlineValues(
  values: Record<string, string | number> | undefined,
  format: ReturnType<typeof useFormatter>,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(values ?? {})) {
    out[key] =
      typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)
        ? format.dateTime(new Date(value), {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })
        : value;
  }
  return out;
}

interface FoldedCardProps {
  view: ThreadView;
  hidden: boolean;
  next: NextStep;
  stats: ReturnType<typeof sideStats>;
  onUnfold: () => void;
}

/** Folded: the top card alone says enough (facts, both sides, the last event, what comes next). */
function FoldedCard({ view, hidden, next, stats, onUnfold }: FoldedCardProps) {
  const t = useTranslations("dispute");
  const format = useFormatter();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  const facts: [string, string][] = [
    [t("folded.type"), view.typeLabel ?? "—"],
    [t("folded.amount"), view.amount ? `${view.amount} ${view.currency}` : "—"],
    [t("folded.incident"), date(view.incidentDate)],
    [
      t("folded.case"),
      view.caseNumber
        ? t("folded.caseValue", { case: view.caseNumber, date: date(view.createdAt) })
        : "—",
    ],
  ];
  const ring: CSSProperties = {
    color: next.tone,
    borderColor: `color-mix(in srgb, ${next.tone} 45%, transparent)`,
  };

  return (
    <div
      className={cn(
        styles.rise,
        "mx-3 ms-3.5 mb-3 flex flex-col gap-2.5 border-t border-line2 pt-2.5",
      )}
    >
      {!hidden ? (
        <>
          <div className="grid grid-cols-[1.45fr_.8fr_1.15fr_1.25fr] rounded-tile border border-line2 max-[700px]:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k} className={styles.cell}>
                <div className={styles.k}>{k}</div>
                <div className={styles.val}>{v}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 rounded-tile border border-line2">
            {(["buyer", "seller"] as const).map((side) => {
              const s = stats[side];
              const name =
                side === "buyer"
                  ? view.viewer === "reporter"
                    ? t("sides.you")
                    : t("sides.buyer")
                  : (view.target?.name ?? "");
              return (
                <div key={side} className={styles.cell}>
                  <div
                    className={cn(
                      "flex items-center gap-[7px] text-[13.5px] font-bold",
                      side === "buyer" ? "text-buyer" : "text-seller",
                    )}
                  >
                    <span aria-hidden="true" className="h-[3px] w-3.5 rounded-bar bg-current" />
                    {name}
                  </div>
                  <div className="mt-[3px] truncate text-[12.5px] text-muted">
                    {s.entries === 0 && side === "seller"
                      ? t("folded.noAnswer")
                      : t(side === "buyer" ? "folded.buyerSide" : "folded.sellerSide", {
                          entries: s.entries,
                          proofs: s.proofs,
                          when: s.last ? date(s.last) : "—",
                        })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mx-0.5 flex items-center gap-2 text-[12.5px] text-muted">
            <span className={styles.k}>{t("folded.lastEvent")}</span>
            <span aria-hidden="true" className={cn(styles.vr, "h-3")} />
            <span className="text-text-soft">{stats.lastEvent ? date(stats.lastEvent) : "—"}</span>
            <span aria-hidden="true" className={styles.rule} />
            <span className="font-mono text-[11.5px] text-faint">
              {t("folded.summary", { entries: view.counts.entries, proofs: view.counts.proofs })}
            </span>
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 rounded-tile border border-line bg-input px-3 py-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full border"
          style={ring}
        >
          <Icon name={next.icon} size={17} strokeWidth={2.3} />
        </span>
        <div className="min-w-[220px] flex-1">
          <div className={styles.k} style={{ color: next.tone }}>
            {next.key === "ending" ? next.text : t(`folded.next.${next.key}`)}
          </div>
          <div className="text-[13.5px] leading-[1.45] text-text-soft">
            {next.key === "ending" ? next.endingTitle : next.text}
          </div>
        </div>
        {next.deal ? (
          <>
            <button
              type="button"
              onClick={next.deal.accept}
              className={cn(styles.go, "h-9 rounded-md px-4 text-[13.5px]")}
            >
              {t("folded.accept")}
            </button>
            <button
              type="button"
              onClick={next.deal.decline}
              className={cn(
                styles.ghost,
                "h-9 rounded-md border-line-hi px-3.5 text-[13.5px] text-text",
              )}
            >
              {t("folded.decline")}
            </button>
          </>
        ) : null}
        {next.cta ? (
          <button
            type="button"
            onClick={next.cta.run}
            className={cn(
              next.cta.red ? styles.go : cn(styles.ghost, "border-line-hi text-text"),
              "h-9 rounded-md px-4 text-[13.5px]",
            )}
          >
            {next.cta.label}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onUnfold}
          className={cn(
            styles.ghost,
            "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13px]",
          )}
        >
          {t("folded.openThread")}
          <Icon name="chevronDown" size={14} strokeWidth={2.6} />
        </button>
      </div>
    </div>
  );
}
