/**
 * The owner's tools on her store page (the website's OwnerTools, on the phone): her three ways to
 * look at it ("Ma vue", "Modifier", "Vue acheteur"), the bar of the buyer's view with "Revenir à ma
 * vue", the cover's and the logo's change (a photo from the gallery or the camera, uploaded and
 * checked like a product photo: a visible phone number is refused), and her words edited in place
 * (saved when she leaves the field; a number or a label word is refused).
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  Button,
  Divider,
  hitSlopFor,
  Icon,
  Input,
  ListRow,
  Sheet,
  Text,
  useToast,
} from "@/components/ui";
import { pickFiles, toApiError, toUploadSource } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { dashboardHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { isPicture, pictureProblem, wordsProblem } from "../logic";
import { saveDisplay, saveWords, setPicture } from "../store/api";
import { OWNER_MODES, type OwnerMode } from "../store/data";

/** The owner's three ways to look at her page, and her dashboard (the website's title bar). */
export function OwnerModes({ mode, onMode }: { mode: OwnerMode; onMode: (m: OwnerMode) => void }) {
  const t = useTranslations("store.owner");
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }} testID="store-owner-modes">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text size={12} tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {t("modesAria")}
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(dashboardHref("today") as Href)}
          hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
        >
          <Text size={12.5} weight={700}>
            {t("dashboard")} ›
          </Text>
        </Pressable>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("modesAria")}
        style={{
          flexDirection: "row",
          gap: 2,
          padding: 3,
          borderRadius: theme.radii.tile,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel,
        }}
      >
        {OWNER_MODES.map((m) => {
          const on = mode === m.key;
          return (
            <Pressable
              key={m.key}
              testID={`store-mode-${m.key}`}
              accessibilityRole="radio"
              aria-checked={on}
              onPress={() => onMode(m.key)}
              hitSlop={hitSlopFor(40)}
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                height: 40,
                paddingHorizontal: 6,
                borderRadius: theme.radii.md,
                backgroundColor: on ? theme.colors.panel2 : "transparent",
              }}
            >
              <Icon name={m.icon} size={13} tone={on ? "text" : "muted"} />
              <Text size={12.5} weight={700} tone={on ? "text" : "muted"} numberOfLines={1}>
                {t(`modes.${m.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** "Vous voyez votre page comme un acheteur" with "Revenir à ma vue" (drawing `sp-float`). */
export function BuyerViewBar({ onBack }: { onBack: () => void }) {
  const t = useTranslations("store.owner");
  const theme = useTheme();
  return (
    <View
      testID="store-buyer-view"
      accessibilityRole="summary"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingStart: 14,
        paddingEnd: 6,
        paddingVertical: 6,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.panel2,
      }}
    >
      <Icon name="eye" size={15} tone="muted" />
      <Text size={12.5} weight={600} style={{ flex: 1 }}>
        {t("asBuyer")}
      </Text>
      <Button testID="store-back-to-mine" label={t("backToMine")} size="sm" onPress={onBack} />
    </View>
  );
}

/**
 * A picture for the page: the gallery or the camera (a sheet), the file checked by the server
 * like a product photo, then set (`PATCH /me/store/page`). Says what went wrong in words.
 */
function usePicture(
  which: "cover" | "logo",
  onSaved: () => void,
  onError?: (text: string) => void,
) {
  const t = useTranslations("store.edit");
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const send = async (camera: boolean) => {
    setChoosing(false);
    // the sheet slides away before the gallery or the camera opens over it
    if (!theme.reducedMotion) await new Promise((r) => setTimeout(r, theme.durations.slow));
    const [asset] = await pickFiles({ camera });
    if (!asset) return;
    if (!isPicture(asset.mimeType, asset.fileName ?? asset.uri)) {
      setError(t("picture.notPicture"));
      onError?.(t("picture.notPicture"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const source = await toUploadSource(asset);
      await setPicture(which, source as unknown as File);
      onSaved();
    } catch (e) {
      const text = t(`picture.${pictureProblem(toApiError(e).code)}`);
      setError(text);
      onError?.(text);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, choosing, setChoosing, send };
}

/** The gallery or the camera, for a cover or a logo. */
function PickSheet({
  open,
  title,
  onClose,
  onPick,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onPick: (camera: boolean) => void;
}) {
  const t = useTranslations("app.storePage.pick");
  const theme = useTheme();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View
        style={{
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          overflow: "hidden",
        }}
      >
        <ListRow icon="image" title={t("gallery")} onPress={() => onPick(false)} />
        <Divider inset={44} />
        <ListRow icon="picture" title={t("camera")} onPress={() => onPick(true)} />
      </View>
    </Sheet>
  );
}

/**
 * The cover in "Modifier" (drawing store-desktop, `.sp-ctools`): "Changer l'image" and "Retirer",
 * over the cover's foot, with the size hint or what went wrong. Video covers wait for the video
 * decision (as on the website).
 */
export function CoverTools({ hasCover, onSaved }: { hasCover: boolean; onSaved: () => void }) {
  const t = useTranslations("store.edit");
  const theme = useTheme();
  const pic = usePicture("cover", onSaved);
  const chip = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.frameLine,
    backgroundColor: theme.colors.header,
  };
  return (
    <View
      testID="store-cover-tools"
      style={{ position: "absolute", start: 10, end: 10, bottom: 10, gap: 6 }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pressable
          testID="store-cover-change"
          accessibilityRole="button"
          disabled={pic.busy}
          onPress={() => pic.setChoosing(true)}
          style={({ pressed }) => [chip, pressed ? { backgroundColor: theme.colors.panel2 } : null]}
        >
          <Icon name="image" size={14} />
          <Text size={12.5} weight={700}>
            {t(pic.busy ? "sending" : "coverChange")}
          </Text>
        </Pressable>
        {hasCover ? (
          <Pressable
            testID="store-cover-remove"
            accessibilityRole="button"
            disabled={pic.busy}
            onPress={() => {
              pic.setError(null);
              saveDisplay({ cover_media_id: null }).then(onSaved, () =>
                pic.setError(t("picture.failed")),
              );
            }}
            style={({ pressed }) => [
              chip,
              pressed ? { backgroundColor: theme.colors.panel2 } : null,
            ]}
          >
            <Text size={12.5} weight={700}>
              {t("coverRemove")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View
        style={{
          alignSelf: "flex-start",
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: theme.radii.xs,
          backgroundColor: theme.colors.header,
        }}
      >
        <Text
          size={11.5}
          tone={pic.error ? "warnText" : "muted"}
          accessibilityRole={pic.error ? "alert" : undefined}
        >
          {pic.error ?? t("coverHint")}
        </Text>
      </View>
      <PickSheet
        open={pic.choosing}
        title={t("coverChange")}
        onClose={() => pic.setChoosing(false)}
        onPick={(camera) => void pic.send(camera)}
      />
    </View>
  );
}

/** "Changer" on the logo in "Modifier": the same pick and the same check as the cover. */
export function LogoChange({ onSaved }: { onSaved: () => void }) {
  const t = useTranslations("store.edit");
  const theme = useTheme();
  const toast = useToast();
  const pic = usePicture("logo", onSaved, (text) => toast.show(text, "error"));
  // over the logo's foot, centred (an absolute row the logo's width, the button in its middle)
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", start: 0, end: 0, bottom: -10, alignItems: "center" }}
    >
      <Pressable
        testID="store-logo-change"
        accessibilityRole="button"
        accessibilityLabel={pic.error ?? t("logoChange")}
        disabled={pic.busy}
        onPress={() => pic.setChoosing(true)}
        hitSlop={{ top: 8, bottom: 8 }}
        style={({ pressed }) => ({
          height: 30,
          justifyContent: "center",
          paddingHorizontal: 10,
          borderRadius: theme.radii.sm,
          borderWidth: 1,
          borderColor: pic.error ? theme.colors.warnText : theme.colors.lineHi,
          backgroundColor: pressed ? theme.colors.panel2 : theme.colors.bg,
        })}
      >
        <Text size={11.5} weight={700} tone={pic.error ? "warnText" : "text"}>
          {t(pic.busy ? "sending" : pic.error ? "logoRetry" : "logoChange")}
        </Text>
      </Pressable>
      <PickSheet
        open={pic.choosing}
        title={t("logoChange")}
        onClose={() => pic.setChoosing(false)}
        onPick={(camera) => void pic.send(camera)}
      />
    </View>
  );
}

/**
 * One of her texts edited in place (the one line under the name, "À propos", the returns): saved
 * when she leaves the field, with the community's rules (no number, no label word).
 */
export function Words({
  field,
  value,
  max,
  label,
  onSaved,
  placeholder,
  hint,
  counter,
  minHeight = 88,
}: {
  field: "description" | "return_policy_text" | "tagline";
  value: string;
  max: number;
  label: string;
  onSaved: () => void;
  placeholder?: string;
  /** The words under the field (else "n / max · s'enregistre quand vous sortez du champ"). */
  hint?: string;
  /** "n / max" beside the label. */
  counter?: boolean;
  minHeight?: number;
}) {
  const t = useTranslations("store.edit");
  const [text, setText] = useState(value);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const save = async () => {
    if (text.trim() === value.trim()) return;
    try {
      await saveWords({ [field]: text.trim() || null });
      setNote({ text: t("saved") });
      onSaved();
    } catch (e) {
      setNote({ bad: true, text: t(wordsProblem(toApiError(e).code)) });
    }
  };
  return (
    <View style={{ gap: 6 }}>
      {counter ? (
        <View style={{ flexDirection: "row" }}>
          <View style={{ flex: 1 }} />
          <Text face="mono" size={10.5} tone="faint">
            {text.length} / {max}
          </Text>
        </View>
      ) : null}
      <Input
        testID={`store-edit-${field}`}
        value={text}
        maxLength={max}
        multiline
        placeholder={placeholder}
        accessibilityLabel={label}
        onChangeText={(v) => {
          setText(v);
          setNote(null);
        }}
        onBlur={() => void save()}
        style={{ minHeight }}
      />
      <Text
        size={12}
        tone={note?.bad ? "warnText" : "faint"}
        accessibilityRole={note?.bad ? "alert" : undefined}
        accessibilityLiveRegion="polite"
      >
        {note?.text ?? hint ?? t("hint", { n: text.length, max })}
      </Text>
    </View>
  );
}
