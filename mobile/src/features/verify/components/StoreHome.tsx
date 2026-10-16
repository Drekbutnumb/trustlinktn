/**
 * "Cette page fait partie de la boutique X sur TrustLinkTN" (website: verify/components/StoreHome):
 * the checked page is one its verified owner linked to her store (a store born here, or another
 * page of the same store); a tap opens that store's page. Nothing for a store's own page or a page
 * with no store page.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { api, unwrap } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { storeHref } from "@/lib/routes";

export function StoreHome({ profileId }: { profileId: string }) {
  const t = useTranslations("verify.report");
  const [home, setHome] = useState<{ slug: string; name: string } | null>(null);
  useEffect(() => {
    let alive = true;
    unwrap(
      api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
        params: { path: { profile_id: profileId } },
      }),
    ).then(
      (out) => alive && out.linked && setHome({ slug: out.slug, name: out.name ?? out.slug }),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [profileId]);
  if (!home) return null;
  return (
    <Pressable
      testID="report-store-home"
      accessibilityRole="link"
      onPress={() => router.push(storeHref(home.slug) as Href)}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
    >
      <Icon name="link" size={14} tone="muted" />
      <View style={{ flex: 1 }}>
        <Text size={13.5} tone="muted">
          {t.rich("linkedPage", {
            name: home.name,
            b: (chunks) => (
              <Text size={13.5} weight={700}>
                {chunks}
              </Text>
            ),
          })}{" "}
          <Text size={13.5} weight={700} tone="redText">
            {`${t("seeStore")} ›`}
          </Text>
        </Text>
      </View>
    </Pressable>
  );
}
