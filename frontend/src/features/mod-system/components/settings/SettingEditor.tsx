"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Icon, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { cn } from "@/lib/utils";

import { resetSetting, setSetting, type Setting } from "../../api";
import { areaOf, compactValue, sameValue, unitOf, validDraft, valueKind } from "../../data";
import { Ago, ErrorLine, Label } from "../common";
import { ConfirmDialog } from "../ConfirmDialog";
import { useKeys } from "../hooks";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";
import { ValueField } from "./fields";
import { SettingHistory } from "./SettingHistory";

/**
 * One setting opened: the right input for its value (with its unit), its default, what changes
 * before saving, "back to default" (confirmed), and its history from the log. Ctrl+Enter saves,
 * D asks to go back to the default.
 */
export function SettingEditor({
  setting,
  onSettings,
}: {
  setting: Setting;
  onSettings: (all: Setting[]) => void;
}) {
  const t = useTranslations("modSystem.settings");
  const [draft, setDraft] = useState<unknown>(() => setting.value);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirm, setConfirm] = useState(false);
  const [resetError, setResetError] = useState<unknown>(null);
  const [version, setVersion] = useState(0);

  const kind = valueKind(setting.default, setting.key);
  const unit = kind === "int" || kind === "float" ? unitOf(setting.key) : null;
  const changed = !sameValue(draft, setting.value);
  const valid = validDraft(setting.default, draft, setting.key);
  const isDefault = sameValue(setting.value, setting.default);

  const save = async () => {
    if (!changed || !valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const all = await setSetting(setting.key, draft as Setting["value"]);
      const now = all.find((s) => s.key === setting.key);
      toast.success(t("saved", { key: setting.key }), {
        description: `${compactValue(setting.value, 40)} → ${compactValue(now?.value ?? draft, 40)}`,
      });
      refreshModCounts();
      onSettings(all);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    setResetError(null);
    try {
      const all = await resetSetting(setting.key);
      toast.success(t("resetDone", { key: setting.key }), {
        description: compactValue(setting.default, 60),
      });
      refreshModCounts();
      setConfirm(false);
      onSettings(all);
      setVersion((v) => v + 1);
    } catch (e) {
      setResetError(e);
    } finally {
      setBusy(false);
    }
  };

  useKeys({ d: setting.overridden ? () => setConfirm(true) : undefined });

  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      data-testid="setting-editor"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      <DetailHead
        label={t(`areas.${areaOf(setting.key)}`)}
        title={<Mono className="text-[18px]">{setting.key}</Mono>}
        aside={
          setting.overridden ? (
            <Chip
              variant="neutral"
              size="md"
              dot
              dotClassName="bg-text"
              className="border-line-hi bg-transparent text-text"
              data-testid="setting-overridden"
            >
              {t("changed")}
            </Chip>
          ) : (
            <Chip variant="neutral" size="md">
              {t("isDefault")}
            </Chip>
          )
        }
      >
        <p className="m-0 mt-1 text-[12.5px] text-muted">
          {t(`kinds.${kind}`)}
          {unit ? ` · ${t(`units.${unit}`)}` : ""}
          {setting.updated_at ? (
            <>
              {" · "}
              {t("lastChange")} <Ago at={setting.updated_at} className="text-[11.5px]" />
            </>
          ) : (
            ` · ${t("neverChanged")}`
          )}
        </p>
      </DetailHead>

      <div className="flex flex-col gap-5 px-4 py-4">
        <section className="flex flex-col gap-2">
          <Label>{t("valueK")}</Label>
          <ValueField
            key={round}
            def={setting.default}
            value={draft}
            onChange={setDraft}
            unit={unit}
            label={setting.key}
            settingKey={setting.key}
          />
          <p className="m-0 text-[12px] text-muted">{t("takesEffect")}</p>
        </section>

        <section
          className="grid grid-cols-2 gap-3 max-[640px]:grid-cols-1"
          data-testid="setting-compare"
        >
          <Fact label={t("currentK")} value={setting.value} />
          <Fact label={t("defaultK")} value={setting.default} faint={isDefault} />
        </section>

        {changed ? (
          <section
            className="rounded-lg border border-line-hi bg-panel2 px-3 py-2.5 text-[12.5px]"
            data-testid="setting-diff"
          >
            <Label>{t("diffK")}</Label>
            <p className="m-0 mt-1 flex flex-wrap items-center gap-2">
              <Mono className="text-muted line-through">{compactValue(setting.value, 50)}</Mono>
              <Icon name="arrowRight" size={13} className="text-muted rtl:rotate-180" />
              <Mono className={cn("font-bold", valid ? "text-text" : "text-red-text")}>
                {valid ? compactValue(draft, 50) : t("invalid")}
              </Mono>
            </p>
          </section>
        ) : null}

        {error ? <ErrorLine error={error} /> : null}

        <SettingHistory settingKey={setting.key} version={version} />
      </div>

      <ActionBar>
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={!changed || !valid}
          loading={busy && !confirm}
          data-testid="setting-save"
        >
          {t("save")}
          <Kbd className={KBD_ON_RED}>Ctrl ↵</Kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!changed || busy}
          onClick={() => {
            setDraft(setting.value);
            setRound((r) => r + 1);
            setError(null);
          }}
        >
          {t("undo")}
        </Button>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="subtle"
          disabled={!setting.overridden || busy}
          onClick={() => setConfirm(true)}
          data-testid="setting-reset"
        >
          <Icon name="reset" size={14} />
          {t("reset")}
          <Kbd className="ms-1 max-sm:hidden">D</Kbd>
        </Button>
      </ActionBar>

      <ConfirmDialog
        open={confirm}
        onOpenChange={(o) => {
          setConfirm(o);
          if (!o) setResetError(null);
        }}
        title={t("resetTitle", { key: setting.key })}
        text={t("resetText")}
        confirmLabel={t("reset")}
        onConfirm={() => void reset()}
        busy={busy}
        error={resetError}
        testId="setting-reset-dialog"
      >
        <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px]">
          <Mono className="text-muted line-through">{compactValue(setting.value, 50)}</Mono>
          <Icon name="arrowRight" size={13} className="text-muted rtl:rotate-180" />
          <Mono className="font-bold">{compactValue(setting.default, 50)}</Mono>
        </p>
      </ConfirmDialog>
    </div>
  );
}

function Fact({ label, value, faint }: { label: string; value: unknown; faint?: boolean }) {
  return (
    <div className="min-w-0 rounded-md border border-line2 px-3 py-2">
      <p className="m-0 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</p>
      <Mono
        className={cn(
          "mt-0.5 block max-h-24 overflow-auto text-[12.5px] font-bold [overflow-wrap:anywhere] whitespace-pre-wrap",
          faint && "text-muted",
        )}
      >
        {compactValue(value, 400)}
      </Mono>
    </div>
  );
}
