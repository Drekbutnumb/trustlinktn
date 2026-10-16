/**
 * Small pieces the communities' screens share (the website's `home.module.css` classes and the
 * post page's `parts.tsx`, on the phone): the author's mark, the flat action button, the tag chip,
 * a picture with its full-screen view, a menu as a bottom sheet. The pills, the section labels, the
 * shared product and the haptic tick come from the kit and the brand pieces.
 */
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, OutlineChip, Sheet, Text, Window, type IconName } from "@/components/ui";
import { apiOrigin, webOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absoluteUrl, initials, postWebUrl } from "../data";
import { agoOf as cardAgoOf } from "../home/rules";
import { agoOf as pageAgoOf } from "../post/rules";

/** A picture's address (relative URLs are the API's). */
export function pictureUri(url: string | null | undefined): string | null {
  return absoluteUrl(url, apiOrigin());
}

/* ---------------------------------------------------------------- times */

/** A feed card's time: "il y a 12 min", "hier", then a date (website home PostCard). */
export function useCardAgo() {
  const t = useTranslations("home.post.ago");
  const format = useFormatter();
  return (at: string, now: Date) => {
    const a = cardAgoOf(at, now);
    if (a.key === "date")
      return format.dateTime(a.values.date, { day: "2-digit", month: "2-digit" });
    if (a.key === "minutes" || a.key === "hours") return t(a.key, a.values);
    return t(a.key);
  };
}

/** The post page's time: "il y a 35 min", "il y a 3 j", then a date (website post `useAgo`). */
export function usePageAgo() {
  const t = useTranslations("post.ago");
  const format = useFormatter();
  return (at: string, now: number) => {
    const a = pageAgoOf(at, now);
    if (a.key === "now") return t("now");
    if (a.key === "date") return format.dateTime(a.values.date, { day: "numeric", month: "short" });
    return t(a.key, a.values);
  };
}

/* ---------------------------------------------------------------- share */

/**
 * "Partager": the phone's share sheet with the post's website address; where there is none (the
 * browser preview), the link is copied. Resolves "copied" when it was copied.
 */
export async function sharePost(id: string, title: string): Promise<"shared" | "copied" | "none"> {
  const url = postWebUrl(webOrigin(), id);
  try {
    const out = await Share.share(
      Platform.OS === "ios" ? { url, message: title } : { message: `${title}\n${url}` },
    );
    return out.action === Share.dismissedAction ? "none" : "shared";
  } catch {
    await Clipboard.setStringAsync(url).catch(() => undefined);
    return "copied";
  }
}

/** "Copier le lien". */
export async function copyPostLink(id: string): Promise<void> {
  await Clipboard.setStringAsync(postWebUrl(webOrigin(), id));
}

/* ---------------------------------------------------------------- the author's mark */

/** A store as a rounded tile with two letters, a member as a circle with one; the reader in red. */
export function Mark({
  name,
  store = false,
  me = false,
  size = 38,
  ring,
}: {
  name: string;
  store?: boolean;
  me?: boolean;
  size?: number;
  /** The post page's outline (seller / buyer colour). */
  ring?: keyof ThemeColors;
}) {
  const t = useTheme();
  const letters = store ? name.replace(/^@/, "").slice(0, 2).toUpperCase() : initials(name);
  const body = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: store ? t.radii.tile : size / 2,
        backgroundColor: me ? t.colors.red : store ? t.colors.panel2 : t.colors.input,
        borderWidth: store || me ? 0 : 1,
        borderColor: t.colors.line,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        face="display"
        weight={700}
        size={Math.round(size * 0.36)}
        tone={me ? "onRed" : store ? "avatarText" : "text"}
      >
        {letters}
      </Text>
    </View>
  );
  if (!ring) return body;
  return (
    <View
      style={{
        padding: 2,
        borderRadius: store ? t.radii.tile + 3 : size,
        borderWidth: 1.5,
        borderColor: t.colors[ring],
      }}
    >
      {body}
    </View>
  );
}

/* ---------------------------------------------------------------- buttons */

/** The website's `.flat` action (an icon and a word, no border): 44 px to tap. */
export function FlatAction({
  icon,
  label,
  on = false,
  onTone = "text",
  disabled = false,
  onPress,
  testID,
}: {
  icon?: IconName;
  label: string;
  on?: boolean;
  onTone?: keyof ThemeColors;
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      aria-selected={on}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 36,
        paddingHorizontal: 10,
        borderRadius: t.radii.pill,
        backgroundColor: pressed || on ? t.colors.panel2 : "transparent",
        opacity: disabled ? 0.6 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={15} tone={on ? onTone : "muted"} /> : null}
      <Text size={13} weight={700} tone={on ? onTone : "muted"} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** How the post page's small chips after a name look (website post `Chip`): words and border. */
const TAG_LOOK = {
  warn: { fg: "warnText", border: "warnText" },
  seller: { fg: "seller", border: "seller" },
  red: { fg: "redText", border: "red" },
  ok: { fg: "green", border: "okLine" },
  plain: { fg: "muted", border: "line" },
} as const satisfies Record<string, { fg: keyof ThemeColors; border: keyof ThemeColors }>;

/** The post page's small chips after a name: the kit's outlined chip in the role's colour. */
export function Tag({ tone, label }: { tone: keyof typeof TAG_LOOK; label: string }) {
  return (
    <OutlineChip size="sm" label={label} tone={TAG_LOOK[tone].fg} border={TAG_LOOK[tone].border} />
  );
}

/* ---------------------------------------------------------------- pictures */

/** A picture of a post or a reply; a tap opens it full screen. */
export function Picture({
  url,
  masked = false,
  width = 120,
  height = 88,
}: {
  url: string | null | undefined;
  masked?: boolean;
  width?: number | "100%";
  height?: number;
}) {
  const t = useTheme();
  const tr = useTranslations("post");
  const tc = useTranslations("common.actions");
  const [open, setOpen] = useState(false);
  const uri = pictureUri(url);
  const insets = useSafeAreaInsets();
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        disabled={!uri}
        onPress={() => setOpen(true)}
        style={{
          width,
          height,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: t.colors.line,
          backgroundColor: t.colors.panel2,
          overflow: "hidden",
        }}
      >
        {uri ? (
          <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
        ) : null}
        {masked ? (
          <View
            style={{
              position: "absolute",
              start: 0,
              end: 0,
              bottom: 0,
              paddingVertical: 2,
              backgroundColor: t.colors.bg,
              opacity: 0.85,
            }}
          >
            <Text size={11} weight={700} align="center">
              {tr("maskedPicture")}
            </Text>
          </View>
        ) : null}
      </Pressable>
      {uri ? (
        // the picture on the whole screen: it fades in from slightly smaller (the kit's Window)
        <Window
          open={open}
          onClose={() => setOpen(false)}
          kind="photo"
          style={{ backgroundColor: t.colors.bg }}
        >
          <View style={{ flex: 1 }}>
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tc("close")}
              onPress={() => setOpen(false)}
              hitSlop={8}
              style={{
                position: "absolute",
                top: insets.top + 10,
                end: 14,
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.colors.panel,
                borderWidth: 1,
                borderColor: t.colors.lineHi,
              }}
            >
              <Icon name="close" size={18} />
            </Pressable>
          </View>
        </Window>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- menus */

export interface MenuItem {
  key: string;
  label: string;
  icon?: IconName;
  onPress: () => void;
  /** A small label above the first row of a group (the website's "Actions de l'animateur"). */
  group?: string;
  /** A row that removes something ("Oui, supprimer"). */
  danger?: boolean;
  testID?: string;
}

/**
 * The website's "…" menus, as a bottom sheet: a line of explanation, then one row per choice (a
 * group's rows under its small label).
 */
export function MenuSheet({
  open,
  onClose,
  title,
  note,
  items,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  note?: string;
  items: readonly MenuItem[];
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Sheet open={open} onClose={onClose} title={title} testID={testID}>
      {note ? (
        <Text tone="muted" size={13.5}>
          {note}
        </Text>
      ) : null}
      <View style={{ marginHorizontal: -6 }}>
        {items.map((item, i) => (
          <View key={item.key}>
            {item.group && item.group !== items[i - 1]?.group ? (
              <View
                style={{
                  marginTop: 6,
                  paddingTop: 10,
                  paddingBottom: 4,
                  paddingHorizontal: 10,
                  borderTopWidth: 1,
                  borderTopColor: t.colors.line2,
                }}
              >
                <Text caps size={10.5} weight={600} tone="faint">
                  {item.group}
                </Text>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              testID={item.testID ?? `menu-${item.key}`}
              onPress={item.onPress}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 50,
                paddingHorizontal: 10,
                borderRadius: t.radii.md,
                backgroundColor: pressed ? t.colors.panel2 : "transparent",
              })}
            >
              {item.icon ? (
                <Icon name={item.icon} size={17} tone={item.danger ? "redText" : "muted"} />
              ) : null}
              <Text
                weight={600}
                size={15}
                tone={item.danger ? "redText" : "text"}
                style={{ flex: 1 }}
              >
                {item.label}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/**
 * A plain dashed note (a hidden post, a hidden answer, a deleted reply, "no longer in your feed"),
 * with its one action when there is one ("Annuler le masquage", "Annuler") and a line under it.
 */
export function DashedNote({
  children,
  icon,
  action,
  below,
  testID,
}: {
  children: ReactNode;
  icon?: IconName;
  action?: { label: string; onPress: () => void; testID?: string };
  below?: string | null;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        gap: 4,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.line,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {icon ? <Icon name={icon} size={14} tone="muted" /> : null}
        <Text size={13} tone="muted" style={{ flex: 1 }}>
          {children}
        </Text>
        {action ? (
          <Pressable
            testID={action.testID}
            accessibilityRole="button"
            onPress={action.onPress}
            hitSlop={10}
            style={{ minHeight: 32, justifyContent: "center" }}
          >
            <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {below ? (
        <Text size={12.5} tone="muted" accessibilityRole="alert">
          {below}
        </Text>
      ) : null}
    </View>
  );
}
