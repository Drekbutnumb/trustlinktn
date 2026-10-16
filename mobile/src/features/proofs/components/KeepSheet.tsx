/**
 * "Ajouter un achat" / "Ajouter des fichiers" / "Garder une preuve" on the phone (the website's
 * `KeepDialog`; no drawing): files from the camera, the gallery or the phone's files (a PDF), each
 * sent at once with the chosen kind (the reference's kinds, the usual ones first), then kept with
 * one call; for a purchase outside the platform, the store link, what was bought, the day and a
 * private note. Mounted only while open: each opening starts fresh.
 */
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import {
  Button,
  DateSheet,
  Icon,
  IconButton,
  type IconName,
  Input,
  Pill,
  Presence,
  Sheet,
  Text,
} from "@/components/ui";
import {
  ApiError,
  EVIDENCE_ACCEPT,
  pickDocuments,
  pickFiles,
  toApiError,
  useReference,
  type PickedAsset,
} from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  createPurchase,
  keepFiles,
  prepareFile,
  sendKeptFile,
  type Purchase,
  type Side,
} from "../api";
import { KEEP_SOURCES } from "../data";
import { canKeep, keepWordOf, kindsInOrder, tunisToday } from "../logic";
import { useProofsReference } from "../web/hooks/useProofsReference";
import { useKindName } from "./parts";

/** Where the files go: a purchase of the locker, an order of the account, or a new purchase. */
export type KeepTarget =
  { purchaseId: string } | { orderId: string; side: Side } | { outside: true };

interface Sent {
  key: string;
  name: string;
  kind: string;
  status: "sending" | "ready" | "failed";
  evidenceId: string | null;
  error: string | null;
}

export function KeepSheet(props: {
  open: boolean;
  onClose: () => void;
  target: KeepTarget;
  onKept: (purchase: Purchase) => void;
}) {
  // a fresh form each time it opens, kept while it closes
  return (
    <Presence open={props.open}>
      <KeepBody {...props} />
    </Presence>
  );
}

function KeepBody({
  onClose,
  target,
  onKept,
}: {
  onClose: () => void;
  target: KeepTarget;
  onKept: (purchase: Purchase) => void;
}) {
  const t = useTranslations("proofs.keep");
  const tApp = useTranslations("app.proofs.keep");
  const errorWords = useTranslations("errors.codes");
  const format = useFormatter();
  const theme = useTheme();
  const reference = useReference();
  const ref = useProofsReference();
  const kindName = useKindName();
  const outside = "outside" in target;
  const [today] = useState(() => tunisToday());

  const kinds = useMemo(() => kindsInOrder(ref?.kinds), [ref]);
  const [kind, setKind] = useState<string | null>(null);
  const chosen = kind && kinds.includes(kind) ? kind : kinds[0]!;
  const [sent, setSent] = useState<Sent[]>([]);
  const [store, setStore] = useState("");
  const [day, setDay] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const words = (code: string) => {
    const w = keepWordOf(code, (c) => errorWords.has(c as never));
    if (w.from === "keep") return t(`errors.${w.key}` as "errors.generic");
    if (w.from === "codes") return errorWords(w.key as never);
    return t("errors.generic");
  };

  const add = async (assets: readonly PickedAsset[]) => {
    for (const asset of assets) {
      const key = `f${++seq.current}`;
      const name = asset.fileName ?? asset.uri.split("/").pop() ?? "file";
      const fileKind = chosen;
      let prepared;
      try {
        prepared = await prepareFile(asset, reference.data?.limits);
      } catch {
        prepared = null;
      }
      if (!prepared || prepared.problem) {
        const code = prepared?.problem ?? "evidence_invalid";
        setSent((s) => [
          ...s,
          { key, name, kind: fileKind, status: "failed", evidenceId: null, error: words(code) },
        ]);
        continue;
      }
      setSent((s) => [
        ...s,
        { key, name, kind: fileKind, status: "sending", evidenceId: null, error: null },
      ]);
      try {
        const ev = await sendKeptFile(prepared.source, fileKind);
        setSent((s) =>
          s.map((x) => (x.key === key ? { ...x, status: "ready", evidenceId: ev.id } : x)),
        );
      } catch (e) {
        const code = toApiError(e).code;
        setSent((s) =>
          s.map((x) => (x.key === key ? { ...x, status: "failed", error: words(code) } : x)),
        );
      }
    }
  };

  const pick = async (from: "camera" | "gallery" | "file") => {
    if (picking) return;
    setPicking(true);
    setError(null);
    try {
      const assets =
        from === "file"
          ? await pickDocuments({ types: EVIDENCE_ACCEPT, multiple: true })
          : from === "camera"
            ? await pickFiles({ camera: true })
            : await pickFiles({ multiple: true, videos: true });
      if (assets.length) await add(assets);
    } catch {
      setError(t("errors.generic"));
    } finally {
      setPicking(false);
    }
  };

  const ready = sent.filter((s) => s.status === "ready" && s.evidenceId).map((s) => s.evidenceId!);
  const sending = sent.some((s) => s.status === "sending");
  const can = canKeep({ outside, store, label, ready: ready.length, sending });

  const save = async () => {
    if (!can || saving) return;
    setSaving(true);
    setError(null);
    try {
      const purchase =
        "purchaseId" in target
          ? await keepFiles(target.purchaseId, ready)
          : "orderId" in target
            ? await createPurchase({
                order_id: target.orderId,
                side: target.side,
                evidence_ids: ready,
              })
            : await createPurchase({
                side: "buyer",
                store_url: store.trim() || null,
                purchased_on: day || null,
                label: label.trim() || null,
                note: note.trim() || null,
                evidence_ids: ready,
              });
      onKept(purchase);
      onClose();
    } catch (e) {
      setError(words(e instanceof ApiError ? e.code : "network_error"));
    } finally {
      setSaving(false);
    }
  };

  const dayText = day
    ? format.dateTime(new Date(`${day}T12:00:00`), {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : tApp("dayPick");

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(outside ? "titleNew" : "orderId" in target ? "titleOrder" : "titleFiles")}
      testID="keep-window"
      footer={
        <Button
          label={saving ? t("saving") : t("save")}
          size="lg"
          block
          disabled={!can}
          loading={saving}
          onPress={() => void save()}
          testID="keep-save"
        />
      }
    >
      <Text size={13.5} tone="textSoft" lineHeight={20}>
        {t("lead")}
      </Text>

      {outside ? (
        <View style={{ gap: 12 }}>
          <Input
            label={t("store")}
            hint={t("storeHint")}
            value={store}
            onChangeText={setStore}
            placeholder={t("storePh")}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={500}
            mono
            testID="keep-store"
          />
          <Input
            label={t("label")}
            value={label}
            onChangeText={setLabel}
            placeholder={t("labelPh")}
            maxLength={ref?.label_max_chars ?? 120}
            testID="keep-label"
          />
          <View style={{ gap: 6 }}>
            <Text size={13} weight={600} tone="muted">
              {t("day")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t("day")} · ${dayText}`}
              onPress={() => setDayOpen(true)}
              testID="keep-day"
              style={({ pressed }) => ({
                minHeight: 48,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 14,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
                backgroundColor: theme.colors.input,
              })}
            >
              <Icon name="calendar" size={16} tone="muted" />
              <Text size={15} style={{ flex: 1 }}>
                {dayText}
              </Text>
              <Icon name="chevronDown" size={14} tone="muted" />
            </Pressable>
          </View>
          <Input
            label={t("note")}
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={ref?.note_max_chars ?? 1000}
            style={{ minHeight: 72 }}
          />
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text size={13} weight={700}>
          {t("kindK")}
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("kindK")}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
        >
          {kinds.map((code) => (
            <Pill
              key={code}
              role="radio"
              size="sm"
              label={kindName(code)}
              on={code === chosen}
              onPress={() => setKind(code)}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {KEEP_SOURCES.map((s) => (
            <SourceButton
              key={s.key}
              icon={s.icon}
              label={tApp(s.key)}
              disabled={picking}
              onPress={() => void pick(s.key)}
              testID={s.key === "file" ? "keep-file" : `keep-${s.key}`}
            />
          ))}
        </View>
        <Text size={12} tone="faint">
          {t("dropHint")}
        </Text>
      </View>

      {sent.length ? (
        <View style={{ gap: 6 }} testID="keep-files">
          {sent.map((s) => (
            <View
              key={s.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingStart: 12,
                paddingEnd: 4,
                minHeight: 44,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              {s.status === "sending" ? (
                <ActivityIndicator size="small" color={theme.colors.muted} />
              ) : (
                <Icon
                  name={s.status === "ready" ? "check" : "alert"}
                  size={14}
                  strokeWidth={2.6}
                  tone={s.status === "ready" ? "green" : "redText"}
                />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text face="mono" size={12.5} numberOfLines={1}>
                  {s.name}
                </Text>
                <Text size={12} tone={s.error ? "redText" : "muted"}>
                  {s.error ?? (s.status === "sending" ? t("uploading") : kindName(s.kind))}
                </Text>
              </View>
              <IconButton
                icon="close"
                iconSize={12}
                tone="muted"
                label={t("removeAria", { name: s.name })}
                onPress={() => setSent((all) => all.filter((x) => x.key !== s.key))}
              />
            </View>
          ))}
        </View>
      ) : null}

      {outside && !store.trim() && !label.trim() ? (
        <Text size={12} tone="faint">
          {t("needOne")}
        </Text>
      ) : null}
      {ref ? (
        <Text size={12} tone="faint">
          {t("limit", { n: format.number(ref.files_per_purchase) })}
        </Text>
      ) : null}
      {error ? (
        <Text size={13.5} tone="redText" accessibilityRole="alert" testID="keep-error">
          {error}
        </Text>
      ) : null}

      {dayOpen ? (
        <DateSheet
          open
          onClose={() => setDayOpen(false)}
          value={day}
          today={today}
          max={today}
          onPick={(v) => {
            setDay(v);
            setDayOpen(false);
          }}
          title={t("day")}
          labels={{
            today: tApp("today"),
            yesterday: tApp("yesterday"),
            prevMonth: tApp("prevMonth"),
            nextMonth: tApp("nextMonth"),
          }}
        />
      ) : null}
    </Sheet>
  );
}

function SourceButton({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        gap: 6,
        minHeight: 64,
        paddingVertical: 10,
        paddingHorizontal: 6,
        borderWidth: 1,
        borderStyle: "dashed",
        borderRadius: theme.radii.strip,
        borderColor: theme.colors.lineHi,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        opacity: disabled ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={18} />
      <Text size={12.5} weight={700} align="center">
        {label}
      </Text>
    </Pressable>
  );
}
