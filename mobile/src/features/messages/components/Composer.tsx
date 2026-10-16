/**
 * The bottom of a conversation (drawing `.ms-comp` / `.ms-closed`): a store's ready replies, the
 * hints under the box (a label word, a number that will be masked, a store asking to be paid
 * first), a photo from the camera or the gallery, the box that grows with its words, "Envoyer".
 * A closed conversation stays readable and says how to open a dispute.
 */
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, TextInput, View } from "react-native";

import {
  Button,
  DashedLine,
  Icon,
  ListRow,
  Sheet,
  Text,
  Divider,
  type IconName,
} from "@/components/ui";
import { ApiError, pickFiles, type PickedAsset } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { dashboardHref } from "@/lib/routes";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import {
  checkDraft,
  sendMessage,
  uploadPickedPhoto,
  type ConversationStream,
  type StreamItem,
} from "../api";
import { CHECK_DEBOUNCE_MS, PHOTO_SOURCES, READY_MAX_HEIGHT } from "../data";
import { canSendDraft, composerHeight, disputeFrom, guardsOf, linesOf } from "../logic";
import { MAX_CHARS } from "../web/data";
import { fillReply } from "../web/rules";

type Conv = ConversationStream["conversation"];

export function Composer({ conv, onSent }: { conv: Conv; onSent: (m: StreamItem) => void }) {
  const t = useTranslations("messages");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const store = conv.side === "store";
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<PickedAsset | null>(null);
  const [labels, setLabels] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // a phone's box grows by itself up to six lines; the browser preview's is sized from its lines
  const webHeight = Platform.OS === "web" ? composerHeight(linesOf(draft, 30) * 21) : undefined;
  const [pickOpen, setPickOpen] = useState(false);
  const box = useRef<TextInput>(null);

  // label words: the community's check, a little after typing stops (a hint; the server decides)
  useEffect(() => {
    const text = draft.trim();
    const c = new AbortController();
    const timer = setTimeout(() => {
      if (!text) return setLabels(false);
      checkDraft(text, c.signal).then(
        (r) => setLabels((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, CHECK_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [draft]);

  const guards = guardsOf(draft, store, labels);
  const canSend = canSendDraft(draft, !!photo, labels, sending);

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    // what is typed while the message travels stays in the box
    const text = draft;
    const picked = photo;
    try {
      const media = picked ? await uploadPickedPhoto(picked) : null;
      const m = await sendMessage(conv.id, { body: text.trim() || undefined, media_id: media?.id });
      setDraft((d) => (d === text ? "" : d));
      setPhoto((p) => (p === picked ? null : p));
      onSent(m as StreamItem);
    } catch (e) {
      if (e instanceof ApiError && e.code === "content_blocked") setLabels(true);
      else
        setError(
          e instanceof ApiError && errors.has(e.code as never)
            ? errors(e.code as never)
            : t("composer.failed"),
        );
    } finally {
      setSending(false);
    }
  };

  const vars = {
    pseudo: conv.other.name,
    commande: conv.order?.reference ?? null,
    jour: conv.order?.expected_on
      ? format.dateTime(new Date(`${conv.order.expected_on}T12:00:00`), {
          weekday: "long",
          day: "numeric",
          month: "long",
        })
      : null,
  };
  // every ready reply of the store (they scroll past about two rows), and "Gérer" to change them
  const ready = store ? (conv.ready_replies ?? []) : [];

  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: theme.colors.line2,
        backgroundColor: theme.colors.paper,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 8,
        gap: 8,
      }}
      testID="composer"
    >
      {ready.length ? (
        <ScrollView
          testID="ready-replies"
          style={{ maxHeight: READY_MAX_HEIGHT }}
          contentContainerStyle={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 7,
            paddingVertical: 2,
          }}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          <Text caps size={10.5} tone="muted">
            {t("composer.ready")}
          </Text>
          {ready.map((r) => (
            <Pressable
              key={r.id ?? r.title}
              accessibilityRole="button"
              // 32 px as drawn, 44 px to the finger
              hitSlop={{ top: 6, bottom: 6 }}
              onPress={() => {
                const text = fillReply(r.body, vars);
                setDraft((d) => (d ? `${d} ${text}` : text));
                box.current?.focus();
              }}
              style={({ pressed }) => ({
                height: 32,
                justifyContent: "center",
                paddingHorizontal: 12,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
              })}
            >
              <Text size={12.5}>{r.title}</Text>
            </Pressable>
          ))}
          <Pressable
            testID="ready-replies-manage"
            accessibilityRole="link"
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            onPress={() => router.push(`${dashboardHref("settings")}?sub=replies` as Href)}
            style={{ height: 32, justifyContent: "center", paddingHorizontal: 4 }}
          >
            <Text size={12} weight={700} style={{ textDecorationLine: "underline" }}>
              {t("composer.manage")}
            </Text>
          </Pressable>
        </ScrollView>
      ) : null}
      {guards.map((g) => (
        <View
          key={g.key}
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Icon name="flag" size={13} tone={g.tone} />
          <Text size={12.5} weight={600} tone={g.tone} style={{ flex: 1 }}>
            {t(`composer.${g.key}`)}
          </Text>
        </View>
      ))}
      {photo ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 9,
            paddingVertical: 7,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.green,
            backgroundColor: theme.colors.greenBg,
          }}
        >
          <Image
            source={{ uri: photo.uri }}
            style={{ width: 40, height: 40, borderRadius: theme.radii.sm }}
            contentFit="cover"
          />
          <Text size={13} numberOfLines={1} style={{ flex: 1 }}>
            {photo.fileName ?? t("photo")}
          </Text>
          <Button
            label={t("composer.remove")}
            variant="secondary"
            size="sm"
            onPress={() => setPhoto(null)}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("composer.photo")}
          onPress={() => setPickOpen(true)}
          testID="composer-photo"
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.text : theme.colors.lineHi,
            alignItems: "center",
            justifyContent: "center",
          })}
        >
          <Icon name="image" size={18} tone="muted" />
        </Pressable>
        <TextInput
          ref={box}
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={MAX_CHARS}
          placeholder={t(
            conv.kind === "order"
              ? "composer.phOrder"
              : store
                ? "composer.phAskStore"
                : "composer.phAskBuyer",
          )}
          placeholderTextColor={theme.colors.faint}
          selectionColor={theme.colors.red}
          accessibilityLabel={t("composer.aria")}
          testID="composer-input"
          style={{
            flex: 1,
            height: webHeight,
            minHeight: 44,
            maxHeight: 132,
            paddingHorizontal: 12,
            paddingTop: 11,
            paddingBottom: 11,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.input,
            color: theme.colors.text,
            fontFamily: fontFamily("sans", 400, rtl),
            fontSize: 15,
            textAlign: rtl ? "right" : "left",
            textAlignVertical: "top",
          }}
        />
        <Button
          label={t("composer.send")}
          size="md"
          loading={sending}
          disabled={!canSend}
          onPress={() => void send()}
          testID="composer-send"
          style={{
            height: 44,
            borderRadius: theme.radii.tile,
            paddingHorizontal: 16,
            alignSelf: "flex-end",
          }}
        />
      </View>
      {error ? (
        <Text size={11.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        <Text size={11.5} tone="faint">
          {t(store ? "composer.noteStore" : "composer.noteBuyer")}
        </Text>
      )}
      <PhotoSourceSheet
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        onPicked={(a) => {
          setPhoto(a);
          setError(null);
        }}
      />
    </View>
  );
}

/** Where the message's photo comes from: the camera or the gallery. */
function PhotoSourceSheet({
  open,
  onClose,
  onPicked,
}: {
  open: boolean;
  onClose: () => void;
  onPicked: (asset: PickedAsset) => void;
}) {
  const t = useTranslations("messages");
  const tApp = useTranslations("app.messages");
  return (
    <Sheet open={open} onClose={onClose} title={t("composer.photo")}>
      <View>
        {PHOTO_SOURCES.map((s, i) => (
          <View key={s.key}>
            {i > 0 ? <Divider inset={44} /> : null}
            <ListRow
              icon={s.icon as IconName}
              title={tApp(s.key)}
              testID={`composer-photo-${s.key}`}
              onPress={async () => {
                onClose();
                // iOS cannot show the picker while the sheet is still sliding away
                if (Platform.OS === "ios") await new Promise((r) => setTimeout(r, 350));
                const [asset] = await pickFiles({ camera: s.camera });
                if (asset) onPicked(asset);
              }}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** A closed conversation (drawing `.ms-closed`): still readable; a problem is a dispute. */
export function Closed({ conv }: { conv: Conv }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const theme = useTheme();
  const at = conv.closes_at ? new Date(conv.closes_at) : null;
  return (
    <View testID="conversation-closed">
      <DashedLine />
      <View
        style={{
          backgroundColor: theme.colors.input,
          paddingHorizontal: 16,
          paddingVertical: 14,
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ paddingTop: 2 }}>
            <Icon name="padlock" size={16} tone="muted" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={13} weight={700}>
              {t("composer.closedK", {
                date: at ? format.dateTime(at, { day: "2-digit", month: "2-digit" }) : "—",
              })}
            </Text>
            <Text size={13} tone="muted">
              {t("composer.closedV")}
            </Text>
          </View>
        </View>
        <Button
          label={t("composer.openDispute")}
          variant="outline"
          size="sm"
          icon="claims"
          onPress={() => router.push(disputeFrom(conv) as Href)}
        />
      </View>
    </View>
  );
}
