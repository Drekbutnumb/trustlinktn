"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { disputeHref, moderationHref, storeHref } from "@/lib/routes";

import { getPublicRespondent, type ClaimCase } from "../api";
import { shortId } from "../data";
import { useLoad } from "../hooks";
import { Code, CopyId, Label, Panel, Section, useLabels, When } from "./bits";

/** Counts by claim status as chips ("2 · en attente de réponse"). */
function StatusCounts({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0);
  if (!entries.length) return <span className="text-[12.5px] text-muted">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {entries.map(([status, n]) => (
        <Chip key={status} variant="neutral">
          <Mono className="text-text">{n}</Mono> · <Code list="statuses" code={status} />
        </Chip>
      ))}
    </span>
  );
}

/**
 * Who the claim is about (store page, number, delivery company) with its links, who filed it (their
 * account page and record), and the claims linked to this one.
 */
export function TargetPart({ c }: { c: ClaimCase }) {
  const t = useTranslations("modClaims.target");
  const parts = useTranslations("modClaims.parts");
  const labels = useLabels();
  const k = c.claim;
  // The public side of a published dispute names the store's page (its slug) and its link.
  const pub = useLoad(
    k.case_number && k.visibility === "public" ? `pub:${k.case_number}` : null,
    (signal) => getPublicRespondent(k.case_number!, signal),
  );
  const r = pub.data;
  return (
    <Section id="target" icon="storefront" title={parts("target")}>
      <div className="flex flex-col gap-3">
        <Panel className="p-4" data-testid="mod-claim-target">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-panel2 text-muted">
              <Icon
                name={k.carrier_code ? "truck" : c.target.type === "phone" ? "phone" : "storefront"}
                size={18}
              />
            </span>
            <div className="min-w-0 flex-1">
              <Label>
                <Code list="targetTypes" code={c.target.type} />
              </Label>
              <p className="m-0 mt-0.5 truncate text-[14.5px] font-bold" title={c.target.display}>
                {r?.name ?? c.target.display}
              </p>
              {r?.name && r.name !== c.target.display ? (
                <Mono className="block truncate text-[11.5px] text-muted">{c.target.display}</Mono>
              ) : null}
              {k.carrier_code ? (
                <p className="m-0 mt-0.5 text-[12.5px] text-muted">
                  {t("carrier", { name: labels.carrier(k.carrier_code) ?? k.carrier_code })}
                </p>
              ) : null}
            </div>
            {r?.owner_verified ? (
              <Chip variant="green">
                <Icon name="verify" size={11} />
                {r.verification_kind === "native" ? t("verifiedHere") : t("verified")}
              </Chip>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
            {r?.slug ? (
              <Link
                href={storeHref(r.slug)}
                className="inline-flex items-center gap-1 font-bold text-text"
                data-testid="mod-claim-store-link"
              >
                <Icon name="storefront" size={13} />
                {t("storePage")}
              </Link>
            ) : null}
            {k.case_number && k.visibility === "public" ? (
              <Link
                href={disputeHref(k.case_number)}
                className="inline-flex items-center gap-1 font-bold text-text"
              >
                <Icon name="eye" size={13} />
                {t("publicDispute")}
              </Link>
            ) : null}
            {r?.url ? (
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-bold text-text"
              >
                <Icon name="link" size={13} />
                {t("outside", { platform: labels.platform(r.platform) ?? "" })}
              </a>
            ) : null}
          </div>
          <dl className="m-0 mt-3 grid grid-cols-2 gap-3 border-t border-line2 pt-3 text-[12.5px]">
            <div>
              <dt>
                <Label>{t("cluster")}</Label>
              </dt>
              <dd className="m-0 mt-1">{t("clusterSize", { n: c.target.cluster_size })}</dd>
            </div>
            <div>
              <dt>
                <Label>{t("identifier")}</Label>
              </dt>
              <dd className="m-0 mt-0.5">
                <CopyId id={c.target.identifier_id} />
              </dd>
            </div>
            <div className="col-span-2">
              <dt>
                <Label>{t("otherClaims")}</Label>
              </dt>
              <dd className="m-0 mt-1">
                <StatusCounts counts={c.target.other_claims_by_status} />
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel className="p-4" data-testid="mod-claim-reporter">
          <div className="flex items-center gap-2">
            <Label className="flex-1">{t("reporter")}</Label>
            <Link
              href={moderationHref("users", c.reporter.user_id)}
              className="inline-flex items-center gap-1 text-[12.5px] font-bold text-text"
            >
              {t("openAccount")}
              <Icon name="chevronRight" size={12} className="rtl:-scale-x-100" />
            </Link>
          </div>
          <dl className="m-0 mt-2 grid grid-cols-2 gap-3 text-[12.5px]">
            <div>
              <dt>
                <Label>{t("accountAge")}</Label>
              </dt>
              <dd className="m-0 mt-1">{t("days", { n: c.reporter.account_age_days })}</dd>
            </div>
            <div>
              <dt>
                <Label>{t("dismissed")}</Label>
              </dt>
              <dd className="m-0 mt-1">
                <Mono>{c.reporter.dismissed}</Mono>
              </dd>
            </div>
            <div className="col-span-2">
              <dt>
                <Label>{t("filed")}</Label>
              </dt>
              <dd className="m-0 mt-1">
                <StatusCounts counts={c.reporter.claims_by_status} />
              </dd>
            </div>
            <div className="col-span-2">
              <dt>
                <Label>{t("sanctions")}</Label>
              </dt>
              <dd className="m-0 mt-1 flex flex-wrap gap-1">
                {c.reporter.active_sanctions.length ? (
                  c.reporter.active_sanctions.map((s) => (
                    <Chip key={s} variant="warn">
                      <Code list="sanctions" code={s} />
                    </Chip>
                  ))
                ) : (
                  <span className="text-muted">{t("noSanction")}</span>
                )}
              </dd>
            </div>
          </dl>
        </Panel>

        {c.linked_claims.length ? (
          <Panel className="p-4" data-testid="mod-claim-linked">
            <Label>{t("linked", { n: c.linked_claims.length })}</Label>
            <ul className="m-0 mt-2 flex list-none flex-col p-0">
              {c.linked_claims.map((l) => (
                <li key={l.id} className="border-b border-line2 last:border-b-0">
                  <Link
                    href={moderationHref("claims", l.id)}
                    className="flex items-center gap-2 py-2 text-[12.5px] text-text no-underline hover:text-red-text"
                  >
                    <Mono className="text-[11px] font-bold">{l.case_number ?? shortId(l.id)}</Mono>
                    <span className="min-w-0 flex-1 truncate">{l.title}</span>
                    <span className="text-[11px] text-muted">
                      <Code list="statuses" code={l.status} />
                    </span>
                    <When at={l.created_at} className="text-faint" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    </Section>
  );
}
