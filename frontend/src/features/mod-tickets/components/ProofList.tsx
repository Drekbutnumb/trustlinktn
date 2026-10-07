"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { Proof } from "../api";
import { useNow } from "./parts";

/**
 * The proof files of a ticket: private originals the API hands staff as short-lived links (each
 * opening is audited). A picture shows as a thumbnail; every file has its evidence page. When the
 * links expire, "Nouveaux liens" asks the API again.
 */
export function ProofList({
  proofs,
  loadedAt,
  onRenew,
}: {
  proofs: readonly Proof[];
  loadedAt: number;
  onRenew: () => void;
}) {
  const t = useTranslations("modTickets.proofs");
  const format = useFormatter();
  const now = useNow(15_000);
  if (!proofs.length) return null;
  const life = Math.min(...proofs.map((p) => p.expires_in || 0));
  const until = loadedAt + life * 1000;
  const expired = life > 0 && now >= until;
  return (
    <div className="mt-3 flex flex-col gap-2" data-testid="ticket-proofs">
      <p className="m-0 font-mono text-[10px] font-semibold tracking-[0.12em] text-faint uppercase">
        {t("k", { n: proofs.length })}
      </p>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2 p-0">
        {proofs.map((p) => {
          const picture = p.mime.startsWith("image/");
          const live = !!p.url && !expired;
          return (
            <li
              key={p.id}
              className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-panel"
            >
              {live && picture ? (
                <a
                  href={p.url!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block aspect-[4/3] overflow-hidden bg-panel2"
                  aria-label={t("open", { name: p.name })}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, staff only */}
                  <img src={p.url!} alt="" className="size-full object-cover" />
                </a>
              ) : (
                <span className="grid aspect-[4/3] place-items-center bg-panel2 text-faint">
                  <Icon name={picture ? "picture" : "clipboard"} size={22} strokeWidth={1.5} />
                </span>
              )}
              <span className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
                <Mono className="truncate text-[11px] text-text" title={p.name}>
                  {p.name}
                </Mono>
                <span className="truncate font-mono text-[10px] text-faint">{p.kind}</span>
                <span className="mt-1 flex flex-wrap gap-x-2.5 text-[11.5px] font-bold">
                  {live ? (
                    <a
                      href={p.url!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-text no-underline hover:underline"
                    >
                      {t("original")}
                    </a>
                  ) : null}
                  <Link
                    href={moderationHref("evidence", p.id)}
                    className="text-muted no-underline hover:text-text hover:underline"
                  >
                    {t("page")}
                  </Link>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="m-0 flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
        <Icon name="lock" size={12} />
        {expired
          ? t("expired")
          : t("note", {
              time: format.dateTime(new Date(until), { hour: "2-digit", minute: "2-digit" }),
            })}
        {expired ? (
          <button
            type="button"
            onClick={onRenew}
            className="h-6 rounded-sm border border-line bg-transparent px-2 text-[11.5px] font-bold text-text"
            data-testid="ticket-proofs-renew"
          >
            {t("renew")}
          </button>
        ) : null}
      </p>
    </div>
  );
}
