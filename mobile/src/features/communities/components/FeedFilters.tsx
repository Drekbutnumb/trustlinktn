/**
 * The feed's filters on the phone: the website shows the communities as chips and "SUJETS DE LA
 * SEMAINE" in its right column; here they wait in one "Filtrer" sheet so the posts come first.
 * What is on shows under the feed's title as chips that take it off again.
 */
import { Pressable, View } from "react-native";

import { Button, Icon, Label, Pill, Sheet, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Community, Subject } from "../api";
import { SubjectsChips } from "./SideParts";

/** "Filtrer": the communities (one at a time, "Toutes" for all) and the week's subjects. */
export function FilterSheet({
  open,
  onClose,
  communities,
  community,
  onCommunity,
  subjects,
  subject,
  onSubject,
}: {
  open: boolean;
  onClose: () => void;
  communities: Community[];
  community: string | null;
  onCommunity: (slug: string | null) => void;
  subjects: Subject[];
  subject: string | null;
  onSubject: (key: string | null) => void;
}) {
  const app = useTranslations("app.communities");
  const t = useTranslations("home.community");
  const tTabs = useTranslations("shell.tabs");
  const tf = useTranslations("market.filterPanel");
  const common = useTranslations("common.actions");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={app("filterTitle")}
      testID="community-filters"
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            label={tf("clearAll")}
            variant="outline"
            style={{ flex: 1 }}
            disabled={community === null && subject === null}
            onPress={() => {
              onCommunity(null);
              onSubject(null);
            }}
          />
          <Button label={common("close")} style={{ flex: 1 }} onPress={onClose} />
        </View>
      }
    >
      <View style={{ gap: 8 }} accessibilityLabel={t("chipsAria")}>
        <Label accessibilityRole="header">{tTabs("communities")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Pill label={t("all")} on={community === null} onPress={() => onCommunity(null)} />
          {communities.map((c) => (
            <Pill
              key={c.slug}
              testID="community-chip"
              label={`#${c.name}`}
              count={c.post_count}
              on={community === c.slug}
              onPress={() => onCommunity(community === c.slug ? null : c.slug)}
            />
          ))}
        </View>
      </View>
      <SubjectsChips subjects={subjects} picked={subject} onPick={onSubject} />
    </Sheet>
  );
}

/** What is on (a community, a subject), each with its ✕; nothing when the feed is unfiltered. */
export function ActiveFilters({
  items,
  onRemove,
}: {
  items: { key: string; label: string }[];
  onRemove: (key: string) => void;
}) {
  const tf = useTranslations("market.filterPanel");
  const theme = useTheme();
  if (items.length === 0) return null;
  return (
    <View
      testID="community-active-filters"
      style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}
    >
      {items.map((f) => (
        <Pressable
          key={f.key}
          accessibilityRole="button"
          accessibilityLabel={`${f.label} · ${tf("remove")}`}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => onRemove(f.key)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 32,
            maxWidth: "100%",
            paddingStart: 11,
            paddingEnd: 8,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            borderRadius: theme.radii.pill,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Text size={12.5} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
            {f.label}
          </Text>
          <Icon name="close" size={12} />
        </Pressable>
      ))}
    </View>
  );
}
