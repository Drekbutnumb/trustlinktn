import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Share, View } from "react-native";

import { Seal } from "@/components/brand";
import { Button, Card, Icon, Kicker, tap, Text, Title } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { settingsHref } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import { FIRST_POST_HREF } from "../logic";
import { getMyStoreQr, type StoreSetup } from "../web/api";
import { NEXTS, OPEN_LINKS, shareLabelOf } from "../web/data";
import { useTint } from "./parts";
import { ShopFront } from "./ShopFront";

/** How long "Lien copié ✓" stays (drawing: 1.8 s). */
const COPIED_MS = 1800;

/** The website's `--step-*` colours of the four next cards, as theme tokens (`--stx`: the tint). */
const NEXT_TONE: Record<(typeof NEXTS)[number]["key"], keyof ThemeColors | null> = {
  arrive: "stepAmber",
  ship: "stepBlue",
  confirm: "stepMint",
  review: null,
};

/** A blob as a data URL (the phone's image view takes a URI). */
function dataUrlOf(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("qr"));
    reader.onerror = () => reject(reader.error ?? new Error("qr"));
    reader.readAsDataURL(blob);
  });
}

/** The QR code of the store's page, read once (a PNG made by the backend). */
function useQr(): string | null {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getMyStoreQr(controller.signal)
      .then(dataUrlOf)
      .then((value) => {
        if (!controller.signal.aborted) setUri(value);
      })
      .catch(() => {
        /* no QR: the link, "Copier le lien" and "Partager" are enough */
      });
    return () => controller.abort();
  }, []);
  return uri;
}

/**
 * The store is open (drawing start-desktop, stage 3): the stamped seal, the link and its QR code to
 * share (copy, or the phone's share sheet), where to go next, the shop front with the shutter up,
 * then how a first order goes. "Voir ma page" is the screen's sticky main action.
 */
export function OpenView({ store, name }: { store: StoreSetup; name: string }) {
  const t = useTheme();
  const tint = useTint();
  const tr = useTranslations("setup.open");
  const ta = useTranslations("app.setup");
  const qr = useQr();
  const [copied, setCopied] = useState(false);
  const pageUrl = store.page_url ?? null;

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    if (!pageUrl) return;
    try {
      await Clipboard.setStringAsync(pageUrl);
      tap();
      setCopied(true);
    } catch {
      // the link stays readable on the page
    }
  };

  return (
    <>
      <Card testID="setup-open">
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Seal size={96} text={tr("seal")} />
            <View style={{ flex: 1, gap: 4 }}>
              <Kicker tone="green">{tr("kicker")}</Kicker>
              <Title size={26} lineHeight={30}>
                {tr("title", { name })}
              </Title>
            </View>
          </View>
          <Text tone="muted" size={14.5} lineHeight={22}>
            {tr("text")}
          </Text>
          {pageUrl ? (
            <View
              testID="setup-share"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                padding: 12,
                borderRadius: t.radii.lg,
                borderWidth: 1,
                borderColor: t.colors.lineHi,
                backgroundColor: t.colors.input,
              }}
            >
              {qr ? (
                <Image
                  source={{ uri: qr }}
                  accessibilityLabel={tr("qrAlt")}
                  contentFit="contain"
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: t.radii.md,
                    backgroundColor: t.colors.onRed,
                  }}
                />
              ) : null}
              <View style={{ flex: 1, gap: 6 }}>
                <Kicker>{tr("share")}</Kicker>
                <Text face="mono" size={12.5} selectable style={{ writingDirection: "ltr" }}>
                  {shareLabelOf(pageUrl)}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={copied ? "check" : "copy"}
                    label={copied ? tr("copied") : tr("copy")}
                    haptic={false}
                    onPress={() => void copy()}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    icon="share"
                    label={ta("share")}
                    onPress={() =>
                      void Share.share({
                        message: ta("shareMessage", { name, url: pageUrl }),
                      }).catch(() => undefined)
                    }
                  />
                </View>
              </View>
            </View>
          ) : null}
          <View style={{ gap: 8 }}>
            <Button
              block
              variant="outline"
              size="lg"
              label={tr("firstPost")}
              onPress={() => router.push(FIRST_POST_HREF as Href)}
            />
            <Button
              block
              variant="outline"
              size="lg"
              label={tr("dashboard")}
              onPress={() => router.push(OPEN_LINKS.dashboard as Href)}
            />
          </View>
        </View>
      </Card>

      {store.kind === "here" ? (
        // a store born here links its pages elsewhere the same way any store proves one: a code;
        // then they lead to this store (its page, a store report, the facts card)
        <Card testID="link-pages">
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Icon name="link" size={18} tone="muted" />
            <View style={{ flex: 1, gap: 6 }}>
              <Kicker>{tr("pagesK")}</Kicker>
              <Text size={13.5} tone="muted" lineHeight={20}>
                {tr("pagesText")}
              </Text>
              <Button
                variant="outline"
                size="md"
                icon="plus"
                label={tr("pagesAdd")}
                onPress={() => router.push(settingsHref("shop") as Href)}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <ShopFront name={name} stage={3} done={4} />

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: tint.st }} />
        <Kicker>{tr("nextsTitle")}</Kicker>
        <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line2 }} />
      </View>
      <View style={{ gap: 10 }}>
        {NEXTS.map((next, index) => {
          const toneKey = NEXT_TONE[next.key];
          const tone = toneKey ? t.colors[toneKey] : tint.stx;
          return (
            <Card key={next.key}>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: t.radii.tile,
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      start: 0,
                      end: 0,
                      bottom: 0,
                      backgroundColor: tone,
                      opacity: 0.16,
                    }}
                  />
                  <Icon name={next.icon} size={17} color={tone} strokeWidth={2.1} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    face="mono"
                    weight={700}
                    size={11}
                    tone="faint"
                    style={{ letterSpacing: 1.5 }}
                  >
                    {String(index + 1).padStart(2, "0")}
                  </Text>
                  <Text weight={700} size={15}>
                    {tr(`nexts.${next.key}.k`)}
                  </Text>
                  <Text size={13} tone="muted" lineHeight={19}>
                    {tr(`nexts.${next.key}.v`)}
                  </Text>
                </View>
              </View>
            </Card>
          );
        })}
      </View>
    </>
  );
}
