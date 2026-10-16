/**
 * The one-order page's forms as bottom sheets (the website shows them inline or as `<select>`s):
 * a reason to choose (decline, came back, cancel), "Je ne serai pas là", another day for the store,
 * the tracking number fixed, "Noter la boutique".
 */
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Button, Icon, Input, Pill, Sheet, Text } from "@/components/ui";
import { pickFiles, toUploadSource, uploadMedia } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { ANOTHER_DAY_NOTE_MAX, REVIEW_MAX_PHOTOS, REVIEW_TEXT_MAX, TRACKING_MAX } from "../data";
import { nextDays } from "../logic";
import { anotherDay, fixTracking, writeReview } from "../orders/api";
import { ANOTHER_DAY_MAX } from "../orders/data";
import { RadioRow } from "./parts";

const DAY_CHIP = { weekday: "short", day: "2-digit", month: "2-digit" } as const;

/* ---------------------------------------------------------------- a reason */

/** Pick a reason, then do it (the website's `<select>` beside its button). */
export function ReasonSheet<T extends string>({
  open,
  onClose,
  title,
  reasons,
  label,
  confirmLabel,
  busy,
  onConfirm,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  reasons: readonly T[];
  label: (reason: T) => string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: (reason: T) => void;
  testID?: string;
}) {
  const [pick, setPick] = useState<T>(reasons[0]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      testID={testID}
      footer={
        <Button
          testID={testID ? `${testID}-confirm` : undefined}
          block
          size="lg"
          label={confirmLabel}
          loading={busy}
          disabled={busy}
          onPress={() => onConfirm(pick)}
        />
      }
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={{ gap: 2 }}>
        {reasons.map((r) => (
          <RadioRow key={r} label={label(r)} selected={pick === r} onPress={() => setPick(r)} />
        ))}
      </View>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- "Je ne serai pas là" */

/** The buyer proposes another day; it goes to the store as a message of the order. */
export function AnotherDaySheet({
  open,
  onClose,
  orderId,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  onSent: () => void;
}) {
  const t = useTranslations("orders.another");
  const format = useFormatter();
  const [base] = useState(() => Date.now());
  const [day, setDay] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const days = nextDays(base, ANOTHER_DAY_MAX);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("open")}
      testID="another-day-form"
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            variant="secondary"
            label={t("cancel")}
            onPress={onClose}
            style={{ flex: 1 }}
            block
          />
          <Button
            testID="another-day-send"
            label={t("send")}
            loading={state === "busy"}
            disabled={!day || state === "busy"}
            style={{ flex: 1 }}
            block
            onPress={async () => {
              if (!day) return;
              setState("busy");
              try {
                await anotherDay(orderId, day, note.trim());
                setState("idle");
                onSent();
              } catch {
                setState("failed");
              }
            }}
          />
        </View>
      }
    >
      <Text tone="muted" size={13.5}>
        {t("lead")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {days.map((d) => (
          <Pill
            size="lg"
            key={d}
            label={format.dateTime(new Date(`${d}T12:00:00`), DAY_CHIP)}
            on={day === d}
            onPress={() => setDay(d)}
          />
        ))}
      </View>
      <Input
        value={note}
        onChangeText={setNote}
        maxLength={ANOTHER_DAY_NOTE_MAX}
        placeholder={t("notePh")}
        accessibilityLabel={t("notePh")}
        multiline
      />
      {state === "failed" ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {t("failed")}
        </Text>
      ) : null}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- the store's other day */

/** The store answers a proposed day with another one (the buyer is told the new expected day). */
export function OtherDaySheet({
  open,
  onClose,
  count,
  busy,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  count: number;
  busy: boolean;
  onPick: (day: string) => void;
}) {
  const t = useTranslations("orders.another");
  const format = useFormatter();
  const [base] = useState(() => Date.now());
  const [day, setDay] = useState<string | null>(null);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("otherAria")}
      footer={
        <Button
          block
          size="lg"
          label={t("setOther")}
          loading={busy}
          disabled={!day || busy}
          onPress={() => day && onPick(day)}
        />
      }
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {nextDays(base, count).map((d) => (
          <Pill
            size="lg"
            key={d}
            label={format.dateTime(new Date(`${d}T12:00:00`), DAY_CHIP)}
            on={day === d}
            onPress={() => setDay(d)}
          />
        ))}
      </View>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- the tracking number */

/** "Corriger le numéro": the store fixes a mistyped tracking number (the history keeps both). */
export function TrackingFixSheet({
  open,
  onClose,
  orderId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  onSaved: () => void;
}) {
  const t = useTranslations("orders.one.fixTracking");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("open")}
      footer={
        <Button
          testID="tracking-fix-save"
          block
          size="lg"
          label={t("save")}
          loading={busy}
          disabled={busy || !value.trim()}
          onPress={async () => {
            setBusy(true);
            await fixTracking(orderId, value.trim()).catch(() => undefined);
            setBusy(false);
            setValue("");
            onSaved();
          }}
        />
      }
    >
      <Input
        testID="tracking-fix-input"
        label={t("aria")}
        value={value}
        onChangeText={setValue}
        maxLength={TRACKING_MAX}
        autoCapitalize="characters"
        autoCorrect={false}
        mono
      />
    </Sheet>
  );
}

/* ---------------------------------------------------------------- "Noter la boutique" */

interface Photo {
  id: string;
  uri: string;
}

/** Stars, "comme annoncé", a few words, up to 3 photos (shown once a moderator checked them).
 * One review per order. Photos from the camera or the gallery. */
export function ReviewSheet({
  open,
  onClose,
  orderId,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  onDone: () => void;
}) {
  const t = useTranslations("orders.review");
  const tApp = useTranslations("app.checkoutOrders");
  const theme = useTheme();
  const [stars, setStars] = useState(0);
  const [described, setDescribed] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (camera: boolean) => {
    if (photos.length >= REVIEW_MAX_PHOTOS || uploading) return;
    const [asset] = await pickFiles({ camera });
    if (!asset) return;
    setUploading(true);
    setError(null);
    try {
      const source = await toUploadSource(asset);
      const m = await uploadMedia(source as unknown as File);
      setPhotos((p) => [...p, { id: m.id, uri: asset.uri }].slice(0, REVIEW_MAX_PHOTOS));
    } catch {
      setError(t("photoFailed"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("open")}
      testID="review-form"
      footer={
        <Button
          testID="review-send"
          block
          size="lg"
          label={t("send")}
          loading={busy}
          disabled={busy || uploading || stars === 0 || described === null}
          onPress={async () => {
            if (described === null) return;
            setBusy(true);
            setError(null);
            try {
              await writeReview(orderId, {
                stars,
                as_described: described,
                text: text.trim(),
                photo_media_ids: photos.map((p) => p.id),
              });
              onDone();
            } catch {
              setError(t("failed"));
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("starsAria")}
        style={{ flexDirection: "row", gap: 6 }}
      >
        {[1, 2, 3, 4, 5].map((i) => (
          <Pressable
            key={i}
            accessibilityRole="radio"
            aria-checked={stars === i}
            accessibilityLabel={t("starsN", { n: i })}
            onPress={() => setStars(i)}
            style={{
              width: 48,
              height: 48,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View style={{ opacity: i <= stars ? 1 : 0.25 }}>
              <Icon name="star" size={22} tone="warnText" fill={i <= stars} />
            </View>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Text tone="muted" size={13.5}>
          {t("described")}
        </Text>
        {([true, false] as const).map((v) => (
          <Pill
            size="lg"
            key={String(v)}
            label={v ? t("yes") : t("no")}
            on={described === v}
            onPress={() => setDescribed(v)}
          />
        ))}
      </View>
      <Input
        value={text}
        onChangeText={setText}
        maxLength={REVIEW_TEXT_MAX}
        placeholder={t("textPh")}
        accessibilityLabel={t("textPh")}
        multiline
      />
      <View style={{ gap: 8 }}>
        <Text size={13} weight={700}>
          {t("photos", { n: photos.length })}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {photos.map((p) => (
            <View
              key={p.id}
              style={{ width: 72, height: 72, borderRadius: theme.radii.md, overflow: "hidden" }}
            >
              <Image source={{ uri: p.uri }} style={{ flex: 1 }} contentFit="cover" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tApp("removePhoto")}
                onPress={() => setPhotos((all) => all.filter((x) => x.id !== p.id))}
                hitSlop={10}
                style={{
                  position: "absolute",
                  top: 4,
                  end: 4,
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: theme.colors.paper,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="close" size={13} />
              </Pressable>
            </View>
          ))}
          {uploading ? (
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ActivityIndicator color={theme.colors.muted} />
            </View>
          ) : null}
        </View>
        {photos.length < REVIEW_MAX_PHOTOS ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              variant="secondary"
              size="sm"
              icon="picture"
              label={tApp("camera")}
              disabled={uploading}
              onPress={() => void add(true)}
            />
            <Button
              variant="secondary"
              size="sm"
              icon="image"
              label={tApp("library")}
              disabled={uploading}
              onPress={() => void add(false)}
            />
          </View>
        ) : null}
      </View>
      <Text size={12} tone="muted">
        {t("note")}
      </Text>
      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
