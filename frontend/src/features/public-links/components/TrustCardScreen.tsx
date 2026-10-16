"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { asTier } from "@/lib/api";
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
  Kpi,
  KpiStrip,
  LinkShell,
  Loading,
  Part,
  Rows,
  Ticket,
  tierDot,
  VerifiedTag,
} from "./parts";

/**
 * `/c/<slug>` (api map 3.3; no drawing, docs/HANDOFF.md 3c): a verified store's trust card. Live
 * facts read at every visit (`GET /public/cards/{slug}`, which counts a view). Under the store's
 * name (said once, with its "Vérifiée" tag), what a visitor scanning the QR code asks first: since
 * when it is verified, the buyers' reports a moderator reviewed, those still under review and how
 * many were settled by agreement (counts, never a score). Then the record (verification, page,
 * business number, other stores, name changes), its photos, orders and latest reviews; "Vérifier
 * que c'est bien eux"; the QR code and the story image. A revoked or lapsed card says it is no
 * longer active.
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
  const tier = asTier(claims.tier);
  const under = claims.under_review + (claims.under_final_review ?? 0);
  // Settled by agreement: the reviewed claims whose status says so (the tier's "Résolu à
  // l'amiable" means every still-counted one is; this is how many).
  const settled = claims.by_status?.resolved_by_agreement ?? 0;
  const ratings = card.commerce.ratings;
  const native = card.verification_kind === "native";
  const pageHere = card.store.platform === NATIVE_PLATFORM;
  const page = card.store.url.replace(/^https?:\/\//, "");

  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      title={name}
      titleExtra={
        <VerifiedTag
          kind={card.verification_kind}
          title={t("ownerSince", { date: month(card.verified_since) })}
        />
      }
      lead={t("lead")}
      testId="trust-card"
    >
      <KpiStrip cols={4} testId="card-claims">
        <Kpi
          label={t("sinceK")}
          value={format.dateTime(new Date(card.verified_since), {
            month: "short",
            year: "numeric",
          })}
          sub={
            native
              ? t("howNative")
              : t("howSocial", { platform: lookups.named("platforms", card.store.platform) })
          }
        />
        <Kpi
          label={t("claimsK")}
          value={claims.reviewed_total}
          sub={t("reviewed")}
          dot={claims.reviewed_total > 0 && tier !== "resolved" ? tierDot(tier) : null}
        />
        <Kpi label={t("under")} value={under} sub={t("underSub")} />
        <Kpi
          label={t("settledK")}
          value={settled}
          sub={t("settledOf", { n: claims.reviewed_total })}
          dot={settled > 0 ? "var(--green)" : null}
          testId="link-tier"
          tier={tier}
        />
      </KpiStrip>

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
              className="inline-flex items-center gap-1.5 font-mono text-[12px]"
              data-testid="card-views"
            >
              <Icon name="eye" size={13} strokeWidth={2.2} />
              {t("views", { n: card.views })}
            </span>
          </span>
        }
        testId="card-sheet"
      >
        <Rows
          rows={[
            ...(card.verified_until
              ? [{ k: t("verifiedK"), v: t("validUntil", { date: day(card.verified_until) }) }]
              : []),
            {
              k: t("pageK"),
              v: pageHere ? (
                <Link
                  href={storeLinkHref(card.store)}
                  className="font-mono text-[13px] break-all text-text"
                >
                  {page}
                </Link>
              ) : (
                <a
                  href={card.store.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[13px] break-all text-text"
                >
                  {page}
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
                        <span className="text-[13px] text-muted">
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
      </Ticket>

      <Part k={t("photosK")} testId="card-photos">
        <KpiStrip cols={3}>
          <Kpi label={t("photosIndexed")} value={card.photos.photos_indexed} />
          <Kpi label={t("photosElsewhere")} value={card.photos.also_on_other_stores} />
          <Kpi label={t("photosOriginals")} value={card.photos.originals_registered} />
        </KpiStrip>
      </Part>

      <Part k={t("ordersK")} testId="card-orders">
        <KpiStrip cols={4}>
          <Kpi label={t("ordersConfirmed")} value={card.commerce.orders_delivered_confirmed} />
          <Kpi label={t("buyers")} value={card.commerce.distinct_buyers} />
          <Kpi label={t("ratings")} value={ratings.count} />
          <Kpi
            label={t("averageK")}
            value={
              ratings.average === null
                ? "—"
                : t("average", {
                    avg: format.number(ratings.average, { maximumFractionDigits: 1 }),
                  })
            }
          />
        </KpiStrip>
        <Recent ratings={card.recent_ratings} />
      </Part>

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
      <h3 className={cn(styles.k, "mt-2 mb-0")}>{t("recentK")}</h3>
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
