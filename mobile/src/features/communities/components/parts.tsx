/**
 * Small pieces the communities' screens share (the website's `home.module.css` classes and the
 * post page's `parts.tsx`, on the phone): the author's mark, the flat action button, the community
 * pill, the tag chip, a picture with its full-screen view, a menu as a bottom sheet, the haptic tick.
 */
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { Modal, Platform, Pressable, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, Sheet, Text, type IconName } from "@/components/ui";
import { apiOrigin, webOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absoluteUrl, initials, postWebUrl } from "../data";
import { agoOf as cardAgoOf } from "../home/rules";
import { agoOf as pageAgoOf } from "../post/rules";

/** A light tick on a toggle (Utile, Enregistrer, a pill); nothing in the browser preview. */
export function tick(): void {
  if (Platform.OS !== "web") void Haptics.selectionAsync();
}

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
      accessibilityState={{ selected: on, disabled }}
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

/** The website's `.pill` (a community, a subject, a sort): filled when picked. */
export function Pill({
  label,
  count,
  on = false,
  onPress,
  size = "md",
  testID,
}: {
  label: string;
  count?: number;
  on?: boolean;
  onPress: () => void;
  size?: "sm" | "md" | "lg";
  testID?: string;
}) {
  const t = useTheme();
  const height = size === "lg" ? 38 : size === "sm" ? 32 : 36;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={() => {
        tick();
        onPress();
      }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height,
        paddingHorizontal: size === "sm" ? 11 : 13,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? t.colors.text : size === "lg" ? t.colors.lineHi : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <Text
        size={size === "lg" ? 14 : size === "sm" ? 12.5 : 13}
        weight={700}
        tone={on ? "bg" : "text"}
        numberOfLines={1}
      >
        {label}
      </Text>
      {count !== undefined ? (
        <Text face="mono" size={11} tone={on ? "bg" : "muted"} style={{ opacity: 0.8 }}>
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The post page's small chips after a name (website post `Chip`). */
export function Tag({
  tone,
  label,
}: {
  tone: "warn" | "seller" | "red" | "ok" | "plain";
  label: string;
}) {
  const t = useTheme();
  const look: Record<typeof tone, { border: string; fg: keyof ThemeColors }> = {
    warn: { border: t.colors.warnText, fg: "warnText" },
    seller: { border: t.colors.seller, fg: "seller" },
    red: { border: t.colors.red, fg: "redText" },
    ok: { border: t.colors.okLine, fg: "green" },
    plain: { border: t.colors.line, fg: "muted" },
  };
  return (
    <View
      style={{
        height: 22,
        paddingHorizontal: 6,
        borderRadius: t.radii.xs,
        borderWidth: 1,
        borderColor: look[tone].border,
        justifyContent: "center",
      }}
    >
      <Text size={11} weight={700} tone={look[tone].fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** A section's small label with the line after it (the post page's aside kickers). */
export function Kicker({
  children,
  tone = "faint",
}: {
  children: string;
  tone?: keyof ThemeColors;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text caps size={10.5} weight={600} tone={tone}>
        {children}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line }} />
    </View>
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
        <Modal
          visible={open}
          transparent
          animationType={t.reducedMotion ? "none" : "fade"}
          onRequestClose={() => setOpen(false)}
        >
          <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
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
        </Modal>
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
}

/** The website's "…" menus, as a bottom sheet: a line of explanation, then one row per choice. */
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
        {items.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            testID={`menu-${item.key}`}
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
            {item.icon ? <Icon name={item.icon} size={17} tone="muted" /> : null}
            <Text weight={600} size={15} style={{ flex: 1 }}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/** A plain dashed note (a hidden post, a hidden answer, "no longer for sale"). */
export function DashedNote({ children, icon }: { children: ReactNode; icon?: IconName }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.line,
      }}
    >
      {icon ? <Icon name={icon} size={14} tone="muted" /> : null}
      <Text size={13} tone="muted" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}
