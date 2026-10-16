"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { toSegments, type MaskedTextIn } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { KeptBy, Masked, More, num, obj, str, type Any } from "./parts";
import { storeDisputes, type StorePage } from "../../api";
import { DISPUTE_STATES } from "../../data";
import { usePages, type ListPage } from "../../hooks";

type State = keyof typeof DISPUTE_STATES;

/**
 * "Litiges" (drawing store-desktop): the store's public disputes, each a public thread — the
 * story, the masked screenshots, the store's answer with its proofs and the outcome. Only masked
 * text shows here (names, numbers, addresses: a bar), the buyer is "Acheteur", the originals stay
 * private. The state chip describes the evidence (Non vérifié, Revue finale, Vérifié par un
 * modérateur); outcomes are facts, never won or lost. On top, three counts of the facts record,
 * kept by TrustLinkTN: the store can neither remove a dispute nor hide these.
 */
export function DisputesTab({ page, owner }: { page: StorePage; owner: boolean }) {
  const t = useTranslations("store.disputes");
  const p = page as unknown as Any;
  const kind = obj(p.verification).kind;
  const record = obj(obj(p.facts).disputes);
  const pages = usePages<Any, ListPage<Any>>(
    (cursor, signal) =>
      storeDisputes(str(p.slug), signal, cursor) as unknown as Promise<ListPage<Any>>,
    str(p.slug),
  );
  const rows = pages.first ? pages.items : pages.failed ? [] : null;
  const stats: { key: "resolved" | "answered" | "unanswered"; n: number; dot: string }[] = [
    { key: "resolved", n: num(record.resolved), dot: "var(--green)" },
    { key: "answered", n: num(record.answered), dot: "var(--blue)" },
    {
      key: "unanswered",
      n: Math.max(0, num(record.public) - num(record.answered)),
      dot: "var(--muted)",
    },
  ];
  return (
    <div className="flex flex-col gap-3.5" data-testid="store-disputes-tab">
      <div className="grid grid-cols-3 gap-3.5 max-[700px]:grid-cols-1">
        {stats.map((s) => (
          <div key={s.key} className="rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center gap-[7px]">
              <i aria-hidden className="size-2 rounded-full" style={{ background: s.dot }} />
              <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t(`stats.${s.key}.k`)}
              </span>
            </div>
            <strong className="mt-1.5 block font-display text-[30px] tracking-[-0.02em]">
              {s.n}
            </strong>
            <span className="text-[12.5px] leading-[1.45] text-muted">
              {t(`stats.${s.key}.sub`, { n: s.n })}
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-input px-3.5 py-[11px]">
        <KeptBy />
        <span className="min-w-[240px] flex-1 text-[13px] leading-normal text-muted">
          {t(owner ? "noteOwner" : "note")}
        </span>
        {owner ? null : (
          <Link
            href={`${ROUTES.newClaim}?about=store`}
            className="text-[13px] font-bold text-text"
            data-testid="store-file-dispute"
          >
            {t("file")}
          </Link>
        )}
      </div>
      {rows && !rows.length ? (
        <div className="rounded-[20px] border border-dashed border-line-hi px-5 py-[38px] text-center">
          <strong className="block font-display text-[18px]">{t("none")}</strong>
          <p className="m-0 mt-1.5 text-[13.5px] leading-normal text-muted">
            {t(kind === "native" ? "noneNative" : "noneSub")}
          </p>
        </div>
      ) : null}
      {rows?.length ? (
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0" data-testid="store-disputes">
          {rows.map((d) => (
            <li key={str(d.case_number)}>
              <DisputeCard d={d} />
            </li>
          ))}
        </ul>
      ) : null}
      <More pagination={pages.pagination} testId="store-disputes-more" />
    </div>
  );
}

function DisputeCard({ d }: { d: Any }) {
  const t = useTranslations("store.disputes");
  const format = useFormatter();
  const lookups = useLookupWords();
  const state = (
    str(d.public_state) in DISPUTE_STATES ? str(d.public_state) : "unverified"
  ) as State;
  const look = DISPUTE_STATES[state];
  const outcome = obj(d.outcome);
  const reply = d.reply ? obj(d.reply) : null;
  const type = str(d.type) ? lookups.type(str(d.type)) : null;
  const when = str(d.published_at) || str(d.filed_at);
  const text = (v: unknown) => {
    const segments = toSegments(v as MaskedTextIn);
    return segments.length ? <Masked segments={segments} /> : null;
  };
  const withheld = (v: unknown) => obj(v).withheld === true;
  const rows: { k: string; v: React.ReactNode }[] = [
    {
      k: t("rows.said"),
      v: withheld(d.story) ? t("withheld") : (text(d.story) ?? "—"),
    },
    {
      k: t("rows.answer"),
      v: reply ? (
        <>
          {withheld(reply.text) ? t("withheld") : text(reply.text)}
          {num(reply.proofs) ? (
            <span className="mt-1 block font-mono text-[11px] text-muted">
              {t("withProofs", { n: num(reply.proofs) })}
            </span>
          ) : null}
        </>
      ) : d.answered ? (
        t("answered")
      ) : (
        t("notYet")
      ),
    },
    {
      k: t("rows.outcome"),
      v: str(outcome.code)
        ? t(`by.${str(outcome.set_by) === "both_parties" ? "both" : "other"}`, {
            outcome: lookups.outcome(str(outcome.code)) ?? str(outcome.code),
          })
        : t(`status.${statusKey(str(d.status))}`),
    },
  ];
  return (
    <Link
      href={disputeHref(str(d.case_number))}
      className="block rounded-xl border border-line bg-panel px-[18px] py-4 text-text no-underline hover:border-line-hi motion-safe:transition-colors"
      data-testid="store-dispute"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-xs border px-2.5 text-[12px] font-bold",
            look.border === "dashed" ? "border-dashed border-line-hi" : "border-line-hi",
          )}
          data-testid="store-dispute-state"
        >
          <i aria-hidden className="size-[7px] rounded-full" style={{ background: look.dot }} />
          {t(`states.${state}`)}
        </span>
        {type ? (
          <span className="inline-flex h-7 items-center rounded-xs border border-line px-2.5 text-[12px] font-bold text-muted">
            {type}
          </span>
        ) : null}
        <span className="flex-1" />
        <span className="font-mono text-[11.5px] text-faint">
          {str(d.case_number)}
          {when ? ` · ${format.dateTime(new Date(when), { month: "long", year: "numeric" })}` : ""}
        </span>
      </div>
      <strong className="mt-2.5 block font-display text-[18px] leading-[1.3] tracking-[-0.01em]">
        {withheld(d.title) ? t("withheld") : (text(d.title) ?? "—")}
      </strong>
      <div className="mt-3 grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
        {rows.map((r) => (
          <div key={r.k} className="min-w-0 text-[12.5px] leading-[1.45] text-muted">
            <span className="mb-[3px] block font-mono text-[10px] tracking-[0.12em] uppercase">
              {r.k}
            </span>
            <span className="line-clamp-4 text-text">{r.v}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-dashed border-line-hi pt-2.5 text-[12.5px] text-muted">
        <Icon name="eyeOff" size={12} />
        <span className="flex-1">{t("foot")}</span>
        <span className="font-bold text-text">{t("read")} ›</span>
      </div>
    </Link>
  );
}

/** A dispute without an outcome yet: where it stands (the API's status codes). */
function statusKey(status: string): "waiting" | "disputed" | "unanswered" | "open" {
  if (status === "awaiting_response") return "waiting";
  if (status === "disputed") return "disputed";
  if (status === "unanswered") return "unanswered";
  return "open";
}
