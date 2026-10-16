"use client";

import { useTranslations } from "next-intl";

import { Link } from "@/i18n";
import { toSegments, type Segment } from "@/lib/masked-text";
import { disputeHref } from "@/lib/routes";

import type { DisputeCard, Post } from "../api";
import { Chip } from "./parts";

function Masked({ segments }: { segments: Segment[] }) {
  const t = useTranslations("post.mask");
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span
            key={i}
            role="img"
            aria-label={t(s.what)}
            title={t(s.what)}
            className="mx-0.5 inline-block h-[1em] w-16 rounded-xs bg-mask align-[-0.15em]"
          />
        ),
      )}
    </>
  );
}

/**
 * The public dispute a post shares: its masked card, never the originals (the post page and the
 * communities feed show the same card; its state changes here when it changes there).
 */
export function SharedDispute({ shared }: { shared: NonNullable<Post["shared_dispute"]> }) {
  const t = useTranslations("post.dispute");
  if (!shared.available || !shared.card)
    return (
      <p className="mt-3 mb-0 rounded-lg border border-dashed border-line px-4 py-3 text-[13.5px] text-muted">
        {t("unavailable")}
      </p>
    );
  const card: DisputeCard = shared.card;
  return (
    <Link
      href={disputeHref(card.case_number)}
      className="mt-3 block rounded-lg border border-line bg-bg px-4 py-3 text-text no-underline hover:border-line-hi"
      style={{ boxShadow: "inset 3px 0 0 var(--seller)" }}
      data-testid="shared-dispute"
    >
      <span className="flex flex-wrap items-center gap-2 text-[13px]">
        <strong>{card.respondent.name}</strong>
        <span className="font-mono text-[11.5px] text-muted">{card.case_number}</span>
        <span className="flex-1" />
        <Chip tone={card.public_state === "verified" ? "ok" : "plain"}>
          {t(`state.${card.public_state as "unverified" | "final_review" | "verified"}`)}
        </Chip>
      </span>
      <strong className="mt-1.5 block text-[15.5px]">
        <Masked segments={toSegments(card.title)} />
      </strong>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        <span>
          <span className="font-bold text-warn-text">{t("buyer")}</span>{" "}
          {t("side", { entries: card.claimant_side.entries, proofs: card.claimant_side.proofs })}
        </span>
        <span>
          <span className="font-bold text-seller">{t("store")}</span>{" "}
          {t("side", {
            entries: card.respondent_side.entries,
            proofs: card.respondent_side.proofs,
          })}
        </span>
        <span className="flex-1" />
        <span className="font-bold text-text">{t("open")} ›</span>
      </span>
    </Link>
  );
}
