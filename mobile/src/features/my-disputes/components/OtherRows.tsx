import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, Label, Skeleton, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  draftView,
  FOLLOWED_STATUSES,
  followedEvents,
  initialsOf,
  STATE_LOOKS,
  type EmptyKey,
  type Group,
} from "../data";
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

/**
 * A public dispute I follow (the website's "Suivis" row), masked like every public page. A tap
 * unfolds its state, its status and its last public events, with "Ne plus suivre" and "Ouvrir le
 * litige"; opening it marks it as seen.
 */
export function FollowedCard({
  dispute,
  open,
  unread,
  onToggle,
  onUnfollow,
}: {
  dispute: FollowedDispute;
  open: boolean;
  unread: boolean;
  onToggle: () => void;
  onUnfollow: () => void;
}) {
  const t = useTranslations("myDisputes.followed");
  const tRow = useTranslations("myDisputes.row");
  const lookups = useLookupWords();
  const format = useFormatter();
  const theme = useTheme();
  const title = segmentsText(toSegments(dispute.title)) || t("withheld");
  const look = STATE_LOOKS[dispute.public_state];
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  return (
    <Card
      padded={false}
      style={{ marginTop: 8, borderColor: open ? theme.colors.lineHi : theme.colors.line }}
      testID="followed-dispute"
    >
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityHint={open ? tRow("less") : tRow("more")}
        onPress={onToggle}
        testID="followed-row"
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 14,
          paddingVertical: 12,
          minHeight: 60,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <View
          accessibilityLabel={unread ? t("moved") : undefined}
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: unread ? theme.colors.red : "transparent",
          }}
        />
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.panel2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text face="mono" weight={700} size={10.5}>
            {initialsOf(dispute.respondent.name)}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text face="mono" size={11} tone="muted" numberOfLines={1}>
            {dispute.case_number} · {dispute.respondent.name}
          </Text>
          <Text weight={700} size={14.5} numberOfLines={2}>
            {title}
          </Text>
          <View
            style={{
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              marginTop: 2,
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: theme.radii.pill,
              borderWidth: 1,
              borderStyle: look.dashed ? "dashed" : "solid",
              borderColor: look.dashed ? theme.colors.lineHi : theme.colors.line,
            }}
          >
            <Icon name={look.icon} size={11} tone={look.tone} />
            <Text size={11.5} tone="muted" numberOfLines={1}>
              {t(`state.${dispute.public_state}`)}
            </Text>
          </View>
        </View>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={18} tone="muted" />
        </View>
      </Pressable>
      {open ? (
        <View
          testID="followed-details"
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
            padding: 14,
            gap: 10,
          }}
        >
          {FOLLOWED_STATUSES.includes(dispute.status) ? (
            <View
              style={{
                alignSelf: "flex-start",
                height: 26,
                justifyContent: "center",
                paddingHorizontal: 8,
                borderRadius: theme.radii.xs,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              <Text size={12} weight={700}>
                {t(`status.${dispute.status}` as never)}
              </Text>
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            <Label size={10.5}>{tRow("events")}</Label>
            {followedEvents(dispute).map((e) => (
              <View key={`${e.key}-${e.at}`} style={{ flexDirection: "row", gap: 10 }}>
                <Text face="mono" size={12.5} tone="muted" style={{ width: 44 }}>
                  {date(e.at)}
                </Text>
                <Text size={12.5} tone="textSoft" style={{ flex: 1 }}>
                  {e.key === "outcome"
                    ? t("event.outcome", {
                        outcome: lookups.outcome(e.outcome) ?? e.outcome ?? "",
                      })
                    : e.key === "published"
                      ? t("event.published")
                      : t(`event.${e.key}`, {
                          who: e.who,
                          entries: e.entries,
                          proofs: e.proofs,
                        })}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              label={t("unfollow")}
              variant="ghost"
              icon="bookmark"
              haptic={false}
              onPress={onUnfollow}
              testID="followed-unfollow"
            />
            <View style={{ flex: 1 }}>
              <Button
                label={tRow("openDispute")}
                variant="outline"
                block
                onPress={() => router.push(disputeHref(dispute.case_number) as Href)}
                testID="followed-open"
              />
            </View>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

/** "Voir plus" at the end of "Suivis" (the next page). */
export function MoreButton({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  const t = useTranslations("myDisputes.followed");
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={loading}
      testID="followed-more"
      style={({ pressed }) => ({
        marginTop: 10,
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        opacity: loading ? 0.6 : 1,
      })}
    >
      <Text size={13} weight={700} tone="muted">
        {t("more")}
      </Text>
    </Pressable>
  );
}

/**
 * A draft kept on my account (drawing disputes-desktop): a tap unfolds "CE QUI MANQUE ENCORE"
 * (who it is about, title and story, date, photos), with Reprendre and Supprimer. A number is
 * never shown in a draft row.
 */
export function DraftCard({
  draft,
  open,
  onToggle,
  minPhotos,
  today,
  onDelete,
}: {
  draft: ClaimDraft;
  open: boolean;
  onToggle: () => void;
  minPhotos: number;
  today: string;
  onDelete: () => void;
}) {
  const t = useTranslations("myDisputes");
  const format = useFormatter();
  const theme = useTheme();
  const v = draftView(draft, minPhotos, today);
  const title =
    v.title ?? (v.named ? t("draft.untitledOf", { target: v.named }) : t("draftUntitled"));
  const saved = t("draftSaved", {
    date: format.dateTime(new Date(draft.updated_at), {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
  });
  const resume = () =>
    router.push(`${ROUTES.newClaim}?draft=${encodeURIComponent(draft.id)}` as Href);
  return (
    <Card
      padded={false}
      style={{
        marginTop: 8,
        borderStyle: open ? "solid" : "dashed",
        borderColor: theme.colors.lineHi,
      }}
      testID="my-draft"
    >
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityHint={open ? t("row.less") : t("row.more")}
        onPress={onToggle}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          minHeight: 56,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Icon name="claims" size={17} tone="muted" />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text weight={700} size={14.5} numberOfLines={1}>
            {title}
          </Text>
          <Text size={12.5} tone="muted" numberOfLines={1}>
            {v.named ? `${v.named} · ${saved}` : saved}
          </Text>
        </View>
        <View
          style={{ flexDirection: "row", gap: 3 }}
          accessibilityLabel={`${v.done}/${v.checks.length}`}
        >
          {v.checks.map((c) => (
            <View
              key={c.key}
              style={{
                width: 10,
                height: 3,
                borderRadius: theme.radii.bar,
                backgroundColor: c.ok ? theme.colors.green : theme.colors.lineHi,
              }}
            />
          ))}
        </View>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={18} tone="muted" />
        </View>
      </Pressable>
      {open ? (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.colors.line,
            padding: 14,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text face="mono" weight={600} size={10.5} tone="muted" caps>
              {t("draft.missing")}
            </Text>
            <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line2 }} />
          </View>
          <View
            testID="my-draft-checks"
            style={{
              borderWidth: 1,
              borderColor: theme.colors.line2,
              borderRadius: theme.radii.md,
              overflow: "hidden",
            }}
          >
            {v.checks.map((c, i) => (
              <View
                key={c.key}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 40,
                  paddingHorizontal: 12,
                  borderTopWidth: i > 0 ? 1 : 0,
                  borderTopColor: theme.colors.line2,
                }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: c.ok ? theme.colors.green : theme.colors.lineHi,
                  }}
                />
                <Text
                  size={13}
                  weight={c.ok ? 400 : 600}
                  tone={c.ok ? "muted" : "text"}
                  style={{ flex: 1 }}
                >
                  {c.key === "target"
                    ? t(`draft.checks.target.${v.about}`)
                    : c.key === "photo"
                      ? t("draft.checks.photo", { n: Math.max(1, minPhotos) })
                      : t(`draft.checks.${c.key}`)}
                </Text>
                {c.ok ? <Icon name="check" size={13} tone="green" strokeWidth={3} /> : null}
              </View>
            ))}
          </View>
          {v.done === v.checks.length ? (
            <Text size={12.5} tone="muted">
              {t("draft.ready")}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              label={t("draftDelete")}
              variant="outline"
              haptic={false}
              onPress={onDelete}
              testID="my-draft-delete"
            />
            <View style={{ flex: 1 }}>
              <Button label={t("draftResume")} block onPress={resume} testID="my-draft-resume" />
            </View>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Nothing to show (the website's `EmptyCard`): each empty list says why in its own words; a new
 * account gets the two ways in (Déposer une réclamation, Vérifier une boutique).
 */
export function EmptyCard({ which, query }: { which: EmptyKey; query: string }) {
  const t = useTranslations("myDisputes");
  const theme = useTheme();
  const big = which === "newAccount";
  const title =
    which === "newAccount" ? t("empty") : t(`emptyStates.${which}.title`, { q: query.trim() });
  const text = which === "followed" ? t("followed.empty") : t(`emptyStates.${which}.text`);
  return (
    <View
      style={{
        marginTop: 16,
        paddingHorizontal: big ? 20 : 18,
        paddingVertical: big ? 24 : 20,
        borderRadius: big ? theme.radii.xl : theme.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        gap: 6,
      }}
      testID="my-empty"
    >
      <Text face="mono" weight={600} size={10.5} tone="muted" caps>
        {t(`emptyStates.${which}.k`)}
      </Text>
      <Text face="display" weight={700} size={big ? 22 : 19}>
        {title}
      </Text>
      <Text size={13.5} lineHeight={20} tone="muted">
        {text}
      </Text>
      {big ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button
            label={t("file")}
            block
            onPress={() => router.push(ROUTES.newClaim as Href)}
            testID="my-empty-file"
          />
          <Button
            label={t("check")}
            variant="outline"
            block
            onPress={() => router.push(ROUTES.check as Href)}
            testID="my-empty-check"
          />
        </View>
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
