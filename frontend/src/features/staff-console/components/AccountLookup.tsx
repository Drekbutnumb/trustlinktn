"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon } from "@/components/ui";
import { useRouter } from "@/i18n";
import { api, ApiError, unwrap, useMe } from "@/lib/api";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { readLookup } from "../sections";

type LookupState = "idle" | "busy" | "none" | "invalid" | "adminOnly" | "failed";

export function AccountLookup() {
  const t = useTranslations("shell.moderation");
  const router = useRouter();
  const { me } = useMe();
  const admin = me?.role === "admin";
  const [value, setValue] = useState("");
  const [state, setState] = useState<LookupState>("idle");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = readLookup(value);
    if (!input) return setState("invalid");
    if (input.kind === "id") {
      setState("idle");
      return router.push(moderationHref("users", input.id));
    }
    if (!admin) return setState("adminOnly");
    setState("busy");
    try {
      const user = await unwrap(
        api.POST("/api/v1/admin/users/find", { body: { phone: input.phone } }),
      );
      setState("idle");
      router.push(moderationHref("users", user.id));
    } catch (err) {
      setState(
        err instanceof ApiError && err.status === 403
          ? "adminOnly"
          : err instanceof ApiError && err.status === 404
            ? "none"
            : "failed",
      );
    }
  };
  const note =
    state === "none"
      ? t("search.none")
      : state === "invalid" || state === "adminOnly" || state === "failed"
        ? t(`lookup.${state}`)
        : null;
  return (
    <form
      role="search"
      onSubmit={submit}
      className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-input ps-3 pe-1.5 focus-within:border-line-hi sm:max-w-[460px]"
      data-testid="mod-search"
    >
      <Icon name="search" size={15} className="shrink-0 text-muted" />
      <input
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setState("idle");
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            setValue("");
            setState("idle");
          }
        }}
        autoComplete="off"
        spellCheck={false}
        placeholder={admin ? t("search.placeholder") : t("lookup.placeholderId")}
        aria-label={admin ? t("search.label") : t("lookup.labelId")}
        title={admin ? t("lookup.hintAdmin") : undefined}
        aria-describedby={note ? "mod-search-note" : undefined}
        className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-text outline-none placeholder:text-muted"
        data-testid="mod-search-input"
      />
      {note ? (
        <span
          id="mod-search-note"
          role="status"
          title={note}
          className={cn(
            "max-w-[58%] truncate text-[12px]",
            state === "none" ? "text-muted" : "font-semibold text-text",
          )}
          data-testid="mod-search-status"
          data-state={state}
        >
          {note}
        </span>
      ) : null}
      <button
        type="submit"
        disabled={state === "busy" || !value.trim()}
        className="h-7 shrink-0 rounded-md border-0 bg-panel2 px-2.5 text-[12px] font-bold text-text disabled:opacity-40"
      >
        {t("search.open")}
      </button>
    </form>
  );
}
