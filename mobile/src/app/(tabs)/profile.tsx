import { router, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, View } from "react-native";

import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  Label,
  ListRow,
  Screen,
  Text,
  useToast,
} from "@/components/ui";
import { AssistantRow } from "@/features/assistant";
import { DemoPersonas } from "@/features/demo";
import { useGuide } from "@/features/guide";
import { TicketSheet } from "@/features/settings";
import {
  badgeIsHot,
  hubMenuFor,
  menuTarget,
  ownProfileHref,
  PreferencesCard,
  TitleActions,
  useAudience,
  useRefocus,
  type MenuItem,
} from "@/features/shell";
import { logout, useCounters, useMe } from "@/lib/api";
import { DEMO_TOOLS, webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { helpHref } from "@/lib/routes";

export default function ProfileTab() {
  const tApp = useTranslations("app.profileTab");
  const tMenu = useTranslations("shell.menu");
  const tAccount = useTranslations("shell.account");
  const tBell = useTranslations("shell.bell");
  const tLinks = useTranslations("info.links");
  const tGuide = useTranslations("guide");
  const guide = useGuide();
  const { me, isSignedIn, reload: reloadMe } = useMe();
  const { counters, reload: reloadCounters } = useCounters();
  const { audience, staff } = useAudience();
  const toast = useToast();
  const [ticketOpen, setTicketOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const reload = useCallback(async () => {
    if (!isSignedIn) return;
    await Promise.all([reloadCounters().catch(() => null), reloadMe().catch(() => null)]);
  }, [isSignedIn, reloadCounters, reloadMe]);

  useRefocus(() => void reload());

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  };

  const titleOf = (item: MenuItem): string =>
    item.id === "notifications"
      ? tBell("title")
      : item.id === "settings"
        ? tAccount("settings")
        : tMenu(item.id);

  const open = (item: MenuItem) => {
    const target = menuTarget(item, webOrigin());
    if (target.kind === "web") void Linking.openURL(target.url).catch(() => undefined);
    else router.push(target.href as Href);
  };

  const helpRow = (
    <ListRow
      testID="menu-help"
      icon="info"
      title={tLinks("help")}
      onPress={() => router.push(helpHref(isSignedIn) as Href)}
    />
  );

  const kind = !me
    ? null
    : me.role === "admin"
      ? tAccount("staffAdmin")
      : me.role === "moderator"
        ? tAccount("staffModerator")
        : audience === "store"
          ? me.verified_store
            ? tAccount("storeVerified")
            : tAccount("storeUnverified")
          : tAccount("buyer");

  return (
    <Screen
      title={tMenu("profile")}
      testID="profile-tab"
      titleEnd={<TitleActions id="profile" prefs={false} />}
      onRefresh={isSignedIn ? () => void onRefresh() : undefined}
      refreshing={refreshing}
    >
      {me ? (
        <Card onPress={() => router.push(ownProfileHref(me) as Href)}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar name={me.nickname ?? me.display_name ?? "?"} size={48} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text face="display" weight={700} size={18} numberOfLines={1}>
                {me.nickname ? `@${me.nickname}` : (me.display_name ?? "")}
              </Text>
              <Text tone="muted" size={13}>
                {kind}
              </Text>
            </View>
          </View>
        </Card>
      ) : (
        <Card>
          <View style={{ gap: 10 }}>
            <Text face="display" weight={700} size={19}>
              {tApp("guestTitle")}
            </Text>
            <Text tone="muted">{tApp("guestText")}</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button
                testID="profile-sign-in"
                label={tApp("signIn")}
                onPress={() => router.push("/sign-in" as Href)}
              />
              <Button
                testID="profile-sign-up"
                label={tApp("signUp")}
                variant="outline"
                onPress={() => router.push("/sign-up" as Href)}
              />
            </View>
          </View>
        </Card>
      )}

      {me ? (
        <Card padded={false}>
          {hubMenuFor(audience, staff).map((item, i) => (
            <View key={item.id}>
              {i > 0 ? <Divider inset={44} /> : null}
              <ListRow
                testID={`menu-${item.id}`}
                icon={item.icon}
                title={titleOf(item)}
                subtitle={item.web ? tApp("onWebsite") : undefined}
                end={
                  item.badge && counters ? (
                    <Badge count={counters[item.badge] ?? 0} hot={badgeIsHot(item.badge)} />
                  ) : null
                }
                onPress={() => open(item)}
              />
            </View>
          ))}
          <Divider inset={44} />
          <ListRow
            testID="menu-guide"
            icon="list"
            title={tGuide("menu")}
            onPress={guide.active ? undefined : () => guide.open()}
          />
          <Divider inset={44} />
          <ListRow
            testID="menu-contact-moderator"
            icon="flag"
            title={tAccount("moderator")}
            onPress={() => setTicketOpen(true)}
          />
          <Divider inset={44} />
          {helpRow}
          <AssistantRow />
        </Card>
      ) : (
        <Card padded={false}>{helpRow}</Card>
      )}
      <TicketSheet open={ticketOpen} onClose={() => setTicketOpen(false)} />

      <View style={{ gap: 8 }}>
        <Label>{tApp("preferences")}</Label>
        <Card>
          <PreferencesCard />
        </Card>
      </View>

      {DEMO_TOOLS ? <DemoPersonas /> : null}

      {me ? (
        <Button
          testID="sign-out"
          label={tAccount("signOut")}
          variant="subtle"
          icon="signOut"
          block
          onPress={async () => {
            await logout();
            toast.show(tApp("signedOut"));
          }}
        />
      ) : null}
    </Screen>
  );
}
