/**
 * The rest of "L'enseigne" (website steps/HashtagsField.tsx, ShopFields.tsx, LogoRow.tsx): the
 * shop hashtags, "Avez-vous un magasin où l'on peut venir ?" with the address, the governorate (a
 * sheet of the 24), the ready opening hours and the Maps link, then the logo and the page's tint.
 * The logo comes from the phone's photos or its camera (`pickFiles({ camera })`).
 */
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Input, Kicker, OutlineChip, Pill, Segmented, Text } from "@/components/ui";
import { isApiError, pickFiles, toUploadSource } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { tintColors } from "../../logic";
import {
  HASHTAG_INPUT_MAX,
  hoursPresets,
  NAMED_TINTS,
  SHOP_ADDRESS_MAX,
  type NamedTint,
} from "../../web/components/steps/data";
import {
  checkHashtag,
  hashtagIdeas,
  hoursOfPreset,
  hoursPresetOf,
  limitOf,
  mapsStateOf,
  normaliseMapsLink,
  type MapsState,
} from "../../web/components/steps/rules";
import type { SetupCardProps } from "../../web/components/steps/types";
import { DEFAULT_TINT, labelOf } from "../../web/data";
import { FieldError, GovernorateSheet, Note, PickerField, StoreLogo } from "../parts";

/* ---------------------------------------------------------------- hashtags */

export function HashtagsField({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.identity");
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const max = limitOf(reference, "hashtags_max");
  const tags = details.hashtags;
  const canAdd = tags.length < max;
  const ideas = canAdd ? hashtagIdeas(details.categories, tags) : [];

  function add(word: string) {
    const check = checkHashtag(word, tags, max);
    if (check.ok) {
      onDetailsChange({ hashtags: [...tags, check.tag] });
      setDraft("");
      setProblem(null);
      return;
    }
    if (check.problem === "empty" || check.problem === "duplicate") {
      setDraft("");
      setProblem(null);
      return;
    }
    setProblem(check.problem);
  }

  return (
    <View style={{ gap: 8 }} testID="hashtags">
      <Kicker>{tr("hashtags", { count: tags.length, max })}</Kicker>
      {tags.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
          {tags.map((tag) => (
            <View
              key={tag}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                height: 34,
                paddingStart: 11,
                paddingEnd: 4,
                borderRadius: t.radii.tag,
                borderWidth: 1,
                borderColor: t.colors.lineHi,
                backgroundColor: t.colors.panel2,
              }}
            >
              <Text face="mono" size={13} weight={600}>
                #{tag}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("removeTag", { tag: `#${tag}` })}
                hitSlop={8}
                onPress={() => onDetailsChange({ hashtags: tags.filter((item) => item !== tag) })}
                style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="close" size={11} tone="muted" strokeWidth={3} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {canAdd ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="hashtag-input"
              mono
              value={draft}
              maxLength={HASHTAG_INPUT_MAX}
              placeholder={tr("hashtagPlaceholder")}
              accessibilityLabel={tr("hashtagAria")}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onChangeText={(text) => {
                setDraft(text);
                setProblem(null);
              }}
              onSubmitEditing={() => add(draft)}
            />
          </View>
          <Button
            variant="outline"
            size="lg"
            label={tr("add")}
            onPress={() => add(draft)}
            haptic={false}
          />
        </View>
      ) : null}
      {ideas.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }} testID="hashtag-ideas">
          {ideas.map((idea) => (
            <Pill
              role="checkbox"
              key={idea}
              mono
              label={`+ #${idea}`}
              on={false}
              onPress={() => add(idea)}
            />
          ))}
        </View>
      ) : null}
      <Note>{tr("hashtagsNote")}</Note>
      <FieldError code={problem ?? errors.hashtags} max={max} />
    </View>
  );
}

/* ---------------------------------------------------------------- the real shop */

const MAPS_TONE: Record<MapsState, "muted" | "green" | "warnText"> = {
  empty: "muted",
  ok: "green",
  bad: "warnText",
};

export function ShopFields({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.identity");
  const ta = useTranslations("app.setup");
  const locale = useLocale();
  const [govOpen, setGovOpen] = useState(false);
  const hasShop = details.has_shop;
  const picked = reference.governorates.find((gov) => gov.code === details.shop_governorate);
  const pickedName = picked ? labelOf(picked.name, locale) : "";
  const hours = hoursPresetOf(details.shop_hours);

  return (
    <View style={{ gap: 8 }} testID="shop">
      <Kicker>{tr("shop")}</Kicker>
      <Segmented
        testID="has-shop"
        options={[
          { id: "yes", label: tr("shopYes") },
          { id: "no", label: tr("shopNo") },
        ]}
        value={hasShop === true ? "yes" : hasShop === false ? "no" : "none"}
        onChange={(id) => onDetailsChange({ has_shop: id === "yes" })}
      />
      <FieldError code={errors.has_shop} />

      {hasShop ? (
        <View
          testID="shop-place"
          style={{
            gap: 12,
            padding: 14,
            borderRadius: t.radii.lg,
            borderWidth: 1,
            borderColor: t.colors.lineHi,
            backgroundColor: t.colors.input,
          }}
        >
          <Input
            testID="address-input"
            label={tr("address")}
            value={details.shop_address}
            placeholder={tr("addressPlaceholder")}
            maxLength={SHOP_ADDRESS_MAX}
            accessibilityLabel={tr("addressAria")}
            onChangeText={(text) => onDetailsChange({ shop_address: text })}
          />
          <FieldError code={errors.shop_address} />
          <PickerField
            testID="shop-governorate"
            label={tr("governorate")}
            value={pickedName}
            placeholder={ta("pick")}
            accessibilityLabel={
              pickedName ? tr("governorateValue", { name: pickedName }) : tr("governorateAria")
            }
            onPress={() => setGovOpen(true)}
          />
          <FieldError code={errors.shop_governorate} />
          <GovernorateSheet
            open={govOpen}
            title={tr("governorateAria")}
            reference={reference}
            value={details.shop_governorate}
            onPick={(code) => onDetailsChange({ shop_governorate: code })}
            onClose={() => setGovOpen(false)}
          />

          <View style={{ gap: 8 }}>
            <Kicker>{tr("hours")}</Kicker>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
              {hoursPresets.map((preset) => {
                const on = hours === preset.id;
                return (
                  <Pill
                    role="checkbox"
                    key={preset.id}
                    testID={`hours-${preset.id}`}
                    label={tr(`hoursPresets.${preset.id}`)}
                    on={on}
                    // a second tap on the picked one clears it
                    onPress={() =>
                      onDetailsChange({ shop_hours: on ? null : hoursOfPreset(preset.id) })
                    }
                  />
                );
              })}
            </View>
            <FieldError code={errors.shop_hours} />
          </View>

          <MapsField
            value={details.maps_url}
            error={errors.maps_url}
            onChange={(maps_url) => onDetailsChange({ maps_url })}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * "LIEN GOOGLE MAPS": the field, its chip ("facultatif", "lien reconnu ✓", "pas un lien Maps") and
 * "Coller". Only a real Maps link (or nothing) goes up, so a half-typed link never blocks the
 * other changes of the same save.
 */
function MapsField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (url: string) => void;
}) {
  const tr = useTranslations("setup.steps.identity");
  const ta = useTranslations("app.setup");
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState<string | null>(null);
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) setText(value);
  }
  const state = mapsStateOf(text);

  function take(next: string) {
    setText(next);
    const nextState = mapsStateOf(next);
    if (nextState === "bad") return;
    const url = nextState === "ok" ? normaliseMapsLink(next) : "";
    setSent(url);
    onChange(url);
  }

  return (
    <View style={{ gap: 8 }} testID="maps">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Kicker>{tr("maps")}</Kicker>
        </View>
        <OutlineChip label={tr(`mapsState.${state}`)} tone={MAPS_TONE[state]} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="maps-input"
            mono
            value={text}
            placeholder={tr("mapsPlaceholder")}
            accessibilityLabel={tr("mapsAria")}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={take}
            style={{ textAlign: "left", writingDirection: "ltr", fontSize: 13 }}
          />
        </View>
        <Button
          variant="outline"
          size="lg"
          icon="clipboard"
          label={ta("paste")}
          haptic={false}
          onPress={async () => {
            try {
              const pasted = (await Clipboard.getStringAsync()).trim();
              if (pasted) take(pasted);
            } catch {
              // nothing to paste
            }
          }}
        />
      </View>
      <FieldError code={error} />
      <Note>{tr("mapsNote")}</Note>
    </View>
  );
}

/* ---------------------------------------------------------------- the logo */

type Upload = { status: "idle" } | { status: "busy" } | { status: "error"; code: string };

function isNamedTint(code: string): code is NamedTint {
  return (NAMED_TINTS as readonly string[]).includes(code);
}

export function LogoRow({
  reference,
  details,
  onDetailsChange,
  onImportLogo,
  errors,
  name,
}: SetupCardProps & { name: string }) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.identity");
  const ta = useTranslations("app.setup");
  const [upload, setUpload] = useState<Upload>({ status: "idle" });
  const tints = reference.tints.length > 0 ? reference.tints : [DEFAULT_TINT];
  const tint = details.tint && tints.includes(details.tint) ? details.tint : tints[0];
  const logoUrl = details.logo?.url ?? null;
  const busy = upload.status === "busy";
  const tintName = (code: string) => (isNamedTint(code) ? tr(`tints.${code}`) : code);

  async function pick(camera: boolean) {
    const [asset] = await pickFiles({ camera }).catch(() => []);
    if (!asset) return;
    setUpload({ status: "busy" });
    try {
      const file = await toUploadSource(asset);
      await onImportLogo(file as unknown as File);
      setUpload({ status: "idle" });
    } catch (error) {
      setUpload({ status: "error", code: isApiError(error) ? error.code : "network" });
    }
  }

  return (
    <View style={{ gap: 10 }} testID="logo">
      <Kicker>{tr("logo")}</Kicker>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <StoreLogo name={name} url={logoUrl} size={48} />
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={tr("tintsAria")}
          style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 2 }}
        >
          {tints.map((code) => {
            const on = tint === code;
            const c = tintColors(code, t.colors as unknown as Record<string, string>, t.mode);
            return (
              <Pressable
                key={code}
                testID={`tint-${code}`}
                accessibilityRole="radio"
                accessibilityLabel={tintName(code)}
                aria-checked={on}
                onPress={() => onDetailsChange({ tint: code })}
                hitSlop={4}
                style={{ width: 36, height: 40, alignItems: "center", justifyContent: "center" }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    borderWidth: 2,
                    borderColor: on ? t.colors.text : "transparent",
                    padding: 2,
                  }}
                >
                  <View
                    style={{ flex: 1, borderRadius: 12, overflow: "hidden", flexDirection: "row" }}
                  >
                    <View style={{ flex: 1, backgroundColor: c.light }} />
                    <View style={{ flex: 1, backgroundColor: c.st }} />
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <Button
          testID="logo-import"
          variant="outline"
          icon={busy ? undefined : "picture"}
          loading={busy}
          label={busy ? tr("logoImporting") : logoUrl ? tr("logoChange") : tr("logoImport")}
          disabled={busy}
          onPress={() => void pick(false)}
        />
        <Button
          testID="logo-camera"
          variant="outline"
          icon="image"
          label={ta("takePhoto")}
          disabled={busy}
          onPress={() => void pick(true)}
        />
        {logoUrl && !busy ? (
          <Button
            testID="logo-remove"
            variant="ghost"
            label={tr("logoRemove")}
            onPress={() => onDetailsChange({ logo: null })}
          />
        ) : null}
      </View>
      <FieldError
        code={upload.status === "error" ? upload.code : (errors.logo_media_id ?? errors.tint)}
      />
    </View>
  );
}
