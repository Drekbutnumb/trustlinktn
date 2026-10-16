import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { SharedProduct } from "@/components/brand";
import { Icon, OutlineChip, Text, tick, useToast } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  deletePost,
  explainPost,
  hidePostAsAnimateur,
  pinPost,
  reactToPost,
  report,
  setPostNotInterested,
  undoHidePost,
  type PostCard as Post,
} from "../api";
import {
  ANIMATEUR_HIDE_REASONS,
  cardBadge,
  countWith,
  reasonWords,
  RESTORE_GONE,
  type ReasonWords,
} from "../data";
import { useReportReasons } from "../hooks";
import { AuthorName, EditedMark, StoreMentions } from "./community-parts";
import {
  DashedNote,
  FlatAction,
  Mark,
  MenuSheet,
  pictureUri,
  sharePost,
  useCardAgo,
  type MenuItem,
} from "./parts";
import { SharedDispute } from "./SharedDispute";

type MenuView = "menu" | "report" | "hide" | "delete";

/**
 * One post of the communities feed (website home `PostCard`, drawing "community feed"): who wrote it
 * and where, its title and first lines, a shared dispute or product, then Répondre, Utile,
 * Enregistrer, Partager. A tap on its words opens the post. The "…" sheet is every signed-in
 * reader's: Signaler, Pas intéressé (with "Annuler"), Pourquoi je vois ça; its author edits or
 * deletes it; an animateur pins or hides it (and takes her hide back). Facts only: a community post
 * never names a person (the filters stop numbers and label words before it is published).
 */
export function PostCard({
  post,
  now,
  signedIn,
  animateur = false,
}: {
  post: Post;
  now: Date;
  signedIn: boolean;
  /** The reader animates this post's community: pin it, or hide it until a moderator decides. */
  animateur?: boolean;
}) {
  const t = useTranslations("home.post");
  const why = useTranslations("home.post.why");
  const theme = useTheme();
  const toast = useToast();
  const format = useFormatter();
  const ago = useCardAgo();
  const reasons = useReportReasons();
  const [upvoted, setUpvoted] = useState(post.viewer.upvoted);
  const [saved, setSaved] = useState(post.viewer.saved);
  const [pinned, setPinned] = useState(post.pinned);
  const [hidden, setHidden] = useState(false);
  const [canRestore, setCanRestore] = useState(true);
  const [gone, setGone] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [reported, setReported] = useState(post.viewer.reported);
  const [whyLine, setWhyLine] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuView | null>(null);
  const store = post.author.kind === "store";
  const mine = post.viewer.is_author;
  const badge = cardBadge(post);
  const href = postHref(post.id);
  const open = () => router.push(href as Href);
  const thumb = pictureUri(post.media[0]?.thumb_url);
  const failed = () => toast.show(t("reader.failed"), "error");

  const toggle = async (kind: "upvote" | "save", on: boolean, set: (v: boolean) => void) => {
    tick();
    set(on);
    await reactToPost(post.id, kind, on).catch(() => set(!on));
  };

  /** A reason of "Pourquoi je vois ça", in the app's language (the API's words otherwise). */
  const reasonText = (r: ReasonWords) =>
    r.code === null
      ? r.message
      : why(r.code, {
          community: r.values.community,
          store: r.values.store ?? why("thisStore"),
        });

  if (deleted) {
    return <DashedNote testID="post-card-deleted">{t("own.deleted")}</DashedNote>;
  }
  if (gone) {
    return (
      <DashedNote
        testID="post-card-gone"
        icon="eyeOff"
        action={{
          label: t("reader.undo"),
          testID: "post-card-undo",
          onPress: () => {
            setGone(false);
            void setPostNotInterested(post.id, false).catch(() => setGone(true));
          },
        }}
      >
        {t("reader.goneLine")}
      </DashedNote>
    );
  }

  const menuItems: MenuItem[] =
    menu === "report"
      ? reasons.map((r) => ({
          key: `reason-${r.code}`,
          label: r.label,
          onPress: async () => {
            setMenu(null);
            await report("post", post.id, r.code).then(() => setReported(true), failed);
          },
        }))
      : menu === "hide"
        ? ANIMATEUR_HIDE_REASONS.map((reason) => ({
            key: `hide-${reason}`,
            icon: "eyeOff" as const,
            label: t(`animateur.hide.${reason}`),
            onPress: async () => {
              setMenu(null);
              setHidden(true);
              setCanRestore(true);
              await hidePostAsAnimateur(post.id, reason).catch(() => setHidden(false));
            },
          }))
        : menu === "delete"
          ? [
              {
                key: "delete-confirm",
                testID: "post-card-delete-confirm",
                icon: "close" as const,
                danger: true,
                label: t("own.deleteConfirm"),
                onPress: async () => {
                  setMenu(null);
                  await deletePost(post.id).then(() => setDeleted(true), failed);
                },
              },
              {
                key: "keep",
                icon: "arrowLeft" as const,
                label: t("own.keep"),
                onPress: () => setMenu("menu"),
              },
            ]
          : [
              ...(mine
                ? [
                    {
                      key: "edit",
                      icon: "pencil" as const,
                      label: t("own.edit"),
                      onPress: () => {
                        setMenu(null);
                        router.push(`${href}?edit=1` as Href);
                      },
                    },
                    {
                      key: "delete",
                      icon: "close" as const,
                      label: t("own.delete"),
                      onPress: () => setMenu("delete"),
                    },
                  ]
                : [
                    {
                      key: "report",
                      icon: "flag" as const,
                      label: reported ? t("reader.reported") : t("reader.report"),
                      onPress: () => setMenu(reported ? null : "report"),
                    },
                    {
                      key: "not-interested",
                      testID: "post-not-interested",
                      icon: "eyeOff" as const,
                      label: t("reader.notInterested"),
                      onPress: () => {
                        setMenu(null);
                        setGone(true);
                        void setPostNotInterested(post.id, true).catch(() => setGone(false));
                      },
                    },
                  ]),
              {
                key: "why",
                testID: "post-why",
                icon: "info" as const,
                label: t("reader.why"),
                onPress: async () => {
                  setMenu(null);
                  const out = await explainPost(post.id).catch(() => null);
                  setWhyLine(
                    out
                      ? out.map((r) => reasonText(reasonWords(r, post.community.name))).join(" · ")
                      : t("reader.whyFailed"),
                  );
                },
              },
              ...(animateur && !mine
                ? [
                    {
                      key: "pin",
                      group: t("animateur.menu"),
                      icon: "pin" as const,
                      label: pinned ? t("animateur.unpin") : t("animateur.pin"),
                      onPress: async () => {
                        setMenu(null);
                        const next = !pinned;
                        setPinned(next);
                        await pinPost(post.id, next).catch(() => setPinned(!next));
                      },
                    },
                    {
                      key: "hide",
                      group: t("animateur.menu"),
                      icon: "eyeOff" as const,
                      label: t("animateur.hideMenu"),
                      onPress: () => setMenu("hide"),
                    },
                  ]
                : []),
            ];

  return (
    // the card holds its own buttons (Utile, Partager, the product's): the parts that open the post
    // are pressable each, never the whole card (a button never sits inside a button)
    <View
      testID="post-card"
      style={{
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
        paddingHorizontal: 14,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <Pressable
          onPress={open}
          accessibilityRole="link"
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingVertical: 12,
          }}
        >
          <Mark name={post.author.display_name} store={store} size={38} />
          <View style={{ flex: 1, gap: 1 }}>
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 5 }}
            >
              <AuthorName author={post.author} />
              {store && post.author.store?.verified ? (
                <View accessibilityLabel={t("verifiedStore")}>
                  <Icon name="verify" size={14} tone="redText" strokeWidth={2.4} />
                </View>
              ) : null}
              {post.shared_dispute?.poster_role ? (
                <OutlineChip
                  size="sm"
                  label={t(`role.${post.shared_dispute.poster_role}`)}
                  testID="post-card-role"
                />
              ) : null}
              <Text size={13} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t("in")}{" "}
                <Text size={13} weight={700}>
                  #{post.community.name}
                </Text>
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Text face="mono" size={11.5} tone="faint">
                {ago(post.created_at, now)}
              </Text>
              <EditedMark at={post.edited_at} />
            </View>
          </View>
        </Pressable>
        {signedIn ? (
          <Pressable
            testID="post-card-menu"
            accessibilityRole="button"
            accessibilityLabel={t("reader.menu")}
            onPress={() => setMenu("menu")}
            hitSlop={4}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={18} tone="muted" strokeWidth={3} />
          </Pressable>
        ) : null}
      </View>

      {hidden ? (
        <View style={{ marginTop: 10 }}>
          <DashedNote
            testID="post-card-hidden"
            icon="eyeOff"
            action={
              canRestore
                ? {
                    label: t("animateur.restore"),
                    onPress: async () => {
                      try {
                        await undoHidePost(post.id);
                        setHidden(false);
                      } catch (e) {
                        if (isApiError(e) && RESTORE_GONE.includes(e.code)) setCanRestore(false);
                        failed();
                      }
                    },
                  }
                : undefined
            }
          >
            {t("animateur.hiddenLine")}
          </DashedNote>
        </View>
      ) : null}
      {whyLine ? (
        <Text
          size={13}
          tone="muted"
          lineHeight={19}
          style={{ marginTop: 10 }}
          testID="post-why-line"
        >
          {t.rich("reader.whyLine", {
            why: whyLine,
            strong: (c) => (
              <Text size={13} weight={700}>
                {c}
              </Text>
            ),
          })}
        </Text>
      ) : null}

      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={post.title || post.body_preview}
      >
        {badge || pinned ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            {badge === "accepted" ? (
              <BadgeChip icon="check" label={t("accepted")} tone="ok" />
            ) : badge === "unanswered" ? (
              <BadgeChip label={t("unanswered")} tone="plain" />
            ) : badge === "shared" ? (
              <BadgeChip icon="clipboard" label={t("shared")} tone="strong" />
            ) : null}
            {pinned ? <BadgeChip icon="pin" label={t("pinned")} tone="strong" /> : null}
          </View>
        ) : null}

        {post.title ? (
          <Text face="display" weight={700} size={17.5} lineHeight={23} style={{ marginTop: 10 }}>
            {post.title}
          </Text>
        ) : null}
        {post.body_preview ? (
          <Text size={14.5} lineHeight={22} numberOfLines={3} style={{ marginTop: 4 }}>
            {post.body_preview}
          </Text>
        ) : null}
      </Pressable>
      {post.shared_dispute ? (
        <View style={{ marginTop: 10 }}>
          <SharedDispute shared={post.shared_dispute} />
        </View>
      ) : null}
      {post.shared_product ? (
        <View style={{ marginTop: 10 }}>
          <SharedProduct shared={post.shared_product} />
        </View>
      ) : null}
      {thumb ? (
        <Pressable
          onPress={open}
          accessibilityRole="imagebutton"
          accessibilityLabel={post.title || post.body_preview}
          style={{ marginTop: 10 }}
        >
          <Image
            source={{ uri: thumb }}
            contentFit="cover"
            style={{
              width: "100%",
              height: 200,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          />
          {post.media_count > 1 ? (
            <View style={{ position: "absolute", bottom: 8, end: 8 }}>
              <View
                style={{
                  height: 28,
                  paddingHorizontal: 9,
                  justifyContent: "center",
                  borderRadius: theme.radii.sm,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  backgroundColor: theme.colors.panel,
                }}
              >
                <Text size={12} weight={700} tone="muted">
                  {t("morePhotos", { n: post.media_count - 1 })}
                </Text>
              </View>
            </View>
          ) : null}
        </Pressable>
      ) : null}
      {post.price ? (
        <Text
          testID="post-card-price"
          face="display"
          weight={700}
          size={20}
          style={{ marginTop: 10 }}
        >
          {format.number(Number(post.price), { maximumFractionDigits: 3 })} {post.currency}
        </Text>
      ) : null}
      {post.mentions.length > 0 ? (
        <View style={{ marginTop: 10 }}>
          <StoreMentions mentions={post.mentions} />
        </View>
      ) : null}
      {reported ? (
        <Text size={12.5} tone="muted" style={{ marginTop: 10 }} accessibilityLiveRegion="polite">
          {t("reader.reportedLine")}
        </Text>
      ) : null}

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 2,
          marginTop: 10,
          paddingVertical: 6,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
        }}
      >
        <FlatAction
          icon="message"
          label={
            post.kind === "question"
              ? t("answers", { n: post.counts.comments })
              : t("comments", { n: post.counts.comments })
          }
          onPress={open}
        />
        <FlatAction
          icon="check"
          label={t("useful", { n: countWith(post.counts.upvotes, post.viewer.upvoted, upvoted) })}
          on={upvoted}
          disabled={!signedIn}
          onPress={() => void toggle("upvote", !upvoted, setUpvoted)}
          testID="post-useful"
        />
        <FlatAction
          icon="bookmark"
          label={saved ? t("saved") : t("save")}
          on={saved}
          disabled={!signedIn}
          onPress={() => void toggle("save", !saved, setSaved)}
        />
        <FlatAction
          icon="share"
          label={t("share")}
          onPress={async () => {
            const out = await sharePost(post.id, post.title || post.body_preview);
            if (out === "copied") toast.show(t("copied"), "success");
          }}
        />
      </View>

      <MenuSheet
        open={menu !== null}
        onClose={() => setMenu(null)}
        testID="post-card-sheet"
        title={
          menu === "report"
            ? t("reader.report")
            : menu === "hide"
              ? t("animateur.hideMenu")
              : menu === "delete"
                ? t("own.delete")
                : t("reader.menu")
        }
        note={
          menu === "report"
            ? t("reader.reportWhy")
            : menu === "delete"
              ? t("own.deleteWhy")
              : undefined
        }
        items={menuItems}
      />
    </View>
  );
}

/** The website's `.badge` / `.chip` in a card's head. */
function BadgeChip({
  icon,
  label,
  tone,
}: {
  icon?: "check" | "pin" | "clipboard";
  label: string;
  tone: "ok" | "plain" | "strong";
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 26,
        paddingHorizontal: 9,
        borderRadius: t.radii.sm,
        borderWidth: 1,
        borderColor: tone === "ok" ? t.colors.okLine : t.colors.line,
      }}
    >
      {icon ? (
        <Icon name={icon} size={12} tone={tone === "ok" ? "green" : "text"} strokeWidth={2.6} />
      ) : null}
      <Text
        size={12}
        weight={700}
        tone={tone === "ok" ? "green" : tone === "strong" ? "text" : "muted"}
      >
        {label}
      </Text>
    </View>
  );
}
