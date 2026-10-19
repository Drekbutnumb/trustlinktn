import { router, type Href } from "expo-router";
import { Fragment } from "react";
import { Pressable, View } from "react-native";

import { hitSlopFor, Text } from "@/components/ui";
import { HOW_WE_VERIFY } from "@/features/journey";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { helpHref, ROUTES } from "@/lib/routes";

import { FACT_LINKS, type FactLink } from "../web/data";

export interface FactLinksProps {
  withHow?: boolean;
  withCopy?: boolean;
}

export function factHref(id: FactLink, signedIn: boolean): string {
  return id === "help" ? helpHref(signedIn) : ROUTES[id];
}

export function FactLinks({ withHow = false, withCopy = false }: FactLinksProps) {
  const t = useTranslations("info.links");
  const { isSignedIn } = useMe();
  const links: { id: string; label: string; href: string }[] = [
    ...(withHow ? [{ id: "how", label: t("how"), href: HOW_WE_VERIFY }] : []),
    ...FACT_LINKS.map((id) => ({ id, label: t(id), href: factHref(id, isSignedIn) })),
  ];
  return (
    <View style={{ gap: 2 }} testID="fact-links">
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
        {links.map((l, i) => (
          <Fragment key={l.id}>
            {i > 0 ? (
              <Text size={12} tone="faint" accessibilityElementsHidden>
                {" · "}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="link"
              testID={`fact-link-${l.id}`}
              onPress={() => router.push(l.href as Href)}
              hitSlop={hitSlopFor(36)}
              style={{ minHeight: 36, justifyContent: "center" }}
            >
              <Text size={12} tone="faint" style={{ textDecorationLine: "underline" }}>
                {l.label}
              </Text>
            </Pressable>
          </Fragment>
        ))}
      </View>
      {withCopy ? (
        <Text size={12} tone="faint">
          {t("copy")}
        </Text>
      ) : null}
    </View>
  );
}
