"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Kbd,
} from "@/components/ui";

import { DECISIONS, DIALOG_KEYS, NAV_KEYS } from "../data";

/** Every key of the section, read from data.ts (adding a key there adds its line here). */
export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("modMarket");
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? undefined : onClose())}>
      {open ? (
        <DialogContent size="md" closeLabel={t("close")} data-testid="shortcuts-dialog">
          <DialogHeader>
            <DialogTitle>{t("keys.title")}</DialogTitle>
            <DialogDescription>{t("keys.text")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-4 sm:grid-cols-2">
            <Group title={t("keys.list")}>
              {NAV_KEYS.map((k) => (
                <Line key={k.action} labels={k.labels} text={t(`keys.nav.${k.action}`)} />
              ))}
            </Group>
            <Group title={t("keys.decide")}>
              {DECISIONS.map((d) => (
                <Line
                  key={d.id}
                  labels={[d.key.toUpperCase()]}
                  text={t(`decisions.${d.id}.label`)}
                />
              ))}
            </Group>
            <Group title={t("keys.window")}>
              {DIALOG_KEYS.map((k) => (
                <Line key={k.id} labels={k.labels} text={t(`dialog.keys.${k.id}`)} />
              ))}
            </Group>
          </DialogBody>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {title}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{children}</ul>
    </section>
  );
}

function Line({ labels, text }: { labels: readonly string[]; text: string }) {
  return (
    <li className="flex items-center gap-2 text-[13px]">
      <span className="inline-flex min-w-[64px] items-center gap-1">
        {labels.map((l) => (
          <Kbd key={l}>{l}</Kbd>
        ))}
      </span>
      <span className="text-text-soft">{text}</span>
    </li>
  );
}
