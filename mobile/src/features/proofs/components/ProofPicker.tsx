/**
 * "Depuis mes preuves" on the phone (the website's `ProofPicker` / `FromLocker`; no drawing): the
 * files of the locker a claim, a reply or a proof of purchase may still take, grouped by purchase,
 * the claim's order first. The same files are sent (no re-upload); once part of a claim a file is
 * no longer offered. A sheet (over a sheet when the form is one).
 */
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, View, type ViewStyle } from "react-native";

import { Button, Icon, Presence, Sheet, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { pickableFiles, type PickableFile } from "../api";
import { TILE_ROW, TILE_WIDTH } from "../data";
import { PICK_MAX } from "../web/data";
import { pickerGroups, purchaseName, togglePick } from "../web/rules";
import { FileFacts, FileThumb, useKindName } from "./parts";

export interface ProofPickerProps {
  open: boolean;
  onClose: () => void;
  /** The files picked (the same evidence: pass their `evidence.id`, no re-upload). */
  onPick: (files: PickableFile[]) => void;
  /** Only these evidence kinds (Vérifier's proof of purchase: `rating_proof_kinds`). */
  kinds?: readonly string[];
  /** Only pictures. */
  images?: boolean;
  /** At most this many at once (1: one file, as a proof of purchase). */
  max?: number;
  /** The claim's order: its purchase comes first. */
  orderId?: string | null;
  /** Evidence ids already in the form (not offered again). */
  exclude?: readonly string[];
}

export function ProofPicker(props: ProofPickerProps) {
  // a fresh pick each time it opens, kept while it closes
  return (
    <Presence open={props.open}>
      <PickerBody {...props} />
    </Presence>
  );
}

function PickerBody({
  onClose,
  onPick,
  kinds,
  images = false,
  max = PICK_MAX,
  orderId = null,
  exclude = [],
}: ProofPickerProps) {
  const t = useTranslations("proofs.picker");
  const format = useFormatter();
  const theme = useTheme();
  const kindName = useKindName();
  const [files, setFiles] = useState<PickableFile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  const kindsKey = (kinds ?? []).join(",");

  useEffect(() => {
    const c = new AbortController();
    pickableFiles({ kinds: kindsKey ? kindsKey.split(",") : undefined, images }, c.signal).then(
      (list) => {
        setFiles(list);
        setFailed(false);
      },
      () => {
        if (!c.signal.aborted) setFailed(true);
      },
    );
    return () => c.abort();
  }, [kindsKey, images, round]);

  const offered = useMemo(
    () => (files ?? []).filter((f) => !exclude.includes(f.evidence.id)),
    [files, exclude],
  );
  const groups = useMemo(() => pickerGroups(offered, orderId), [offered, orderId]);

  const confirm = () => {
    const chosen = offered.filter((f) => picked.includes(f.id));
    if (!chosen.length) return;
    onPick(chosen);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("title")}
      testID="proof-picker"
      footer={
        <Button
          label={t("add", { n: picked.length })}
          size="lg"
          block
          disabled={picked.length === 0}
          onPress={confirm}
          testID="proof-picker-add"
        />
      }
    >
      <Text size={13} tone="muted" lineHeight={19}>
        {t("lead")}
      </Text>
      <View style={{ gap: 16 }}>
        {failed ? (
          <View accessibilityRole="alert" style={{ gap: 10 }}>
            <Text size={13.5} tone="muted">
              {t("failed")}
            </Text>
            <Button
              label={t("retry")}
              size="sm"
              variant="outline"
              onPress={() => setRound((n) => n + 1)}
              style={{ alignSelf: "flex-start" }}
            />
          </View>
        ) : files === null ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActivityIndicator size="small" color={theme.colors.muted} />
            <Text size={13.5} tone="muted">
              {t("loading")}
            </Text>
          </View>
        ) : groups.length === 0 ? (
          <View
            testID="proof-picker-empty"
            style={{
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 16,
              paddingVertical: 22,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
            }}
          >
            <Text size={13.5} tone="muted" align="center" lineHeight={20}>
              {t("empty")}
            </Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={12}
              onPress={() => {
                onClose();
                router.push(ROUTES.proofs as Href);
              }}
            >
              <Text size={13.5} weight={700}>
                {t("openLocker")} ›
              </Text>
            </Pressable>
          </View>
        ) : (
          groups.map((g) => {
            const p = g.files[0]!.purchase;
            const day = p.purchased_on
              ? format.dateTime(new Date(`${p.purchased_on}T12:00:00`), {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              : null;
            return (
              <View key={g.purchaseId} style={{ gap: 8 }}>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 8 }}
                >
                  <Text size={13.5} weight={700}>
                    {purchaseName(p)}
                  </Text>
                  <Text face="mono" size={11.5} tone="faint">
                    {[p.order?.reference, day].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <View style={TILE_ROW}>
                  {g.files.map((f) => {
                    const on = picked.includes(f.id);
                    const name = kindName(f.evidence.kind);
                    return (
                      <Pressable
                        key={f.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        aria-checked={on}
                        accessibilityLabel={t("pickAria", { name })}
                        onPress={() =>
                          setPicked((x) =>
                            max === 1 ? (on ? [] : [f.id]) : togglePick(x, f.id, max),
                          )
                        }
                        testID="proof-pick"
                        style={{
                          width: TILE_WIDTH,
                          overflow: "hidden",
                          borderRadius: theme.radii.md,
                          borderWidth: on ? 2 : 1,
                          borderColor: on ? theme.colors.text : theme.colors.line,
                          backgroundColor: theme.colors.panel,
                        }}
                      >
                        <View>
                          <FileThumb file={f} height={88} />
                          <View
                            style={{
                              position: "absolute",
                              end: 6,
                              top: 6,
                              width: 22,
                              height: 22,
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: theme.radii.xs,
                              backgroundColor: on ? theme.colors.text : theme.colors.screen,
                            }}
                          >
                            {on ? <Icon name="check" size={12} tone="bg" strokeWidth={3} /> : null}
                          </View>
                        </View>
                        <View
                          style={{
                            gap: 4,
                            paddingHorizontal: 10,
                            paddingTop: 6,
                            paddingBottom: 10,
                          }}
                        >
                          <Text size={12.5} weight={700} numberOfLines={1}>
                            {name}
                          </Text>
                          <FileFacts file={f} linkClaim={false} />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })
        )}
      </View>
    </Sheet>
  );
}

/** The "Depuis mes preuves" button and its sheet, for a form that takes evidence. */
export function FromLocker({
  label,
  style,
  ...picker
}: Omit<ProofPickerProps, "open" | "onClose"> & {
  label?: string;
  style?: ViewStyle;
}) {
  const t = useTranslations("proofs.picker");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        label={label ?? t("button")}
        icon="bookmark"
        variant="outline"
        size="sm"
        onPress={() => setOpen(true)}
        style={style}
        testID="from-locker"
      />
      <ProofPicker {...picker} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
