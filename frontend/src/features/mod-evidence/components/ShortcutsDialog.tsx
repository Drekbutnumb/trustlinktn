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

import { keyLabel, PARTS, SHORTCUTS } from "../data";

const SCOPES = ["list", "file", "page"] as const;

/** Every key of the page (`SHORTCUTS` of data.ts), by where it works. */
export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("modEvidence");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" closeLabel={t("common.close")} data-testid="evidence-keys">
        <DialogHeader>
          <DialogTitle>{t("keys.title")}</DialogTitle>
          <DialogDescription>{t("keys.text")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {SCOPES.map((scope) => (
            <section key={scope} className="flex flex-col gap-1.5">
              <h3 className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t(`keys.scopes.${scope}`)}
              </h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {SHORTCUTS.filter((s) => s.scope === scope).map((s) => (
                  <li
                    key={s.action}
                    className="flex items-center justify-between gap-3 text-[13px]"
                  >
                    <span>{t(`keys.actions.${s.action}`)}</span>
                    <Kbd>{keyLabel(s.key)}</Kbd>
                  </li>
                ))}
                {scope === "file"
                  ? PARTS.map((p, i) => (
                      <li key={p} className="flex items-center justify-between gap-3 text-[13px]">
                        <span>{t("keys.part", { part: t(`parts.${p}`) })}</span>
                        <Kbd>{i + 1}</Kbd>
                      </li>
                    ))
                  : null}
              </ul>
            </section>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
