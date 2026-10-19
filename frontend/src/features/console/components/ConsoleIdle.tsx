"use client";

import { useTranslations } from "next-intl";

import { Radar } from "@/components/brand";
import { Button, CardIcon, Icon } from "@/components/ui";

import { checksFor, examplesFor, type CheckDef, type ExampleDef } from "../data";
import type { ScanMode } from "../types";

export interface ConsoleIdleProps {
  mode: ScanMode;
  onExample: (example: ExampleDef) => void;
}

function CheckRow({ check }: { check: CheckDef }) {
  const t = useTranslations("console");
  const title =
    check.mode === "store"
      ? t(`checks.store.${check.id}.title`)
      : t(`checks.buyer.${check.id}.title`);
  const text =
    check.mode === "store"
      ? t(`checks.store.${check.id}.text`)
      : t(`checks.buyer.${check.id}.text`);
  return (
    <li className="flex items-start gap-3 border-b border-line2 py-2.5">
      <CardIcon>
        <Icon name={check.icon} size={15} strokeWidth={2.1} />
      </CardIcon>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[14.5px] font-bold">{title}</span>
        <span className="text-[12.5px] leading-[1.45] text-muted max-md:hidden">{text}</span>
      </span>
    </li>
  );
}

export function ConsoleIdle({ mode, onExample }: ConsoleIdleProps) {
  const t = useTranslations("console");
  return (
    <>
      <div className="relative flex grow tl-up gap-[18px] px-6 pt-4 pb-5">
        <ul className="m-0 flex min-w-0 grow list-none flex-col p-0">
          {checksFor(mode).map((check) => (
            <CheckRow key={check.id} check={check} />
          ))}
        </ul>
        <div data-slot="console-radar" className="shrink-0 self-center max-sm:hidden">
          <Radar label={t("status.waiting")} />
        </div>
      </div>
      <div className="relative flex tl-up2 flex-wrap items-center gap-2 px-6 pb-5 text-[12.5px]">
        <span className="font-semibold text-muted">{t("status.try")}</span>
        {examplesFor(mode).map((example) => (
          <Button
            key={example.id}
            variant="secondary"
            size="sm"
            className="rounded-sm max-md:min-h-11"
            onClick={() => onExample(example)}
          >
            {t(`examples.${example.id}`)}
          </Button>
        ))}
      </div>
    </>
  );
}
