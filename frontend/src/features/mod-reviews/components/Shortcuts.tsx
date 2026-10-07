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

import { SHORTCUTS, type KeyAction, type Part, type Shortcut } from "../data";

function Cap({ s }: { s: Shortcut }) {
  const t = useTranslations("modReviews");
  return <Kbd>{s.word ? t(`caps.${s.word}` as "caps.enter") : s.cap}</Kbd>;
}

function partKeys(part: Part): Shortcut[] {
  return SHORTCUTS.filter((s) => !s.part || s.part === part);
}

/** Every key of the part (key ?), read from data.ts. */
export function ShortcutsDialog({
  open,
  onOpenChange,
  part,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  part: Part;
}) {
  const t = useTranslations("modReviews");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")} size="sm" data-testid="shortcuts-dialog">
        <DialogHeader>
          <DialogTitle>{t("keys.title")}</DialogTitle>
          <DialogDescription>{t("keys.lead")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="m-0 flex list-none flex-col p-0">
            {partKeys(part).map((s) => (
              <li
                key={`${s.key}-${s.action}`}
                className="flex items-center gap-3 border-b border-line2 py-2 text-[13px] last:border-b-0"
              >
                <span className="flex-1">{t(`keys.${s.action}` as "keys.next")}</span>
                <Cap s={s} />
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/** The main keys under the list, so nobody has to learn them first. */
export function KeysStrip({ part, actions }: { part: Part; actions: readonly KeyAction[] }) {
  const t = useTranslations("modReviews");
  const keys = partKeys(part).filter((s) => actions.includes(s.action));
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-muted max-[960px]:hidden">
      {keys.map((s) => (
        <span key={`${s.key}-${s.action}`} className="inline-flex items-center gap-1.5">
          <Cap s={s} />
          {t(`keys.${s.action}` as "keys.next")}
        </span>
      ))}
    </p>
  );
}
