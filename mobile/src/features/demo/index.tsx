import { useEffect, useState } from "react";
import { View } from "react-native";

import { Card, Chip, Divider, Label, ListRow, Text, useToast } from "@/components/ui";
import {
  devLoginAs,
  devPersonas,
  toApiError,
  useCounters,
  useMe,
  type DevPersona,
} from "@/lib/api";
import { useTranslations } from "@/lib/i18n";

/**
 * The jury demo's persona switch (the website's dev-only demo tools, src/features/demo): one tap
 * signs in as a seeded account through `POST /dev/login-as`. Hidden when the API has no dev tools.
 */
export function DemoPersonas() {
  const t = useTranslations("app.demo");
  const tErr = useTranslations("demo.errors");
  const tDemo = useTranslations("demo");
  const toast = useToast();
  const { me, reload } = useMe();
  // one signed-in account replaces another: its counters, not the previous account's (the open
  // tabs are drawn again for it by the frame, keyed by the account: features/frame useAccountKey)
  const { reload: reloadCounters } = useCounters();
  const [personas, setPersonas] = useState<DevPersona[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    devPersonas()
      .then((list) => {
        if (live) setPersonas(list);
      })
      .catch(() => {
        if (live) setPersonas(null);
      });
    return () => {
      live = false;
    };
  }, []);

  if (!personas?.length) return null;
  const canSignIn = personas.filter((p) => p.can_sign_in);

  return (
    <View style={{ gap: 8 }} testID="demo-personas">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Label>{t("title")}</Label>
        <Chip label={tDemo("chip")} variant="accent" size="sm" />
      </View>
      <Text tone="faint" size={12.5}>
        {t("hint")}
      </Text>
      <Card padded={false}>
        {canSignIn.map((p, i) => (
          <View key={p.key}>
            {i > 0 ? <Divider inset={14} /> : null}
            <ListRow
              testID={`persona-${p.key}`}
              title={p.label}
              subtitle={p.kind}
              end={
                me && p.account?.user_id === me.id ? (
                  <Chip label="✓" variant="green" size="sm" />
                ) : null
              }
              chevron={busy === null}
              onPress={async () => {
                if (busy) return;
                setBusy(p.key);
                try {
                  await devLoginAs(p.key);
                  await reload();
                  await reloadCounters();
                  toast.show(t("signedInAs", { name: p.label }), "success");
                } catch (error) {
                  const code = toApiError(error).code;
                  const known = [
                    "persona_not_found",
                    "no_account",
                    "account_inactive",
                    "rate_limited",
                    "network_error",
                  ];
                  toast.show(
                    known.includes(code) ? tErr(code as "unknown") : tErr("unknown", { code }),
                    "error",
                  );
                } finally {
                  setBusy(null);
                }
              }}
            />
          </View>
        ))}
      </Card>
    </View>
  );
}
