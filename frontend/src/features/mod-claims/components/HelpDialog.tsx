"use client";

import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Kbd,
} from "@/components/ui";

import { DECISIONS, LIST_SHORTCUTS } from "../data";

/** The keyboard of the page: the list's keys, then one key per decision (from data.ts). */
export function HelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("modClaims");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={t("common.close")} data-testid="mod-claims-help-dialog">
        <DialogHeader>
          <DialogTitle>{t("help.title")}</DialogTitle>
          <DialogDescription>{t("help.text")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="grid gap-5 sm:grid-cols-2">
            <KeyList
              title={t("help.list")}
              rows={LIST_SHORTCUTS.map((s) => ({
                id: s.id,
                keys: s.keys,
                label: t(`help.keys.${s.id}` as "help.keys.next"),
              }))}
            />
            <KeyList
              title={t("help.case")}
              rows={DECISIONS.map((d) => ({
                id: d.id,
                keys: [d.key.toUpperCase()],
                label: t(`decisions.${d.id}.label` as "decisions.approve.label"),
              }))}
            />
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function KeyList({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; keys: readonly string[]; label: string }[];
}) {
  return (
    <div>
      <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {title}
      </p>
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex items-center gap-3 border-b border-line2 py-1.5 text-[13px] last:border-b-0"
          >
            <span className="flex-1">{r.label}</span>
            <span className="flex gap-1">
              {r.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
