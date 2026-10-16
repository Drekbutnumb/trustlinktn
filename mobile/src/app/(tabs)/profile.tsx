import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  Label,
  ListRow,
  Screen,
  Segmented,
  SwitchRow,
  Text,
  useToast,
} from "@/components/ui";
import { AssistantRow } from "@/features/assistant";
import { DemoPersonas } from "@/features/demo";
import { TicketSheet } from "@/features/settings";
import { menuFor, useAudience } from "@/features/shell";
import { logout, useCounters, useMe } from "@/lib/api";
import { DEMO_TOOLS } from "@/lib/config";
import { LOCALES, useAppLocale, useTranslations, type Locale } from "@/lib/i18n";
import { useTheme, useThemeControls } from "@/theme";

/**
 * Profil: the account hub of the phone. The website keeps these in its left menu and account menu;
 * here: who I am, the rest of the menu with its counters, my preferences, signing out.
 */
export default function ProfileTab() {
  const tApp = useTranslations("app.profileTab");
  const tMenu = useTranslations("shell.menu");
  const tAccount = useTranslations("shell.account");
  const tLocales = useTranslations("common.locales");
  const { me } = useMe();
  const { counters } = useCounters();
  const { audience, staff } = useAudience();
  const { locale, setLocale } = useAppLocale();
  const theme = useTheme();
  const { setMode, setReducedMotion } = useThemeControls();
  const toast = useToast();
  const [ticketOpen, setTicketOpen] = useState(false);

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
    <Screen title={tMenu("profile")} testID="profile-tab">
      {me ? (
        <Card onPress={() => me.nickname && router.push(`/profile/${me.nickname}` as Href)}>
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
          {menuFor(audience, staff).map((item, i) => (
            <View key={item.id}>
              {i > 0 ? <Divider inset={44} /> : null}
              <ListRow
                testID={`menu-${item.id}`}
                icon={item.icon}
                title={item.id === "settings" ? tAccount("settings") : tMenu(item.id)}
                end={
                  item.badge && counters ? (
                    <Badge count={counters[item.badge] ?? 0} hot={item.badge !== "saved_unseen"} />
                  ) : null
                }
                onPress={() => router.push(item.href as Href)}
              />
            </View>
          ))}
          <Divider inset={44} />
          {/* the website's account menu: "Contacter un modérateur" opens the ticket window */}
          <ListRow
            testID="menu-contact-moderator"
            icon="flag"
            title={tAccount("moderator")}
            onPress={() => setTicketOpen(true)}
          />
          <AssistantRow />
        </Card>
      ) : null}
      <TicketSheet open={ticketOpen} onClose={() => setTicketOpen(false)} />

      <View style={{ gap: 8 }}>
        <Label>{tApp("preferences")}</Label>
        <Card>
          <View style={{ gap: 6 }}>
            <Text size={13} weight={600} tone="muted">
              {tApp("language")}
            </Text>
            <Segmented
              testID="locale-switch"
              options={LOCALES.map((l) => ({ id: l, label: tLocales(l) }))}
              value={locale}
              onChange={(l: Locale) => setLocale(l)}
            />
            <SwitchRow
              label={tApp("darkMode")}
              value={theme.mode === "dark"}
              onChange={(on) => setMode(on ? "dark" : "light")}
            />
            <SwitchRow
              label={tApp("reducedMotion")}
              value={theme.reducedMotion}
              onChange={setReducedMotion}
            />
          </View>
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
