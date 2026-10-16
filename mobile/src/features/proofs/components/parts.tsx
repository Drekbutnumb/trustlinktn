/**
 * The locker's small pieces (the website's `components/parts.tsx`, on the phone): a kind's name,
 * the picture of a kept file, what is known about it (its level, "Filmé ici", the server's times
 * and its fingerprint, its claim), the video icon, a text link with its chevron.
 */
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { Icon, Text } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import type { KeptFile } from "../api";
import { clockLabel, shortHash } from "../web/rules";

/** An evidence kind's name (the lookup's words, else the code made readable). */
export function useKindName(): (code: string) => string {
  const lookups = useLookupWords();
  return (code) => lookups.kind(code) ?? code.replace(/_/g, " ");
}

/** A storage link as the phone can load it (a relative one goes to the API's origin). */
export function absolute(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^(https?:|data:|blob:|file:)/.test(url)
    ? url
    : `${apiOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** The website's video icon (lucide "Video"): the recorder's buttons and a video's picture. */
export function VideoIcon({
  size = 16,
  tone = "text",
}: {
  size?: number;
  tone?: keyof ThemeColors;
}) {
  const t = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={t.colors[tone]}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
      <Rect x={2} y={6} width={14} height={12} rx={2} />
    </Svg>
  );
}

/** The picture of a kept file: the image itself (a short-lived link), else its type's icon. */
export function FileThumb({
  file,
  height,
  width,
  radius = 0,
}: {
  file: KeptFile;
  height: number;
  width?: number;
  radius?: number;
}) {
  const t = useTranslations("proofs.file");
  const theme = useTheme();
  const ev = file.evidence;
  const image = ev.mime.startsWith("image/");
  const video = ev.mime.startsWith("video/");
  const url = image ? absolute(file.view_url) : null;
  const box: ViewStyle = {
    width: width ?? "100%",
    height,
    borderRadius: radius,
    overflow: "hidden",
    backgroundColor: theme.colors.panel2,
  };
  return (
    <View style={box}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          {video ? (
            <VideoIcon size={Math.min(30, height / 2.4)} tone="faint" />
          ) : (
            <Icon
              name={image ? "picture" : "clipboard"}
              size={Math.min(30, height / 2.4)}
              tone="faint"
              strokeWidth={1.4}
            />
          )}
        </View>
      )}
      {video && height >= 60 ? (
        <View
          style={{
            position: "absolute",
            start: 6,
            bottom: 6,
            height: 19,
            justifyContent: "center",
            paddingHorizontal: 6,
            borderRadius: theme.radii.xs,
            backgroundColor: theme.colors.screen,
          }}
        >
          <Text face="mono" size={11} weight={600} tone="screenText">
            {ev.video?.duration_label ?? t("video")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** What is known about a kept file: its level, filmed here with the server's times, its claim. */
export function FileFacts({ file, linkClaim = true }: { file: KeptFile; linkClaim?: boolean }) {
  const t = useTranslations("proofs.file");
  const format = useFormatter();
  const theme = useTheme();
  const rec = file.recording;
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const tag: ViewStyle = {
    height: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    borderRadius: theme.radii.tag,
    borderWidth: 1,
  };
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <View style={[tag, { borderColor: theme.colors.line }]} testID="proof-level">
          <Text face="mono" size={10.5} weight={600}>
            {t("level", { n: file.evidence.strength_level })}
          </Text>
        </View>
        {file.captured_in_app ? (
          <View style={[tag, { borderColor: theme.colors.okLine }]} testID="proof-captured">
            <Icon name="check" size={10} tone="green" strokeWidth={3} />
            <Text size={10.5} weight={700} tone="green">
              {t("captured")}
            </Text>
          </View>
        ) : null}
      </View>
      {rec ? (
        <>
          <Text size={11.5} tone="muted" lineHeight={16} testID="proof-times">
            {t("times", {
              start: time(rec.started_at),
              end: rec.stopped_at ? time(rec.stopped_at) : "—",
            })}
            {rec.seconds != null ? ` · ${clockLabel(rec.seconds)}` : ""}
          </Text>
          {rec.sha256 ? (
            <Text face="mono" size={11} tone="muted" numberOfLines={1}>
              {t("hash", { hash: shortHash(rec.sha256) })}
            </Text>
          ) : null}
          {rec.fits === false ? (
            <Text size={11.5} tone="warnText" lineHeight={16}>
              {t("fitsNo")}
            </Text>
          ) : null}
        </>
      ) : null}
      {file.rating ? (
        <Text size={11.5} tone="muted" lineHeight={16}>
          {t(`rating.${file.rating.status as "pending"}`)}
        </Text>
      ) : null}
      {file.in_claim ? (
        linkClaim ? (
          <LinkText
            size={11.5}
            testID="proof-in-claim"
            onPress={() => router.push(disputeHref(file.in_claim!.claim_id) as Href)}
          >
            {t("inClaim")}
            {file.in_claim.case_number ? ` ${file.in_claim.case_number}` : ""}
          </LinkText>
        ) : (
          <Text size={11.5} weight={700}>
            {t("inClaim")}
            {file.in_claim.case_number ? ` ${file.in_claim.case_number}` : ""}
          </Text>
        )
      ) : null}
    </View>
  );
}

/** A bold text link with its chevron ("Voir la commande ›"); 44 px to the finger. */
export function LinkText({
  children,
  onPress,
  size = 13,
  tone = "text",
  testID,
  disabled,
  chevron = true,
  role = "link",
}: {
  children: ReactNode;
  onPress: () => void;
  size?: number;
  tone?: keyof ThemeColors;
  testID?: string;
  disabled?: boolean;
  /** "›" after the words (a link elsewhere); none for an action on the page. */
  chevron?: boolean;
  role?: "link" | "button";
}) {
  return (
    <Pressable
      accessibilityRole={role}
      onPress={onPress}
      disabled={disabled}
      hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 24,
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
      })}
    >
      <Text size={size} weight={700} tone={tone}>
        {children}
        {chevron ? " ›" : ""}
      </Text>
    </Pressable>
  );
}

/** A small mono kicker with its fading line, as on the order page ("MES PREUVES"). */
export function SideTitle({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text caps size={10.5} weight={600} tone="faint" accessibilityRole="header">
        {children}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
    </View>
  );
}

/** "Filmer le déballage / l'emballage": an outline button with the video icon. */
export function FilmButton({
  label,
  onPress,
  testID,
  big = false,
  style,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  /** 42 px high with bigger words (the pack mode), else 34 px as a small button. */
  big?: boolean;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={big ? { top: 1, bottom: 1 } : { top: 5, bottom: 5 }}
      testID={testID}
      style={({ pressed }) => [
        {
          height: big ? 42 : 34,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          alignSelf: "flex-start",
          gap: 8,
          paddingHorizontal: big ? 16 : 12,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.lineHi,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        },
        style,
      ]}
    >
      <VideoIcon size={big ? 17 : 15} />
      <Text size={big ? 14.5 : 13} weight={big ? 700 : 600} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
