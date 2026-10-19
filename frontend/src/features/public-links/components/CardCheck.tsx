"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Button, Input } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { checkTrustCard } from "../api";
import styles from "../public-links.module.css";
import { type CheckedLookalike, checkedLookalikeName } from "../rules";
import { Notice } from "./parts";

type Answer = "match" | "noMatch" | "unreadable" | "checkRateLimited" | "checkFailed";

export function CardCheck({ slug, onGone }: { slug: string; onGone: () => void }) {
  const t = useTranslations("publicLinks.card");
  const id = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [alike, setAlike] = useState<CheckedLookalike | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const typed = value.trim();
    if (busy) return;
    if (typed.length < 3) {
      setAnswer("unreadable");
      return;
    }
    setBusy(true);
    setAnswer(null);
    setAlike(null);
    try {
      const { match, lookalike } = await checkTrustCard(slug, typed);
      setAlike(match === false ? (lookalike ?? null) : null);
      setAnswer(match === true ? "match" : match === false ? "noMatch" : "unreadable");
    } catch (e) {
      if (isApiError(e) && e.status === 404) onGone();
      else if (isApiError(e) && e.isRateLimited) setAnswer("checkRateLimited");
      else if (isApiError(e) && e.is("invalid_input")) setAnswer("unreadable");
      else setAnswer("checkFailed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby={`${id}-k`}
      className="rounded-lg border border-red-line bg-panel px-[18px] py-4"
      data-testid="card-check"
    >
      <h2 id={`${id}-k`} className={cn(styles.k, "flex items-center gap-2.5")}>
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-red" />
        {t("checkK")}
      </h2>
      <p className="mt-2 mb-3 text-[14px] leading-[1.55] text-text-soft">{t("checkText")}</p>
      <form className="flex flex-wrap items-end gap-2.5" onSubmit={submit} noValidate>
        <label htmlFor={`${id}-v`} className="sr-only">
          {t("checkLabel")}
        </label>
        <Input
          id={`${id}-v`}
          wrapperClassName="min-w-[220px] flex-1"
          className="font-mono"
          value={value}
          maxLength={2048}
          autoComplete="off"
          inputMode="text"
          spellCheck={false}
          placeholder={t("checkPlaceholder")}
          onChange={(e) => {
            setValue(e.target.value);
            if (answer) setAnswer(null);
            if (alike) setAlike(null);
          }}
          data-testid="card-check-input"
        />
        <Button type="submit" size="lg" loading={busy} disabled={busy} data-testid="card-check-go">
          {t("check")}
        </Button>
      </form>
      {answer ? (
        <div className="mt-3" data-testid={`card-check-${answer}`}>
          <Notice tone={answer === "match" ? "ok" : answer === "noMatch" ? "warn" : "bad"}>
            {t(answer)}
            {answer === "noMatch" && alike ? (
              <span className="mt-1.5 block" data-testid="card-check-lookalike">
                {t("lookalike", {
                  name: checkedLookalikeName(alike),
                  tag: t(
                    alike.verification_kind === "native" ? "lookalikeTagHere" : "lookalikeTag",
                  ),
                })}
              </span>
            ) : null}
          </Notice>
        </div>
      ) : null}
    </section>
  );
}
