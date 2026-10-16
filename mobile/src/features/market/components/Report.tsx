/**
 * "Signaler ce produit" / "Signaler" a comment (`POST /content-reports`, `product` or `pcomment`):
 * the reasons of the lookup table (`GET /content-reports/reasons`), in the reader's language; "Autre"
 * asks for a few words. A product is only queued for the moderators (never hidden by reports). The
 * website's ReportPicker; on the phone it fills a sheet.
 */
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Input, Label, Sheet, Text } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { getReportReasons, report, type ReportReason } from "../api";
import { REPORT_NOTE } from "../data";
import { canSendReport, reportNeedsNote } from "../logic";

let reasonsOnce: Promise<ReportReason[]> | null = null;

/** The reasons, read once per run (a lookup table). */
function loadReasons(): Promise<ReportReason[]> {
  reasonsOnce ??= getReportReasons().catch((e: unknown) => {
    reasonsOnce = null;
    throw e;
  });
  return reasonsOnce;
}

export type ReportTarget = "product" | "pcomment";

/** The reasons, the note when one needs it, "Annuler". */
export function ReportReasons({
  targetType,
  targetId,
  onDone,
  onCancel,
}: {
  targetType: ReportTarget;
  targetId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("market.report");
  const locale = useLocale() as "fr" | "ar" | "en";
  const theme = useTheme();
  const [reasons, setReasons] = useState<ReportReason[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadReasons().then(
      (r) => live && setReasons(r),
      () => live && setReasons([]),
    );
    return () => {
      live = false;
    };
  }, []);

  const send = async (code: string) => {
    if (busy) return;
    if (!canSendReport(code, note)) {
      setPicked(code);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await report(targetType, targetId, code, reportNeedsNote(code) ? note.trim() : null);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === "already_reported") onDone();
      else setError(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="report" accessibilityLabel={t("title")} style={{ gap: 4 }}>
      <Label>{t("title")}</Label>
      {(reasons ?? []).map((r) => {
        const name = (r.name as Record<string, string> | null)?.[locale] ?? r.name?.fr ?? r.label;
        return (
          <Pressable
            key={r.code}
            testID={`report-${r.code}`}
            accessibilityRole="button"
            aria-selected={picked === r.code}
            disabled={busy}
            onPress={() => void send(r.code)}
            style={({ pressed }) => ({
              minHeight: 46,
              justifyContent: "center",
              paddingHorizontal: 12,
              borderRadius: theme.radii.md,
              backgroundColor: pressed || picked === r.code ? theme.colors.panel2 : "transparent",
            })}
          >
            <Text size={15} weight={600}>
              {name}
            </Text>
          </Pressable>
        );
      })}
      {picked ? (
        <View style={{ gap: 8, paddingTop: 4 }}>
          <Input
            value={note}
            onChangeText={(s) => setNote(s.slice(0, REPORT_NOTE.max))}
            placeholder={t("note")}
            accessibilityLabel={t("note")}
            maxLength={REPORT_NOTE.max}
            autoFocus
          />
          <Button
            testID="report-send"
            label={t("send")}
            loading={busy}
            disabled={!canSendReport(picked, note)}
            onPress={() => void send(picked)}
          />
        </View>
      ) : null}
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onCancel}
        style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12 }}
      >
        <Text size={13.5} weight={700} tone="muted">
          {t("cancel")}
        </Text>
      </Pressable>
    </View>
  );
}

/** The reasons in their own sheet (the product's flag, a comment's "Signaler"). */
export function ReportSheet({
  open,
  title,
  targetType,
  targetId,
  onClose,
  onDone,
}: {
  open: boolean;
  title: string;
  targetType: ReportTarget;
  targetId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} testID="report-sheet">
      {open ? (
        <ReportReasons
          targetType={targetType}
          targetId={targetId}
          onCancel={onClose}
          onDone={() => {
            onClose();
            onDone();
          }}
        />
      ) : null}
    </Sheet>
  );
}
