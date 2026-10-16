import { useState } from "react";
import { ScrollView, Share, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ProductPhoto } from "@/components/brand";
import { Button, Text, tick, Window } from "@/components/ui";
import { PackRecorder } from "@/features/proofs";
import { pickFiles, toUploadSource, uploadEvidence } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { carrierTakes, labelText, nameOf } from "../../logic";
import { setParcelPhoto, storeAction, type BoardItem } from "../../orders/api";
import { Bar, CheckBox } from "../parts";

type Shot = "busy" | "ok" | "failed";

/**
 * "Mode préparation" (the website's PackMode): today's parcels in big on the whole screen; ticked
 * when packed, the photo before shipping taken with the camera (private evidence kept with the
 * order), the label shared to print, the packing video filmed in the app ("Filmer l'emballage",
 * the proof locker's recorder), then the shipments of what is packed.
 */
export function PackMode({
  open,
  items,
  onClose,
  onDone,
}: {
  open: boolean;
  items: BoardItem[];
  onClose: () => void;
  onDone: () => void;
}) {
  const theme = useTheme();
  // a full-screen window: it rises over the board and goes back down (the kit's Window)
  return (
    <Window
      open={open}
      onClose={onClose}
      kind="screen"
      style={{ backgroundColor: theme.colors.bg }}
    >
      {open ? <Pack items={items} onClose={onClose} onDone={onDone} /> : null}
    </Window>
  );
}

function Pack({
  items,
  onClose,
  onDone,
}: {
  items: BoardItem[];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("orders.board");
  const lang = useLocale();
  const theme = useTheme();
  const [packed, setPacked] = useState<string[]>([]);
  const [shots, setShots] = useState<Record<string, Shot>>({});
  const [busy, setBusy] = useState(false);
  // only what a carrier takes is shipped; a pickup or own delivery is handed over from its card
  const toShip = items.filter((o) => packed.includes(o.id) && carrierTakes(o)).map((o) => o.id);
  const n = toShip.length;
  const cash = (total: string) => t("label.cash", { total: formatDinars(total, lang) });

  const photo = async (id: string) => {
    const [asset] = await pickFiles({ camera: true });
    if (!asset) return;
    setShots((s) => ({ ...s, [id]: "busy" }));
    try {
      const ev = await uploadEvidence(await toUploadSource(asset), { kind: "other" });
      await setParcelPhoto(id, ev.id);
      setShots((s) => ({ ...s, [id]: "ok" }));
    } catch {
      setShots((s) => ({ ...s, [id]: "failed" }));
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.bg }} testID="pack-mode">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text caps size={10.5} tone="redText">
              {t("pack.k")}
            </Text>
            <Text face="display" weight={700} size={28} lineHeight={32} accessibilityRole="header">
              {items.length
                ? t("pack.say", { n: packed.length, total: items.length })
                : t("pack.nothing")}
            </Text>
          </View>
          <Button label={t("pack.close")} variant="outline" onPress={onClose} />
        </View>
        <Bar ratio={items.length ? n / items.length : 0} />
        {items.length === 0 ? (
          <View
            style={{
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
              borderRadius: theme.radii.tile,
              paddingVertical: 40,
              paddingHorizontal: 20,
            }}
          >
            <Text tone="muted" size={16} align="center">
              {t("pack.empty")}
            </Text>
          </View>
        ) : (
          items.map((o) => {
            const on = packed.includes(o.id);
            const shot = o.parcel_photo || shots[o.id] === "ok";
            return (
              <View
                key={o.id}
                testID="pack-row"
                style={{
                  borderWidth: 1,
                  borderColor: on ? theme.colors.okLine : theme.colors.line,
                  borderRadius: theme.radii.tile,
                  backgroundColor: theme.colors.panel,
                  padding: 14,
                  gap: 12,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <CheckBox
                    size={44}
                    done
                    on={on}
                    label={t("pack.tick", { ref: o.reference })}
                    onChange={(next) => {
                      tick();
                      setPacked((p) => (next ? [...p, o.id] : p.filter((x) => x !== o.id)));
                    }}
                  />
                  <ProductPhoto
                    url={o.lines_summary?.photo?.url ?? null}
                    seed={o.id}
                    category={null}
                    size={72}
                    iconSize={26}
                    radius={theme.radii.tile}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text face="mono" size={12} tone="faint">
                      {o.reference}
                    </Text>
                    <Text face="display" weight={700} size={20} lineHeight={24} numberOfLines={2}>
                      {o.lines_summary?.first_name ?? o.reference}
                    </Text>
                    <Text size={13.5} tone="muted">
                      {o.governorate ? nameOf(o.governorate.name, lang) : (o.city ?? "")} ·{" "}
                      {t("pack.toCollect", { total: formatDinars(o.total, lang) })}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button
                    label={
                      shot
                        ? t("pack.photoKept")
                        : shots[o.id] === "failed"
                          ? t("pack.photoFailed")
                          : t("pack.photo")
                    }
                    variant="outline"
                    icon="image"
                    loading={shots[o.id] === "busy"}
                    style={{ flex: 1 }}
                    testID="pack-photo"
                    onPress={() => void photo(o.id)}
                  />
                  <Button
                    label={t("pack.label")}
                    variant="outline"
                    icon="share"
                    style={{ flex: 1 }}
                    onPress={() =>
                      void Share.share({ title: t("label.title"), message: labelText([o], cash) })
                    }
                  />
                </View>
                {/* the packing video filmed here, kept private with the order (the proof locker) */}
                <PackRecorder
                  orderId={o.id}
                  reference={o.reference}
                  style={{ alignSelf: "stretch" }}
                />
              </View>
            );
          })
        )}
        <Text size={13.5} tone="muted">
          {t("pack.note")}
        </Text>
      </ScrollView>
      <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line,
          backgroundColor: theme.colors.paper,
        }}
      >
        <Button
          label={t("pack.ship", { n })}
          size="lg"
          block
          disabled={busy || n === 0}
          loading={busy}
          testID="pack-ship"
          onPress={async () => {
            setBusy(true);
            await Promise.all(toShip.map((id) => storeAction(id, "ship").catch(() => undefined)));
            setBusy(false);
            onDone();
            onClose();
          }}
        />
      </View>
    </SafeAreaView>
  );
}
