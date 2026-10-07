"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Chip, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getThread, type MarketComment } from "../api";
import { Age, Section, useNow } from "./parts";

type Loaded = { id: string; items: MarketComment[] | null };

/**
 * The public thread under the product, as buyers read it. For a reported comment: the exchange it
 * belongs to (the question, the answers), the reported one marked. For a reported product: the
 * store's messages the API flagged as asking to be paid before delivery. Such a message is flagged
 * for the buyer and never blocked: this only shows what the API flagged.
 */
export function ThreadContext({
  productId,
  commentId,
}: {
  productId: string;
  /** The reported comment; none = a product (show the flagged messages only). */
  commentId?: string;
}) {
  const t = useTranslations("modMarket.thread");
  const [state, setState] = useState<Loaded | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getThread(productId, c.signal).then(
      (page) => setState({ id: productId, items: page.items }),
      () => {
        if (!c.signal.aborted) setState({ id: productId, items: null });
      },
    );
    return () => c.abort();
  }, [productId]);
  const items = state?.id === productId ? state.items : undefined;
  if (items === undefined || items === null) return null;

  if (commentId) {
    const around = items.find(
      (c) => c.id === commentId || (c.replies ?? []).some((r) => r.id === commentId),
    );
    return (
      <Section title={t("around")} testId="case-thread">
        {around ? (
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            <Message c={around} marked={around.id === commentId} />
            {(around.replies ?? []).map((r) => (
              <Message key={r.id} c={r} marked={r.id === commentId} reply />
            ))}
          </ol>
        ) : (
          <p className="m-0 text-[13px] text-muted">{t("notPublic")}</p>
        )}
      </Section>
    );
  }

  const flagged = items
    .flatMap((c) => [c, ...(c.replies ?? [])])
    .filter((c) => c.warning === "pay_first");
  return (
    <Section title={t("flagged")} count={flagged.length} testId="case-payfirst">
      {flagged.length ? (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {flagged.map((c) => (
            <Message key={c.id} c={c} />
          ))}
        </ol>
      ) : (
        <p className="m-0 text-[13px] text-muted">{t("noneFlagged")}</p>
      )}
    </Section>
  );
}

function Message({ c, marked, reply }: { c: MarketComment; marked?: boolean; reply?: boolean }) {
  const t = useTranslations("modMarket.thread");
  const now = useNow();
  const author = c.author;
  const store = author?.kind === "store";
  return (
    <li
      className={cn(
        "rounded-lg border px-3 py-2.5",
        reply && "ms-6",
        marked ? "border-s-[3px] border-line-hi border-s-(--tint) bg-panel2" : "border-line2",
      )}
      data-testid={marked ? "thread-marked" : "thread-message"}
    >
      <p className="m-0 flex flex-wrap items-center gap-2 text-[12px] text-muted">
        {author ? (
          store && author.store_slug ? (
            <Link href={storeHref(author.store_slug)} className="font-bold text-text no-underline">
              {author.display_name}
            </Link>
          ) : author.user_id ? (
            <Link
              href={moderationHref("users", author.user_id)}
              className="font-bold text-text no-underline"
            >
              {author.display_name}
            </Link>
          ) : (
            <strong className="text-text">{author.display_name}</strong>
          )
        ) : (
          <span className="italic">{t("noAuthor")}</span>
        )}
        {store ? <Chip variant="strong">{t("store")}</Chip> : null}
        {c.kind === "question" ? <Chip variant="neutral">{t("question")}</Chip> : null}
        {marked ? <Chip variant="accent">{t("reported")}</Chip> : null}
        <span className="flex-1" />
        <Age at={c.created_at} now={now} />
      </p>
      {c.body ? (
        <p className="m-0 mt-1 text-[13.5px] leading-relaxed whitespace-pre-line text-text">
          {c.body}
        </p>
      ) : (
        <p className="m-0 mt-1 text-[13px] text-muted italic">{t("placeholder")}</p>
      )}
      {c.warning === "pay_first" ? (
        <p
          className="m-0 mt-2 flex items-start gap-1.5 rounded-md bg-warn-bg px-2 py-1.5 text-[12px] text-warn-text"
          data-testid="payfirst-flag"
        >
          <Icon name="alert" size={13} className="mt-px shrink-0" />
          {t("payFirst")}
        </p>
      ) : null}
    </li>
  );
}
