"use client";

import { useTranslations } from "next-intl";

import { Icon, LoadMore } from "@/components/ui";
import type { MaskKind, Segment } from "@/lib/masked-text";
import { cn } from "@/lib/utils";

import type { Pages } from "../../hooks";
import styles from "../Store.module.css";

export type Any = Record<string, unknown>;
export const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
export const str = (v: unknown) => (typeof v === "string" ? v : "");
export const num = (v: unknown) => (typeof v === "number" ? v : 0);
export const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);

/** A titled box of the Infos tab and the lists (drawing `.sp-box` + `.dp-k`). */
export function Box({
  k,
  extra,
  className,
  children,
  testId,
}: {
  k: string;
  extra?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section
      className={cn("rounded-xl border border-line bg-panel p-4", className)}
      data-testid={testId}
    >
      <div className="mb-2 flex items-center gap-2">
        <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {k}
        </p>
        {extra}
      </div>
      {children}
    </section>
  );
}

export function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <p className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted">
      {text}
      {children}
    </p>
  );
}

/** A filter chip ("Toutes", a category, "En stock"). */
export function chip(on: boolean) {
  return cn(
    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
    on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
  );
}

/** The owner's small tool buttons on a card (drawing `.sp-tool`). */
export const TOOL =
  "inline-flex h-7 items-center gap-1.5 rounded-sm border border-line bg-transparent px-2 text-[11.5px] font-bold whitespace-nowrap text-text no-underline hover:bg-panel2";

/** A segmented control's look (drawing `.sp-seg`). */
export const SEG = "inline-flex rounded-tile border border-line bg-panel p-[3px]";
export function segButton(on: boolean) {
  return cn(
    "inline-flex h-8 items-center gap-1.5 rounded-md border-0 px-2.5 text-[12.5px] font-bold",
    on ? "bg-panel2 text-text" : "bg-transparent text-muted hover:text-text",
  );
}

/** "Voir plus" under a list (the shared LoadMore control, with the store page's words). */
export function More({
  pagination,
  testId,
}: {
  pagination: Pages<never, never>["pagination"];
  testId?: string;
}) {
  const t = useTranslations("store.moreList");
  return (
    <LoadMore
      pagination={pagination}
      label={t("label")}
      loadingLabel={t("loading")}
      className="mt-3"
      data-testid={testId}
    />
  );
}

/** "tenu par TrustLinkTN": the lock chip of what the store cannot change. */
export function KeptBy() {
  const t = useTranslations("store.facts");
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-[5px] rounded-xs border border-line px-[7px] font-mono text-[9.5px] font-semibold tracking-[0.06em] whitespace-nowrap text-faint">
      <Icon name="padlock" size={10} />
      {t("keptBy")}
    </span>
  );
}

/** Public text with its masked parts: a bar nobody sees through ("Numéro masqué"). */
export function Masked({ segments }: { segments: Segment[] }) {
  const t = useTranslations("store.mask");
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span
            key={i}
            role="img"
            aria-label={t(s.what as MaskKind)}
            title={t(s.what as MaskKind)}
            className={styles.maskBar}
          />
        ),
      )}
    </>
  );
}
