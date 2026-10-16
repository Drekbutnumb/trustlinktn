/**
 * "Qui a regardé vos informations" (website: WhoLooked; drawing settings-desktop, privacy): every
 * time a store looked at her record, her number or her address inside an order with her, or
 * checked her number, logged and shown to her (`GET /me/record/views`), newest first, "Voir plus"
 * for older ones. Only the store's public name: never a person. The link to her profile stays.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Avatar, Button, Divider, Kicker, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { profileHref, storeHref } from "@/lib/routes";

import { appendPage } from "../logic";
import { recordViews, type RecordViews } from "../web/api";
import { GoLink, Locked, useLoad } from "./parts";

type Seen = RecordViews["items"][number];
const WHAT = ["record", "phone", "address", "buyer_report"] as const;

export function WhoLooked({ nickname }: { nickname: string | null }) {
  const t = useTranslations("settings.privacy.looked");
  const format = useFormatter();
  const first = useLoad((signal) => recordViews(null, signal));
  // the pages added by "Voir plus", after the first one (read again with it on a pull to refresh)
  const [more, setMore] = useState<{ items: Seen[]; next: string | null; after: unknown } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const base = first.data;
  const extra = more && more.after === base ? more : null;
  const items = appendPage(base?.items ?? [], extra?.items ?? []);
  const next = extra ? extra.next : (base?.next_cursor ?? null);
  const loadMore = async () => {
    if (!next || busy) return;
    setBusy(true);
    try {
      const r = await recordViews(next);
      setMore({ items: [...(extra?.items ?? []), ...r.items], next: r.next_cursor, after: base });
    } catch {
      // the button stays: she can try again
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 13, gap: 10 }} testID="settings-looked">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Kicker tone="text" header>
            {t("k")}
          </Kicker>
        </View>
        <Locked label={t("all")} />
      </View>
      {base && items.length === 0 ? (
        <Text size={13} tone="muted">
          {t("none")}
        </Text>
      ) : null}
      {items.map((v, i) => (
        <View key={v.id}>
          {i > 0 ? <Divider /> : null}
          <Row
            v={v}
            when={format.dateTime(new Date(v.at), {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          />
        </View>
      ))}
      {next ? (
        <Button
          variant="outline"
          size="sm"
          label={t("more")}
          loading={busy}
          onPress={() => void loadMore()}
          testID="looked-more"
          style={{ alignSelf: "flex-start" }}
        />
      ) : null}
      <Text size={12.5} tone="muted">
        {t("sub")}
      </Text>
      {nickname ? <GoLink label={t("go")} href={profileHref(nickname)} /> : null}
    </View>
  );
}

function Row({ v, when }: { v: Seen; when: string }) {
  const t = useTranslations("settings.privacy.looked");
  const what = (WHAT as readonly string[]).includes(v.what)
    ? t(`what.${v.what as (typeof WHAT)[number]}`)
    : v.what;
  const slug = v.store.slug;
  const body = (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}
      testID="looked-row"
    >
      <Avatar name={v.store.name} size={32} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text size={13.5}>
          <Text size={13.5} weight={700}>
            {v.store.name}
          </Text>{" "}
          {what}
        </Text>
        <Text face="mono" size={11} tone="faint">
          {when}
          {v.order_reference ? ` · ${v.order_reference}` : ""}
        </Text>
      </View>
    </View>
  );
  if (!slug) return body;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(storeHref(slug) as Href)}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, minHeight: 44 })}
    >
      {body}
    </Pressable>
  );
}
