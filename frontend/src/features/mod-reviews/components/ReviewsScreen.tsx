"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon, Kbd } from "@/components/ui";
import { isStaff, ModerationFrame, refreshModCounts } from "@/features/shell";
import { useRouter } from "@/i18n";
import { useMe } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import { listRatingsToCheck, listReviewPhotos } from "../api";
import { PARTS, partOf, PHOTO_LIMIT, type Part } from "../data";
import { useQueue } from "../hooks";
import type { LogEntry } from "./layout";
import { PhotosPart } from "./PhotosPart";
import { RatingsPart } from "./RatingsPart";
import { ShortcutsDialog } from "./Shortcuts";

/**
 * Moderation › Avis (no drawing: built like the other queues of the app). Two parts on the job
 * line, kept in the address (`?part=photos|ratings`), the opened item too (`?id=`), so a link
 * opens the same case:
 * - "Photos d'avis": buyers' review photos, shown once their masking is checked, or hidden with a
 *   written reason;
 * - "Avis avec reçu": ratings proved by a receipt photo, published or rejected with a reason.
 */
export function ReviewsScreen() {
  const t = useTranslations("modReviews");
  const params = useSearchParams();
  const router = useRouter();
  const { me } = useMe();
  const staff = isStaff(me?.role);
  const part = partOf(params.get("part"));
  const selected = params.get("id");
  const photos = useQueue(listReviewPhotos, staff);
  const ratings = useQueue(listRatingsToCheck, staff);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [help, setHelp] = useState(false);

  const go = (p: Part, id: string | null) =>
    router.replace(
      `${moderationHref("reviews")}?part=${p}${id ? `&id=${encodeURIComponent(id)}` : ""}`,
      { scroll: false },
    );
  const count = (p: Part) => {
    const rows = (p === "photos" ? photos : ratings).rows;
    return rows ? rows.length : undefined;
  };
  const subs = PARTS.map((p) => ({
    id: p,
    label:
      p === "photos" && (photos.rows?.length ?? 0) >= PHOTO_LIMIT
        ? t("parts.photosMore", { n: PHOTO_LIMIT })
        : t(`parts.${p}` as "parts.photos"),
    count: count(p),
  }));
  const refreshing = photos.loading || ratings.loading;
  const refresh = () => {
    refreshModCounts();
    photos.reload();
    ratings.reload();
  };
  const onDecided = (e: LogEntry) => setLog((l) => [e, ...l]);

  return (
    <ModerationFrame
      section="reviews"
      subs={subs}
      sub={part}
      onSub={(id) => go(partOf(id), null)}
      actions={
        <>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[12.5px] font-bold text-text hover:border-line-hi disabled:opacity-60"
            data-testid="mod-reviews-refresh"
          >
            <Icon
              name="refresh"
              size={14}
              className={refreshing ? "motion-safe:animate-spin" : undefined}
            />
            {t("refresh")}
          </button>
          <button
            type="button"
            onClick={() => setHelp(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[12.5px] font-bold text-text hover:border-line-hi max-[960px]:hidden"
            data-testid="mod-reviews-keys"
          >
            {t("keys.button")} <Kbd>?</Kbd>
          </button>
        </>
      }
    >
      <div data-testid="mod-reviews" data-part={part}>
        {part === "photos" ? (
          <PhotosPart
            queue={photos}
            selected={selected}
            onOpen={(id) => go("photos", id)}
            onDecided={onDecided}
            onHelp={() => setHelp(true)}
            log={log}
          />
        ) : (
          <RatingsPart
            queue={ratings}
            selected={selected}
            onOpen={(id) => go("ratings", id)}
            onDecided={onDecided}
            onHelp={() => setHelp(true)}
            log={log}
          />
        )}
        <ShortcutsDialog open={help} onOpenChange={setHelp} part={part} />
      </div>
    </ModerationFrame>
  );
}
