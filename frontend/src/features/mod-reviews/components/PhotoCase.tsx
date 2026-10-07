"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Icon, KeyValue, KeyValueList, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { shortId } from "@/lib/ids";
import { moderationHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { ReviewPhoto } from "../api";
import {
  CHECK_LOOK,
  decisionsOf,
  MASK_CHECKLIST,
  needsCare,
  photoKey,
  ZONE_KINDS,
  zoneCount,
  type DecisionId,
} from "../data";
import { Age, Box, CopyId, KeyCap, Stars, When } from "./bits";
import { ActionBar, CaseHead, HeadLink } from "./layout";
import { ZonedPhoto } from "./ZonedPhoto";

/**
 * One review photo, opened: the photo with the zones the automatic check proposes (key Z), the
 * large view (key F), the review it belongs to (stars, text), the store with its page, the other
 * photos of the same review, the ids. The sticky bar shows (S) or hides (H) it.
 */
export function PhotoCase({
  p,
  group,
  sameStore,
  now,
  zones,
  onZones,
  onLarge,
  onAsk,
  onOpen,
  onBack,
}: {
  p: ReviewPhoto;
  /** every waiting photo of the same review, in the queue order (p included) */
  group: ReviewPhoto[];
  /** how many other waiting photos are from the same store */
  sameStore: number;
  now: number;
  zones: boolean;
  onZones: (on: boolean) => void;
  onLarge: () => void;
  onAsk: (d: DecisionId) => void;
  onOpen: (key: string) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modReviews");
  const care = needsCare(p.check);
  const n = zoneCount(p.check);
  const state = p.check?.state ?? "not_checked";
  const siblings = group.filter((x) => x.media_id !== p.media_id);
  const index = Math.max(
    0,
    group.findIndex((x) => x.media_id === p.media_id),
  );
  return (
    <>
      <CaseHead
        onBack={onBack}
        kicker={
          siblings.length
            ? t("photo.kickerOf", { i: index + 1, n: siblings.length + 1 })
            : t("photo.kicker")
        }
        title={
          p.store.slug ? (
            <Link
              href={storeHref(p.store.slug)}
              target="_blank"
              className="text-text no-underline hover:underline"
              data-testid="photo-store-link"
            >
              {p.store.name}
            </Link>
          ) : (
            p.store.name || "—"
          )
        }
        chips={
          <>
            <Chip variant={CHECK_LOOK[state]} size="sm" dot data-testid="photo-check-state">
              {t(`check.${state}` as "check.ok")}
            </Chip>
            <Age at={p.waiting_since} now={now} />
          </>
        }
        links={
          <>
            {p.store.slug ? (
              <HeadLink href={storeHref(p.store.slug)} icon="storefront">
                {t("links.storePage")}
              </HeadLink>
            ) : null}
            <HeadLink href={moderationHref("users", p.rater_user_id)} icon="user">
              {t("links.buyerAccount")}
            </HeadLink>
            {sameStore ? (
              <span className="text-[12px] text-muted">
                {t("photo.sameStore", { n: sameStore })}
              </span>
            ) : null}
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto" data-lenis-prevent="">
        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {n ? (
                <button
                  type="button"
                  aria-pressed={zones}
                  onClick={() => onZones(!zones)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2"
                  data-testid="zones-toggle"
                >
                  <Icon name={zones ? "eyeOff" : "eye"} size={14} />
                  {zones ? t("photo.hideZones") : t("photo.showZones")}
                  <KeyCap action="zones" part="photos" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={onLarge}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2"
                data-testid="photo-large"
              >
                <Icon name="search" size={14} /> {t("photo.large")}
                <KeyCap action="large" part="photos" />
              </button>
              <span className="flex-1" />
              {p.width && p.height ? (
                <Mono className="text-[11px] text-muted">
                  {p.width} × {p.height}
                </Mono>
              ) : null}
            </div>
            <ZonedPhoto
              src={p.url ?? p.thumb_url}
              check={p.check}
              zones={zones}
              onOpen={onLarge}
              testId="photo-main"
            />
            <ZoneLegend p={p} />
          </div>

          {care ? (
            <p
              className="m-0 flex items-start gap-2 rounded-tile border border-line bg-warn-bg px-3.5 py-2.5 text-[13px] text-text"
              data-testid="photo-care"
            >
              <Icon name="alert" size={15} className="mt-0.5 shrink-0 text-warn-text" />
              <span>{n ? t("photo.careZones", { n }) : t("photo.careFlag")}</span>
            </p>
          ) : null}

          <Box title={t("photo.review")} testId="photo-review">
            <div className="flex flex-wrap items-center gap-3">
              <Stars n={p.stars} size={15} />
              <When at={p.written_at} now={now} />
            </div>
            {p.text ? (
              <blockquote className="m-0 mt-2.5 border-s-2 border-line-hi ps-3 text-[14px] leading-relaxed">
                {p.text}
              </blockquote>
            ) : (
              <p className="m-0 mt-2 text-[13px] text-muted">{t("photo.noText")}</p>
            )}
          </Box>

          {siblings.length ? (
            <Box title={t("photo.siblings", { n: siblings.length })} testId="photo-siblings">
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {siblings.map((s) => (
                  <li key={s.media_id}>
                    <button
                      type="button"
                      onClick={() => onOpen(photoKey(s))}
                      aria-label={t("photo.openSibling")}
                      className="block size-[72px] overflow-hidden rounded-md border border-line bg-panel2 p-0 hover:border-line-hi"
                    >
                      {/* a short-lived storage link from the API (staff view) */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={s.thumb_url ?? s.url ?? undefined}
                        alt=""
                        className="size-full object-cover"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </Box>
          ) : null}

          <div className="grid grid-cols-2 gap-4 max-[1200px]:grid-cols-1">
            <Box title={t("photo.facts")} testId="photo-facts">
              <KeyValueList density="compact">
                <KeyValue
                  label={t("facts.store")}
                  value={
                    p.store.slug ? (
                      <Link href={storeHref(p.store.slug)} className="font-bold text-text">
                        {p.store.name}
                      </Link>
                    ) : (
                      p.store.name || null
                    )
                  }
                />
                <KeyValue label={t("facts.order")} value={p.order_reference} mono />
                <KeyValue
                  label={t("facts.buyer")}
                  value={
                    <Link
                      href={moderationHref("users", p.rater_user_id)}
                      className="font-mono text-[12px] font-bold text-text"
                    >
                      {shortId(p.rater_user_id)}
                    </Link>
                  }
                />
                <KeyValue
                  label={t("facts.ratingId")}
                  value={<CopyId id={p.rating_id} label={t("facts.ratingId")} />}
                />
                <KeyValue
                  label={t("facts.mediaId")}
                  value={<CopyId id={p.media_id} label={t("facts.mediaId")} />}
                />
              </KeyValueList>
            </Box>
            <Box title={t("photo.checklist")} testId="photo-checklist">
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {MASK_CHECKLIST.map((c) => (
                  <li key={c} className="flex items-start gap-2 text-[13px]">
                    <Icon name="eyeOff" size={13} className="mt-[3px] shrink-0 text-muted" />
                    {t(`checklist.${c}` as "checklist.names")}
                  </li>
                ))}
              </ul>
              <p className="m-0 mt-2.5 text-[12px] text-muted">{t("photo.checklistNote")}</p>
            </Box>
          </div>
        </div>
      </div>
      <ActionBar note={t("photo.final")}>
        {decisionsOf("photos").map((d) => (
          <Button
            key={d.id}
            variant={d.tone}
            size="md"
            onClick={() => onAsk(d.id)}
            data-testid={`decide-${d.id}`}
          >
            <Icon name={d.icon} size={15} />
            {t(`decide.${d.id}.button` as "decide.show.button")}
            <KeyCap
              action={d.id}
              part="photos"
              className={d.tone === "primary" ? "border-on-red/50 text-on-red" : undefined}
            />
          </Button>
        ))}
      </ActionBar>
    </>
  );
}

function ZoneLegend({ p }: { p: ReviewPhoto }) {
  const t = useTranslations("modReviews");
  if (!zoneCount(p.check)) return null;
  return (
    <p className="m-0 flex flex-wrap gap-3 text-[12px] text-muted" data-testid="zone-legend">
      {ZONE_KINDS.map((k) =>
        p.check?.[k.id]?.length ? (
          <span key={k.id} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("size-3 rounded-bar border-2")}
              style={{
                borderColor: k.color,
                background: `color-mix(in srgb, ${k.color} 16%, transparent)`,
              }}
            />
            {t(`zones.${k.id}` as "zones.phones", { n: p.check[k.id]!.length })}
          </span>
        ) : null,
      )}
    </p>
  );
}
