import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { toSegments, type Segment } from "@/lib/masked-text";
import { disputeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import type { Post } from "../api";
import { Tag } from "./parts";

/** Masked words as solid bars (names, numbers, addresses never show). */
function Masked({ segments }: { segments: Segment[] }) {
  const t = useTranslations("post.mask");
  const theme = useTheme();
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          s.text
        ) : (
          <Text
            key={i}
            accessibilityLabel={t(s.what)}
            style={{ backgroundColor: theme.colors.mask, color: theme.colors.mask }}
          >
            {" ".repeat(8)}
          </Text>
        ),
      )}
    </>
  );
}

/**
 * The public dispute a post shares (website post `SharedDispute`): its masked card, never the
 * originals. The post page and the communities feed show the same card; its state changes here
 * when it changes on the dispute's page.
 */
export function SharedDispute({ shared }: { shared: NonNullable<Post["shared_dispute"]> }) {
  const t = useTranslations("post.dispute");
  const theme = useTheme();
  if (!shared.available || !shared.card) {
    return (
      <View
        style={{
          padding: 12,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.line,
        }}
      >
        <Text size={13.5} tone="muted">
          {t("unavailable")}
        </Text>
      </View>
    );
  }
  const card = shared.card;
  const state = card.public_state;
  return (
    <Pressable
      testID="shared-dispute"
      accessibilityRole="link"
      onPress={() => router.push(disputeHref(card.case_number) as Href)}
      style={({ pressed }) => ({
        gap: 6,
        padding: 12,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderStartWidth: 3,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        borderStartColor: theme.colors.seller,
        backgroundColor: theme.colors.bg,
      })}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text weight={700} size={13}>
          {card.respondent.name}
        </Text>
        <Text face="mono" size={11.5} tone="muted">
          {card.case_number}
        </Text>
        <View style={{ flex: 1 }} />
        <Tag tone={state === "verified" ? "ok" : "plain"} label={t(`state.${state}`)} />
      </View>
      <Text weight={700} size={15.5}>
        <Masked segments={toSegments(card.title)} />
      </Text>
      <Text size={12.5} tone="muted">
        <Text size={12.5} weight={700} tone="warnText">
          {t("buyer")}
        </Text>{" "}
        {t("side", { entries: card.claimant_side.entries, proofs: card.claimant_side.proofs })}
      </Text>
      <Text size={12.5} tone="muted">
        <Text size={12.5} weight={700} tone="seller">
          {t("store")}
        </Text>{" "}
        {t("side", { entries: card.respondent_side.entries, proofs: card.respondent_side.proofs })}
      </Text>
      <Text size={12.5} weight={700}>
        {t("open")} ›
      </Text>
    </Pressable>
  );
}
