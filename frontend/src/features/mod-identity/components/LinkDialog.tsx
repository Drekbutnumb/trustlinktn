"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  SegmentedSwitch,
  toast,
} from "@/components/ui";
import { ErrorLine, reasonValid } from "@/features/mod-stores";
import { cn } from "@/lib/utils";

import { linkIdentifiers, type Member } from "../api";
import {
  LINK_TYPES,
  linkValueOk,
  memberTitle,
  READY_REASONS,
  REASON_LIMITS,
  type LinkType,
} from "../data";
import { useErrorText } from "./words";

/**
 * Link one member of the group to another identifier a moderator knows of (a number, a store
 * link: added if new), with a written reason. A moderator's link merges the two groups (their
 * scores are computed again); it is kept in both groups' history and the audit log.
 * Give it a new `key` each time it opens, so the fields start empty.
 */
export function LinkDialog({
  open,
  onOpenChange,
  members,
  onLinked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: readonly Member[];
  onLinked: (clusterIds: string[]) => void;
}) {
  const t = useTranslations("modIdentity");
  const errorText = useErrorText();
  const [from, setFrom] = useState(members[0]?.id ?? "");
  const [type, setType] = useState<LinkType>("phone");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valueOk = linkValueOk(type, value);
  const ready = !!from && valueOk && reasonValid(reason, REASON_LIMITS) && !busy;
  const fromName = memberTitle(
    members.find((m) => m.id === from) ?? members[0] ?? { display: "", page: null, store: null },
  );

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const done = await linkIdentifiers(
        { id: from },
        { type, value: value.trim() },
        reason.trim(),
      );
      toast.success(t("done.link", { a: fromName, b: value.trim() }));
      onOpenChange(false);
      onLinked(done.cluster_ids);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={t("close")} data-testid="link-dialog">
        <DialogHeader>
          <DialogTitle>{t("link.title")}</DialogTitle>
          <DialogDescription>{t("link.text")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("link.from")}
            </span>
            <select
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-10 rounded-md border border-line bg-input px-3 text-[13.5px] text-text outline-none focus:border-text"
              data-testid="link-from"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {memberTitle(m)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("link.to")}
            </span>
            <SegmentedSwitch
              size="sm"
              options={LINK_TYPES.map((id) => ({ value: id, label: t(`link.types.${id}`) }))}
              value={type}
              onValueChange={(v) => {
                setType(v);
                setError(null);
              }}
              aria-label={t("link.to")}
            />
            <input
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              placeholder={t(`link.placeholders.${type}`)}
              inputMode={type === "phone" ? "tel" : "url"}
              dir="ltr"
              maxLength={512}
              className="h-10 rounded-md border border-line bg-input px-3 font-mono text-[13.5px] text-text outline-none placeholder:text-muted focus:border-text"
              data-testid="link-value"
            />
            <span className="text-[11.5px] text-faint">{t("link.added")}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("reason.ready")}
            </span>
            <div className="flex flex-col gap-1.5">
              {READY_REASONS.link.map((id) => {
                const text = t(`reasons.link.${id}` as "reasons.link.numberInBio", {
                  a: fromName,
                  b: value.trim() || "…",
                });
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={picked === id}
                    onClick={() => {
                      setPicked(id);
                      setReason(text);
                    }}
                    className={cn(
                      "rounded-md border px-3 py-2 text-start text-[13px] leading-snug",
                      picked === id
                        ? "border-text bg-panel2 text-text"
                        : "border-line bg-transparent text-text-soft hover:border-line-hi hover:text-text",
                    )}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
            <label className="mt-1 flex flex-col gap-1.5">
              <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t("reason.field")}
              </span>
              <textarea
                rows={3}
                value={reason}
                maxLength={REASON_LIMITS.max}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(null);
                }}
                placeholder={t("reason.placeholder")}
                className="w-full resize-y rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text outline-none placeholder:text-muted focus:border-text"
                data-testid="link-reason"
              />
            </label>
            <div className="flex items-center gap-2 text-[11.5px] text-faint">
              <span>{t("reason.shownTo")}</span>
              <span className="flex-1" />
              <span className="font-mono">
                {t("reason.count", { n: reason.trim().length, max: REASON_LIMITS.max })}
              </span>
            </div>
          </div>
          <div
            className="rounded-tile border border-line bg-panel2 px-3.5 py-2.5 text-[13px] leading-snug text-text-soft"
            data-testid="link-effect"
          >
            {t("dialog.link.effect", { a: fromName, b: value.trim() || "…" })}
          </div>
          <ErrorLine>{error}</ErrorLine>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            loading={busy}
            onClick={() => void submit()}
            data-testid="link-confirm"
          >
            {t("decisions.link")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
