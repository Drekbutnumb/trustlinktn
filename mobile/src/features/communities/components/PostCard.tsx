import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { SharedProduct } from "@/components/brand";
import { Icon, Text, tick, useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { postHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { hidePostAsAnimateur, pinPost, reactToPost, type PostCard as Post } from "../api";
import { ANIMATEUR_HIDE_REASONS, cardBadge, countWith } from "../data";
import {
  DashedNote,
  FlatAction,
  Mark,
  MenuSheet,
  pictureUri,
  sharePost,
  useCardAgo,
} from "./parts";

/**
 * One post of the communities feed (website home `PostCard`, drawing "community feed"): who wrote it
 * and where, its title and first lines, then Répondre, Utile, Enregistrer, Partager. A tap anywhere
 * opens the post. An animateur gets the "…" sheet: pin it, or hide it until a moderator decides.
 * Facts only: a community post never names a person (the filters stop numbers and label words).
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
  animateur?: boolean;
}) {
  const t = useTranslations("home.post");
  const theme = useTheme();
  const toast = useToast();
  const ago = useCardAgo();
  const [upvoted, setUpvoted] = useState(post.viewer.upvoted);
  const [saved, setSaved] = useState(post.viewer.saved);
  const [pinned, setPinned] = useState(post.pinned);
  const [hidden, setHidden] = useState(false);
  const [menu, setMenu] = useState(false);
  const store = post.author.kind === "store";
  const badge = cardBadge(post);
  const open = () => router.push(postHref(post.id) as Href);
  const thumb = pictureUri(post.media[0]?.thumb_url);

  const toggle = async (kind: "upvote" | "save", on: boolean, set: (v: boolean) => void) => {
    tick();
    set(on);
    await reactToPost(post.id, kind, on).catch(() => set(!on));
  };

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
              <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
                {post.author.display_name}
              </Text>
              {store && post.author.store?.verified ? (
                <View accessibilityLabel={t("verifiedStore")}>
                  <Icon name="verify" size={14} tone="redText" strokeWidth={2.4} />
                </View>
              ) : null}
              <Text size={13} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t("in")}{" "}
                <Text size={13} weight={700}>
                  #{post.community.name}
                </Text>
              </Text>
            </View>
            <Text face="mono" size={11.5} tone="faint">
              {ago(post.created_at, now)}
            </Text>
          </View>
        </Pressable>
        {animateur ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("animateur.menu")}
            onPress={() => setMenu(true)}
            hitSlop={6}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={18} tone="muted" strokeWidth={3} />
          </Pressable>
        ) : null}
      </View>

      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={post.title}>
        {badge || pinned ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            {badge === "accepted" ? (
              <BadgeChip icon="check" label={t("accepted")} tone="ok" />
            ) : badge === "unanswered" ? (
              <BadgeChip label={t("unanswered")} tone="plain" />
            ) : null}
            {pinned ? <BadgeChip icon="pin" label={t("pinned")} tone="strong" /> : null}
          </View>
        ) : null}

        {hidden ? (
          <View style={{ marginTop: 10 }}>
            <DashedNote>{t("animateur.hiddenLine")}</DashedNote>
          </View>
        ) : null}

        <Text face="display" weight={700} size={17.5} lineHeight={23} style={{ marginTop: 10 }}>
          {post.title}
        </Text>
        {post.body_preview ? (
          <Text size={14.5} lineHeight={22} numberOfLines={3} style={{ marginTop: 4 }}>
            {post.body_preview}
          </Text>
        ) : null}
      </Pressable>
      {post.shared_product ? (
        <View style={{ marginTop: 10 }}>
          <SharedProduct shared={post.shared_product} />
        </View>
      ) : null}
      {thumb ? (
        <Pressable onPress={open} accessibilityRole="imagebutton" accessibilityLabel={post.title}>
          <Image
            source={{ uri: thumb }}
            contentFit="cover"
            style={{
              marginTop: 10,
              width: "100%",
              height: 200,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          />
        </Pressable>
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
            const out = await sharePost(post.id, post.title);
            if (out === "copied") toast.show(t("copied"), "success");
          }}
        />
      </View>

      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        title={t("animateur.menu")}
        items={[
          {
            key: "pin",
            icon: "pin",
            label: pinned ? t("animateur.unpin") : t("animateur.pin"),
            onPress: async () => {
              setMenu(false);
              const next = !pinned;
              setPinned(next);
              await pinPost(post.id, next).catch(() => setPinned(!next));
            },
          },
          ...ANIMATEUR_HIDE_REASONS.map((reason) => ({
            key: `hide-${reason}`,
            icon: "eyeOff" as const,
            label: t(`animateur.hide.${reason}`),
            onPress: async () => {
              setMenu(false);
              setHidden(true);
              await hidePostAsAnimateur(post.id, reason).catch(() => setHidden(false));
            },
          })),
        ]}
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
  icon?: "check" | "pin";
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
