/**
 * One fact page on the phone (website `info/components/parts.tsx`): the title, the lead, the line
 * saying it is a demo, "Sur cette page" as a row of chips that scroll to each section, the section
 * cards, then "Les autres pages" and the drawings' footer line (the website's right column, under
 * the page here).
 */
import { router, type Href } from "expo-router";
import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Icon, Kicker, Label, Pill, Screen, ScrollRow, Text, type IconName } from "@/components/ui";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { INFO_PAGES, type InfoPageId } from "../data";
import { factHref, FactLinks } from "./FactLinks";

/** Where each section sits in the page's scroll (its `y`), for "Sur cette page". */
const Positions = createContext<((id: string, y: number) => void) | null>(null);

export function InfoPage({
  page,
  title,
  lead,
  sections = [],
  children,
}: {
  page: InfoPageId;
  title: string;
  lead: string;
  /** The page's sections (`id` + label), for "Sur cette page". */
  sections?: readonly { id: string; label: string }[];
  children: ReactNode;
}) {
  const t = useTranslations("info");
  const tApp = useTranslations("app.info");
  const theme = useTheme();
  const scroll = useRef<ScrollView>(null);
  const positions = useRef(new Map<string, number>());
  const register = useCallback((id: string, y: number) => {
    positions.current.set(id, y);
  }, []);
  const jump = (id: string) => {
    const y = positions.current.get(id);
    if (y !== undefined)
      scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: !theme.reducedMotion });
  };

  return (
    <Screen
      title={title}
      back
      backLabel={tApp("back")}
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingBottom: 0, gap: 0 }}
      testID={`info-${page}`}
    >
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 14, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        <Text size={15} tone="textSoft" lineHeight={23}>
          {lead}
        </Text>
        <View
          testID="info-demo"
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 8,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: theme.radii.strip,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
          }}
        >
          <View style={{ paddingTop: 2 }}>
            <Icon name="info" size={14} tone="muted" />
          </View>
          <Text size={12.5} tone="muted" lineHeight={19} style={{ flex: 1 }}>
            {t("demo")}
          </Text>
        </View>
        {sections.length ? (
          <View style={{ gap: 6 }} testID="info-on-page">
            <Label>{t("side.onPage")}</Label>
            <ScrollRow gap={8} padY={4}>
              {sections.map((s, i) => (
                <Pill
                  key={s.id}
                  testID={`info-jump-${s.id}`}
                  size="sm"
                  label={`${i + 1} · ${s.label}`}
                  onPress={() => jump(s.id)}
                />
              ))}
            </ScrollRow>
          </View>
        ) : null}
        <Positions.Provider value={register}>{children}</Positions.Provider>
        <OtherPages page={page} />
      </ScrollView>
    </Screen>
  );
}

/** "Les autres pages" and the footer line, as the website's right column ends. */
function OtherPages({ page }: { page: InfoPageId }) {
  const t = useTranslations("info");
  const theme = useTheme();
  const { isSignedIn } = useMe();
  return (
    <View style={{ gap: 10, marginTop: 8 }} testID="info-more">
      <View style={{ gap: 2 }}>
        <Label accessibilityRole="header">{t("side.more")}</Label>
        {INFO_PAGES.filter((p) => p !== page).map((p) => (
          <TextLink
            key={p}
            testID={`info-more-${p}`}
            label={t(`links.${p}`)}
            onPress={() => router.push(factHref(p, isSignedIn) as Href)}
          />
        ))}
      </View>
      <View style={{ height: 1, backgroundColor: theme.colors.line2 }} />
      <FactLinks withHow withCopy />
    </View>
  );
}

/** A section card: its kicker, its title, then its facts; it tells the page where it is. */
export function InfoSection({
  id,
  kicker,
  title,
  children,
}: {
  id: string;
  kicker: string;
  title: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const register = useContext(Positions);
  return (
    <View
      testID={id}
      onLayout={(e) => register?.(id, e.nativeEvent.layout.y)}
      style={{
        gap: 4,
        padding: 16,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      <Kicker>{kicker}</Kicker>
      <Text face="display" weight={700} size={19} lineHeight={24} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Facts, one per line, each with its small mark. */
export function FactList({
  items,
  icon = "check",
}: {
  items: readonly { key: string; text: ReactNode }[];
  icon?: IconName;
}) {
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      {items.map((it) => (
        <View key={it.key} style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ paddingTop: 4 }}>
            <Icon name={icon} size={14} strokeWidth={2.4} tone="muted" />
          </View>
          <Text size={14} tone="textSoft" lineHeight={21} style={{ flex: 1 }}>
            {it.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A plain text link ("Déposer une réclamation ›"), 44 px to the finger. */
export function TextLink({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        alignSelf: "flex-start",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text size={13.5} weight={700}>
        {label} ›
      </Text>
    </Pressable>
  );
}
