"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Led } from "@/components/brand";
import { Button, Chip, Icon, KeyValue, KeyValueList, Mono, Skeleton } from "@/components/ui";

import { getSnapshot, type Snapshot } from "../api";
import { known, RESULT_TONE, SNAPSHOT_RESULTS } from "../data";
import { useErrorText, useKitWords } from "./words";
import { useLoad, useNow } from "../kit/hooks";
import { findCode, secondsLeft, splitRanges } from "../kit/logic";
import { CopyId, ErrorLine, FullDate } from "../kit/parts";

/** A snapshot with the moment its short-lived screenshot link was received. */
export interface HeldSnapshot {
  snap: Snapshot;
  at: number;
}

/** Loads a snapshot by id (the link to its screenshot expires: "Nouveau lien" asks again). */
export function SnapshotById({ id, code }: { id: string; code?: string }) {
  const errorText = useErrorText();
  const held = useLoad(id, async (signal) => ({
    snap: await getSnapshot(id, signal),
    at: Date.now(),
  }));
  if (held.loading && !held.data) return <Skeleton className="h-72 rounded-xl" />;
  if (!held.data) return <ErrorLine>{errorText(held.error)}</ErrorLine>;
  return <SnapshotCard held={held.data} code={code} onReload={held.reload} />;
}

/**
 * What the automation saw when it opened a store page: the result, the final address, the page's
 * title and description (the verification code highlighted when it is there), the screenshot.
 */
export function SnapshotCard({
  held: { snap, at },
  code,
  onReload,
}: {
  held: HeldSnapshot;
  code?: string;
  onReload?: () => void;
}) {
  const t = useTranslations("modStores");
  const words = useKitWords();
  const result = known(SNAPSHOT_RESULTS, snap.result);
  const tone = RESULT_TONE[snap.result] ?? "neutral";
  const inText = code ? findCode(code, `${snap.title ?? ""}\n${snap.description ?? ""}`) : [];
  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4"
      data-testid="snapshot-card"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("snapshot.title")}
        </span>
        <Led on={tone === "green"} />
        <Chip variant={tone === "green" ? "green" : tone === "warn" ? "warn" : "neutral"} size="md">
          {result ? t(`results.${result}`) : snap.result}
        </Chip>
        <span className="flex-1" />
        <CopyId id={snap.id} copyLabel={t("copy")} copiedLabel={t("copied")} />
      </div>
      {code ? (
        <p
          className={
            inText.length
              ? "m-0 flex items-center gap-1.5 text-[13px] font-semibold text-green"
              : "m-0 flex items-center gap-1.5 text-[13px] text-warn-text"
          }
          data-testid="snapshot-code"
          data-found={inText.length ? "true" : "false"}
        >
          <Icon name={inText.length ? "check" : "info"} size={14} />
          {t(inText.length ? "snapshot.codeFound" : "snapshot.codeAbsent", { code })}
        </p>
      ) : null}
      <KeyValueList density="compact">
        <KeyValue
          label={t("snapshot.store")}
          value={
            snap.store
              ? `${words.platform(snap.store.platform)} · @${snap.store.handle ?? snap.store.url}`
              : t("snapshot.unknownStore")
          }
        />
        <KeyValue label={t("snapshot.taken")} value={<FullDate at={snap.taken_at} />} />
        <KeyValue
          label={t("snapshot.finalUrl")}
          value={
            snap.final_url ? (
              <a
                href={snap.final_url}
                target="_blank"
                rel="noreferrer noopener"
                className="break-all text-text"
              >
                <Mono className="text-[12px]">{snap.final_url}</Mono>
              </a>
            ) : null
          }
        />
        <KeyValue
          label={t("snapshot.pageTitle")}
          value={snap.title ? <Marked text={snap.title} code={code} /> : null}
        />
        <KeyValue
          label={t("snapshot.description")}
          value={snap.description ? <Marked text={snap.description} code={code} /> : null}
        />
      </KeyValueList>
      <Screenshot snap={snap} at={at} onReload={onReload} />
    </section>
  );
}

/** A text with the code's places marked (a fact: the code is there, as the backend looks for it). */
function Marked({ text, code }: { text: string; code?: string }) {
  const parts = code
    ? splitRanges(text, findCode(code, text))
    : [[text, false] as [string, boolean]];
  return (
    <span className="text-[13px] leading-snug [overflow-wrap:anywhere] whitespace-pre-line">
      {parts.map(([s, hit], i) =>
        hit ? (
          <mark key={i} className="rounded-tag bg-green-bg px-0.5 font-mono font-bold text-green">
            {s}
          </mark>
        ) : (
          <span key={i}>{s}</span>
        ),
      )}
    </span>
  );
}

function Screenshot({ snap, at, onReload }: { snap: Snapshot; at: number; onReload?: () => void }) {
  const t = useTranslations("modStores");
  const now = useNow(1000);
  const [broken, setBroken] = useState<string | null>(null);
  const label = (
    <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
      {t("snapshot.screenshot")}
    </span>
  );
  if (!snap.has_screenshot || !snap.screenshot_url)
    return (
      <div className="flex flex-col gap-1">
        {label}
        <p className="m-0 text-[13px] text-muted">{t("snapshot.noScreenshot")}</p>
      </div>
    );
  const left = secondsLeft(at, snap.expires_in ?? 300, now);
  const expired = left === 0 || broken === snap.screenshot_url;
  return (
    <figure className="m-0 flex flex-col gap-2">
      {label}
      <div className="overflow-clip rounded-tile border border-line bg-input">
        {expired ? (
          <p className="m-0 px-3 py-8 text-center text-[13px] text-muted">
            {t("snapshot.linkExpired")}
          </p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- presigned storage URL, short-lived
          <img
            src={snap.screenshot_url}
            alt={t("snapshot.alt")}
            onError={() => setBroken(snap.screenshot_url)}
            className="block max-h-[520px] w-full object-contain object-top"
            data-testid="snapshot-image"
          />
        )}
      </div>
      <figcaption className="flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
        <Icon name="timer" size={13} />
        <span className="font-mono">
          {expired ? t("snapshot.linkExpired") : t("snapshot.linkValid", { s: left })}
        </span>
        <span className="flex-1" />
        {!expired ? (
          <Button asChild variant="subtle" size="sm">
            <a href={snap.screenshot_url} target="_blank" rel="noreferrer noopener">
              <Icon name="eye" size={14} />
              {t("original.openLarge")}
            </a>
          </Button>
        ) : null}
        {onReload ? (
          <Button variant="ghost" size="sm" onClick={onReload}>
            <Icon name="refresh" size={14} />
            {t("snapshot.reload")}
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
