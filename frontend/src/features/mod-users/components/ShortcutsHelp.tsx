"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Kbd,
} from "@/components/ui";

import { keyOf, SHORTCUTS } from "../data";
import { useShortcuts } from "../hooks";
import { SectionLabel } from "./parts";

function KeyList({ isAdmin }: { isAdmin: boolean }) {
  const t = useTranslations("modUsers.shortcuts");
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-4 gap-y-1.5 p-0">
      {SHORTCUTS.filter((s) => isAdmin || !s.adminOnly).map((s) => (
        <li key={s.key} className="flex items-center gap-2 text-[12.5px] text-muted">
          <Kbd className="min-w-[26px]">{s.key === "Enter" ? "↵" : s.key.toUpperCase()}</Kbd>
          {t(s.action)}
        </li>
      ))}
    </ul>
  );
}

/** The keys of the page, as a card (search page). */
export function ShortcutsCard({ isAdmin }: { isAdmin: boolean }) {
  const t = useTranslations("modUsers.shortcuts");
  return (
    <section className="rounded-xl border border-line bg-panel p-4" aria-labelledby="keys-k">
      <SectionLabel id="keys-k" icon="sliders" className="mb-2">
        {t("title")}
      </SectionLabel>
      <KeyList isAdmin={isAdmin} />
    </section>
  );
}

/** The "Raccourcis" button next to the frame's search; "?" opens it too. */
export function ShortcutsButton({ isAdmin }: { isAdmin: boolean }) {
  const t = useTranslations("modUsers.shortcuts");
  const close = useTranslations("common.actions");
  const [open, setOpen] = useState(false);
  useShortcuts({ help: () => setOpen(true) });
  return (
    <>
      <Button
        variant="subtle"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-10 max-sm:hidden"
        data-testid="shortcuts-button"
      >
        {t("title")}
        <Kbd className="ms-1 px-1 py-0 text-[10px]">{keyOf("help")}</Kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={close("close")} size="md" data-testid="shortcuts-dialog">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <KeyList isAdmin={isAdmin} />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}
