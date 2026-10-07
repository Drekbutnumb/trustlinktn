"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Radar } from "@/components/brand";
import { Button, EmptyState, Icon, Mono } from "@/components/ui";

import { takeSnapshot, type OwnershipItem } from "../api";
import { looksLikeLink, looksLikeUuid } from "../data";
import { SnapshotById, SnapshotCard, type HeldSnapshot } from "./SnapshotCard";
import { useErrorText } from "./words";
import { useUrlParams, type Loaded } from "../kit/hooks";
import { shortId } from "../kit/logic";
import { ErrorLine, SectionHead } from "../kit/parts";

/**
 * Store pages seen by the automation: open one now (the API keeps the HTML and a screenshot), read
 * a snapshot again by its id (`?id=` keeps it in the URL), the snapshots of the verifications that
 * wait, and what was opened during this visit.
 */
export function SnapshotsPart({ ownership }: { ownership: Loaded<OwnershipItem[]> }) {
  const t = useTranslations("modStores");
  const url = useUrlParams();
  const id = url.get("id");
  const [taken, setTaken] = useState<HeldSnapshot[]>([]);
  const current = taken.find((h) => h.snap.id === id) ?? null;
  const related = (ownership.data ?? []).filter((i) => i.snapshot_id);
  const show = (snapId: string) => url.set({ id: snapId });

  return (
    <div
      className="grid grid-cols-[340px_minmax(0,1fr)] items-start gap-4 max-[1100px]:grid-cols-[290px_minmax(0,1fr)] max-[900px]:grid-cols-1"
      data-testid="snapshots"
    >
      <aside className="flex flex-col gap-4">
        <TakeForm
          onTaken={(h) => {
            setTaken((list) => [h, ...list.filter((x) => x.snap.id !== h.snap.id)]);
            show(h.snap.id);
          }}
        />
        <ByIdForm onOpen={show} />
        <Picks
          title={t("snapshots.related.title")}
          none={t("snapshots.related.none")}
          items={related.map((i) => ({
            id: i.snapshot_id!,
            label: `@${i.store.handle ?? i.store.url}`,
            sub: i.code,
          }))}
          current={id}
          onOpen={show}
          testId="snapshots-related"
        />
        <Picks
          title={t("snapshots.session.title")}
          none={t("snapshots.session.none")}
          items={taken.map((h) => ({
            id: h.snap.id,
            label: h.snap.store
              ? `@${h.snap.store.handle ?? h.snap.store.url}`
              : (h.snap.final_url ?? h.snap.id),
            sub: h.snap.result,
          }))}
          current={id}
          onOpen={show}
          testId="snapshots-session"
        />
      </aside>
      <div className="min-w-0">
        {current ? (
          <SnapshotCard key={current.snap.id} held={current} />
        ) : id && looksLikeUuid(id) ? (
          <SnapshotById key={id} id={id} code={related.find((i) => i.snapshot_id === id)?.code} />
        ) : (
          <EmptyState
            size="lg"
            icon={<Icon name="picture" size={20} />}
            title={t("snapshots.empty.title")}
            text={t("snapshots.empty.text")}
            data-testid="snapshots-empty"
          />
        )}
      </div>
    </div>
  );
}

function Panel({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <section
      className="flex flex-col gap-2.5 rounded-xl border border-line bg-panel p-4"
      data-testid={testId}
    >
      {children}
    </section>
  );
}

/** Open a store page now (10 to 30 s): the radar turns while the automation works. */
function TakeForm({ onTaken }: { onTaken: (h: HeldSnapshot) => void }) {
  const t = useTranslations("modStores");
  const errorText = useErrorText();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = looksLikeLink(link);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      onTaken({ snap: await takeSnapshot(link.trim()), at: Date.now() });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel testId="snapshot-take">
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        <SectionHead>{t("snapshots.take.title")}</SectionHead>
        <p className="m-0 text-[12.5px] leading-snug text-muted">{t("snapshots.take.text")}</p>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-bold">{t("snapshots.take.field")}</span>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            inputMode="url"
            placeholder={t("snapshots.take.placeholder")}
            className="h-10 rounded-md border border-line-hi bg-input px-3 font-mono text-[12.5px] text-text outline-none placeholder:text-muted focus:border-text"
            aria-invalid={link.length > 0 && !ok}
            data-testid="snapshot-take-input"
          />
        </label>
        {link.trim().length > 0 && !ok ? (
          <span className="text-[11.5px] text-warn-text" data-testid="snapshot-take-invalid">
            {t("snapshots.take.invalid")}
          </span>
        ) : null}
        <div className="flex items-center gap-2.5">
          <Button
            type="submit"
            size="sm"
            disabled={!ok}
            loading={busy}
            data-testid="snapshot-take-go"
          >
            <Icon name="refresh" size={14} />
            {t("snapshots.take.go")}
          </Button>
          {busy ? (
            <span className="flex items-center gap-2 text-[12px] text-muted" role="status">
              <Radar size={28} />
              {t("snapshots.take.opening")}
            </span>
          ) : null}
        </div>
        <ErrorLine>{error}</ErrorLine>
      </form>
    </Panel>
  );
}

/** Read a snapshot again by its id. */
function ByIdForm({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTranslations("modStores");
  const [text, setText] = useState("");
  const ok = looksLikeUuid(text);
  return (
    <Panel>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onOpen(text.trim());
        }}
        className="flex flex-col gap-2"
      >
        <SectionHead>{t("snapshots.byId.title")}</SectionHead>
        <div className="flex gap-1.5">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("snapshots.byId.field")}
            aria-label={t("snapshots.byId.field")}
            aria-invalid={text.length > 0 && !ok}
            className="h-9 min-w-0 flex-1 rounded-md border border-line bg-input px-2.5 font-mono text-[12px] text-text outline-none placeholder:font-sans placeholder:text-muted focus:border-text"
            data-testid="snapshot-id-input"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={!ok}>
            {t("snapshots.byId.go")}
          </Button>
        </div>
        {text.length > 0 && !ok ? (
          <span className="text-[11.5px] text-warn-text">{t("snapshots.byId.invalid")}</span>
        ) : null}
      </form>
    </Panel>
  );
}

/** A short list of snapshots to open (related to the queue, or opened this visit). */
function Picks({
  title,
  none,
  items,
  current,
  onOpen,
  testId,
}: {
  title: string;
  none: string;
  items: { id: string; label: string; sub: string }[];
  current: string | null;
  onOpen: (id: string) => void;
  testId?: string;
}) {
  return (
    <Panel testId={testId}>
      <SectionHead>{title}</SectionHead>
      {items.length === 0 ? (
        <p className="m-0 text-[12.5px] text-muted">{none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {items.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                aria-current={current === i.id ? "true" : undefined}
                onClick={() => onOpen(i.id)}
                className="flex w-full items-center gap-2 rounded-md border border-line bg-transparent px-2.5 py-2 text-start text-text hover:border-line-hi hover:bg-panel2 aria-[current=true]:border-text aria-[current=true]:bg-panel2"
              >
                <Icon name="picture" size={14} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{i.label}</span>
                <Mono className="text-[10.5px] text-faint">{i.sub || shortId(i.id)}</Mono>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
