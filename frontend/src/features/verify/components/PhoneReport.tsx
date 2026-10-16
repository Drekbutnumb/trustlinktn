"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { asTier, useMe, type PhoneLookup, type SideFacts, type Tier } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import { CLAIM_STATUSES, PRIVATE_ROWS, WATERMARK_REPEAT } from "../data";
import { phoneFocus, rowFacts, sideHasReports } from "../phone";
import styles from "../verify.module.css";

/** One reviewed claim of a private report (`BuyerReportItemOut` / `AgentReportItemOut`). */
interface PrivateItem {
  month: string;
  type: string;
  status: string;
  outcome: string | null;
  replied: boolean;
}

/**
 * A number's report (private, signed in, logged): counts and the evidence state, never the
 * reporters. A verified store checking a buyer also gets the buyer report (reviewed claims only:
 * month, type, status, outcome, whether the buyer replied; finished orders) and, for a delivery
 * agent, the agent report — both watermarked with the code of this lookup, repeated over the whole
 * report. That private report leads (its tier on top): the "reported by buyers" side is about the
 * number as a seller and shows only when something is filed there. An agent's number leads with the
 * agent report ("Signaler ce livreur"), never an empty buyer report. The number's owner
 * (`is_self`) sees what is filed about them on every side. Signed out: the sign-in gate.
 */
export function PhoneReport({ result }: { result: PhoneLookup | null }) {
  const t = useTranslations("verify.phone");
  const tiers = useTranslations("tiers");
  const lookups = useLookupWords();
  const { me } = useMe();

  if (!result) {
    return (
      <section className={cn(styles.block, "mt-6")} data-testid="phone-gate">
        <div className="flex items-start gap-3">
          <Icon name="padlock" size={18} strokeWidth={2.2} className="mt-0.5 text-muted" />
          <div>
            <strong className="text-[15px]">{t("gateTitle")}</strong>
            <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-text-soft">{t("gateText")}</p>
            <Link
              href={signInHref(ROUTES.check)}
              className={cn(styles.go, "mt-3 inline-flex no-underline")}
            >
              {t("signIn")}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const side = result.claims_by_buyers;
  const tier = asTier(side.tier);
  const focus = phoneFocus(result);
  const buyer = result.buyer_report;
  const agent = result.delivery_agent_report;
  const watermark = buyer?.watermark ?? agent?.watermark ?? null;
  const asStore = buyer !== null || (me?.verified_store ?? false);
  const action =
    focus === "agent"
      ? { line: t("actions.lineAgent"), label: t("actions.reportAgent"), about: "company" }
      : asStore
        ? { line: t("actions.lineStore"), label: t("actions.reportBuyer"), about: "buyer" }
        : { line: t("actions.line"), label: t("actions.file"), about: "number" };
  const types = Object.entries(side.by_type ?? {}).filter(([, n]) => n > 0);

  return (
    <section
      aria-labelledby="phone-title"
      className={cn("mt-6", watermark ? styles.watermarked : null)}
      data-testid="phone-report"
    >
      {watermark ? <Watermark code={watermark} nickname={me?.nickname ?? null} /> : null}
      <header className={styles.reportHead}>
        <span aria-hidden="true" className={styles.mark}>
          <Icon name="phone" size={18} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="phone-title" className="m-0 font-mono text-[20px] font-bold">
            {result.display}
          </h2>
          <span className={cn(styles.chip, "mt-1 gap-1.5")}>
            <Icon name="padlock" size={12} strokeWidth={2.4} />
            {t("private")}
          </span>
        </div>
      </header>

      {result.is_self ? <OwnNumber result={result} /> : null}

      {focus === "number" || sideHasReports(side) ? (
        <div className={styles.block} data-testid="seller-side">
          {focus !== "number" ? (
            <h3 className={cn(styles.k, "m-0 mb-2.5")}>{t("sellerK")}</h3>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={cn(
                "inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-bold",
                TIER_LOOK[tier].chipClassName,
              )}
            >
              {tiers(`${tier}.label`)}
            </span>
            <span className="text-[13.5px] text-text-soft">
              {t("counts", {
                reviewed: side.reviewed_total,
                under: side.under_review + side.under_final_review,
              })}
            </span>
          </div>
          {types.length > 0 ? (
            <ul
              aria-label={t("typesAria")}
              className="m-0 mt-2.5 flex list-none flex-wrap gap-1.5 p-0"
            >
              {types.map(([code, n]) => (
                <li key={code} className={styles.count}>
                  {t("countLine", {
                    n,
                    label: code === "unclassified" ? t("untyped") : (lookups.type(code) ?? code),
                  })}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-3 mb-0 text-[12.5px] leading-[1.5] text-muted">{t("note")}</p>
        </div>
      ) : null}

      {buyer && (focus === "buyer" || buyer.total > 0) ? (
        <PrivateBlock
          id="phone-buyer"
          k={t("buyerK")}
          tier={asTier(buyer.tier)}
          testId="buyer-report"
          tiles={[
            { v: String(buyer.total), l: t("tiles.reviewed"), m: t("tiles.reviewedMeaning") },
            {
              v: buyer.total > 0 ? String(buyer.distinct_stores) : "—",
              l: t("tiles.stores"),
              m: t("tiles.storesMeaning"),
            },
            {
              v: buyer.items[0] ? <Month value={buyer.items[0].month} /> : "—",
              l: t("tiles.lastMonth"),
              m: t("tiles.lastMonthMeaning"),
            },
            {
              v: String(buyer.orders_delivered_confirmed),
              l: t("tiles.finished"),
              m: t("tiles.finishedMeaning", { stores: buyer.stores_delivered }),
            },
          ]}
          summary={
            <>
              {buyer.reported
                ? t("buyerReported", { n: buyer.total, stores: buyer.distinct_stores })
                : t("buyerClean")}{" "}
              {t("buyerOrders", {
                n: buyer.orders_delivered_confirmed,
                stores: buyer.stores_delivered,
              })}
            </>
          }
          items={buyer.items.map((i) => ({ ...i, replied: i.buyer_replied }))}
          replied={t("rows.buyerReplied")}
          silent={t("rows.buyerSilent")}
          watermark={buyer.watermark}
        />
      ) : null}

      {agent && agent.total > 0 ? (
        <PrivateBlock
          id="phone-agent"
          k={t("agentK")}
          tier={asTier(agent.tier)}
          testId="agent-report"
          tiles={[
            { v: String(agent.total), l: t("tiles.reviewed"), m: t("tiles.reviewedMeaning") },
            {
              v: String(agent.distinct_reporters),
              l: t("tiles.sources"),
              m: t("tiles.sourcesMeaning"),
            },
            {
              v: agent.items[0] ? <Month value={agent.items[0].month} /> : "—",
              l: t("tiles.lastMonth"),
              m: t("tiles.lastMonthMeaning"),
            },
          ]}
          summary={t("agentText", { n: agent.total, sources: agent.distinct_reporters })}
          items={agent.items.map((i) => ({ ...i, replied: i.agent_replied }))}
          replied={t("rows.agentReplied")}
          silent={t("rows.agentSilent")}
          watermark={agent.watermark}
        />
      ) : null}

      <p className="mt-5 mb-0 border-t border-line2 pt-4 text-[13px] text-muted">
        {watermark ? t("footerWatermarked") : t("footer")}
      </p>

      {!result.is_self ? (
        <div className={cn(styles.sticky, styles.stickyCol)} data-testid="phone-actions">
          <span className="text-[13px] leading-[1.45] text-text-soft">{action.line}</span>
          <Link
            href={`${ROUTES.newClaim}?about=${action.about}`}
            className={cn(styles.go, "no-underline")}
          >
            {action.label}
          </Link>
        </div>
      ) : null}
    </section>
  );
}

/** "YYYY-MM" as a short month ("sept. 2026"). */
function Month({ value }: { value: string }) {
  const format = useFormatter();
  return (
    <>{format.dateTime(new Date(`${value}-15T12:00:00Z`), { month: "short", year: "numeric" })}</>
  );
}

/** The lookup's code and the reader's name, repeated over a private report (a leaked screenshot traces back). */
function Watermark({ code, nickname }: { code: string; nickname: string | null }) {
  const text = nickname ? `${code} · @${nickname.replace(/^@/, "")}` : code;
  return (
    <div aria-hidden="true" className={styles.watermark} data-testid="watermark">
      <div>
        {Array.from({ length: WATERMARK_REPEAT }, (_, i) => (
          <span key={i}>{text}</span>
        ))}
      </div>
    </div>
  );
}

/** A watermarked private report (about a buyer, or a delivery agent): tiles, its rows, the code. */
function PrivateBlock({
  id,
  k,
  tier,
  testId,
  tiles,
  summary,
  items,
  replied,
  silent,
  watermark,
}: {
  id: string;
  k: string;
  tier: Tier;
  testId: string;
  tiles: { v: ReactNode; l: string; m: string }[];
  summary: ReactNode;
  items: PrivateItem[];
  replied: string;
  silent: string;
  watermark: string;
}) {
  const t = useTranslations("verify.phone");
  const tiers = useTranslations("tiers");
  const statuses = useTranslations("verify.statuses");
  const lookups = useLookupWords();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, PRIVATE_ROWS);
  const statusName = (code: string) =>
    (CLAIM_STATUSES as readonly string[]).includes(code)
      ? statuses(code as (typeof CLAIM_STATUSES)[number])
      : code.replace(/_/g, " ");

  return (
    <section aria-labelledby={id} className={styles.block} data-testid={testId}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 id={id} className={cn(styles.k, "m-0")}>
            {k}
          </h3>
          <span
            className={cn(
              "inline-flex h-7 items-center rounded-sm px-2.5 text-[12.5px] font-bold",
              TIER_LOOK[tier].chipClassName,
            )}
            data-testid={`${testId}-tier`}
          >
            {tiers(`${tier}.label`)}
          </span>
        </div>
        <span className="text-[12px] text-faint">{t("reviewedOnly")}</span>
      </div>
      <div
        className={cn(
          "grid gap-2 max-[640px]:grid-cols-2",
          tiles.length === 4 ? "grid-cols-4" : "grid-cols-3",
        )}
      >
        {tiles.map((tile) => (
          <div key={tile.l} className={styles.tile}>
            <b className="font-display text-[20px]">{tile.v}</b>
            <span className="text-[12px] text-muted">{tile.l}</span>
            <span className="text-[11.5px] text-faint">{tile.m}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 mb-0 text-[13.5px] text-text-soft">{summary}</p>
      {items.length > 0 ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
          {shown.map((item, i) => {
            const facts = rowFacts(item);
            return (
              <li key={i} className={styles.row} data-testid="private-row">
                <span className="min-w-0 flex-1">
                  <strong className="block text-[14px]">
                    {item.type === "unclassified"
                      ? t("untyped")
                      : (lookups.type(item.type) ?? item.type)}
                  </strong>
                  <span className="text-[12.5px] text-muted">
                    {[
                      facts.state.kind === "outcome"
                        ? (lookups.outcome(facts.state.code) ?? facts.state.code.replace(/_/g, " "))
                        : statusName(facts.state.code),
                      facts.replied === null ? null : facts.replied ? replied : silent,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="font-mono text-[12px] whitespace-nowrap text-faint">
                  <Month value={item.month} />
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {items.length > PRIVATE_ROWS ? (
        <button
          type="button"
          aria-expanded={all}
          className={cn(styles.link, "mt-2.5 px-0")}
          onClick={() => setAll((a) => !a)}
        >
          {all ? t("rows.less") : t("rows.all", { n: items.length })}
        </button>
      ) : null}
      <p className="mt-3 mb-0 font-mono text-[11.5px] text-faint">
        {t("watermark", { code: watermark })}
      </p>
    </section>
  );
}

/** The number is the reader's own (`is_self`): what is on file about it, on every side. */
function OwnNumber({ result }: { result: PhoneLookup }) {
  const t = useTranslations("verify.phone.self");
  const sides: { key: "asSeller" | "asBuyer" | "asDelivery"; side: SideFacts | null }[] = [
    { key: "asSeller", side: result.claims_by_buyers },
    { key: "asBuyer", side: result.claims_by_sellers },
    { key: "asDelivery", side: result.claims_as_delivery },
  ];
  return (
    <section aria-labelledby="phone-self" className={styles.block} data-testid="own-number">
      <h3 id="phone-self" className={cn(styles.k, "m-0 mb-3")}>
        {t("k")}
      </h3>
      <dl className="m-0 grid grid-cols-[minmax(0,240px)_1fr] gap-x-4 gap-y-2 text-[13.5px]">
        {sides
          .filter((s) => s.side !== null)
          .map(({ key, side }) => (
            <div key={key} className="contents">
              <dt className="text-muted">{t(key)}</dt>
              <dd className="m-0">
                {t("counts", {
                  reviewed: side!.reviewed_total,
                  under: side!.under_review + side!.under_final_review,
                })}
              </dd>
            </div>
          ))}
      </dl>
      <p className="mt-3 mb-0 text-[13px] leading-[1.55] text-text-soft">{t("text")}</p>
      <Link href={ROUTES.disputes} className={cn(styles.quietLink, "-ms-2.5 mt-2")}>
        {t("answer")} ›
      </Link>
    </section>
  );
}
