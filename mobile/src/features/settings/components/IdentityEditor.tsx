/**
 * "L'enseigne et le magasin" (website: setup's StoreIdentityEditor in Paramètres › Boutique; the
 * same fields as the new store's set-up, saved the same way: a quiet save after each change, by the
 * website's own hook shared in `../setup/`): the name (a store born here edits it; a store with a
 * page shows its page's name), the one line, the store type, what it sells, up to five shop
 * hashtags, the real shop (address, governorate, ready opening hours, a Google Maps link), the logo
 * and the page's tint. A store with a page elsewhere first gets "Remplir depuis ma page".
 * Phone touch: in a sheet; the logo comes from the gallery.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Image } from "expo-image";

import { Button, Icon, Input, Label, Pill, Sheet, Text, tick } from "@/components/ui";
import { isApiError, pickFiles, toUploadSource, useReference } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absoluteUrl } from "../logic";
import { DEFAULT_TINT, initialsOf, labelOf } from "../setup/data";
import {
  hoursPresets,
  NAMED_TINTS,
  SHOP_ADDRESS_MAX,
  storeTypeIcon,
  TAGLINE_MAX,
  HASHTAG_INPUT_MAX,
} from "../setup/components/steps/data";
import {
  charsMissing,
  checkHashtag,
  hashtagIdeas,
  hoursOfPreset,
  hoursPresetOf,
  limitOf,
  mapsStateOf,
  normaliseMapsLink,
} from "../setup/components/steps/rules";
import { useStoreSetup } from "../setup/hooks/useStoreSetup";
import { prefillOf, removedOf, unreadReason } from "../setup/prefill";
import type { PrefillProps, SetupCardProps } from "../setup/types";
import { Loading } from "./parts";

export function IdentitySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("settings.shop.identity");
  const tk = useTranslations("settings.shop");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tk("identity.k")}
      footer={
        <Button
          block
          size="lg"
          variant="outline"
          label={t("close")}
          haptic={false}
          onPress={onClose}
        />
      }
    >
      {open ? <Editor /> : null}
    </Sheet>
  );
}

function Editor() {
  const setup = useStoreSetup();
  const te = useTranslations("setup.editors");
  const tc = useTranslations("common.actions");
  if (setup.load.status === "loading") return <Loading rows={4} />;
  if (setup.load.status === "error") {
    return (
      <View style={{ gap: 10 }}>
        <Text tone="redText">{te("error")}</Text>
        <Button variant="outline" icon="refresh" label={tc("retry")} onPress={setup.retry} />
      </View>
    );
  }
  const page =
    setup.load.store.kind === "page" && setup.load.store.verification.state === "verified";
  const props: SetupCardProps = {
    prefill: page ? prefillOf(setup) : undefined,
    store: setup.load.store,
    reference: setup.load.reference,
    details: setup.details,
    delivery: setup.delivery,
    steps: setup.load.store.steps,
    openStep: null,
    onOpenStep: () => undefined,
    onDetailsChange: setup.changeDetails,
    onDeliveryChange: setup.changeDelivery,
    onImportLogo: setup.importLogo,
    onSkipProduct: setup.skipProduct,
    saving: setup.saving,
    errors: setup.errors,
  };
  return (
    <View style={{ gap: 16 }} testID="identity-editor">
      {setup.saving !== "idle" ? (
        <Text
          size={12.5}
          tone={setup.saving === "error" ? "redText" : "muted"}
          accessibilityLiveRegion="polite"
        >
          {te(setup.saving)}
        </Text>
      ) : null}
      <Identity {...props} />
    </View>
  );
}

/** The line under a field the server (or a hint) refused. */
function FieldError({ code, max }: { code: string | null | undefined; max?: number }) {
  const t = useTranslations("setup.steps.errors");
  if (!code) return null;
  const key = code === "network_error" ? "network" : t.has(code) ? code : "unknown";
  return (
    <Text size={12.5} weight={600} tone="redText" accessibilityRole="alert">
      {t(key, { max: max ?? 0 })}
    </Text>
  );
}

function Identity(props: SetupCardProps) {
  const { store, reference, details, onDetailsChange, errors } = props;
  const t = useTranslations("setup.steps.identity");
  const locale = useLocale();
  const theme = useTheme();
  const native = store.kind === "here";
  const name = native ? details.name : details.name || store.profile?.name || "";
  const taglineMin = limitOf(reference, "tagline_min_length");
  const taglineLacks = charsMissing(details.tagline, taglineMin);
  const categories = reference.categories.filter((c) => c.parent === null);

  return (
    <>
      {props.prefill && !native ? <PrefillButton store={store} prefill={props.prefill} /> : null}
      <Input
        label={t("name")}
        accessibilityLabel={t("nameAria")}
        value={name}
        editable={native}
        maxLength={limitOf(reference, "name_max_length")}
        onChangeText={(v) => native && onDetailsChange({ name: v })}
        hint={native ? t("noteHere") : t("noteFromPage")}
        style={native ? undefined : { color: theme.colors.muted }}
      />
      <FieldError code={errors.name} max={limitOf(reference, "name_max_length")} />
      <Input
        label={t("tagline")}
        accessibilityLabel={t("taglineAria")}
        value={details.tagline}
        maxLength={TAGLINE_MAX}
        placeholder={t("taglinePlaceholder")}
        onChangeText={(v) => onDetailsChange({ tagline: v })}
        hint={taglineLacks > 0 ? t("minChars", { min: taglineMin }) : undefined}
      />
      <FieldError code={errors.tagline} />

      <View style={{ gap: 8 }}>
        <Label>{t("type")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {reference.store_types.map((type) => {
            const on = details.store_type === type.code;
            return (
              <Pressable
                key={type.code}
                accessibilityRole="radio"
                aria-checked={on}
                onPress={() => {
                  tick();
                  onDetailsChange({ store_type: type.code });
                }}
                style={{
                  width: "48.5%",
                  padding: 12,
                  gap: 6,
                  borderRadius: theme.radii.lg,
                  borderWidth: 1,
                  borderColor: on ? theme.colors.text : theme.colors.line,
                  borderBottomWidth: on ? 3 : 1,
                  borderBottomColor: on ? theme.colors.stepAmber : theme.colors.line,
                  backgroundColor: on ? theme.colors.panel2 : "transparent",
                }}
              >
                <Icon name={storeTypeIcon(type.code)} size={18} tone="stepAmber" />
                <Text weight={700} size={13.5}>
                  {labelOf(type.name, locale)}
                </Text>
                {type.hint ? (
                  <Text size={11.5} tone="muted">
                    {labelOf(type.hint, locale)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <FieldError code={errors.store_type} />
      </View>

      <View style={{ gap: 8 }}>
        <Label>{t("categories")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {categories.map((c) => {
            const on = details.categories.includes(c.code);
            return (
              <Pill
                key={c.code}
                label={labelOf(c.name, locale)}
                on={on}
                onPress={() =>
                  onDetailsChange({
                    categories: on
                      ? details.categories.filter((x) => x !== c.code)
                      : [...details.categories, c.code],
                  })
                }
              />
            );
          })}
        </View>
        <FieldError code={errors.categories} />
      </View>

      <Hashtags {...props} />
      <Shop {...props} />
      <Logo {...props} name={name} />
    </>
  );
}

function Hashtags({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTranslations("setup.steps.identity");
  const theme = useTheme();
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const max = limitOf(reference, "hashtags_max");
  const tags = details.hashtags;
  const canAdd = tags.length < max;
  const ideas = canAdd ? hashtagIdeas(details.categories, tags) : [];
  const add = (word: string) => {
    const check = checkHashtag(word, tags, max);
    if (check.ok) {
      tick();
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
  };
  return (
    <View style={{ gap: 8 }}>
      <Label>{t("hashtags", { count: tags.length, max })}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {tags.map((tag) => (
          <View
            key={tag}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              height: 34,
              paddingStart: 11,
              paddingEnd: 2,
              borderRadius: theme.radii.sm,
              borderWidth: 1,
              borderColor: theme.colors.lineHi,
              backgroundColor: theme.colors.panel2,
            }}
          >
            <Text face="mono" size={13} weight={700}>
              #{tag}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("removeTag", { tag: `#${tag}` })}
              onPress={() => onDetailsChange({ hashtags: tags.filter((x) => x !== tag) })}
              hitSlop={6}
              style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={11} strokeWidth={3} tone="muted" />
            </Pressable>
          </View>
        ))}
      </View>
      {canAdd ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Input
              value={draft}
              maxLength={HASHTAG_INPUT_MAX}
              placeholder={t("hashtagPlaceholder")}
              accessibilityLabel={t("hashtagAria")}
              autoCapitalize="none"
              autoCorrect={false}
              mono
              returnKeyType="done"
              onChangeText={(v) => {
                setDraft(v);
                setProblem(null);
              }}
              onSubmitEditing={() => add(draft)}
            />
          </View>
          <Button
            variant="secondary"
            label={t("add")}
            onPress={() => add(draft)}
            style={{ height: 46 }}
          />
        </View>
      ) : null}
      {ideas.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {ideas.map((idea) => (
            <Pill key={idea} label={`+ #${idea}`} on={false} mono onPress={() => add(idea)} />
          ))}
        </View>
      ) : null}
      <Text size={12} tone="muted">
        {t("hashtagsNote")}
      </Text>
      <FieldError code={problem ?? errors.hashtags} max={max} />
    </View>
  );
}

function Shop({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTranslations("setup.steps.identity");
  const th = useTranslations("setup.steps.identity.hoursPresets");
  const locale = useLocale();
  const theme = useTheme();
  const [govOpen, setGovOpen] = useState(false);
  const picked = reference.governorates.find((g) => g.code === details.shop_governorate);
  const hours = hoursPresetOf(details.shop_hours);
  return (
    <View style={{ gap: 8 }}>
      <Label>{t("shop")}</Label>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {(
          [
            [true, "shopYes"],
            [false, "shopNo"],
          ] as const
        ).map(([value, key]) => (
          <View key={key} style={{ flex: 1 }}>
            <Pill
              label={t(key)}
              on={details.has_shop === value}
              onPress={() => onDetailsChange({ has_shop: value })}
            />
          </View>
        ))}
      </View>
      <FieldError code={errors.has_shop} />
      {details.has_shop ? (
        <View
          style={{
            gap: 10,
            padding: 12,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.input,
          }}
        >
          <Input
            label={t("address")}
            accessibilityLabel={t("addressAria")}
            value={details.shop_address}
            placeholder={t("addressPlaceholder")}
            maxLength={SHOP_ADDRESS_MAX}
            onChangeText={(v) => onDetailsChange({ shop_address: v })}
          />
          <FieldError code={errors.shop_address} />
          <View style={{ gap: 6 }}>
            <Label>{t("governorate")}</Label>
            <Pressable
              accessibilityRole="button"
              aria-expanded={govOpen}
              accessibilityLabel={
                picked
                  ? t("governorateValue", { name: labelOf(picked.name, locale) })
                  : t("governorateAria")
              }
              onPress={() => setGovOpen((x) => !x)}
              style={{
                minHeight: 46,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 12,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: govOpen ? theme.colors.lineHi : theme.colors.line,
                backgroundColor: theme.colors.paper,
              }}
            >
              <Icon name="mapPin" size={14} />
              <Text size={15} style={{ flex: 1 }}>
                {picked ? labelOf(picked.name, locale) : ""}
              </Text>
              <Icon name="chevronDown" size={14} tone="muted" />
            </Pressable>
            {govOpen ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {reference.governorates.map((g) => (
                  <Pill
                    key={g.code}
                    label={labelOf(g.name, locale)}
                    on={details.shop_governorate === g.code}
                    onPress={() => {
                      onDetailsChange({ shop_governorate: g.code });
                      setGovOpen(false);
                    }}
                  />
                ))}
              </View>
            ) : null}
            <FieldError code={errors.shop_governorate} />
          </View>
          <View style={{ gap: 6 }}>
            <Label>{t("hours")}</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {hoursPresets.map((p) => (
                <Pill
                  key={p.id}
                  label={th(p.id)}
                  on={hours === p.id}
                  // a second tap on the picked one clears it
                  onPress={() =>
                    onDetailsChange({ shop_hours: hours === p.id ? null : hoursOfPreset(p.id) })
                  }
                />
              ))}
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

/** "LIEN GOOGLE MAPS": only a real Maps link (or nothing) goes up, so a half-typed link never blocks a save. */
function MapsField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (url: string) => void;
}) {
  const t = useTranslations("setup.steps.identity");
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState<string | null>(null);
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) setText(value);
  }
  const state = mapsStateOf(text);
  const tone: keyof ThemeColors = state === "ok" ? "green" : state === "bad" ? "warnText" : "muted";
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Label>{t("maps")}</Label>
        </View>
        <Text size={12} weight={700} tone={tone}>
          {t(`mapsState.${state}`)}
        </Text>
      </View>
      <Input
        value={text}
        placeholder={t("mapsPlaceholder")}
        accessibilityLabel={t("mapsAria")}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        mono
        onChangeText={(next) => {
          setText(next);
          const nextState = mapsStateOf(next);
          if (nextState === "bad") return;
          const url = nextState === "ok" ? normaliseMapsLink(next) : "";
          setSent(url);
          onChange(url);
        }}
        hint={t("mapsNote")}
      />
      <FieldError code={error} />
    </View>
  );
}

type Upload = { status: "idle" } | { status: "busy" } | { status: "error"; code: string };

function Logo({
  reference,
  details,
  onDetailsChange,
  onImportLogo,
  errors,
  name,
}: SetupCardProps & { name: string }) {
  const t = useTranslations("setup.steps.identity");
  // the set-up's own word for the camera (the same logo row)
  const ta = useTranslations("app.setup");
  const theme = useTheme();
  const [upload, setUpload] = useState<Upload>({ status: "idle" });
  const tints = reference.tints.length > 0 ? reference.tints : [DEFAULT_TINT];
  const tint = details.tint && tints.includes(details.tint) ? details.tint : tints[0];
  const logoUrl = details.logo?.url ?? null;
  const busy = upload.status === "busy";
  const tintColor = (code: string, deep = false) => {
    const key =
      `tint${code.charAt(0).toUpperCase()}${code.slice(1)}${deep ? "Deep" : ""}` as keyof ThemeColors;
    return theme.colors[key] ?? theme.colors.lineHi;
  };
  const tintName = (code: string) =>
    (NAMED_TINTS as readonly string[]).includes(code) ? t(`tints.${code}`) : code;
  // "Appareil photo / Galerie", as the set-up's logo row
  const pick = async (camera: boolean) => {
    const assets = await pickFiles({ camera }).catch(() => []);
    const asset = assets[0];
    if (!asset) return;
    setUpload({ status: "busy" });
    try {
      const source = await toUploadSource(asset);
      await onImportLogo(source as unknown as File);
      setUpload({ status: "idle" });
    } catch (error) {
      setUpload({ status: "error", code: isApiError(error) ? error.code : "network" });
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <Label>{t("logo")}</Label>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: theme.radii.tile,
            overflow: "hidden",
            backgroundColor: tintColor(tint, true),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {logoUrl ? (
            <Image
              source={{ uri: absoluteUrl(logoUrl, apiOrigin()) }}
              style={{ width: 52, height: 52 }}
              contentFit="cover"
            />
          ) : (
            <Text face="display" weight={700} size={16} tone="avatarText">
              {initialsOf(name)}
            </Text>
          )}
        </View>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("tintsAria")}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, flex: 1 }}
        >
          {tints.map((code) => {
            const on = tint === code;
            return (
              <Pressable
                key={code}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityLabel={tintName(code)}
                onPress={() => {
                  tick();
                  onDetailsChange({ tint: code });
                }}
                hitSlop={2}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: tintColor(code),
                    borderWidth: on ? 3 : 2,
                    borderColor: on ? theme.colors.text : tintColor(code, true),
                  }}
                />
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
          label={busy ? t("logoImporting") : logoUrl ? t("logoChange") : t("logoImport")}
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
            variant="subtle"
            label={t("logoRemove")}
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

/** "Remplir depuis ma page …": the page's proposal fills the form, saved only on "Enregistrer". */
function PrefillButton({
  store,
  prefill,
}: {
  store: SetupCardProps["store"];
  prefill: PrefillProps;
}) {
  const t = useTranslations("setup.steps.prefill");
  const format = useFormatter();
  const theme = useTheme();
  const reference = useReference();
  const code = store.profile?.platform ?? null;
  const found = reference.data?.platforms.find((p) => p.code === code);
  const locale = useLocale();
  const platform = code
    ? labelOf(found?.names as never, locale) ||
      found?.name ||
      code.charAt(0).toUpperCase() + code.slice(1)
    : "";
  const { state } = prefill;
  const busy = state.status === "loading" || (state.status === "proposed" && state.keeping);
  const label =
    state.status === "loading"
      ? t("loading", { platform })
      : state.status === "proposed"
        ? t("filled", { platform })
        : state.status === "kept"
          ? t("kept", { platform })
          : t("fill", { platform });
  let note: string | null = null;
  if (state.status === "reading") note = t("reading", { platform });
  else if (state.status === "unavailable") {
    const why = unreadReason(state.lastResult);
    note = `${t("unavailable", { platform })}${why ? ` ${t(`why.${why}`)}` : ""}`;
  } else if (state.status === "empty") note = t("empty", { platform });
  else if (state.status === "error") note = state.code === "not_saved" ? t("notSaved") : t("error");
  return (
    <View style={{ gap: 8 }} testID="prefill">
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={prefill.onFill}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 48,
          padding: 12,
          borderRadius: theme.radii.lg,
          borderWidth: 1.5,
          borderStyle: "dashed",
          borderColor:
            state.status === "proposed" || state.status === "kept"
              ? theme.colors.green
              : theme.colors.lineHi,
          opacity: busy ? 0.7 : 1,
        }}
      >
        <Icon name="sparkles" size={16} tone={state.status === "kept" ? "green" : "text"} />
        <Text weight={700} size={13.5} style={{ flex: 1 }}>
          {label}
        </Text>
      </Pressable>
      {note ? (
        <Text size={12.5} tone="muted" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      {state.status === "proposed" ? (
        <View style={{ gap: 6 }}>
          <Text size={12.5} tone="muted">
            {state.proposal.snapshot_at
              ? `${t("readOn", { date: format.dateTime(new Date(state.proposal.snapshot_at), { dateStyle: "medium" }) })} `
              : ""}
            {t("notSavedYet")}
            {state.proposal.refreshing ? ` ${t("refreshing")}` : ""}
          </Text>
          {removedOf(state.proposal).length ? (
            <Text size={12.5} tone="muted">
              {t("removedLine", {
                list: format.list(removedOf(state.proposal).map((c) => t(`removed.${c}`))),
              })}
            </Text>
          ) : null}
          {(state.proposal.hashtags?.left_out ?? 0) > 0 ? (
            <Text size={12.5} tone="muted">
              {t("tagsLeftOut", { count: state.proposal.hashtags?.left_out ?? 0 })}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              size="sm"
              icon="check"
              label={t("keep")}
              loading={state.keeping}
              onPress={prefill.onKeep}
            />
            <Button
              size="sm"
              variant="outline"
              label={t("undo")}
              disabled={state.keeping}
              onPress={prefill.onUndo}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
