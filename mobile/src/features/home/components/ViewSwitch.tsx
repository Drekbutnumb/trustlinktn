import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Segmented } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { HOME_VIEWS, viewHref, type HomeView } from "../views";

/**
 * Litiges / Communautés / Marché (the website's home `ViewSwitch`, above both the Litiges and the
 * Communautés views): on the phone the other views are their own screens, all tabs (the Marché
 * without a button in the bar), so picking one jumps there and the bar stays.
 */
export function ViewSwitch({
  value,
  testID = "home-views",
}: {
  value: Exclude<HomeView, "market">;
  testID?: string;
}) {
  const t = useTranslations("home");
  return (
    <View accessibilityLabel={t("viewsAria")}>
      <Segmented<HomeView>
        testID={testID}
        options={HOME_VIEWS.map((v) => ({ id: v.id, label: t(`views.${v.id}`) }))}
        value={value}
        onChange={(next) => {
          const href = viewHref(value, next);
          if (href) router.push(href as Href);
        }}
      />
    </View>
  );
}
