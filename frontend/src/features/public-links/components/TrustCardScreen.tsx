"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { scanReportHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { trustCard, trustCardQrSrc, type PublicRating, type TrustCard } from "../api";
import { NATIVE_PLATFORM } from "../data";
import { useOnce } from "../hooks/useOnce";
import styles from "../public-links.module.css";
import { linkFailure, storeLinkHref, storeName } from "../rules";
import { CardCheck } from "./CardCheck";
import {
  Block,
  Failure,
  LinkShell,
  Loading,
  Rows,
  StoreHead,
  Ticket,
  TierLine,
  Tile,
} from "./parts";

/**
 * `/c/<slug>` (api map 3.3; no drawing, docs/HANDOFF.md 3c): a verified store's trust card. Live
 * facts read at every visit (`GET /public/cards/{slug}`, which counts a view): who it is and since
 * when, its business number, its other stores, its name changes, the state of the buyers' reports
 * (a tier, never a score), its photos, orders and latest reviews; "Vérifier que c'est bien eux";
 * the QR code and the story image. A revoked or lapsed card says it is no longer active.
 */
export function TrustCardScreen({ slug }: { slug: string }) {
  const t = useTranslations("publicLinks.card");
  const card = useOnce(slug, trustCard);
  const [gone, setGone] = useState(false);

  if (card.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} title={t("eyebrow")} testId="trust-card">
        <Loading />
      </LinkShell>
    );
  if (card.status === "failed" || gone) {
    const failure = gone ? "gone" : linkFailure(card.status === "failed" ? card.error : null);
    return (
      <LinkShell
        eyebrow={t("eyebrow")}
        title={failure === "gone" ? t("goneTitle") : t("eyebrow")}
        testId="trust-card"
      >
        <Failure
          failure={failure}
          error={card.status === "failed" ? card.error : null}
          gone={{ title: t("goneTitle"), text: t("goneText") }}
          onRetry={card.reload}
        />
      </LinkShell>
    );
  }
  return <Card slug={slug} card={card.data} onGone={() => setGone(true)} />;
}

function Card({ slug, card, onGone }: { slug: string; card: TrustCard; onGone: () => void }) {
  const t = useTranslations("publicLinks.card");
  const format = useFormatter();
  const lookups = useLookupWords();
  const name = storeName(card.store);
  const month = (iso: string) => format.dateTime(new Date(iso), { month: "long", year: "numeric" });
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });
  const claims = card.claims_by_buyers;
  const ratings = card.commerce.ratings;
  const native = card.verification_kind === "native";

  return (
    <LinkShell eyebrow={t("eyebrow")} title={name} lead={t("lead")} testId="trust-card">
      <Ticket
        label={t("sheetK")}
        meta={t("readAt", {
          date: format.dateTime(new Date(card.generated_at), {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }),
        })}
        foot={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex-1">{t("live")}</span>
            <span
              className="inline-flex items-center gap-1.5 font-mono text-[11.5px]"
              data-testid="card-views"
            >
              <Icon name="eye" size={13} strokeWidth={2.2} />
              {t("views", { n: card.views })}
            </span>
          </span>
        }
        testId="card-sheet"
      >
        <StoreHead store={card.store} kind={card.verification_kind} />
        <div className="mt-4 border-t border-line2 pt-4">
          <Rows
            rows={[
              {
                k: t("verifiedK"),
                v: (
                  <>
                    <span className="block">
                      {t("ownerSince", { date: month(card.verified_since) })}
                    </span>
                    <span className="block text-[13px] text-muted">
                      {native
                        ? t("howNative")
                        : t("howSocial", {
                            platform: lookups.named("platforms", card.store.platform),
                          })}
                    </span>
                    {card.verified_until ? (
                      <span className="block text-[13px] text-muted">
                        {t("validUntil", { date: day(card.verified_until) })}
                      </span>
                    ) : null}
                  </>
                ),
              },
              {
                k: t("pageK"),
                v:
                  card.store.platform === NATIVE_PLATFORM ? (
                    <Link
                      href={storeLinkHref(card.store)}
                      className="font-mono text-[13px] text-text"
                    >
                      {name}
                    </Link>
                  ) : (
                    <a
                      href={card.store.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[13px] break-all text-text"
                    >
                      {card.store.url.replace(/^https?:\/\//, "")}
                    </a>
                  ),
              },
              {
                k: t("phoneK"),
                v: card.business_phone ? (
                  <>
                    <span className="block font-mono" dir="ltr" data-testid="card-phone">
                      {card.business_phone}
                    </span>
                    <span className="block text-[13px] text-muted">{t("phoneNote")}</span>
                  </>
                ) : (
                  <span className="text-muted">{t("phoneNone")}</span>
                ),
              },
              {
                k: t("otherK"),
                v:
                  card.other_stores.length > 0 ? (
                    <ul
                      className="m-0 flex list-none flex-col gap-1 p-0"
                      data-testid="card-other-stores"
                    >
                      {card.other_stores.map((s) => (
                        <li key={s.url}>
                          <Link href={storeLinkHref(s)} className="font-mono text-[13px] text-text">
                            {storeName(s)}
                          </Link>
                          <span className="text-[12.5px] text-muted">
                            {" · "}
                            {lookups.named("platforms", s.platform)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-muted">{t("otherNone")}</span>
                  ),
              },
              { k: t("namesK"), v: t("names", { n: card.name_changes }) },
            ]}
          />
        </div>
      </Ticket>

      <Block k={t("claimsK")} testId="card-claims">
        <TierLine tier={claims.tier} />
        <div className={cn(styles.tiles, "mt-3.5")}>
          <Tile v={claims.reviewed_total} l={t("reviewed")} />
          <Tile v={claims.under_review + claims.under_final_review} l={t("under")} />
        </div>
      </Block>

      <Block k={t("photosK")} testId="card-photos">
        <div className={cn(styles.tiles, styles.tiles3)}>
          <Tile v={card.photos.photos_indexed} l={t("photosIndexed")} />
          <Tile v={card.photos.also_on_other_stores} l={t("photosElsewhere")} />
          <Tile v={card.photos.originals_registered} l={t("photosOriginals")} />
        </div>
      </Block>

      <Block k={t("ordersK")} testId="card-orders">
        <div className={styles.tiles}>
          <Tile v={card.commerce.orders_delivered_confirmed} l={t("ordersConfirmed")} />
          <Tile v={card.commerce.distinct_buyers} l={t("buyers")} />
          <Tile v={ratings.count} l={t("ratings")} />
          <Tile
            v={
              ratings.average === null
                ? "—"
                : t("average", {
                    avg: format.number(ratings.average, { maximumFractionDigits: 1 }),
                  })
            }
            l={t("averageK")}
          />
        </div>
        <Recent ratings={card.recent_ratings} />
      </Block>

      <CardCheck slug={slug} onGone={onGone} />

      <Share slug={slug} name={name} storyUrl={card.story_url} storeUrl={card.store.url} />
    </LinkShell>
  );
}

/** The latest three reviews (never who wrote them): month, stars, words, the store's answer. */
function Recent({ ratings }: { ratings: PublicRating[] }) {
  const t = useTranslations("publicLinks.card");
  return (
    <>
      <h3 className={cn(styles.k, "mt-4 mb-0")}>{t("recentK")}</h3>
      {ratings.length === 0 ? (
        <p className="mt-2 mb-0 text-[13.5px] text-muted">{t("recentNone")}</p>
      ) : (
        <RatingList ratings={ratings} />
      )}
    </>
  );
}

function RatingList({ ratings }: { ratings: PublicRating[] }) {
  const t = useTranslations("publicLinks.card");
  const format = useFormatter();
  return (
    <ul className="m-0 mt-2.5 flex list-none flex-col gap-2 p-0" data-testid="card-ratings">
      {ratings.map((r) => (
        <li key={r.id} className="rounded-md border border-line px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className="inline-flex text-text"
              aria-label={t("stars", { n: r.stars })}
              role="img"
            >
              {[1, 2, 3, 4, 5].map((i) => (
                <Icon
                  key={i}
                  name="star"
                  size={14}
                  strokeWidth={1.4}
                  fill={i <= r.stars ? "currentColor" : "none"}
                  className={i <= r.stars ? "" : "text-line-hi"}
                />
              ))}
            </span>
            <span className="font-mono text-[12px] text-muted">
              {format.dateTime(new Date(`${r.month}-15T12:00:00Z`), {
                month: "long",
                year: "numeric",
              })}
            </span>
            <span className="text-[12px] text-muted">
              {t.has(`proof.${r.proof_type}` as never) ? t(`proof.${r.proof_type}` as never) : null}
            </span>
          </div>
          {r.comment_hidden ? (
            <p className="mt-1.5 mb-0 text-[13px] text-muted italic">{t("commentHidden")}</p>
          ) : r.comment ? (
            <p className="mt-1.5 mb-0 text-[14px] leading-[1.5]">{r.comment}</p>
          ) : null}
          {r.store_reply && !r.store_reply_hidden ? (
            <p className="mt-2 mb-0 border-s-2 border-line-hi ps-3 text-[13px] leading-[1.5] text-text-soft">
              <strong className="me-1.5">{t("reply")}</strong>
              {r.store_reply}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The QR code (bio, parcels) and the story image, as downloads; the full report in Vérifier. */
function Share({
  slug,
  name,
  storyUrl,
  storeUrl,
}: {
  slug: string;
  name: string;
  storyUrl: string;
  storeUrl: string;
}) {
  const t = useTranslations("publicLinks.card");
  const common = useTranslations("publicLinks.common");
  const qr = trustCardQrSrc(slug);
  const file = slug.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <Block k={t("shareK")} testId="card-share">
      <div className="flex flex-wrap items-center gap-5">
        {/* A PNG served by the API: next/image cannot optimise it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={qr}
          alt={t("qrAlt", { name })}
          width={120}
          height={120}
          className="rounded-md border border-line bg-white p-1.5"
          data-testid="card-qr"
        />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
          <Button asChild variant="outline">
            <a href={qr} download={`trustlinktn-${file}-qr.png`} data-testid="card-qr-download">
              <Icon name="image" size={15} strokeWidth={2.2} />
              {t("qr")}
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={storyUrl} download={`trustlinktn-${file}-story.png`} data-testid="card-story">
              <Icon name="picture" size={15} strokeWidth={2.2} />
              {t("story")}
            </a>
          </Button>
          <Button asChild variant="ghost">
            <Link href={scanReportHref(storeUrl)} data-testid="card-full-report">
              {common("fullReport")}
              <Icon name="arrowRight" size={14} strokeWidth={2.2} className="rtl:-scale-x-100" />
            </Link>
          </Button>
        </div>
      </div>
    </Block>
  );
}
