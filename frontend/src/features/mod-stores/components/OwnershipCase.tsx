"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { CornerBrackets } from "@/components/brand";
import { Button, Chip, Icon, KeyValue, KeyValueList, Kbd, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";

import { takeSnapshot, type OwnershipItem } from "../api";
import {
  AGE,
  CHECK_RESULTS,
  isPageBody,
  known,
  METHODS,
  OWNERSHIP_DECISIONS,
  SHORTCUTS,
  type OwnershipDecision,
} from "../data";
import { SnapshotById, SnapshotCard, type HeldSnapshot } from "./SnapshotCard";
import { useErrorText, useKitWords } from "./words";
import { ActionBar, CaseCard } from "../kit/layout";
import { OriginalImage } from "../kit/OriginalImage";
import {
  AgeTag,
  CopyId,
  ErrorLine,
  FullDate,
  Notice,
  SectionHead,
  ShortcutHints,
} from "../kit/parts";
import { StaffUserCard } from "../kit/StaffUserCard";

/**
 * One store verification, all a moderator needs to decide: the code expected and where it must be,
 * the screenshot sent (the original, opened through the audited staff view), what the automation
 * saw on the page (or open it now), who asks, then Approve / Refuse in the sticky bar.
 */
export function OwnershipCase({
  item,
  now,
  onDecide,
  onBack,
}: {
  item: OwnershipItem;
  now: number;
  onDecide: (kind: OwnershipDecision) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modStores");
  const words = useKitWords();
  const errorText = useErrorText();
  const handle = item.store.handle ?? item.store.url;
  const platform = words.platform(item.store.platform);
  const method = known(METHODS, item.method);
  const ownedElsewhere = item.store_currently_verified && !item.verified_by_requester;

  const head = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("ownership.case.challenge")}
        </span>
        <Chip variant="strong">{platform}</Chip>
        {method ? <Chip>{t(`methods.${method}`)}</Chip> : null}
        <AgeTag at={item.requested_at} now={now} thresholds={AGE.ownership} />
        <span className="flex-1" />
        <CopyId id={item.id} copyLabel={t("copy")} copiedLabel={t("copied")} />
      </div>
      <h2
        className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]"
        data-testid="ownership-handle"
      >
        @{handle}
      </h2>
      <a
        href={item.store.url}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted no-underline hover:text-text"
        data-testid="ownership-open-store"
      >
        <span className="inline-flex items-center gap-1.5 font-bold text-text">
          <Icon name="link" size={13} />
          {t("ownership.case.openStore")}
        </span>
        <Mono className="text-[12px] [overflow-wrap:anywhere]">{item.store.url}</Mono>
      </a>
    </>
  );

  const footer = (
    <ActionBar
      hints={
        <ShortcutHints
          items={SHORTCUTS.ownership.map((s) => ({
            keys: s.keys,
            label: t(`keys.${s.id}` as "keys.move"),
          }))}
        />
      }
    >
      {OWNERSHIP_DECISIONS.map((d) => (
        <Button
          key={d.id}
          variant={d.tone === "primary" ? "primary" : "secondary"}
          size="sm"
          disabled={d.id === "approve" && item.store_currently_verified}
          onClick={() => onDecide(d.id)}
          data-testid={`ownership-${d.id}`}
        >
          <Icon name={d.icon} size={14} />
          {t(`ownership.decisions.${d.id}`)}
          <Kbd className="ms-1 border-line-hi text-current">{d.key}</Kbd>
        </Button>
      ))}
    </ActionBar>
  );

  return (
    <CaseCard
      head={head}
      footer={footer}
      onBack={onBack}
      backLabel={t("back")}
      testId="ownership-case"
    >
      {ownedElsewhere ? (
        <Notice tone="warn" icon="alert" testId="owned-elsewhere">
          {t("ownership.case.ownedElsewhere")}
        </Notice>
      ) : null}
      {item.verified_by_requester ? (
        <Notice tone="info">{t("ownership.case.ownedByRequester")}</Notice>
      ) : null}
      {isPageBody(item) ? (
        <Notice tone="warn" icon="alert" testId="ownership-page-body">
          {t("ownership.case.pageBody")}
        </Notice>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5 max-[1240px]:grid-cols-1">
        <div className="flex flex-col gap-4">
          <CodeBox code={item.code} where={t("ownership.case.whereText", { platform, handle })} />
          <section className="flex flex-col gap-2">
            <SectionHead>{t("ownership.case.facts")}</SectionHead>
            <Facts item={item} now={now} />
          </section>
          <StaffUserCard
            userId={item.requested_by}
            title={t("ownership.case.requester")}
            role={t("ownership.case.requesterRole")}
            words={words.user}
            testId="requester"
          />
        </div>
        <section className="flex flex-col gap-2">
          <SectionHead>{t("ownership.case.screenshot")}</SectionHead>
          {item.evidence_id ? (
            <OriginalImage
              evidenceId={item.evidence_id}
              words={words.original}
              errorText={errorText}
              testId="ownership-screenshot"
              over={
                <span className="flex items-center gap-2 text-[12.5px] text-muted">
                  {t("ownership.case.toFind")}
                  <Mono className="font-bold text-text">{item.code}</Mono>
                </span>
              }
            />
          ) : (
            <p className="m-0 text-[13px] text-muted">{t("ownership.case.noScreenshot")}</p>
          )}
        </section>
      </div>

      <section className="flex flex-col gap-2" data-testid="ownership-automation">
        <SectionHead>{t("ownership.case.automation")}</SectionHead>
        <Automation item={item} />
      </section>
    </CaseCard>
  );
}

/** The code, large, in the scanner's corners, with where it must appear. */
function CodeBox({ code, where }: { code: string; where: string }) {
  const t = useTranslations("modStores");
  return (
    <section className="flex flex-col gap-2">
      <SectionHead>{t("ownership.case.code")}</SectionHead>
      <div className="relative flex items-center justify-between gap-3 rounded-tile border border-line bg-input px-5 py-4">
        <CornerBrackets state="locked" inset={6} size={10} />
        <Mono
          className="font-mono text-[24px] font-bold tracking-[0.08em] whitespace-nowrap"
          data-testid="ownership-code"
        >
          {code}
        </Mono>
        <CopyId id={code} showId={false} copyLabel={t("copyCode")} copiedLabel={t("codeCopied")} />
      </div>
      <p className="m-0 text-[13px] leading-snug text-text-soft">
        <strong className="text-text">{t("ownership.case.where")} · </strong>
        {where}
      </p>
    </section>
  );
}

function Facts({ item, now }: { item: OwnershipItem; now: number }) {
  const t = useTranslations("modStores");
  const format = useFormatter();
  const method = known(METHODS, item.method);
  const check = known(CHECK_RESULTS, item.last_check_result);
  return (
    <KeyValueList density="compact">
      <KeyValue
        label={t("ownership.case.method")}
        value={method ? t(`methods.${method}`) : item.method}
      />
      <KeyValue label={t("ownership.case.attempts")} value={String(item.attempts)} mono />
      <KeyValue
        label={t("ownership.case.lastCheck")}
        value={check ? t(`checks.${check}`) : (item.last_check_result ?? t("ownership.case.none"))}
      />
      {item.last_check_message ? (
        <KeyValue label={t("ownership.case.lastMessage")} value={item.last_check_message} />
      ) : null}
      <KeyValue
        label={t("ownership.case.requestedAt")}
        value={
          <span className="inline-flex flex-wrap items-center gap-2">
            <FullDate at={item.requested_at} />
            <AgeTag at={item.requested_at} now={now} thresholds={AGE.ownership} />
          </span>
        }
      />
      <KeyValue
        label={t("ownership.case.expiresAt")}
        value={
          <span className="inline-flex flex-wrap items-center gap-2">
            <FullDate at={item.expires_at} />
            <span className="font-mono text-[10.5px] text-faint">
              {format.relativeTime(new Date(item.expires_at), now)}
            </span>
          </span>
        }
      />
    </KeyValueList>
  );
}

/** The automation's snapshot of the page, or opening the page now (10 to 30 s). */
function Automation({ item }: { item: OwnershipItem }) {
  const t = useTranslations("modStores");
  const errorText = useErrorText();
  const [fresh, setFresh] = useState<HeldSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      setFresh({ snap: await takeSnapshot(item.store.url), at: Date.now() });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      {fresh ? (
        <SnapshotCard held={fresh} code={item.code} />
      ) : item.snapshot_id ? (
        <SnapshotById id={item.snapshot_id} code={item.code} />
      ) : (
        <p className="m-0 text-[13px] text-muted">{t("ownership.case.noSnapshot")}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          loading={busy}
          onClick={() => void open()}
          data-testid="ownership-open-now"
        >
          <Icon name="refresh" size={14} />
          {t("ownership.case.openNow")}
        </Button>
        {busy ? (
          <span className="text-[12.5px] text-muted" role="status">
            {t("ownership.case.opening")}
          </span>
        ) : null}
      </div>
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}
