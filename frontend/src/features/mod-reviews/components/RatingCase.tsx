"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Icon, KeyValue, KeyValueList } from "@/components/ui";
import { Link } from "@/i18n";
import { shortId } from "@/lib/ids";
import { moderationHref, scanReportHref } from "@/lib/routes";

import type { RatingToCheck } from "../api";
import {
  CRITERIA,
  decisionsOf,
  knownPlatform,
  PROOF_TYPES,
  storeLine,
  type DecisionId,
} from "../data";
import { Age, Box, CopyId, KeyCap, Stars, When } from "./bits";
import { ActionBar, CaseHead, HeadLink } from "./layout";
import { ReceiptPanel, type ReceiptState } from "./ReceiptPanel";

/**
 * One rating with a receipt photo, opened: the review as the buyer wrote it (stars or the four
 * marks, "comme annoncé", the text), the receipt (opened on demand, the access is logged), the
 * store with its page elsewhere and its check, the ids. The sticky bar publishes (P) or
 * rejects (X), each with a written reason.
 */
export function RatingCase({
  r,
  now,
  receipt,
  onReceipt,
  onLarge,
  onAsk,
  onBack,
}: {
  r: RatingToCheck;
  now: number;
  receipt: ReceiptState | undefined;
  onReceipt: () => void;
  onLarge: () => void;
  onAsk: (d: DecisionId) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modReviews");
  const platform = knownPlatform(r.store.platform)
    ? t(`platforms.${r.store.platform}` as "platforms.web")
    : r.store.platform;
  const proof = (PROOF_TYPES as readonly string[]).includes(r.proof_type)
    ? t(`proofTypes.${r.proof_type}` as "proofTypes.order")
    : r.proof_type;
  return (
    <>
      <CaseHead
        onBack={onBack}
        kicker={t("rating.kicker")}
        title={<span className="font-mono text-[18px]">{storeLine(r.store)}</span>}
        chips={
          <>
            <Chip variant="strong">{platform}</Chip>
            <Chip variant="warn" dot>
              {t("rating.pending")}
            </Chip>
            <Age at={r.created_at} now={now} />
          </>
        }
        links={
          <>
            <HeadLink href={r.store.url} external icon="link" testId="rating-store-url">
              {t("links.storeElsewhere")}
            </HeadLink>
            <HeadLink href={scanReportHref(r.store.url)} icon="verify">
              {t("links.check")}
            </HeadLink>
            <HeadLink href={moderationHref("users", r.rater_user_id)} icon="user">
              {t("links.buyerAccount")}
            </HeadLink>
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto" data-lenis-prevent="">
        <div className="flex flex-col gap-4 p-5">
          <Box
            title={t("rating.review")}
            end={<Chip variant="neutral">{t(`shapes.${r.shape}` as "shapes.review")}</Chip>}
            testId="rating-review"
          >
            <div className="flex flex-wrap items-center gap-3">
              <Stars n={r.stars} size={16} />
              <span className="font-mono text-[13px] font-bold">{r.stars}/5</span>
              {typeof r.as_described === "boolean" ? (
                <Chip variant={r.as_described ? "green" : "warn"}>
                  {r.as_described ? t("rating.asDescribedYes") : t("rating.asDescribedNo")}
                </Chip>
              ) : null}
            </div>
            {r.shape === "criteria" && Object.keys(r.scores).length ? (
              <ul
                className="m-0 mt-3 flex list-none flex-col gap-2 p-0"
                data-testid="rating-scores"
              >
                {CRITERIA.map((c) => {
                  const v = r.scores[c];
                  if (v == null) return null;
                  return (
                    <li key={c} className="flex items-center gap-3 text-[13px]">
                      <span className="w-[150px] shrink-0 text-muted max-[520px]:w-[120px]">
                        {t(`criteria.${c}` as "criteria.packaging")}
                      </span>
                      <span className="flex flex-1 gap-[3px]" aria-hidden>
                        {[1, 2, 3, 4, 5].map((i) => (
                          <span
                            key={i}
                            className={
                              i <= v
                                ? "h-2 flex-1 rounded-bar bg-(--tint)"
                                : "h-2 flex-1 rounded-bar bg-line-hi"
                            }
                          />
                        ))}
                      </span>
                      <span className="w-8 text-end font-mono text-[12px] font-bold">{v}/5</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {r.comment ? (
              <blockquote className="m-0 mt-3 border-s-2 border-line-hi ps-3 text-[14px] leading-relaxed">
                {r.comment}
              </blockquote>
            ) : (
              <p className="m-0 mt-2 text-[13px] text-muted">{t("photo.noText")}</p>
            )}
            {r.store_reply ? (
              <p className="m-0 mt-3 rounded-tile bg-panel2 px-3 py-2 text-[13px]">
                <span className="block font-mono text-[10px] tracking-[0.1em] text-faint uppercase">
                  {t("rating.storeReply")}
                </span>
                {r.store_reply}
              </p>
            ) : null}
          </Box>

          <Box title={t("rating.receipt")} testId="rating-receipt">
            <ReceiptPanel
              evidenceId={r.proof_evidence_id}
              state={receipt}
              onOpen={onReceipt}
              onLarge={onLarge}
            />
          </Box>

          <Box title={t("photo.facts")} testId="rating-facts">
            <KeyValueList density="compact">
              <KeyValue
                label={t("facts.ratingId")}
                value={<CopyId id={r.id} label={t("facts.ratingId")} />}
              />
              <KeyValue label={t("facts.written")} value={<When at={r.created_at} now={now} />} />
              <KeyValue label={t("facts.proof")} value={proof} />
              <KeyValue
                label={t("facts.order")}
                value={
                  r.order_reference ??
                  (r.order_id ? <CopyId id={r.order_id} label={t("facts.order")} /> : null)
                }
                mono
              />
              <KeyValue
                label={t("facts.evidence")}
                value={
                  r.proof_evidence_id ? (
                    <span className="inline-flex items-center gap-2">
                      <CopyId id={r.proof_evidence_id} label={t("facts.evidence")} />
                      <Link
                        href={moderationHref("evidence", r.proof_evidence_id)}
                        className="text-[12px] font-bold text-text"
                      >
                        {t("links.evidence")} ›
                      </Link>
                    </span>
                  ) : null
                }
              />
              <KeyValue
                label={t("facts.buyer")}
                value={
                  <Link
                    href={moderationHref("users", r.rater_user_id)}
                    className="font-mono text-[12px] font-bold text-text"
                  >
                    {shortId(r.rater_user_id)}
                  </Link>
                }
              />
            </KeyValueList>
          </Box>
        </div>
      </div>
      <ActionBar note={t("rating.final")}>
        {decisionsOf("ratings").map((d) => (
          <Button
            key={d.id}
            variant={d.tone}
            size="md"
            onClick={() => onAsk(d.id)}
            data-testid={`decide-${d.id}`}
          >
            <Icon name={d.icon} size={15} />
            {t(`decide.${d.id}.button` as "decide.publish.button")}
            <KeyCap
              action={d.id}
              part="ratings"
              className={d.tone === "primary" ? "border-on-red/50 text-on-red" : undefined}
            />
          </Button>
        ))}
      </ActionBar>
    </>
  );
}
