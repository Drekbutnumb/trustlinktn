import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { SharedProduct } from "@/components/brand";
import { Icon, Text } from "@/components/ui";
import type { components } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { num, obj, str, type Any } from "../../logic";
import { storePosts } from "../../store/api";
import { usePages, type ListPage } from "../../store/hooks";
import { EmptyLine } from "../bits";
import { More } from "./parts";

type Shared = components["schemas"]["SharedProductOut"];

/** Where the store writes a post: the community composer in its store mode (as on the website). */
export const COMPOSE_STORE_HREF = `${ROUTES.home}?feed=community&compose=store`;

/**
 * "Publications": the store's posts, newest first, a page at a time ("Voir plus"). Its owner (her
 * own view) sees "Écrire" (the composer as the store) and her raw numbers under each post.
 */
export function PostsTab({
  profileId,
  owner,
  refreshKey,
}: {
  profileId: string;
  owner: boolean;
  refreshKey: number;
}) {
  const t = useTranslations("store.posts");
  const format = useFormatter();
  const theme = useTheme();
  const [now] = useState(() => Date.now());
  const pages = usePages<Any, ListPage<Any>>(
    (cursor, signal) => storePosts(profileId, signal, cursor) as unknown as Promise<ListPage<Any>>,
    `${profileId}:${refreshKey}`,
  );
  const rows = pages.first ? pages.items : pages.failed ? [] : null;
  return (
    <View style={{ gap: 12 }} testID="store-posts">
      {owner ? (
        <Pressable
          testID="store-write-post"
          accessibilityRole="link"
          onPress={() => router.push(COMPOSE_STORE_HREF as Href)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            padding: 14,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
            backgroundColor: theme.colors.panel,
          })}
        >
          <Icon name="pencil" size={16} tone="muted" />
          <Text size={13.5} tone="muted" style={{ flex: 1 }}>
            {t("write")}
          </Text>
          <Text size={14} weight={700}>
            {t("writeGo")} ›
          </Text>
        </Pressable>
      ) : null}
      {rows && !rows.length ? <EmptyLine text={t("none")} /> : null}
      {(rows ?? []).map((p) => (
        <View key={str(p.id)} style={{ gap: 8 }}>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(postHref(str(p.id)) as Href)}
            style={({ pressed }) => ({
              gap: 6,
              padding: 14,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
              backgroundColor: theme.colors.panel,
            })}
          >
            <Text size={12} tone="muted">
              {str(p.created_at) ? format.relativeTime(new Date(str(p.created_at)), now) : ""}
              {str(obj(p.community).name) ? ` · ${str(obj(p.community).name)}` : ""}
            </Text>
            <Text size={14.5} lineHeight={21} numberOfLines={3}>
              {str(p.title) || str(p.body_preview) || str(p.body)}
            </Text>
            {owner && p.owner_stats ? (
              <Text face="mono" size={11.5} tone="muted">
                {t("stats", {
                  views: num(obj(p.owner_stats).views),
                  reactions: num(obj(p.owner_stats).reactions),
                  comments: num(obj(p.owner_stats).comments),
                })}
              </Text>
            ) : null}
          </Pressable>
          {p.shared_product ? <SharedProduct shared={p.shared_product as Shared} /> : null}
        </View>
      ))}
      <More pagination={pages.pagination} testID="store-posts-more" />
    </View>
  );
}
