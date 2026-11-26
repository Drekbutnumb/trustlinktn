import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { getStoreReceipt, type StoreReceipt as Receipt } from "../web/api";

export function StoreReceipt({
  challengeId,
  onWithdraw,
}: {
  challengeId: string;
  onWithdraw: () => Promise<void>;
}) {
  const t = useTranslations("signup.done.store.receipt");
  const format = useFormatter();
  const th = useTheme();
  const c = th.colors;
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [ratio, setRatio] = useState(3);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    getStoreReceipt(challengeId)
      .then((r) => {
        if (live) setReceipt(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [challengeId]);

  async function withdraw() {
    setBusy(true);
    setFailed(false);
    try {
      await onWithdraw();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const picture = receipt?.bio_url ?? receipt?.screenshot_url ?? null;
  const box = {
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.panel2,
    borderRadius: th.radii.tile,
    padding: 12,
    gap: 10,
  } as const;

  return (
    <View style={{ gap: 12 }} testID="store-receipt-block">
      {receipt ? (
        <View style={box} testID="store-receipt" accessibilityLabel={t("title")}>
          <Text face="mono" size={10.5} weight={600} tone="faint">
            {t("title").toUpperCase()}
          </Text>
          {picture ? (
            <Image
              source={{ uri: picture }}
              accessibilityLabel={t("pictureAlt")}
              testID="store-receipt-picture"
              style={{
                width: "100%",
                aspectRatio: ratio,
                borderRadius: th.radii.tile - 2,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: c.paper,
              }}
              contentFit="contain"
              onLoad={(e) => {
                const { width, height } = e.source;
                if (width > 0 && height > 0) setRatio(width / height);
              }}
            />
          ) : (
            <Text size={12} tone="faint" style={{ textAlign: "center", paddingVertical: 20 }}>
              {t("unavailable")}
            </Text>
          )}
          {receipt.bio_url ? null : (
            <View style={{ gap: 4 }}>
              {receipt.title ? (
                <Text size={14.5} weight={700} numberOfLines={1}>
                  {receipt.title}
                </Text>
              ) : null}
              {receipt.description ? (
                <Text size={13} tone="muted" numberOfLines={3}>
                  <Text size={13} weight={600}>
                    {t("bio")} ·{" "}
                  </Text>
                  {receipt.description}
                </Text>
              ) : null}
            </View>
          )}
          <Text face="mono" size={11} tone="faint">
            {t("read", {
              date: format.dateTime(new Date(receipt.taken_at), {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </Text>
        </View>
      ) : null}

      {asking ? (
        <View style={box} testID="store-withdraw-confirm">
          <Text size={13.5}>{t("confirm")}</Text>
          {failed ? (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <Icon name="info" size={13} tone="redText" />
              <Text size={12.5} tone="redText">
                {t("failed")}
              </Text>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              testID="store-withdraw-yes"
              label={t("confirmYes")}
              size="md"
              loading={busy}
              onPress={() => void withdraw()}
            />
            <Button
              testID="store-withdraw-no"
              label={t("confirmNo")}
              variant="outline"
              size="md"
              disabled={busy}
              onPress={() => setAsking(false)}
            />
          </View>
        </View>
      ) : (
        <Button
          testID="store-not-mine"
          label={t("notMine")}
          variant="ghost"
          size="sm"
          style={{ alignSelf: "flex-start" }}
          onPress={() => setAsking(true)}
        />
      )}
    </View>
  );
}
