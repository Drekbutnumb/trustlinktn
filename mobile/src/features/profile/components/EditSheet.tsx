import { router, type Href } from "expo-router";
import { useEffect, useId, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Button, Input, Sheet, Text, tick } from "@/components/ui";
import { ApiError, toApiError, useMe } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { profileHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { nickBad, nickRefusal, nickStateOf, tintTokens, type NickState } from "../phone";
import {
  mySettings,
  nicknameAvailable,
  saveNickname,
  saveProfile,
  type MyProfile,
} from "../web/api";
import { BIO_MAX, NICK_MAX, TINTS, type Tint } from "../web/data";
import { cleanNick, nickChangeOpen, tintOf } from "../web/rules";

/**
 * "Modifier le profil" (the website's edit box, as a sheet): her nickname (changed once every 30
 * days, its own button), one line about her and her colour. The line and the colour save by
 * themselves, as on the website: the colour on a tap, the line when she leaves the field or closes
 * the sheet. The screen mounts it afresh (a new `key`) each time it opens.
 */
export function EditSheet({
  open,
  onClose,
  mine,
  onSaved,
  nickname,
}: {
  open: boolean;
  onClose: () => void;
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  /** Her nickname now (her profile's address). */
  nickname: string;
}) {
  const t = useTranslations("profile");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const [bio, setBio] = useState(mine?.bio ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const tint = tintOf(mine?.tint_code);

  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(false), 1500);
    return () => clearTimeout(id);
  }, [saved]);

  const save = async (body: Parameters<typeof saveProfile>[0]) => {
    setError(null);
    setBusy(true);
    try {
      onSaved(await saveProfile(body));
      setSaved(true);
      return true;
    } catch (e) {
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("saveFailed"),
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  const bioChanged = (bio.trim() || null) !== (mine?.bio ?? null);
  const done = async () => {
    if (bioChanged && !(await save({ bio: bio.trim() || null }))) return;
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={() => void done()}
      title={t("edit")}
      testID="profile-editor"
      footer={
        <Button
          label={t("editDone")}
          block
          size="lg"
          loading={busy}
          onPress={() => void done()}
          testID="profile-edit-done"
        />
      }
    >
      {open ? <NickField current={nickname} onRenamed={onClose} /> : null}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text caps size={10.5} weight={700} tone="muted" style={{ flex: 1 }}>
            {t("editBio")}
          </Text>
          <Text face="mono" size={10.5} tone="muted">
            {bio.length} / {BIO_MAX}
          </Text>
        </View>
        <Input
          testID="profile-bio"
          value={bio}
          maxLength={BIO_MAX}
          multiline
          onChangeText={setBio}
          onBlur={() => {
            if (bioChanged) void save({ bio: bio.trim() || null });
          }}
          accessibilityLabel={t("editBio")}
        />
      </View>
      <View style={{ gap: 8 }}>
        <Text caps size={10.5} weight={700} tone="muted">
          {t("editTint")}
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("editTint")}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}
        >
          {TINTS.map((k) => (
            <TintDot
              key={k}
              tint={k}
              on={tint === k}
              label={t(`tints.${k}`)}
              onPress={() => {
                tick();
                if (tint !== k) void save({ tint_code: k });
              }}
            />
          ))}
        </View>
      </View>
      <Text
        size={12.5}
        tone={error ? "redText" : "muted"}
        accessibilityRole={error ? "alert" : undefined}
        accessibilityLiveRegion="polite"
      >
        {error ?? (saved ? t("saved") : t("editNote"))}
      </Text>
      <View style={{ height: theme.radii.xs }} />
    </Sheet>
  );
}

/**
 * "PSEUDO" (drawing profile-desktop, edit view): her public, unique name, the sign-up's rules,
 * checked as she types (`GET /auth/nickname-available`), changed once every 30 days (the
 * settings' change: `PATCH /me/settings`). Her profile then lives at its new address.
 */
function NickField({ current, onRenamed }: { current: string; onRenamed: () => void }) {
  const t = useTranslations("profile.nick");
  const format = useFormatter();
  const theme = useTheme();
  const { reload } = useMe();
  const [draft, setDraft] = useState(current);
  const [after, setAfter] = useState<string | null | undefined>(undefined);
  const [checked, setChecked] = useState<{ nick: string; state: NickState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const c = new AbortController();
    mySettings(c.signal).then(
      (s) => setAfter(s.nickname_change_after ?? null),
      () => {
        if (!c.signal.aborted) setAfter(null);
      },
    );
    return () => c.abort();
  }, []);

  const state = nickStateOf(draft, current, checked);
  // ask the server only for a draft its own rules let through, a little after typing stops
  const ask = state === "checking";
  useEffect(() => {
    if (!ask) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      nicknameAvailable(draft, { signal: c.signal }).then(
        (r) =>
          setChecked({
            nick: draft,
            state: r.available ? "free" : nickRefusal(r.reason, "nickname_taken"),
          }),
        () => {
          if (!c.signal.aborted) setChecked({ nick: draft, state: "failed" });
        },
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [draft, ask]);
  const open = after !== undefined && nickChangeOpen(after, now);

  const submit = async () => {
    if (state !== "free" || !open || saving) return;
    setSaving(true);
    try {
      await saveNickname(draft);
      void reload().catch(() => undefined);
      onRenamed();
      router.replace(profileHref(draft) as Href);
    } catch (e) {
      const err = toApiError(e);
      if (err.code === "nickname_too_soon") {
        const next = (err.details as { next_at?: string } | undefined)?.next_at;
        setAfter(next ?? new Date(now + 86_400_000).toISOString());
      } else setChecked({ nick: draft, state: nickRefusal(err.code, "failed") });
    } finally {
      setSaving(false);
    }
  };

  const bad = nickBad(state);
  return (
    <View style={{ gap: 6 }}>
      <Text caps size={10.5} weight={700} tone="muted">
        {t("k")}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          minHeight: 48,
          paddingStart: 12,
          paddingEnd: 4,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: bad ? theme.colors.warnText : theme.colors.line,
          backgroundColor: theme.colors.input,
        }}
      >
        <Text face="mono" size={14} tone="faint">
          @
        </Text>
        <View style={{ flex: 1 }}>
          <Input
            testID="profile-nick"
            value={draft}
            maxLength={NICK_MAX}
            editable={open}
            autoCapitalize="none"
            autoCorrect={false}
            mono
            onChangeText={(v) => setDraft(cleanNick(v))}
            onSubmitEditing={() => void submit()}
            returnKeyType="done"
            accessibilityLabel={t("aria")}
            aria-invalid={bad}
            style={{ borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 0 }}
          />
        </View>
        {state === "free" && open ? (
          <Button
            testID="profile-nick-save"
            label={t(saving ? "saving" : "save")}
            size="sm"
            variant="secondary"
            loading={saving}
            onPress={() => void submit()}
          />
        ) : null}
      </View>
      <Text
        testID="profile-nick-note"
        size={12}
        lineHeight={17}
        tone={bad ? "warnText" : state === "free" ? "green" : "faint"}
        accessibilityRole={bad ? "alert" : undefined}
        accessibilityLiveRegion="polite"
      >
        {!open && after
          ? t("after", { date: format.dateTime(new Date(after), { dateStyle: "medium" }) })
          : t(`state.${state}`)}
      </Text>
    </View>
  );
}

/** One of the six colours: a round swatch (44 px to tap), ringed when chosen. */
function TintDot({
  tint,
  on,
  label,
  onPress,
}: {
  tint: Tint;
  on: boolean;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { hi, deep } = tintTokens(tint);
  const id = `tint-${tint}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={on}
      accessibilityLabel={label}
      onPress={onPress}
      testID={`tint-${tint}`}
      style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: on ? theme.colors.text : "transparent",
          padding: 2,
        }}
      >
        <View style={{ flex: 1, borderRadius: 14, overflow: "hidden" }}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={theme.colors[hi]} />
                <Stop offset="1" stopColor={theme.colors[deep]} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
        </View>
      </View>
    </Pressable>
  );
}
