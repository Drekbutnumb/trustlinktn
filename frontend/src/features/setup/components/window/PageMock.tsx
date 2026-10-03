"use client";

/**
 * The small copy of the store's own page, on the right of the window (drawing `ob-mock`).
 * A page elsewhere: its header (platform, handle), the bio, a post, the description; the code
 * shows where the store said it would put it, dashed while waiting, read by the scanner beam,
 * green with a ✓ once found, and the seal lands on the page. A store born here: its page on
 * TrustLinkTN, "badge à venir" until the e-mail is confirmed, then the tag and the seal.
 * What the window cannot know of the page (its posts, its description) is drawn as grey bars.
 */
import { useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { Kicker, StoreLogo, usePlatformName } from "./bits";
import type { PlaceId } from "./data";
import { Seal } from "./Seal";
import type { WindowKind, WindowView } from "./view";
import styles from "./window.module.css";
import type { StoreSetup } from "../../api";
import type { DetailsDraft } from "../../types";

export interface PageMockProps {
  kind: WindowKind;
  view: WindowView;
  store: StoreSetup;
  details: DetailsDraft;
  name: string;
  place: PlaceId;
  /** The code to show on the page (null: none known). */
  code: string | null;
}

function Bar({ width }: { width: string }) {
  return <span aria-hidden="true" className="block h-2 rounded-[4px] bg-line2" style={{ width }} />;
}

export function PageMock({ kind, view, store, details, name, place, code }: PageMockProps) {
  const t = useTranslations("setup.window.mock");
  const done = view === "done";
  const note =
    kind === "here"
      ? t(done ? "note.hereDone" : "note.hereTodo")
      : view === "done" || view === "checking" || view === "notfound"
        ? t(`note.${view}`)
        : view === "review" || view === "taken"
          ? null
          : t("note.code", { place: t(`place.${place}`) });

  return (
    <div
      data-slot="page-mock"
      className="flex min-h-0 flex-col border-s-[1.5px] border-dashed border-line-hi bg-input px-[18px] pt-[18px] pb-4 max-[1100px]:hidden"
    >
      <Kicker className="mb-2.5">{t(kind === "here" ? "title.here" : "title.page")}</Kicker>
      <div
        aria-hidden="true"
        className={cn(
          styles.phone,
          "relative min-h-0 flex-1 overflow-hidden rounded-[24px] border border-line-hi bg-panel",
        )}
      >
        {kind === "here" ? (
          <HereCopy details={details} name={name} done={done} />
        ) : (
          <PageCopy
            store={store}
            details={details}
            name={name}
            view={view}
            place={place}
            code={code}
          />
        )}
        {view === "checking" ? <span data-slot="beam" className={styles.beam} /> : null}
        {done ? (
          <span className="absolute end-3 bottom-3">
            <Seal size={74} />
          </span>
        ) : null}
      </div>
      {note ? (
        <div data-slot="mock-note" className="mt-2.5 text-[12px] leading-[1.45] text-muted">
          {note}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- a page elsewhere ---------- */

function PageCopy({ store, details, name, view, place, code }: Omit<PageMockProps, "kind">) {
  const t = useTranslations("setup.window.mock");
  const platform = usePlatformName(store.profile?.platform);
  const shows = code !== null && (view === "code" || view === "checking" || view === "done");
  const chip = (at: PlaceId) =>
    shows && place === at ? <CodeChip code={code} view={view} place={at} /> : null;

  return (
    <>
      <div className="flex items-center gap-[7px] border-b border-line2 px-3.5 py-[11px]">
        <span className="size-2 shrink-0 rounded-bar bg-(--sc)" />
        <span className="text-[12px] font-bold">{platform}</span>
        {store.profile?.handle ? (
          <Mono className="truncate text-[11px] text-muted">@{store.profile.handle}</Mono>
        ) : null}
      </div>
      <div className="flex items-center gap-3 px-3.5 pt-3.5 pb-2">
        <StoreLogo name={name} details={details} shape="round" />
        <span className="grid flex-1 grid-cols-3 gap-2">
          <Bar width="100%" />
          <Bar width="100%" />
          <Bar width="100%" />
        </span>
      </div>
      <div className="px-3.5 pb-3">
        <div className="truncate text-[13px] font-bold">{name}</div>
        <div className="mt-[3px] flex flex-wrap items-center gap-1.5 text-[12px] leading-[1.55] text-muted">
          {details.tagline.trim() ? <span>{details.tagline.trim()}</span> : <Bar width="62%" />}
          {chip("bio")}
        </div>
      </div>
      <div className="mx-3.5 overflow-hidden rounded-strip border border-line2">
        <div className="h-[78px] bg-[linear-gradient(140deg,var(--st-light),var(--st))]" />
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 text-[11.5px] leading-[1.5] text-muted">
          <Bar width="70%" />
          {chip("post")}
        </div>
      </div>
      <div className="mx-3.5 mt-2.5 rounded-tile border border-dashed border-line2 px-2.5 py-[9px]">
        <Kicker className="text-[9px]">{t("description")}</Kicker>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] leading-[1.5] text-muted">
          <Bar width="55%" />
          {chip("description")}
        </div>
      </div>
    </>
  );
}

function CodeChip({
  code,
  view,
  place,
}: {
  code: string | null;
  view: WindowView;
  place: PlaceId;
}) {
  const tone =
    view === "done"
      ? "border border-green bg-green/18 text-green"
      : view === "checking"
        ? "border border-line-hi bg-panel2 text-text"
        : "border-[1.5px] border-dashed border-(--sc) text-(--sc)";
  return (
    <Mono
      data-slot="code-chip"
      data-place={place}
      data-tone={view}
      className={cn(
        styles.chip,
        "inline-flex items-center gap-1 rounded-xs px-1.5 py-px text-[11.5px] font-bold whitespace-nowrap",
        tone,
      )}
    >
      {code}
      {view === "done" ? " ✓" : null}
    </Mono>
  );
}

/* ---------- a store born here ---------- */

function HereCopy({ details, name, done }: { details: DetailsDraft; name: string; done: boolean }) {
  const t = useTranslations("setup.window");
  return (
    <>
      <div className="h-[74px] bg-[linear-gradient(120deg,var(--st),var(--st-light))]" />
      <div className="-mt-[22px] px-3.5 pb-3.5">
        <StoreLogo name={name} details={details} shape="round" />
        <div className="mt-2 truncate text-[15px] font-bold">{name}</div>
        <div className="mt-1.5 min-h-7">
          {done ? (
            <span
              data-slot="mock-tag"
              className="inline-flex h-[26px] tl-up items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-line-hi ps-2 pe-2.5 text-[11.5px] font-bold"
            >
              <span className="flex text-muted">
                <Icon name="rings" size={12} strokeWidth={2.4} />
              </span>
              {t("done.tag.here")}
            </span>
          ) : (
            <span
              data-slot="mock-soon"
              className="inline-flex h-6 items-center rounded-[7px] border border-dashed border-line px-2 text-[11.5px] font-bold whitespace-nowrap text-muted"
            >
              {t("mock.soon")}
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-col gap-[7px]">
          <Bar width="92%" />
          <Bar width="70%" />
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <span className="h-[70px] rounded-tile bg-line2" />
          <span className="h-[70px] rounded-tile bg-line2" />
        </div>
      </div>
    </>
  );
}
