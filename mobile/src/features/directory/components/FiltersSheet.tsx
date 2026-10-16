import { useMemo, type ReactNode } from "react";
import { View } from "react-native";

import { Button, Label, Pill, Sheet } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";

import { platformChoices } from "../logic";
import type { DirectoryCommunity } from "../web/api";
import { NATIVE_PLATFORM } from "../web/data";
import { isFiltered, NO_FILTERS, type Filters } from "../web/rules";

function Row({ label, testID, children }: { label: string; testID: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }} testID={testID} accessibilityRole="radiogroup">
      <Label>{label}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {children}
      </View>
    </View>
  );
}

/**
 * The website's two selects ("Toutes les plateformes", "Toutes les communautés") as a sheet of
 * pills: a tap filters the list at once. The communities row shows only when the communities
 * module answers. "Effacer les filtres" keeps the order, as on the website.
 */
export function FiltersSheet({
  open,
  onClose,
  filters,
  onChange,
  communities,
}: {
  open: boolean;
  onClose: () => void;
  filters: Filters;
  onChange: (next: Filters) => void;
  communities: readonly DirectoryCommunity[];
}) {
  const t = useTranslations("directory.filters");
  const tApp = useTranslations("app.directory");
  const { data: reference } = useReference();
  const words = useLookupWords();
  const platforms = useMemo(() => platformChoices(reference?.platforms), [reference]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tApp("filters")}
      testID="directory-filters-sheet"
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          {isFiltered({ ...filters, q: "" }) ? (
            <Button
              testID="directory-clear"
              label={t("clear")}
              variant="subtle"
              onPress={() => onChange({ ...NO_FILTERS, q: filters.q, sort: filters.sort })}
            />
          ) : null}
          <Button
            testID="directory-filters-done"
            label={tApp("show")}
            style={{ flex: 1 }}
            onPress={onClose}
          />
        </View>
      }
    >
      <Row label={t("platformLabel")} testID="directory-platform">
        <Pill
          role="radio"
          label={t("allPlatforms")}
          on={!filters.platform}
          onPress={() => onChange({ ...filters, platform: null })}
        />
        {platforms.map((p) => (
          <Pill
            key={p.code}
            role="radio"
            testID={`directory-platform-${p.code}`}
            label={
              p.code === NATIVE_PLATFORM
                ? t("native")
                : words.named("platforms", p.code, p.fallback)
            }
            on={filters.platform === p.code}
            onPress={() => onChange({ ...filters, platform: p.code })}
          />
        ))}
      </Row>
      {communities.length ? (
        <Row label={t("communityLabel")} testID="directory-community">
          <Pill
            role="radio"
            label={t("allCommunities")}
            on={!filters.community}
            onPress={() => onChange({ ...filters, community: null })}
          />
          {communities.map((c) => (
            <Pill
              key={c.slug}
              role="radio"
              testID={`directory-community-${c.slug}`}
              label={c.name}
              on={filters.community === c.slug}
              onPress={() => onChange({ ...filters, community: c.slug })}
            />
          ))}
        </Row>
      ) : null}
    </Sheet>
  );
}
