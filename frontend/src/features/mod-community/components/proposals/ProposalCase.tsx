"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, Icon, KeyValue, KeyValueList, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { decideProposal } from "../../api";
import {
  AGE_THRESHOLDS,
  categoriesOf,
  PROPOSAL_DECISIONS,
  PROPOSAL_READY,
  similarCommunities,
  SLUG_PATTERN,
  slugify,
  type Community,
  type Proposal,
  type ProposalDecision,
} from "../../data";
import { useShortcuts } from "../../hooks";
import { DecisionDialog } from "../DecisionDialog";
import { ActionBar, Age, BackToList, CopyId, SectionLabel, useErrorText, useWhen } from "../kit";

/** One proposal: what the member asks for and why, who, since when, the communities with a close
 * name, then accept (creates the community) or refuse, always with a written reason. */
export function ProposalCase({
  proposal: p,
  communities,
  now,
  onDecided,
  onBack,
  onCommunity,
}: {
  proposal: Proposal;
  communities: readonly Community[];
  now: number;
  onDecided: () => void;
  onBack: () => void;
  onCommunity: (communityId: string) => void;
}) {
  const t = useTranslations("modCommunity.proposals");
  const when = useWhen();
  const similar = similarCommunities(p.name, communities);
  return (
    <div className="flex flex-col gap-5" data-testid="modc-proposal">
      <div>
        <BackToList onBack={onBack} label={t("back")} />
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 font-display text-[22px] font-bold">{p.name}</h2>
          <Chip
            variant={
              p.status === "pending" ? "warn" : p.status === "accepted" ? "green" : "neutral"
            }
            dot
          >
            {t(`status.${p.status}`)}
          </Chip>
          <span className="flex-1" />
          <CopyId id={p.id} labelled />
        </div>
      </div>

      <article className="flex flex-col gap-3 rounded-xl border border-line bg-panel px-4 py-3.5">
        <div>
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("description")}
          </p>
          <p className="m-0 mt-1 text-[14px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap">
            {p.description || "—"}
          </p>
        </div>
        <div>
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("why")}
          </p>
          <p className="m-0 mt-1 text-[14px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap">
            {p.reason || "—"}
          </p>
        </div>
      </article>

      <div className="grid grid-cols-2 gap-5 max-[1500px]:grid-cols-1">
        <section className="flex flex-col gap-2.5">
          <SectionLabel>{t("facts")}</SectionLabel>
          <div className="rounded-lg border border-line bg-panel px-3.5 py-2.5">
            <KeyValueList density="compact">
              <KeyValue
                label={t("proposer")}
                value={
                  <Link
                    href={moderationHref("users", p.proposer.user_id)}
                    className="font-bold text-text"
                  >
                    @{p.proposer.display_name}
                  </Link>
                }
              />
              <KeyValue
                label={t("sent")}
                value={
                  <span className="inline-flex items-center gap-2">
                    {when(p.created_at)}
                    {p.status === "pending" ? (
                      <Age since={p.created_at} now={now} limits={AGE_THRESHOLDS.proposals} />
                    ) : null}
                  </span>
                }
                mono
              />
              <KeyValue
                label={t("decidedAt")}
                value={p.decided_at ? when(p.decided_at) : null}
                mono
              />
              <KeyValue label={t("decisionReason")} value={p.decision_reason} />
              <KeyValue
                label={t("community")}
                value={
                  p.community ? (
                    <button
                      type="button"
                      onClick={() => onCommunity(p.community!.id)}
                      className="border-0 bg-transparent p-0 text-start font-bold text-text underline"
                      data-testid="modc-proposal-community"
                    >
                      {p.community.name} · {p.community.slug}
                    </button>
                  ) : null
                }
              />
            </KeyValueList>
          </div>
        </section>
        <section className="flex flex-col gap-2.5" data-testid="modc-similar">
          <SectionLabel>{t("similar.title")}</SectionLabel>
          {similar.length ? (
            <ul className="m-0 flex list-none flex-col divide-y divide-line2 overflow-hidden rounded-lg border border-line bg-panel p-0">
              {similar.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onCommunity(c.id)}
                    className="flex w-full items-center gap-2.5 border-0 bg-transparent px-3.5 py-2.5 text-start text-text hover:bg-panel2/60"
                  >
                    <Icon name="bubbles" size={14} className="text-muted" />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[13px]">{c.name}</strong>
                      <span className="block font-mono text-[10.5px] text-faint">{c.slug}</span>
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      {t("similar.counts", { m: c.member_count, p: c.post_count })}
                    </span>
                    {c.archived ? <Chip variant="neutral">{t("similar.archived")}</Chip> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 rounded-lg border border-dashed border-line px-3.5 py-3 text-[13px] text-muted">
              {t("similar.none")}
            </p>
          )}
        </section>
      </div>

      {p.status === "pending" ? (
        <Decide proposal={p} communities={communities} onDecided={onDecided} />
      ) : null}
    </div>
  );
}

function Decide({
  proposal: p,
  communities,
  onDecided,
}: {
  proposal: Proposal;
  communities: readonly Community[];
  onDecided: () => void;
}) {
  const t = useTranslations("modCommunity.proposals");
  const errorText = useErrorText();
  const [pending, setPending] = useState<ProposalDecision | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [slug, setSlug] = useState(() => slugify(p.name));
  const [category, setCategory] = useState("");
  const def = PROPOSAL_DECISIONS.find((d) => d.id === pending) ?? null;
  const categories = categoriesOf(communities);
  const slugOk = slug === "" || SLUG_PATTERN.test(slug);
  const ask = (id: ProposalDecision) => {
    setErr(null);
    setPending(id);
  };
  useShortcuts(
    Object.fromEntries(PROPOSAL_DECISIONS.map((d) => [d.key, () => ask(d.id)])),
    !busy && pending === null,
  );

  const submit = async (reason: string) => {
    if (!def) return;
    if (def.id === "accept" && !slugOk) {
      setErr(t("slugInvalid"));
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const out = await decideProposal(p.id, {
        decision: def.id,
        reason,
        ...(def.id === "accept"
          ? { slug: slug.trim() || null, category: category.trim() || null }
          : {}),
      });
      toast.success(t(`decisions.${def.id}.done`), {
        description: out.community
          ? t("createdFacts", { name: out.community.name, slug: out.community.slug })
          : t("refusedFacts", { who: p.proposer.display_name }),
      });
      setPending(null);
      refreshModCounts();
      onDecided();
    } catch (e) {
      setErr(errorText(e, true));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ActionBar
        label={t("decide")}
        defs={PROPOSAL_DECISIONS}
        onPick={ask}
        labelOf={(id) => t(`decisions.${id}.label`)}
        testId="modc-pdecide"
      />
      <DecisionDialog
        open={def !== null}
        onOpenChange={(o) => {
          if (!o && !busy) setPending(null);
        }}
        title={def ? t(`decisions.${def.id}.title`, { name: p.name }) : ""}
        effect={def ? t(`decisions.${def.id}.effect`, { who: p.proposer.display_name }) : ""}
        ready={
          def
            ? PROPOSAL_READY[def.id].map((c) => ({
                code: c,
                text: t(`ready.${def.id}.${c}` as "ready.accept.useful"),
              }))
            : []
        }
        needsReason
        heavy
        confirmLabel={def ? t(`decisions.${def.id}.confirm`) : ""}
        busy={busy}
        error={err}
        onConfirm={(reason) => void submit(reason)}
        testId="modc-pdialog"
        extra={
          def?.id === "accept" ? (
            <div className="grid grid-cols-2 gap-3 max-[560px]:grid-cols-1">
              <label className="flex flex-col gap-1.5">
                <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {t("slug")}
                </span>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().slice(0, 48))}
                  dir="ltr"
                  className={cn(
                    "h-10 rounded-md border bg-input px-3 font-mono text-[13px] text-text outline-none",
                    slugOk ? "border-line focus:border-line-hi" : "border-red-text",
                  )}
                  aria-invalid={!slugOk}
                  data-testid="modc-slug"
                />
                <span className="text-[11.5px] text-faint">
                  {slug ? t("slugHint") : t("slugEmpty")}
                </span>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {t("category")}
                </span>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value.slice(0, 32))}
                  list="modc-categories"
                  className="h-10 rounded-md border border-line bg-input px-3 text-[13px] text-text outline-none focus:border-line-hi"
                  data-testid="modc-category"
                />
                <datalist id="modc-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <span className="flex flex-wrap gap-1">
                  {categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      aria-pressed={category === c}
                      className={cn(
                        "h-6 rounded-full border px-2 text-[11px] font-bold",
                        category === c
                          ? "border-text bg-text text-bg"
                          : "border-line bg-transparent text-muted",
                      )}
                    >
                      {c}
                    </button>
                  ))}
                </span>
              </label>
            </div>
          ) : null
        }
      />
    </>
  );
}
