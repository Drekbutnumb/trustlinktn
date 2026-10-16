/**
 * Small parts every place of the communities shows the same way (website post
 * `community-parts.tsx` + `parts.tsx`): the live rule check line, the posting limits line, an
 * author's name as a link, a reply's text with its member mentions, store mentions as fact cards,
 * the "modifié" mark, a reply's file, a composer's attachment with "Retirer", and the phone's way to
 * add files (gallery, camera, a capture from the clipboard: the website's paste).
 */
import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { pickFiles, toUploadSource, type PickedAsset, type UploadSource } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { profileHref, ROUTES, scanReportHref, storeHref } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import {
  claimDraftFrom,
  storeSlugOf,
  type Author,
  type Media,
  type MemberMention,
  type Mention,
  type TextCheck,
} from "../api";
import { clipboardFile, mentionLook } from "../data";
import { mentionPieces, refusedWords, type LimitState } from "../post/rules";
import { Picture, pictureUri } from "./parts";

/* ---------------------------------------------------------------- the composers' lines */

/**
 * The live check refused the text (drawing "compHasViolation"): what it found, and the way to say
 * it with proof, a claim (the words go to a private draft, never into a link). `onLeave` closes the
 * sheet the line sits in before the claim screen opens.
 */
export function TextCheckLine({
  check,
  title = "",
  text,
  onLeave,
}: {
  check: TextCheck | null;
  title?: string;
  text: string;
  onLeave?: () => void;
}) {
  const t = useTranslations("post.parts.check");
  const [busy, setBusy] = useState(false);
  if (!check || check.allowed) return null;
  const words = refusedWords(check, text);
  const toClaim = async () => {
    if (busy) return;
    setBusy(true);
    const id = await claimDraftFrom(title, text).catch(() => null);
    setBusy(false);
    onLeave?.();
    router.push((id ? `${ROUTES.newClaim}?about=store&draft=${id}` : ROUTES.newClaim) as Href);
  };
  return (
    <View
      accessibilityRole="alert"
      testID="text-check"
      style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}
    >
      <View style={{ marginTop: 2 }}>
        <Icon name="alert" size={15} tone="redText" strokeWidth={2.4} />
      </View>
      <Text size={13} tone="redText" lineHeight={20} style={{ flex: 1 }}>
        {t("refused")}
        {words.length > 0 ? (
          <>
            {" "}
            <Text face="mono" weight={600} size={13} tone="redText">
              {words.join(", ")}
            </Text>
            .
          </>
        ) : null}{" "}
        {check.suggest === "remove_phone" ? (
          t("removePhone")
        ) : (
          <>
            {t("withProof")}{" "}
            <Text
              testID="text-check-claim"
              size={13}
              weight={700}
              tone="redText"
              accessibilityRole="link"
              aria-disabled={busy}
              onPress={() => void toClaim()}
              suppressHighlighting
              style={{ textDecorationLine: "underline" }}
            >
              {t("fileClaim")}
            </Text>
            .
          </>
        )}
      </Text>
    </View>
  );
}

/** "Publication en pause jusqu'au…", "limite atteinte", or what is left today. */
export function LimitsLine({
  state,
  action,
}: {
  state: LimitState | null;
  action: "post" | "comment";
}) {
  const t = useTranslations("post.parts.limits");
  const format = useFormatter();
  if (!state) return null;
  const date = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
  const warn = (words: string) => (
    <Text
      testID="limits-line"
      size={12.5}
      tone="warnText"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      {words}
    </Text>
  );
  if (state.kind === "suspended") return warn(t("suspended"));
  if (state.kind === "paused")
    return warn(state.until ? t("pausedUntil", { date: date(state.until) }) : t("paused"));
  if (state.kind === "rate") return warn(t("rate", { n: state.minutes }));
  if (state.left === null && !state.newUntil) return null;
  return (
    <Text testID="limits-line" size={12} tone="faint">
      {state.left !== null
        ? t(action === "post" ? "leftPosts" : "leftReplies", { n: state.left })
        : null}
      {state.left !== null && state.newUntil ? " · " : null}
      {state.newUntil ? t("newAccount", { date: date(state.newUntil) }) : null}
    </Text>
  );
}

/* ---------------------------------------------------------------- names and mentions */

/**
 * A store's page (`/stores/<slug>`): the short name is asked when it is tapped; a store without a
 * page (not verified, not open) opens its public report in Vérifier instead.
 */
export async function openStore(profileId: string | null, url: string): Promise<void> {
  const slug = profileId ? await storeSlugOf(profileId) : null;
  router.push((slug ? storeHref(slug) : scanReportHref(url)) as Href);
}

/** A post's or a reply's author: a member to her profile, a store to its page. */
export function AuthorName({
  author,
  label,
  size = 14,
  tone = "text",
  numberOfLines = 1,
}: {
  author: Author;
  /** What to show (defaults to the display name). */
  label?: string;
  size?: number;
  tone?: keyof ThemeColors;
  numberOfLines?: number;
}) {
  const store = author.kind === "store" ? author.store : null;
  const press = store
    ? () => void openStore(store.profile_id, store.url)
    : author.kind === "user" && author.display_name
      ? () => router.push(profileHref(author.display_name) as Href)
      : undefined;
  return (
    <Text
      testID="author-name"
      weight={700}
      size={size}
      tone={tone}
      numberOfLines={numberOfLines}
      accessibilityRole={press ? "link" : undefined}
      onPress={press}
      suppressHighlighting
      style={{ flexShrink: 1 }}
    >
      {label ?? author.display_name}
    </Text>
  );
}

/** A reply's text: the `@nickname` the server recognised link to the member's profile. */
export function BodyText({
  text,
  members,
  size = 14.5,
  lineHeight = 22,
}: {
  text: string;
  members: readonly MemberMention[];
  size?: number;
  lineHeight?: number;
}) {
  const pieces = mentionPieces(
    text,
    members.map((m) => m.nickname),
  );
  return (
    <Text size={size} lineHeight={lineHeight}>
      {pieces.map((p, i) =>
        p.kind === "text" ? (
          <Text key={i} size={size} lineHeight={lineHeight}>
            {p.text}
          </Text>
        ) : (
          <Text
            key={i}
            size={size}
            lineHeight={lineHeight}
            weight={700}
            accessibilityRole="link"
            onPress={() => router.push(profileHref(p.nickname) as Href)}
            suppressHighlighting
          >
            @{p.nickname}
          </Text>
        ),
      )}
    </Text>
  );
}

/**
 * The stores a text cites, as small fact cards: where it is, its handle, whether its owner is
 * verified. Only a verified store links to its page; another one to its public report.
 */
export function StoreMentions({ mentions }: { mentions: readonly Mention[] }) {
  const t = useTranslations("post.parts.mention");
  const theme = useTheme();
  if (mentions.length === 0) return null;
  return (
    <View testID="store-mentions" style={{ gap: 8 }}>
      {mentions.map((m) => {
        const look = mentionLook(m);
        const open = m.verified
          ? () => void openStore(m.profile_id ?? null, m.url)
          : () => router.push(scanReportHref(m.url) as Href);
        return (
          <Pressable
            key={`${m.platform}:${m.url}`}
            accessibilityRole="link"
            accessibilityLabel={`${look.name} · ${m.platform} · ${t(look.tag)}`}
            onPress={open}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
              paddingVertical: 6,
              paddingStart: 8,
              paddingEnd: 12,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
              backgroundColor: theme.colors.input,
            })}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: theme.radii.sm,
                borderWidth: 1,
                borderColor: theme.colors.line2,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="storefront" size={14} tone="muted" strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text weight={700} size={13} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {look.name}
                </Text>
                {m.verified ? (
                  <Icon name="verify" size={13} tone="redText" strokeWidth={2.4} />
                ) : null}
              </View>
              <Text size={11.5} tone="muted" numberOfLines={1}>
                {m.platform} · {t(look.tag)}
              </Text>
            </View>
            <Text size={12} weight={700}>
              {m.verified ? t("page") : t("check")} ›
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "· modifié" after the time of an edited post or reply. */
export function EditedMark({ at }: { at: string | null | undefined }) {
  const t = useTranslations("post.parts");
  const format = useFormatter();
  if (!at) return null;
  return (
    <Text
      testID="edited-mark"
      face="mono"
      size={11.5}
      tone="faint"
      accessibilityLabel={`${t("edited")} ${format.dateTime(new Date(at), {
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })}`}
    >
      · {t("edited")}
    </Text>
  );
}

/* ---------------------------------------------------------------- attachments */

/** The small "×" on an attachment in a composer (drawing "Retirer"). */
export function RemoveButton({ onPress }: { onPress: () => void }) {
  const t = useTranslations("post.composer");
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("remove")}
      onPress={onPress}
      hitSlop={9}
      style={{
        position: "absolute",
        top: -8,
        end: -8,
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.colors.paper,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
      }}
    >
      <Icon name="close" size={12} />
    </Pressable>
  );
}

/** A reply's file (a PDF): its name and kind, opened by the phone. */
export function FileChip({
  media,
  onRemove,
}: {
  media: Pick<Media, "id" | "mime" | "url">;
  /** In the composer: "Retirer". */
  onRemove?: () => void;
}) {
  const t = useTranslations("post.composer");
  const theme = useTheme();
  const kind =
    media.mime === "application/pdf" ? "PDF" : media.mime.split("/").pop()?.toUpperCase();
  const uri = pictureUri(media.url);
  return (
    <View testID="file-chip">
      <Pressable
        accessibilityRole={uri && !onRemove ? "link" : undefined}
        disabled={!uri || !!onRemove}
        onPress={() => (uri ? void Linking.openURL(uri).catch(() => undefined) : undefined)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          height: 52,
          maxWidth: 220,
          paddingStart: 8,
          paddingEnd: 12,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel2,
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="clipboard" size={15} tone="muted" />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text size={12.5} weight={700} numberOfLines={1}>
            {t("file")}
          </Text>
          <Text size={11} tone="muted">
            {kind}
          </Text>
        </View>
      </Pressable>
      {onRemove ? <RemoveButton onPress={onRemove} /> : null}
    </View>
  );
}

/** A composer's attachment: the picture (masked or not) or the file, with "Retirer". */
export function Attachment({ media, onRemove }: { media: Media; onRemove: () => void }) {
  if (!media.mime.startsWith("image/")) return <FileChip media={media} onRemove={onRemove} />;
  return (
    <View>
      <Picture
        url={media.thumb_url ?? media.url}
        masked={media.check?.state === "masked"}
        width={96}
        height={72}
      />
      <RemoveButton onPress={onRemove} />
    </View>
  );
}

/** Where the phone takes a picture from: the gallery, the camera, or a capture it copied. */
export type AttachSource = "gallery" | "camera" | "clipboard";

/**
 * The files to upload from one source, at most `room` of them; `empty` when the clipboard holds no
 * picture (the website's paste of a file: on the phone, a capture copied to the clipboard).
 */
export async function pickAttachments(
  source: AttachSource,
  room: number,
): Promise<{ files: UploadSource[]; empty: boolean }> {
  if (room <= 0) return { files: [], empty: false };
  if (source === "clipboard") {
    const has = await Clipboard.hasImageAsync().catch(() => false);
    const image = has ? await Clipboard.getImageAsync({ format: "png" }).catch(() => null) : null;
    const asset = image ? clipboardFile(image.data, Date.now()) : null;
    if (!asset) return { files: [], empty: true };
    return { files: [await toUploadSource(asset as unknown as PickedAsset)], empty: false };
  }
  const picked = await pickFiles({ camera: source === "camera", multiple: source === "gallery" });
  const files: UploadSource[] = [];
  for (const asset of picked.slice(0, room)) files.push(await toUploadSource(asset));
  return { files, empty: false };
}
