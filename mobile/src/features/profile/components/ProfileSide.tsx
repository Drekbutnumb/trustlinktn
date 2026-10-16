import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Card, Divider, Icon, ListRow, SwitchRow, Text, useToast } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES, storeHref } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import { initials, lookedKey, matrixRows, shortcutHref } from "../phone";
import { replayTour, saveProfile, type MyProfile, type RecordView } from "../web/api";
import { HOME_TOUR, SHORTCUTS, type Eye } from "../web/data";

type Switches = { show_finished_orders?: boolean; show_governorate?: boolean };
const SWITCHES = ["show_finished_orders", "show_governorate"] as const;

/**
 * Her side of the profile (drawing profile-desktop), under her record on the phone: "Qui voit quoi"
 * with her two switches, "Qui a regardé" (every store that saw her record, her phone or her
 * address, and why: the whole list, a page at a time), and her shortcuts with "Relancer la visite"
 * of the home.
 */
export function OwnerSide({
  eye,
  mine,
  onSaved,
  views,
  viewsMore = false,
  onMoreViews,
  stx,
}: {
  eye: Eye;
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  views: RecordView[];
  /** More of "Qui a regardé" to read (`next_cursor`). */
  viewsMore?: boolean;
  onMoreViews?: () => Promise<void>;
  /** The tint as text. */
  stx: keyof ThemeColors;
}) {
  const t = useTranslations("profile.side");
  const tProfile = useTranslations("profile");
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const sw = ((mine as { switches?: Switches } | null)?.switches ?? {}) as Switches;
  const [busy, setBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [tour, setTour] = useState<"idle" | "busy" | "failed">("idle");
  const flip = async (key: (typeof SWITCHES)[number]) => {
    setBusy(true);
    try {
      onSaved(await saveProfile({ switches: { [key]: !sw[key] } }));
    } catch {
      toast.show(tProfile("saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }} testID="profile-side">
      <Card style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text caps size={10.5} weight={700} tone={stx} style={{ flex: 1 }}>
            {t("whoK")}
          </Text>
          <Text size={11} tone="faint">
            {t("whoSub")}
          </Text>
        </View>
        <View style={{ marginTop: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 6 }}>
            <View style={{ flex: 1 }} />
            {(["public", "store", "you"] as const).map((h) => (
              <Text
                key={h}
                face="mono"
                size={9}
                tone="faint"
                align="center"
                style={{ width: 42, letterSpacing: 0.7, textTransform: "uppercase" }}
              >
                {t(`cols.${h}`)}
              </Text>
            ))}
          </View>
          {matrixRows(!!sw.show_finished_orders).map((m) => (
            <View
              key={m.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderTopWidth: 1,
                borderTopColor: theme.colors.line2,
                paddingVertical: 8,
              }}
            >
              <Text size={12.5} lineHeight={17} style={{ flex: 1, paddingEnd: 6 }}>
                {t(`matrix.${m.key}` as "matrix.profile")}
              </Text>
              {m.cells.map((on, i) => (
                <View key={i} style={{ width: 42, alignItems: "center" }}>
                  <View
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      borderWidth: on ? 0 : 1.5,
                      borderColor: theme.colors.lineHi,
                      backgroundColor: on ? theme.colors.green : "transparent",
                    }}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>
        <Text size={11.5} tone="faint" lineHeight={17} style={{ marginTop: 8 }}>
          {t("matrixNote")}
        </Text>
        {SWITCHES.map((k) => (
          <View
            key={k}
            testID={`switch-${k}`}
            style={{ marginTop: 6, borderTopWidth: 1, borderTopColor: theme.colors.line2 }}
          >
            <SwitchRow
              label={t(`switches.${k}.k`)}
              hint={t(`switches.${k}.sub`)}
              value={!!sw[k]}
              disabled={busy || !mine}
              onChange={() => void flip(k)}
            />
          </View>
        ))}
      </Card>

      {eye === "me" ? (
        <Card style={{ paddingHorizontal: 16, paddingVertical: 14 }} testID="who-looked">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text caps size={10.5} weight={700} tone="faint" style={{ flex: 1 }}>
              {t("lookedK")}
            </Text>
            <Lock label={t("lookedAll")} />
          </View>
          {views.length === 0 ? (
            <Text size={12.5} tone="muted" style={{ marginTop: 8 }}>
              {t("lookedNone")}
            </Text>
          ) : (
            <View style={{ marginTop: 6 }}>
              {views.map((v, i) => {
                const store = ((v as { store?: { name?: string; slug?: string | null } }).store ??
                  {}) as {
                  name?: string;
                  slug?: string | null;
                };
                const ref = (v as { order_reference?: string | null }).order_reference;
                return (
                  <View
                    key={(v as { id?: string }).id ?? i}
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 10,
                      paddingVertical: 9,
                      borderTopWidth: i === 0 ? 0 : 1,
                      borderTopColor: theme.colors.line2,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: theme.radii.md,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: theme.colors.panel2,
                      }}
                    >
                      <Text face="display" weight={700} size={11} tone="avatarText">
                        {initials(store.name)}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text size={12.5} lineHeight={18}>
                        {store.slug ? (
                          <Text
                            size={12.5}
                            weight={700}
                            accessibilityRole="link"
                            onPress={() => router.push(storeHref(store.slug!) as Href)}
                            style={{ textDecorationLine: "underline" }}
                          >
                            {store.name}
                          </Text>
                        ) : (
                          <Text size={12.5} weight={700}>
                            {store.name}
                          </Text>
                        )}{" "}
                        {t(`why.${lookedKey(v as { what?: string; why?: string })}` as "why.order")}
                      </Text>
                      <Text face="mono" size={10.5} tone="faint">
                        {format.dateTime(new Date((v as { at: string }).at), {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {ref ? ` · ${ref}` : ""}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          {viewsMore && onMoreViews ? (
            <Pressable
              testID="who-looked-more"
              accessibilityRole="button"
              disabled={moreBusy}
              onPress={() => {
                setMoreBusy(true);
                void onMoreViews().finally(() => setMoreBusy(false));
              }}
              style={{ minHeight: 44, justifyContent: "center", opacity: moreBusy ? 0.6 : 1 }}
            >
              <Text size={12.5} weight={700}>
                {t(moreBusy ? "lookedLoading" : "lookedMore")} ›
              </Text>
            </Pressable>
          ) : null}
          <Text size={11.5} tone="muted" style={{ marginTop: 8 }}>
            {t("lookedNote")}
          </Text>
        </Card>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text caps size={10.5} weight={700} tone="faint">
          {t("shortsK")}
        </Text>
        <Card padded={false}>
          {SHORTCUTS.map((s, i) => (
            <View key={s.key}>
              {i > 0 ? <Divider inset={44} /> : null}
              <ListRow
                testID={`shortcut-${s.key}`}
                icon={s.icon}
                title={t(`shorts.${s.key}`)}
                onPress={() => router.push(shortcutHref(s.key) as Href)}
              />
            </View>
          ))}
          <Divider inset={44} />
          {/* the home's tour (home-desktop: "vous pouvez la relancer depuis le profil") */}
          <ListRow
            testID="replay-tour"
            icon="reset"
            title={t("tour.k")}
            subtitle={t(tour === "failed" ? "tour.failed" : "tour.sub")}
            onPress={() => {
              if (tour === "busy") return;
              setTour("busy");
              replayTour(HOME_TOUR).then(
                () => {
                  setTour("idle");
                  router.push(ROUTES.home as Href);
                },
                () => setTour("failed"),
              );
            }}
          />
        </Card>
      </View>
    </View>
  );
}

/**
 * A store's side inside a confirmed order with her: that order, and "Un problème avec cette
 * commande ?". Their two actions sit in the screen's footer (`StoreOrderActions`).
 */
export function StoreOrderSide({ reference }: { reference: string }) {
  const t = useTranslations("profile.side");
  return (
    <View style={{ gap: 12 }} testID="profile-side">
      <Card style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
        <Text caps size={10.5} weight={700} tone="faint">
          {t("yourOrder")}
        </Text>
        <Text face="mono" weight={700} size={15} style={{ marginTop: 6 }}>
          {reference}
        </Text>
      </Card>
      <Card style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
        <Text caps size={10.5} weight={700} tone="faint">
          {t("problemK")}
        </Text>
        <Text size={13} tone="muted" style={{ marginTop: 6 }}>
          {t("problemText")}
        </Text>
      </Card>
    </View>
  );
}

function Lock({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 20,
        paddingHorizontal: 7,
        borderRadius: theme.radii.xs,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <Icon name="padlock" size={10} tone="faint" />
      <Text face="mono" size={9.5} weight={700} tone="faint">
        {label}
      </Text>
    </View>
  );
}
