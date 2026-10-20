import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Icon, Segmented, Sheet, Text } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { withAlpha } from "../logic";
import type { Proof, Side } from "../web/types";
import { K } from "./bits";
import { ZoomFrame } from "./ZoomFrame";

export interface ViewerProof {
  proof: Proof;
  side: Side;
  at: string;
}

export function ProofViewer({
  proofs,
  index,
  onIndex,
  onClose,
  party,
  asPublic,
  onAsPublic,
  srcOf,
}: {
  proofs: ViewerProof[];
  index: number | null;
  onIndex: (index: number) => void;
  onClose: () => void;
  party: boolean;
  asPublic: boolean;
  onAsPublic: (asPublic: boolean) => void;
  srcOf: (src: string | null) => string | null;
}) {
  const t = useTranslations("dispute.viewer");
  const theme = useTheme();
  const [compare, setCompare] = useState<number | null>(null);
  const open = index !== null && proofs[index] !== undefined;
  const current = open ? proofs[index] : null;
  const other = compare !== null && compare !== index ? (proofs[compare] ?? null) : null;
  const count = proofs.length;

  const go = useCallback(
    (step: number) => {
      if (index === null || count === 0) return;
      setCompare(null);
      onIndex((index + step + count) % count);
    },
    [index, count, onIndex],
  );
  const close = () => {
    setCompare(null);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={current ? t("k", { n: current.proof.number }) : undefined}
      testID="dispute-viewer"
    >
      {current ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text size={13.5} tone="textSoft" numberOfLines={1} style={{ flex: 1 }}>
              {current.proof.kindLabel}
            </Text>
            {count > 1 ? (
              <>
                <NavButton label={t("prev")} icon="arrowLeft" onPress={() => go(-1)} />
                <NavButton label={t("next")} icon="chevronRight" onPress={() => go(1)} />
              </>
            ) : null}
          </View>
          {party ? (
            <View accessibilityLabel={t("version")}>
              <Segmented
                testID="viewer-version"
                options={[
                  { id: "original", label: t("original") },
                  { id: "public", label: t("public") },
                ]}
                value={asPublic ? "public" : "original"}
                onChange={(id) => onAsPublic(id === "public")}
              />
            </View>
          ) : null}
          <Pane
            item={current}
            srcOf={srcOf}
            onSwipe={count > 1 ? go : undefined}
            testID="viewer-zoom"
          />
          {other ? <Pane item={other} srcOf={srcOf} /> : null}
          {count > 1 ? (
            <View
              style={{
                gap: 8,
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: theme.colors.line2,
              }}
            >
              <K>{t("compare")}</K>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {proofs.map((p, i) =>
                  i === index ? null : (
                    <Pressable
                      key={p.proof.number}
                      testID={`viewer-compare-${p.proof.number}`}
                      accessibilityRole="button"
                      aria-selected={i === compare}
                      accessibilityLabel={`P${p.proof.number} · ${p.proof.kindLabel}`}
                      onPress={() => setCompare(compare === i ? null : i)}
                      style={{
                        minWidth: 52,
                        height: 44,
                        paddingHorizontal: 12,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: theme.radii.xs,
                        borderWidth: 1,
                        borderColor: i === compare ? theme.colors.lineHi : theme.colors.line,
                        backgroundColor: i === compare ? theme.colors.panel2 : "transparent",
                      }}
                    >
                      <Text
                        face="mono"
                        size={12}
                        weight={700}
                        tone={i === compare ? "text" : "muted"}
                      >
                        P{p.proof.number}
                      </Text>
                    </Pressable>
                  ),
                )}
              </ScrollView>
            </View>
          ) : null}
          <Text size={12} tone="faint">
            {party && !asPublic ? t("noteOriginal") : t("notePublic")}
          </Text>
        </>
      ) : null}
    </Sheet>
  );
}

function NavButton({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: "arrowLeft" | "chevronRight";
  onPress: () => void;
}) {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: theme.colors.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
        <Icon name={icon} size={16} tone="muted" strokeWidth={2.6} />
      </View>
    </Pressable>
  );
}

function Pane({
  item,
  srcOf,
  onSwipe,
  testID,
}: {
  item: ViewerProof;
  srcOf: (src: string | null) => string | null;
  onSwipe?: (step: 1 | -1) => void;
  testID?: string;
}) {
  const t = useTranslations("dispute");
  const tApp = useTranslations("app.dispute");
  const format = useFormatter();
  const theme = useTheme();
  const c = theme.colors;
  const { proof } = item;
  const [page, setPage] = useState(0);
  const pages = proof.pages ?? [];
  const src = srcOf(pages.length ? (pages[page] ?? proof.src) : proof.src);
  const alt = t("viewer.alt", { n: proof.number, label: proof.kindLabel });

  const badges = (
    <>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          start: 10,
          top: 10,
          height: 22,
          paddingHorizontal: 8,
          justifyContent: "center",
          borderRadius: theme.radii.xs,
          backgroundColor: withAlpha(c.screen, 0.75),
        }}
      >
        <Text face="mono" size={12} weight={600} tone="screenText">
          P{proof.number}
        </Text>
      </View>
      {proof.masked && src ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            end: 10,
            bottom: 10,
            height: 22,
            paddingHorizontal: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            borderRadius: theme.radii.xs,
            backgroundColor: withAlpha(c.screen, 0.75),
          }}
        >
          <Icon name="eyeOff" size={12} tone="screenText" strokeWidth={2.6} />
          <Text size={11.5} weight={700} tone="screenText">
            {t("viewer.maskedBadge")}
          </Text>
        </View>
      ) : null}
    </>
  );

  const frame = {
    height: 340,
    borderRadius: theme.radii.strip,
    backgroundColor: c.panel2,
  } as const;

  return (
    <View style={{ gap: 8 }}>
      {src ? (
        <ZoomFrame
          key={`${proof.number}:${src}`}
          testID={testID}
          label={alt}
          hint={onSwipe ? `${tApp("zoomHint")} ${tApp("swipeHint")}` : tApp("zoomHint")}
          resetLabel={tApp("zoomReset")}
          onSwipe={onSwipe}
          overlay={badges}
          style={frame}
        >
          <Image
            source={{ uri: src }}
            style={{ width: "100%", height: "100%" }}
            contentFit="contain"
            accessibilityLabel={alt}
          />
        </ZoomFrame>
      ) : (
        <View
          style={[frame, { overflow: "hidden", alignItems: "center", justifyContent: "center" }]}
        >
          <View style={{ alignItems: "center", gap: 8 }}>
            <Icon name="eyeOff" size={28} tone="muted" strokeWidth={1.8} />
            <Text size={13} tone="muted" align="center">
              {proof.awaitingMask
                ? t("proofs.awaitingMask")
                : proof.afterReview
                  ? t("proofs.afterReview")
                  : t("viewer.unavailable")}
            </Text>
          </View>
          {badges}
        </View>
      )}
      <Text size={12.5} tone="muted">
        <Text size={12.5} weight={700}>
          {proof.kindLabel}
        </Text>
        {" · "}
        {t("viewer.by", {
          side: item.side,
          date: format.dateTime(new Date(item.at), { day: "2-digit", month: "2-digit" }),
        })}
      </Text>
      {proof.afterReview && src ? (
        <Text size={12} tone="muted">
          {t("proofs.afterReview")}
        </Text>
      ) : null}
      {pages.length ? (
        <View style={{ gap: 6 }} testID="proof-pages">
          {pages.length > 1 ? (
            <Segmented
              testID="proof-page"
              options={pages.map((_, i) => ({
                id: String(i),
                label: t("viewer.page", { n: i + 1 }),
              }))}
              value={String(page)}
              onChange={(id) => setPage(Number(id))}
            />
          ) : null}
          <Text size={12} tone="muted">
            {t("viewer.pdfPages")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
