/**
 * "Remplir depuis ma page Instagram (phrase, catégorie, hashtags)" (website
 * steps/PrefillButton.tsx, drawing `fillFromPage`, build map STO-8): reads what the store's page
 * says and fills the line, the categories, the hashtags (and the logo while there is none).
 * Nothing is saved until "Enregistrer"; "Annuler" puts the form back. Under it, the facts of the
 * proposal. Never shown to a store born here.
 */
import { ActivityIndicator, Pressable, View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { platformName } from "../../logic";
import { removedOf, unreadReason } from "../../web/prefill";
import type { PrefillProps, StoreSetup } from "../../web/types";
import { Note } from "../parts";

export function PrefillButton({ store, prefill }: { store: StoreSetup; prefill: PrefillProps }) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.prefill");
  const locale = useLocale();
  const reference = useReference();
  const platform = platformName(reference.data, store.profile?.platform, locale);
  const { state } = prefill;
  const filled = state.status === "proposed" || state.status === "kept";
  const busy = state.status === "loading" || (state.status === "proposed" && state.keeping);

  const label =
    state.status === "loading"
      ? tr("loading", { platform })
      : state.status === "proposed"
        ? tr("filled", { platform })
        : state.status === "kept"
          ? tr("kept", { platform })
          : tr("fill", { platform });

  return (
    <View style={{ gap: 8 }} testID="prefill">
      <Pressable
        testID="prefill-button"
        accessibilityRole="button"
        aria-busy={busy}
        aria-selected={filled}
        disabled={busy}
        onPress={prefill.onFill}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          minHeight: 52,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: t.radii.strip,
          borderWidth: 1.5,
          borderStyle: filled ? "solid" : "dashed",
          borderColor: filled ? t.colors.green : pressed ? t.colors.text : t.colors.lineHi,
          backgroundColor: filled ? t.colors.greenBg : "transparent",
        })}
      >
        {state.status === "loading" ? (
          <ActivityIndicator size="small" color={t.colors.muted} />
        ) : (
          <Icon name="sparkles" size={16} tone={filled ? "text" : "muted"} strokeWidth={2.1} />
        )}
        <Text
          size={12.5}
          weight={700}
          tone={filled ? "text" : "muted"}
          align="center"
          style={{ flexShrink: 1 }}
        >
          {label}
        </Text>
      </Pressable>
      <View accessibilityLiveRegion="polite" testID="prefill-note">
        <PrefillNote prefill={prefill} platform={platform} />
      </View>
    </View>
  );
}

function PrefillNote({ prefill, platform }: { prefill: PrefillProps; platform: string }) {
  const tr = useTranslations("setup.steps.prefill");
  const format = useFormatter();
  const { state } = prefill;

  if (state.status === "reading") return <Note>{tr("reading", { platform })}</Note>;
  if (state.status === "unavailable") {
    const why = unreadReason(state.lastResult);
    return (
      <Note tone="warnText">
        {tr("unavailable", { platform })} {why ? tr(`why.${why}`) : null}
      </Note>
    );
  }
  if (state.status === "empty") return <Note>{tr("empty", { platform })}</Note>;
  if (state.status === "error") {
    return (
      <Text size={12.5} weight={600} tone="redText" accessibilityRole="alert">
        {state.code === "not_saved" ? tr("notSaved") : tr("error")}
      </Text>
    );
  }
  if (state.status !== "proposed") return null;

  const { proposal, keeping } = state;
  const removed = removedOf(proposal);
  const leftOut = proposal.hashtags?.left_out ?? 0;
  const date = proposal.snapshot_at
    ? format.dateTime(new Date(proposal.snapshot_at), { dateStyle: "medium" })
    : null;

  return (
    <View style={{ gap: 4 }} testID="prefill-proposal">
      <Note>
        {date ? `${tr("readOn", { date })} ` : ""}
        {tr("notSavedYet")}
        {proposal.refreshing ? ` ${tr("refreshing")}` : ""}
      </Note>
      {removed.length > 0 ? (
        <Note>
          {tr("removedLine", { list: format.list(removed.map((code) => tr(`removed.${code}`))) })}
        </Note>
      ) : null}
      {leftOut > 0 ? <Note>{tr("tagsLeftOut", { count: leftOut })}</Note> : null}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <Button
          testID="prefill-keep"
          icon="check"
          label={tr("keep")}
          loading={keeping}
          disabled={keeping}
          onPress={prefill.onKeep}
        />
        <Button
          testID="prefill-undo"
          variant="outline"
          label={tr("undo")}
          disabled={keeping}
          onPress={prefill.onUndo}
        />
      </View>
    </View>
  );
}
