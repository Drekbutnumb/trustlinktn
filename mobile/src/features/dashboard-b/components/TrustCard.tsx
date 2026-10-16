import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Linking, Platform, Share, View } from "react-native";

import { Button, Icon, Segmented, Sheet, Text } from "@/components/ui";
import type { Tier } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { tierLook } from "@/lib/tiers";
import { useTheme } from "@/theme";

import {
  createCard,
  getStoreSettings,
  revokeCard,
  type Reputation,
  type TrustCard,
} from "../dashboard/api";
import { CARD_FORMATS, type CardFormat } from "../dashboard/data";
import {
  cardImageUrl,
  cardLink,
  fitPreview,
  tierCodeOf,
  tokenOfVar,
  type PublicFacts,
} from "../logic";
import { useLoad, useWidth } from "./parts";

const TINT = "green" as const;

/**
 * Réputation › Carte (drawing dashboard-desktop, sub card; the website's TrustCardBlock): the
 * trust card's live preview in its three formats (the bio card, the square post, the vertical
 * story: the same facts everywhere), "Créer ma carte" (an active card also lists the store in the
 * communities' suggestions and search), "Copier le lien", sharing the link, the image of the
 * chosen format (opened on the phone, to save or send), "Retirer" (asked first in a sheet: the link
 * stops working). The card shows facts kept by TrustLinkTN, never a score.
 */
export function TrustCardBlock({ rep, onChange }: { rep: Reputation; onChange: () => void }) {
  const t = useTranslations("dashboard.reputation");
  const tc = useTranslations("dashboard.reputation.card");
  const tApp = useTranslations("app.dashboardB");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const theme = useTheme();
  const [fmt, setFmt] = useState<CardFormat>("card");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [room, onLayout] = useWidth();
  const settings = useLoad((signal) => getStoreSettings(signal));
  const store = settings.data
    ? { name: settings.data.name, native: settings.data.verification_kind === "native" }
    : null;

  const card = ((rep.cards ?? []) as TrustCard[])[0] ?? null;
  const shape = CARD_FORMATS.find((f) => f.key === fmt) ?? CARD_FORMATS[0];
  // the box's inner width once laid out (its 12 px sides and border taken off)
  const size = fitPreview(shape, Math.max(1, room - 26));
  const code = tierCodeOf(rep.public?.tier) as Tier | null;
  const f = (rep.public?.facts ?? {}) as PublicFacts;
  const facts = [
    { v: String(f.orders?.finished_total ?? 0), k: t("facts.finished") },
    {
      v: f.as_pictured?.answered
        ? t("facts.outOf", { yes: f.as_pictured.yes, all: f.as_pictured.answered })
        : "—",
      k: t("facts.pictured"),
    },
    {
      v: f.reply_hours != null ? t("facts.hours", { h: Math.round(f.reply_hours) }) : "—",
      k: t("facts.replies"),
    },
  ];
  const link = cardLink(card?.url) ?? tc("noLink");

  const act = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setSay(null);
    try {
      await work();
      if (done) setSay(done);
    } catch {
      setSay(tc("failed"));
    } finally {
      setBusy(false);
    }
  };
  const share = async (url: string) => {
    try {
      await Share.share(
        Platform.OS === "ios" ? { url, message: store?.name ?? "" } : { message: url },
      );
    } catch {
      // no share sheet (the browser preview): the link goes to the clipboard
      await Clipboard.setStringAsync(url);
      setSay(tc("copied"));
    }
  };

  return (
    <View style={{ gap: 16 }} testID="reputation-cards">
      <View
        onLayout={onLayout}
        style={{
          alignItems: "center",
          gap: 14,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.line2,
          backgroundColor: theme.colors.input,
          paddingHorizontal: 12,
          paddingVertical: 18,
        }}
      >
        <View accessibilityLabel={tc("formatsAria")} style={{ alignSelf: "stretch" }}>
          <Segmented
            options={CARD_FORMATS.map((x) => ({ id: x.key, label: tc(`formats.${x.key}`) }))}
            value={fmt}
            onChange={setFmt}
            testID="card-format"
          />
        </View>
        <View
          testID="card-preview"
          style={{
            width: size.width,
            height: size.height,
            overflow: "hidden",
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            borderStartWidth: 3,
            borderStartColor: theme.colors.red,
            backgroundColor: theme.colors.panel,
            boxShadow: theme.shadows.md,
            paddingHorizontal: 16,
            paddingTop: 14,
            paddingBottom: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                width: 40,
                height: 40,
                borderRadius: theme.radii.tile,
                backgroundColor: theme.colors.panel2,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text face="display" weight={700} size={14}>
                {(store?.name ?? "").slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text size={15} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {store?.name ?? ""}
                </Text>
                <Icon name="verify" size={13} strokeWidth={2.4} tone="redText" />
              </View>
              <Text size={11.5} tone="muted" numberOfLines={1}>
                {store ? (store.native ? tc("tagNative") : tc("tagSocial")) : ""}
              </Text>
            </View>
            <Icon name="grid" size={28} strokeWidth={1.5} />
          </View>
          <View style={{ marginTop: fmt === "card" ? 10 : 20, alignItems: "flex-start" }}>
            {code ? (
              <View
                style={{
                  borderWidth: 2,
                  borderColor: theme.colors[tokenOfVar(`var(${tierLook(code).color})`)],
                  borderRadius: theme.radii.xs,
                  paddingHorizontal: 7,
                  paddingVertical: 1,
                  transform: [{ rotate: "-3deg" }],
                }}
              >
                <Text
                  caps
                  face="mono"
                  size={10.5}
                  weight={700}
                  tone={tokenOfVar(`var(${tierLook(code).color})`)}
                >
                  {tiers(`${code}.label` as "resolved.label")}
                </Text>
              </View>
            ) : null}
          </View>
          <View
            style={{
              marginTop: fmt === "card" ? 10 : 18,
              flexDirection: fmt === "story" ? "column" : "row",
              gap: fmt === "story" ? 14 : 8,
            }}
          >
            {facts.map((x) => (
              <View key={x.k} style={fmt === "story" ? undefined : { flex: 1 }}>
                <Text face="display" weight={700} size={18} numberOfLines={1} adjustsFontSizeToFit>
                  {x.v}
                </Text>
                <Text size={10.5} tone="muted" lineHeight={13}>
                  {x.k}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }} />
          <Text face="mono" size={10} tone="faint" numberOfLines={1}>
            {tc("footer", {
              link,
              date: format.dateTime(new Date(), { day: "2-digit", month: "2-digit" }),
            })}
          </Text>
        </View>
        <Text size={12} tone="muted" align="center">
          {t("cardsLead")}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Text caps size={10.5} weight={600} tone={TINT}>
          {tc("k")}
        </Text>
        <Text face="display" weight={700} size={22} lineHeight={26}>
          {tc("hero")}
        </Text>
        <Text size={13.5} tone="muted">
          {tc("text")}
        </Text>
        {card ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <Button
                label={tc("copy")}
                icon="copy"
                size="sm"
                disabled={busy}
                testID="card-copy"
                onPress={() => void act(() => Clipboard.setStringAsync(card.url), tc("copied"))}
              />
              <Button
                label={tApp("share")}
                icon="share"
                size="sm"
                variant="secondary"
                disabled={busy}
                testID="card-share"
                onPress={() => void share(card.url)}
              />
              <Button
                label={tc(`download.${shape.image}`)}
                icon="image"
                size="sm"
                variant="secondary"
                disabled={busy}
                testID="card-download"
                onPress={() =>
                  void act(() => Linking.openURL(cardImageUrl(apiOrigin(), card.slug, shape.image)))
                }
              />
              <Button
                label={tc("revoke")}
                size="sm"
                variant="ghost"
                disabled={busy}
                testID="card-revoke"
                onPress={() => setAsking(true)}
              />
            </View>
            <Text face="mono" size={11.5} tone="muted">
              {t("cardViews", { n: card.views })}
            </Text>
          </>
        ) : (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Text size={13} tone="muted">
              {t("noCards")}
            </Text>
            <Button
              label={tc("create")}
              icon="plus"
              disabled={busy}
              loading={busy}
              style={{ alignSelf: "flex-start" }}
              testID="card-create"
              onPress={() =>
                void act(async () => {
                  await createCard();
                  onChange();
                })
              }
            />
            <Text size={12} tone="faint">
              {tc("listedNote")}
            </Text>
          </View>
        )}
        {say ? (
          <Text size={12.5} tone="muted" accessibilityLiveRegion="polite">
            {say}
          </Text>
        ) : null}
        <View
          style={{
            marginTop: 8,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.input,
            paddingHorizontal: 14,
            paddingVertical: 12,
          }}
        >
          <Text size={12.5} tone="muted">
            <Text size={12.5} weight={700}>
              {tc("formatsK")}
            </Text>{" "}
            {tc("formatsText")}
          </Text>
        </View>
      </View>

      <Sheet
        open={asking && !!card}
        onClose={() => setAsking(false)}
        title={tc("revoke")}
        testID="card-revoke-ask"
        footer={
          <View style={{ gap: 8 }}>
            <Button
              label={tc("revokeYes")}
              block
              loading={busy}
              disabled={busy}
              testID="card-revoke-yes"
              onPress={() =>
                void act(async () => {
                  if (!card) return;
                  await revokeCard(card.id);
                  setAsking(false);
                  onChange();
                })
              }
            />
            <Button
              label={tc("cancel")}
              variant="ghost"
              block
              disabled={busy}
              onPress={() => setAsking(false)}
            />
          </View>
        }
      >
        <Text size={14.5}>{tc("revokeAsk")}</Text>
      </Sheet>
    </View>
  );
}
