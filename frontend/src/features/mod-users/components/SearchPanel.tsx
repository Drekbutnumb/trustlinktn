"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Input } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import { findAccount } from "../api";
import { ENTRY_POINTS, isUuid, type Account } from "../data";
import { isAdminOnlyError, useErrorText } from "../hooks";
import { AdminOnlyLine, SectionLabel } from "./parts";
import { ShortcutsCard } from "./ShortcutsHelp";

/**
 * "Trouver un compte": the big phone search (admin: the API's find is admin-only; the number goes
 * in the body, never in the address), opening by account id (everyone on staff), where else
 * accounts come from, and the keys of the page.
 */
export function SearchPanel({
  isAdmin,
  onFound,
  onOpenId,
}: {
  isAdmin: boolean;
  onFound: (a: Account) => void;
  onOpenId: (id: string) => void;
}) {
  const t = useTranslations("modUsers.search");
  return (
    <div className="flex flex-col gap-4" data-testid="account-search">
      <section
        className="relative overflow-hidden rounded-xl border border-line bg-panel p-5"
        aria-labelledby="find-k"
      >
        <span aria-hidden className="absolute inset-y-0 start-0 w-[3px] bg-(--tint)" />
        <h2 id="find-k" className="m-0 font-display text-[22px] font-bold tracking-[-0.02em]">
          {t("title")}
        </h2>
        <p className="m-0 mt-1 text-[13.5px] text-muted">{t("text")}</p>
        {isAdmin ? <PhoneFind onFound={onFound} /> : <AdminOnlyLine className="mt-4" />}
        <IdOpen onOpenId={onOpenId} />
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-line bg-panel p-4" aria-labelledby="from-k">
          <SectionLabel id="from-k" icon="link">
            {t("fromTitle")}
          </SectionLabel>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
            {ENTRY_POINTS.map((e) => (
              <li key={e.section}>
                <Link
                  href={moderationHref(e.section)}
                  className="flex items-center gap-2.5 rounded-md border border-line bg-panel2 px-3 py-2 text-text no-underline hover:border-line-hi"
                >
                  <Icon name={e.icon} size={15} className="text-muted" />
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[13px]">
                      {t(`from.${e.section}.title` as "from.claims.title")}
                    </strong>
                    <span className="block text-[12px] text-muted">
                      {t(`from.${e.section}.text` as "from.claims.text")}
                    </span>
                  </span>
                  <Icon name="chevronRight" size={14} className="text-muted rtl:rotate-180" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <ShortcutsCard isAdmin={isAdmin} />
      </div>
    </div>
  );
}

function PhoneFind({ onFound }: { onFound: (a: Account) => void }) {
  const t = useTranslations("modUsers.search");
  const errorText = useErrorText();
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; admin: boolean } | null>(null);
  const ok = phone.trim().length >= 6;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setNote(null);
    try {
      onFound(await findAccount(phone.trim()));
    } catch (err) {
      setNote(
        isAdminOnlyError(err)
          ? { text: "", admin: true }
          : {
              text: err instanceof ApiError && err.status === 404 ? t("none") : errorText(err),
              admin: false,
            },
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      role="search"
      onSubmit={submit}
      className="mt-4 flex flex-col gap-2"
      data-testid="phone-find"
    >
      <label htmlFor="mod-users-phone" className="text-[13px] font-bold">
        {t("phoneLabel")}
      </label>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1 basis-[260px]">
          <Input
            id="mod-users-phone"
            variant="scanner"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setNote(null);
            }}
            placeholder={t("phonePlaceholder")}
            leading={<Icon name="phone" size={18} />}
            invalid={!!note && !note.admin}
            data-testid="phone-find-input"
          />
        </div>
        <Button
          type="submit"
          size="xl"
          loading={busy}
          disabled={!ok}
          data-testid="phone-find-submit"
        >
          {t("find")}
        </Button>
      </div>
      <p className="m-0 text-[12px] text-muted">{t("phoneNote")}</p>
      {note ? (
        note.admin ? (
          <AdminOnlyLine />
        ) : (
          <p
            role="status"
            className="m-0 text-[13px] font-bold text-warn-text"
            data-testid="phone-find-none"
          >
            {note.text}
          </p>
        )
      ) : null}
    </form>
  );
}

function IdOpen({ onOpenId }: { onOpenId: (id: string) => void }) {
  const t = useTranslations("modUsers.search");
  const [id, setId] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      className="mt-4 flex flex-col gap-2 border-t border-line2 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (isUuid(id)) onOpenId(id.trim().toLowerCase());
        else setBad(true);
      }}
      data-testid="id-open"
    >
      <label htmlFor="mod-users-id" className="text-[13px] font-bold">
        {t("idLabel")}
      </label>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1 basis-[260px]">
          <Input
            id="mod-users-id"
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setBad(false);
            }}
            placeholder={t("idPlaceholder")}
            className="font-mono"
            invalid={bad}
            leading={<Icon name="user" size={16} />}
            data-testid="id-open-input"
          />
        </div>
        <Button type="submit" variant="outline" disabled={!id.trim()}>
          {t("open")}
        </Button>
      </div>
      {bad ? (
        <p role="status" className="m-0 text-[12.5px] text-warn-text">
          {t("badId")}
        </p>
      ) : null}
    </form>
  );
}
