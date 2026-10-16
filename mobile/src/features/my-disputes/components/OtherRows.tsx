import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, Skeleton, Text } from "@/components/ui";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { draftTitle, STATE_LOOKS, type EmptyReason, type Group } from "../data";
import type { ClaimDraft, FollowedDispute } from "../web/api";

/** A group's small mono heading ("À VOUS · 2"); "Terminés" folds (as drawn). */
export function GroupHead({
  group,
  n,
  foldable,
  open,
  onToggle,
}: {
  group: Group | "drafts";
  n: number;
  foldable: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("myDisputes.groups");
  const label = (
    <Text caps weight={600} tone={group === "due" ? "redText" : "faint"} accessibilityRole="header">
      {t(group, { n })}
    </Text>
  );
  if (!foldable) return <View style={{ marginTop: 20, marginBottom: 2 }}>{label}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      aria-expanded={open}
      onPress={onToggle}
      style={{ marginTop: 10, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}
    >
      {label}
      <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
        <Icon name="chevronDown" size={14} tone="faint" />
      </View>
    </Pressable>
  );
}

/** A public dispute I follow (the website's "Suivis"), masked like every public page. */
export function FollowedCard({
  dispute,
  seenAll,
  onUnfollow,
}: {
  dispute: FollowedDispute;
  seenAll: boolean;
  onUnfollow: () => void;
}) {
  const t = useTranslations("myDisputes.followed");
  const tApp = useTranslations("app.myDisputes");
  const theme = useTheme();
  const title = segmentsText(toSegments(dispute.title)) || t("withheld");
  const look = STATE_LOOKS[dispute.public_state];
  return (
    <Card padded={false} style={{ marginTop: 8 }} testID="followed-dispute">
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push(disputeHref(dispute.case_number) as Href)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 14,
          paddingTop: 12,
          paddingBottom: 6,
          minHeight: 56,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        {dispute.moved && !seenAll ? (
          <View
            accessibilityLabel={t("moved")}
            style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.red }}
          />
        ) : null}
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text face="mono" size={11} tone="muted" numberOfLines={1}>
            {dispute.case_number} · {dispute.respondent.name}
          </Text>
          <Text weight={700} size={14.5} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: theme.radii.pill,
            borderWidth: 1,
            borderStyle: look.dashed ? "dashed" : "solid",
            borderColor: look.dashed ? theme.colors.lineHi : theme.colors.line,
            maxWidth: 130,
          }}
        >
          <Icon name={look.icon} size={11} tone={look.tone} />
          <Text size={11.5} tone="muted" numberOfLines={2}>
            {t(`state.${dispute.public_state}`)}
          </Text>
        </View>
      </Pressable>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "flex-end",
          paddingHorizontal: 6,
          paddingBottom: 4,
        }}
      >
        <Button
          label={tApp("unfollow")}
          variant="ghost"
          size="sm"
          icon="bookmark"
          haptic={false}
          onPress={onUnfollow}
          testID="followed-unfollow"
        />
      </View>
    </Card>
  );
}

/** A draft kept on my account: resume it in the claim window, or delete it. */
export function DraftCard({ draft, onDelete }: { draft: ClaimDraft; onDelete: () => void }) {
  const t = useTranslations("myDisputes");
  const format = useFormatter();
  const theme = useTheme();
  const resume = () =>
    router.push(`${ROUTES.newClaim}?draft=${encodeURIComponent(draft.id)}` as Href);
  return (
    <Card
      padded={false}
      style={{ marginTop: 8, borderStyle: "dashed", borderColor: theme.colors.lineHi }}
      testID="my-draft"
    >
      <Pressable
        accessibilityRole="button"
        onPress={resume}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 14,
          paddingTop: 12,
          paddingBottom: 6,
          minHeight: 52,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Icon name="claims" size={17} tone="muted" />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text weight={700} size={14.5} numberOfLines={1}>
            {draftTitle(draft) ?? t("draftUntitled")}
          </Text>
          <Text size={12.5} tone="muted">
            {t("draftSaved", {
              date: format.dateTime(new Date(draft.updated_at), {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </Text>
        </View>
      </Pressable>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "flex-end",
          gap: 6,
          paddingHorizontal: 10,
          paddingBottom: 10,
        }}
      >
        <Button
          label={t("draftDelete")}
          variant="ghost"
          size="sm"
          haptic={false}
          onPress={onDelete}
        />
        <Button label={t("draftResume")} variant="secondary" size="sm" onPress={resume} />
      </View>
    </Card>
  );
}

/** Nothing to show: the website's dashed box, with its "Déposer une réclamation" when I have nothing. */
export function EmptyBox({ reason }: { reason: EmptyReason }) {
  const t = useTranslations("myDisputes");
  const tApp = useTranslations("app.myDisputes");
  const theme = useTheme();
  return (
    <View
      style={{
        marginTop: 16,
        paddingHorizontal: 18,
        paddingVertical: 20,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.line,
        gap: 10,
      }}
      testID="my-disputes-empty"
    >
      <Text size={14} tone="muted">
        {reason === "followed"
          ? t("followed.empty")
          : reason === "filter"
            ? tApp("emptyFilter")
            : t("empty")}
      </Text>
      {reason === "none" ? (
        <Pressable
          accessibilityRole="link"
          hitSlop={10}
          onPress={() => router.push(ROUTES.newClaim as Href)}
          style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}
        >
          <Text weight={700} size={14}>
            {t("file")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** While the list loads. */
export function ListSkeleton() {
  const theme = useTheme();
  return (
    <View style={{ marginTop: 20, gap: 8 }}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} height={84} radius={theme.radii.lg} />
      ))}
    </View>
  );
}
