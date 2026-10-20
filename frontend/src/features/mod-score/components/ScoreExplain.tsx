"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  type ClaimRow,
  type Explained,
  factorFill,
  FACTORS,
  type GroupRow,
  HOLD_KINDS,
  knownLink,
  LINK_ICON,
  type LinkRow,
  lettersByGroup,
} from "../data";
import { Head, shortClaim as short } from "./parts";
import { SaturationCurve } from "./SaturationCurve";

export function ScoreExplain({
  explained,
  highlight,
  testId = "score-explain",
}: {
  explained: Explained;
  highlight?: string;
  testId?: string;
}) {
  const letters = lettersByGroup(explained.groups);
  return (
    <div className="flex flex-col gap-5" data-testid={testId}>
      {explained.held_by.length ? <Held explained={explained} /> : null}
      <FactorBars claims={explained.claims} letters={letters} highlight={highlight} />
      <Groups groups={explained.groups} letters={letters} highlight={highlight} />
      <SaturationCurve explained={explained} letters={letters} />
    </div>
  );
}

function Held({ explained }: { explained: Explained }) {
  const t = useTranslations("modScore");
  return (
    <div
      className="flex items-start gap-2.5 rounded-lg border border-warn-text/40 bg-warn-bg px-3.5 py-3 text-[12.5px]"
      data-testid="score-held"
    >
      <Icon name="alert" size={15} className="mt-0.5 shrink-0 text-warn-text" />
      <div className="min-w-0">
        <strong className="block text-[13px] text-text">{t("heldTitle")}</strong>
        <p className="m-0 mt-0.5 text-text-soft">{t("heldText")}</p>
        <p className="m-0 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {explained.held_by.map((h) => (
            <Link
              key={h.alert_id}
              href={`${moderationHref("ai")}?part=watcher`}
              className="inline-flex items-center gap-1 font-bold text-text"
            >
              {(HOLD_KINDS as readonly string[]).includes(h.kind)
                ? t(`holdKinds.${h.kind as (typeof HOLD_KINDS)[number]}`)
                : h.kind}
              <Icon name="arrowRight" size={12} className="rtl:-scale-x-100" />
            </Link>
          ))}
        </p>
      </div>
    </div>
  );
}

function FactorBars({
  claims,
  letters,
  highlight,
}: {
  claims: ClaimRow[];
  letters: Map<string, string>;
  highlight?: string;
}) {
  const t = useTranslations("modScore");
  const format = useFormatter();
  const max = Math.max(0.0001, ...claims.map((c) => c.weight));
  const n = (v: number) => format.number(v, { maximumFractionDigits: 2 });
  return (
    <section className="flex flex-col gap-2" data-testid="score-factors">
      <Head end={<Mono className="text-[10.5px] text-faint">{claims.length}</Mono>}>
        {t("factorsTitle")}
      </Head>
      <p className="m-0 text-[12px] text-muted">{t("factorsHint")}</p>
      <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[11.5px] text-muted">
        {FACTORS.map((f) => (
          <li key={f.key} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-xs"
              style={{ background: f.color }}
            />
            {t(`factors.${f.key}`)}
          </li>
        ))}
      </ul>
      {claims.length === 0 ? <p className="m-0 text-[12.5px] text-muted">{t("noClaims")}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {claims.map((c) => (
          <li
            key={c.claim_id}
            className={cn(
              "rounded-md border border-line bg-input px-3 py-2",
              c.claim_id === highlight && "border-line-hi",
            )}
            data-testid="score-factor-row"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
              <Link
                href={moderationHref("claims", c.claim_id)}
                className="font-mono text-[11.5px] font-bold text-text"
                aria-current={c.claim_id === highlight ? "page" : undefined}
              >
                {short(c.claim_id)}
              </Link>
              {c.claim_id === highlight ? (
                <span className="text-muted">{t("thisClaim")}</span>
              ) : null}
              <span className="text-muted">
                {t("inGroup", { letter: letters.get(c.group) ?? "?" })}
              </span>
              <span
                className={cn(
                  "rounded-xs px-1.5 py-px text-[10.5px] font-bold",
                  c.counted ? "bg-green-bg text-green" : "bg-panel2 text-muted",
                )}
              >
                {c.counted ? t("counted") : t("notCounted")}
              </span>
              {!c.live ? <span className="text-[11px] text-faint">{t("settled")}</span> : null}
              <span className="flex-1" />
              <Mono className="text-[12px] font-bold">{n(c.weight)}</Mono>
            </div>
            {c.factors ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1" dir="ltr">
                {FACTORS.map((f, i) => (
                  <span key={f.key} className="inline-flex items-center gap-1">
                    {i ? <span className="text-[10px] text-faint">×</span> : null}
                    <span
                      className="inline-flex flex-col gap-0.5"
                      title={t("factorTitle", {
                        name: t(`factors.${f.key}`),
                        value: n(c.factors![f.key]),
                      })}
                    >
                      <span className="relative block h-2 w-12 overflow-clip rounded-full bg-line2">
                        <span
                          className="absolute inset-y-0 start-0 rounded-full"
                          style={{
                            width: `${factorFill(f.key, c.factors![f.key]) * 100}%`,
                            background: f.color,
                          }}
                        />
                      </span>
                      <Mono className="text-[10px] text-muted">
                        {t(`factorsShort.${f.key}`)} {n(c.factors![f.key])}
                      </Mono>
                    </span>
                  </span>
                ))}
                <span className="text-[10px] text-faint">=</span>
                <span className="relative block h-2 min-w-16 flex-1 overflow-clip rounded-full bg-line2">
                  <span
                    className={cn(
                      "absolute inset-y-0 start-0 rounded-full",
                      c.counted ? "bg-text" : "bg-faint",
                    )}
                    style={{ width: `${Math.max(3, (c.weight / max) * 100)}%` }}
                  />
                </span>
              </div>
            ) : (
              <p className="m-0 mt-1 text-[11.5px] text-faint">{t("noFactors")}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Groups({
  groups,
  letters,
  highlight,
}: {
  groups: GroupRow[];
  letters: Map<string, string>;
  highlight?: string;
}) {
  const t = useTranslations("modScore");
  const format = useFormatter();
  return (
    <section className="flex flex-col gap-2" data-testid="score-groups">
      <Head end={<Mono className="text-[10.5px] text-faint">{groups.length}</Mono>}>
        {t("groupsTitle")}
      </Head>
      <p className="m-0 text-[12px] text-muted">{t("groupsHint")}</p>
      <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 max-[760px]:grid-cols-1">
        {groups.map((g) => (
          <li
            key={g.group}
            className={cn(
              "flex flex-col gap-1.5 rounded-md border border-line bg-input px-3 py-2.5",
              highlight && g.claim_ids.includes(highlight) && "border-line-hi",
            )}
            data-testid="score-group"
          >
            <div className="flex flex-wrap items-baseline gap-x-2">
              <strong className="font-display text-[14px]">
                {t("group", { letter: letters.get(g.group) ?? "?" })}
              </strong>
              <span className="text-[11.5px] text-muted">
                {t("groupMeta", {
                  reporters: g.reporters,
                  claims: g.claim_ids.length,
                  weight: format.number(g.weight, { maximumFractionDigits: 2 }),
                })}
              </span>
              {!g.live ? <span className="text-[11px] text-faint">{t("notLive")}</span> : null}
            </div>
            {g.reasons.length === 0 ? (
              <p className="m-0 text-[12px] text-muted">
                {g.reporters > 1 ? t("sameAccount") : t("alone")}
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
                {g.reasons.map((r) => {
                  const k = knownLink(r.code);
                  return (
                    <li
                      key={r.code}
                      className="inline-flex items-center gap-1 rounded-sm border border-line-hi px-1.5 py-0.5 text-[11.5px] font-semibold"
                      data-testid="score-reason"
                    >
                      {k ? <Icon name={LINK_ICON[k]} size={12} className="text-muted" /> : null}
                      {k ? t(`reasons.${k}`) : r.code}
                      {r.n > 1 ? <Mono className="text-[10.5px] text-muted">×{r.n}</Mono> : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {g.links.length ? (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[11.5px] text-text-soft">
                {g.links.map((l, i) => (
                  <LinkLine key={`${l.code}:${l.a}:${l.b}:${i}`} link={l} />
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LinkLine({ link }: { link: LinkRow }) {
  const t = useTranslations("modScore");
  const format = useFormatter();
  const k = knownLink(link.code);
  const detail =
    k === "similar_photo" && link.distance != null
      ? t("linkDetail.similar_photo", { distance: link.distance })
      : k === "same_network" && link.accounts != null
        ? t("linkDetail.same_network", { days: link.days ?? 0, accounts: link.accounts })
        : k === "created_together" && link.accounts != null
          ? t("linkDetail.created_together", {
              hours: format.number(link.hours ?? 0, { maximumFractionDigits: 1 }),
              accounts: link.accounts,
            })
          : null;
  return (
    <li className="flex flex-wrap items-center gap-x-1.5">
      <Mono className="text-[10.5px]">{link.a ? short(link.a) : "—"}</Mono>
      <span aria-hidden className="text-faint">
        ↔
      </span>
      <Mono className="text-[10.5px]">{link.b ? short(link.b) : "—"}</Mono>
      <span className="text-muted">{k ? t(`reasons.${k}`) : link.code}</span>
      {detail ? <span className="text-faint">· {detail}</span> : null}
    </li>
  );
}
