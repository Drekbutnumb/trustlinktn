/**
 * Sécurité (website: SecuritySection): her devices on a time line (this phone marked), "Déconnecter
 * partout ailleurs", one device at a time, the new-sign-in alert; a store: its sensitive actions
 * always ask an SMS code (a locked row); the last sign-in from this device.
 */
import { useState } from "react";
import { View } from "react-native";

import { Button, Card, Icon, Kicker, Text, useToast } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { isPhoneDevice, protectionOf } from "../logic";
import { listSessions, revokeOthers, revokeSession, saveSecurity, type Settings } from "../web/api";
import {
  Block,
  Fact,
  Loading,
  Locked,
  Row,
  Toggle,
  useErrorText,
  useLoad,
  Value,
  type Loaded,
} from "./parts";

type Session = {
  id: string;
  current?: boolean;
  device?: { platform?: string; browser?: string; system?: string } | null;
  last_used_at?: string | null;
  first_seen?: string | null;
};

export function SecuritySection({ s, store = false }: { s: Loaded<Settings>; store?: boolean }) {
  const t = useTranslations("settings.security");
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const tAccount = useTranslations("settings.account");
  const errorText = useErrorText(tAccount("failed"));
  const sessions = useLoad(listSessions);
  const [now] = useState(() => Date.now());
  const [alertOn, setAlertOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = (sessions.data?.items ?? []) as unknown[] as Session[];
  const alert = alertOn ?? (protectionOf(s.data)?.alert ?? true) === true;
  const current = rows.find((r) => r.current);
  const run = async (id: string, work: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await work();
      sessions.reload();
    } catch (e) {
      toast.show(errorText(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 14 }} testID="security-section">
      <Card>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Kicker tone="muted">{t("devices")}</Kicker>
            </View>
          </View>
          {!sessions.data ? <Loading rows={2} /> : null}
          <View>
            {rows.map((row) => {
              const at = row.last_used_at ?? row.first_seen;
              return (
                <View key={row.id} style={{ flexDirection: "row", gap: 12 }} testID="session">
                  {/* the time line: a dashed rail with a dot per device (green: this one) */}
                  <View style={{ width: 12, alignItems: "center" }}>
                    <View
                      style={{
                        position: "absolute",
                        top: 0,
                        bottom: 0,
                        width: 0,
                        borderStartWidth: 1,
                        borderStyle: "dashed",
                        borderColor: theme.colors.lineHi,
                      }}
                    />
                    <View
                      style={{
                        marginTop: 25,
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: row.current ? theme.colors.green : theme.colors.lineHi,
                      }}
                    />
                  </View>
                  <View
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingVertical: 8,
                    }}
                  >
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: theme.radii.tile,
                        borderWidth: 1,
                        borderColor: row.current ? theme.colors.green : theme.colors.line,
                        backgroundColor: row.current ? theme.colors.greenBg : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name={isPhoneDevice(row.device) ? "phone" : "box"} size={18} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text weight={700} size={14} numberOfLines={2}>
                        {t("deviceName", {
                          browser: row.device?.browser ?? "?",
                          system: row.device?.system ?? "?",
                        })}
                      </Text>
                      <Text face="mono" size={11.5} tone="muted">
                        {row.current ? t("now") : at ? format.relativeTime(new Date(at), now) : ""}
                      </Text>
                    </View>
                    {row.current ? (
                      <Fact tone="green" label={t("thisDevice")} stamp />
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        label={t("revoke")}
                        loading={busy === row.id}
                        onPress={() => void run(row.id, () => revokeSession(row.id))}
                      />
                    )}
                  </View>
                </View>
              );
            })}
          </View>
          <Button
            variant="secondary"
            block
            icon="signOut"
            label={t("revokeOthers")}
            loading={busy === "others"}
            disabled={rows.filter((r) => !r.current).length === 0}
            onPress={() => void run("others", revokeOthers)}
            testID="revoke-others"
          />
          <Text size={12.5} tone="muted">
            {t("unknown")}
          </Text>
        </View>
      </Card>

      <Block>
        <Row
          k={t("alert.k")}
          sub={t("alert.sub")}
          end={
            <Toggle
              on={alert}
              label={t("alert.k")}
              testID="alert-switch"
              onFlip={() =>
                void saveSecurity(!alert).then(
                  (r) => {
                    setAlertOn((r as { alert_new_sign_in: boolean }).alert_new_sign_in);
                    s.reload();
                  },
                  (e: unknown) => toast.show(errorText(e), "error"),
                )
              }
            />
          }
        />
        {store ? (
          <Row
            k={t("sms.k")}
            sub={t("sms.sub")}
            testID="sms-sensitive"
            end={<Locked label={t("sms.always")} />}
          />
        ) : null}
        <Row k={t("last.k")} sub={t("last.sub")}>
          <Value>
            {current?.last_used_at
              ? format.dateTime(new Date(current.last_used_at), {
                  dateStyle: "short",
                  timeStyle: "short",
                })
              : "—"}
          </Value>
        </Row>
      </Block>
    </View>
  );
}
