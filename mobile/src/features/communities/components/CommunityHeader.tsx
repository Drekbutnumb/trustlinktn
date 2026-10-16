import { useEffect, useState } from "react";
import { View } from "react-native";

import { Button, Card, Text, Title } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  followCommunity,
  getCommunityWeek,
  getHiddenPosts,
  visitCommunity,
  type Community,
  type CommunityWeek,
  type HiddenPost,
} from "../api";
import { DashedNote } from "./parts";

/**
 * One community open in the feed (website `CommunityHeader`, drawing "one community picked"): what
 * it is, who animates it, its week in numbers and what is new since the last visit; then a line per
 * post hidden while a moderator decides (no text, no author). Opening it counts as a visit. The
 * phone adds "Rejoindre" / "Membre" here (the website has it on the post page and in "À découvrir").
 */
export function CommunityHeader({
  community,
  refreshKey,
  onChange,
}: {
  community: Community;
  refreshKey: number;
  /** The community after joining or leaving it. */
  onChange: (next: Community) => void;
}) {
  const t = useTranslations("home.community.open");
  const tp = useTranslations("post");
  const theme = useTheme();
  const { isSignedIn } = useAuth();
  const [week, setWeek] = useState<CommunityWeek | null>(null);
  const [hidden, setHidden] = useState<HiddenPost[]>([]);
  const [busy, setBusy] = useState(false);
  const following = community.viewer.following;

  useEffect(() => {
    const controller = new AbortController();
    getCommunityWeek(community.slug, controller.signal).then(setWeek, () => undefined);
    getHiddenPosts(community.slug, controller.signal).then(setHidden, () => undefined);
    // The visit is recorded after the "new since" numbers were read, so they show once.
    const visit =
      isSignedIn && following
        ? setTimeout(() => void visitCommunity(community.slug).catch(() => undefined), 1500)
        : null;
    return () => {
      controller.abort();
      if (visit) clearTimeout(visit);
    };
  }, [community.slug, following, isSignedIn, refreshKey]);

  const join = async () => {
    const next = !following;
    setBusy(true);
    onChange({ ...community, viewer: { ...community.viewer, following: next } });
    await followCommunity(community.slug, next).catch(() => onChange(community));
    setBusy(false);
  };

  const animateurs = community.animateurs ?? [];
  const since = week?.since_last_visit;
  return (
    <View style={{ gap: 8 }} testID="community-open">
      <Card>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Title size={17}>#{community.name}</Title>
            {community.description ? (
              <Text size={13.5} tone="textSoft">
                {community.description}
              </Text>
            ) : null}
            <Text size={12.5} tone="muted">
              {t("members", { n: community.member_count })}
              {animateurs.length > 0
                ? ` · ${t("animatedBy", { who: animateurs.map((a) => `@${a.nickname.replace(/^@/, "")}`).join(", ") })}`
                : ""}
            </Text>
          </View>
          {isSignedIn ? (
            <Button
              testID="community-join"
              size="sm"
              variant={following ? "subtle" : "outline"}
              label={following ? tp("member") : tp("join")}
              icon={following ? "check" : "plus"}
              loading={busy}
              onPress={() => void join()}
            />
          ) : null}
        </View>
        {week ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              marginTop: 12,
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: theme.colors.line2,
              rowGap: 10,
            }}
          >
            {(
              [
                [week.posts, t("posts")],
                [week.replies, t("replies")],
                [week.new_members, t("newMembers")],
                [week.questions.open, t("open")],
              ] as const
            ).map(([v, k]) => (
              <View key={k} style={{ width: "50%", paddingEnd: 8 }}>
                <Text face="display" weight={700} size={19}>
                  {v}
                </Text>
                <Text size={12} tone="muted">
                  {k}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {since && since.posts + since.replies > 0 ? (
          <Text size={13} weight={700} tone="redText" style={{ marginTop: 10 }}>
            {t("since", { posts: since.posts, replies: since.replies })}
          </Text>
        ) : null}
      </Card>
      {hidden.map((h) => (
        <DashedNote key={h.post_id} icon="eyeOff">
          {t(`hidden.${h.hidden_by as "reports" | "animateur"}`)}
        </DashedNote>
      ))}
    </View>
  );
}
