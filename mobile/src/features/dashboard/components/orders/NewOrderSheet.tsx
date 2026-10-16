import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Button, Input, Label, Pill, Presence, Sheet, Text } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useNoScreenCaptureFirst } from "@/lib/no-capture";
import { useTheme } from "@/theme";

import { useLoad } from "../../hooks";
import { phoneOk } from "../../logic";
import { createBookOrder, lookupBuyer, myProducts } from "../../orders/api";
import { CHANNELS } from "../../orders/data";
import { PillRow } from "../parts";
import { BuyerCheck, type BuyerReport } from "./BuyerReport";

type Checked = "busy" | { report: BuyerReport | null } | "failed" | null;

/**
 * "Commande hors Marché" (drawing: the drawer "CARNET"; the website's NewOrder): an order taken on
 * Facebook, Instagram, TikTok or by phone. The store can check the number first (logged: the buyer
 * report's reviewed claims, her finished orders, the copy's watermark), picks the product, and the
 * buyer gets a WhatsApp message to confirm with a word: the order enters the book with its proof.
 * The number is only sent, never shown back. The sheet shows the buyer's watermarked report: the
 * phone blocks screenshots and recordings while it is open (the block first, then the sheet: an
 * Android sheet takes the block only when it opens).
 */
export function NewOrderSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const ready = useNoScreenCaptureFirst(open);
  // a fresh order each time it opens, kept while it closes (its window keeps the phone's block)
  return (
    <Presence open={open && ready}>
      <NewOrder onClose={onClose} onCreated={onCreated} />
    </Presence>
  );
}

function NewOrder({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const t = useTranslations("orders.board");
  const errors = useTranslations("errors.codes");
  const lang = useLocale();
  const theme = useTheme();
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("facebook");
  const [phone, setPhone] = useState("");
  const [checked, setChecked] = useState<Checked>(null);
  const products = useLoad((s) => myProducts(s));
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const rows = products.data ?? [];
  const product = picked ?? rows[0]?.id ?? null;
  const chosen = rows.find((p) => p.id === product) ?? null;
  const ok = phoneOk(phone);
  const preview = t("new.preview", {
    product: chosen?.name ?? "…",
    price: chosen?.price ? formatDinars(chosen.price, lang) : "…",
  });
  const box = {
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.input,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  } as const;

  const footer = (
    <View style={{ gap: 6 }}>
      <Button
        label={t("new.send")}
        block
        size="lg"
        disabled={!ok || !chosen || busy}
        loading={busy}
        testID="new-order-send"
        onPress={async () => {
          if (!chosen) return;
          setBusy(true);
          setError(null);
          try {
            const out = await createBookOrder({
              buyer_phone: phone,
              channel_code: channel,
              items: [{ name: chosen.name, qty: 1, unit_price: chosen.price ?? "0" }],
            });
            setSent(out.whatsapp_link);
            void Linking.openURL(out.whatsapp_link).catch(() => undefined);
            onCreated();
          } catch (e) {
            const code = e instanceof ApiError ? e.code : "";
            setError(errors.has(code as never) ? errors(code as never) : t("new.failed"));
          } finally {
            setBusy(false);
          }
        }}
      />
      {!ok ? (
        <Text size={12} tone="faint" align="center">
          {t("new.needPhone")}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Sheet open onClose={onClose} title={t("new.title")} testID="new-order" footer={footer}>
      <View style={{ gap: 14 }}>
        <Text caps size={10.5} tone="muted">
          {t("new.k")}
        </Text>
        <Text size={13.5} tone="muted">
          {t("new.lead")}
        </Text>

        <Label>{t("new.whereK")}</Label>
        <PillRow>
          {CHANNELS.map((c) => (
            <Pill
              size="sm"
              key={c}
              label={t(`new.channel.${c}`)}
              on={channel === c}
              onPress={() => setChannel(c)}
            />
          ))}
        </PillRow>

        <Label>{t("new.phoneK")}</Label>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Input
              value={phone}
              onChangeText={(v) => {
                setPhone(v);
                setChecked(null);
              }}
              keyboardType="phone-pad"
              inputMode="tel"
              autoComplete="off"
              placeholder="+216 •• ••• •••"
              accessibilityLabel={t("new.phoneAria")}
              mono
              testID="new-order-phone"
            />
          </View>
          <Button
            label={t("new.check")}
            variant="outline"
            size="lg"
            disabled={!ok || checked === "busy"}
            loading={checked === "busy"}
            onPress={async () => {
              setChecked("busy");
              try {
                const out = await lookupBuyer(phone);
                setChecked({ report: out.buyer_report ?? null });
              } catch {
                setChecked("failed");
              }
            }}
            testID="new-order-check-button"
          />
        </View>
        {checked && checked !== "busy" ? (
          <View style={box} testID="new-order-check">
            {checked === "failed" ? (
              <>
                <Text weight={700} size={13.5}>
                  {t("new.checkFailed")}
                </Text>
                <Text size={12.5} tone="muted">
                  {t("new.checkNote")}
                </Text>
              </>
            ) : (
              <BuyerCheck report={checked.report} />
            )}
          </View>
        ) : null}

        <Label>{t("new.productK")}</Label>
        <View style={{ gap: 6 }}>
          {rows.slice(0, 8).map((p) => {
            const on = product === p.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="radio"
                aria-checked={on}
                onPress={() => setPicked(p.id)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 48,
                  paddingHorizontal: 12,
                  borderRadius: theme.radii.md,
                  borderWidth: 1,
                  borderColor: on ? theme.colors.text : theme.colors.line,
                  backgroundColor: on || pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text weight={700} size={13.5} numberOfLines={1} style={{ flex: 1 }}>
                  {p.name}
                </Text>
                <Text face="mono" size={13}>
                  {p.price ? `${formatDinars(p.price, lang)} ${t("dt")}` : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={box}>
          <Text caps size={10.5} tone="muted">
            {t("new.previewK")}
          </Text>
          <Text size={13.5}>{preview}</Text>
        </View>

        {error ? (
          <Text size={13} tone="redText" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {sent ? (
          <View style={{ gap: 8 }} testID="new-order-sent">
            <Text size={13.5} tone="green">
              {t("new.sent")}
            </Text>
            <Button
              label={t("new.openWhatsapp")}
              variant="whatsapp"
              icon="whatsapp"
              onPress={() => void Linking.openURL(sent)}
            />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
