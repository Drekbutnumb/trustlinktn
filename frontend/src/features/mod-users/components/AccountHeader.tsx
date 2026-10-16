"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Avatar, Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { profileHref } from "@/lib/routes";

import {
  claimsOpen,
  claimsTotal,
  credibilityTone,
  initialsOf,
  isInactive,
  LANGUAGES,
  SANCTION_KINDS,
  strikesTone,
  type Account,
} from "../data";
import { CopyId, OUTLINE_CHIP, RoleChip, StatusChip, Tile } from "./parts";

/**
 * Who the account is: nickname, role, status, active sanctions, id, masked phone (or the number an
 * admin revealed, until it is hidden again), language, link to the public profile.
 */
export function AccountHeader({
  account,
  revealed,
  onHide,
  isMe,
}: {
  account: Account;
  revealed: string | null;
  onHide: () => void;
  isMe: boolean;
}) {
  const t = useTranslations("modUsers.header");
  const kinds = useTranslations("modUsers.sanction.kinds");
  const [now] = useState(() => Date.now());
  const name = account.display_name;
  const lang = (LANGUAGES as readonly string[]).includes(account.language)
    ? t(`languages.${account.language}` as "languages.fr")
    : account.language;
  return (
    <section
      className="relative overflow-hidden rounded-xl border border-line bg-panel p-4"
      aria-labelledby="account-name"
      data-testid="account-header"
    >
      <div className="flex flex-wrap items-start gap-3.5">
        <Avatar size="lg">{initialsOf(name, account.id)}</Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="account-name"
              className="m-0 truncate font-display text-[24px] leading-tight font-bold tracking-[-0.02em]"
              data-testid="account-name"
            >
              {name ?? t("noName")}
            </h2>
            {isMe ? <Chip variant="neutral">{t("you")}</Chip> : null}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <RoleChip role={account.role} />
            <StatusChip status={account.status} />
            {account.active_sanctions.map((k) => (
              <Chip
                key={k}
                variant="neutral"
                dot
                dotClassName="bg-red"
                className={OUTLINE_CHIP}
                data-testid="active-sanction"
              >
                {SANCTION_KINDS.some((x) => x.id === k)
                  ? kinds(`${k}.title` as "filing_suspended.title")
                  : k}
              </Chip>
            ))}
            {isInactive(account.last_active_at, now) ? (
              <Chip variant="faint">{t("inactive")}</Chip>
            ) : null}
          </div>
          <dl className="m-0 mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px]">
            <div className="flex items-center gap-1.5">
              <dt className="text-muted">{t("id")}</dt>
              <dd className="m-0">
                <CopyId id={account.id} />
              </dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="text-muted">{t("phone")}</dt>
              <dd className="m-0 flex items-center gap-1.5" data-testid="account-phone">
                <Mono className="whitespace-nowrap text-text">{revealed ?? account.phone}</Mono>
                {revealed ? (
                  <>
                    <Chip variant="neutral" className={OUTLINE_CHIP}>
                      {t("revealed")}
                    </Chip>
                    <button
                      type="button"
                      onClick={onHide}
                      className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-bold text-text"
                    >
                      <Icon name="eyeOff" size={13} />
                      {t("hide")}
                    </button>
                  </>
                ) : (
                  <span className="text-muted">{t("masked")}</span>
                )}
              </dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="text-muted">{t("language")}</dt>
              <dd className="m-0 text-text">{lang}</dd>
            </div>
          </dl>
        </div>
        {name ? (
          <Link
            href={profileHref(name)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-[12.5px] font-bold text-text no-underline hover:border-line-hi"
            data-testid="account-profile-link"
          >
            <Icon name="user" size={13} />
            {t("profile")}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

/** The facts strip: claims filed and about the number, strikes, credibility, joined, last seen. */
export function FactsStrip({ account }: { account: Account }) {
  const t = useTranslations("modUsers.facts");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const filed = claimsTotal(account.claims_filed);
  const open = claimsOpen(account.claims_filed);
  const created = new Date(account.created_at);
  const last = account.last_active_at ? new Date(account.last_active_at) : null;
  return (
    <dl
      className="m-0 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line2 bg-line2 max-[900px]:grid-cols-2"
      data-testid="account-facts"
    >
      <Tile label={t("filed")} value={filed} sub={t("filedSub", { n: open })} testId="fact-filed" />
      <Tile
        label={t("against")}
        value={account.claims_against}
        sub={t("againstSub")}
        testId="fact-against"
      />
      <Tile
        label={t("strikes")}
        value={account.strikes}
        tone={strikesTone(account.strikes)}
        sub={t("strikesSub")}
        testId="fact-strikes"
      />
      <Tile
        label={t("credibility")}
        value={<Mono>{account.credibility.toFixed(2)}</Mono>}
        tone={credibilityTone(account.credibility)}
        sub={t("credibilitySub")}
        testId="fact-credibility"
      />
      <Tile
        label={t("created")}
        value={
          <span className="text-[18px]">{format.dateTime(created, { dateStyle: "medium" })}</span>
        }
        sub={format.relativeTime(created, now)}
      />
      <Tile
        label={t("lastActive")}
        value={
          <span className="text-[18px]">{last ? format.relativeTime(last, now) : t("never")}</span>
        }
        sub={
          last ? format.dateTime(last, { dateStyle: "medium", timeStyle: "short" }) : t("neverSub")
        }
      />
    </dl>
  );
}
