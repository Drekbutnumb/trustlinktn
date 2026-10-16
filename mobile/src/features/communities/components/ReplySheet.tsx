import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Button, Icon, Input, Sheet, Text } from "@/components/ui";
import { isApiError, pickFiles, toUploadSource } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  addComment,
  checkText,
  maskPicture,
  uploadPicture,
  type Comment,
  type Media,
} from "../api";
import { blockedFromError, blockedOf, BODY_MAX, MAX_PICTURES, toMask, type Blocked } from "../data";
import { CLAIM_TAB } from "./ComposerSheet";
import { Picture } from "./parts";

/**
 * "Répondre en tant que @amira" (website post `Composer`), as a bottom sheet: an answer to the post
 * or a reply under a comment, with pictures from the phone (gallery or camera). A picture where the
 * automatic check sees a phone number or a face must be masked before it goes out (the server
 * refuses otherwise); numbers and label words in the text are refused as on the website.
 */
export function ReplySheet({
  open,
  onClose,
  postId,
  parent,
  me,
  onPosted,
}: {
  open: boolean;
  onClose: () => void;
  postId: string;
  /** The comment answered; null: an answer to the post. */
  parent: Comment | null;
  /** "@amira", the reader's name. */
  me: string;
  onPosted: (c: Comment) => void;
}) {
  const t = useTranslations("post.composer");
  const tApp = useTranslations("app.communities");
  const tBlocked = useTranslations("setup.steps.errors");
  const tc = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const [body, setBody] = useState("");
  const [pictures, setPictures] = useState<Media[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setBlocked] = useState<Blocked | null>(null);
  const masking = useMemo(() => toMask(pictures), [pictures]);

  // a new parent: a new draft
  const parentId = parent?.id ?? null;
  const [draftFor, setDraftFor] = useState(parentId);
  if (draftFor !== parentId) {
    setDraftFor(parentId);
    setBody("");
    setPictures([]);
    setError(null);
    setBlocked(null);
  }

  const blocked = open && body.trim().length >= 3 ? checked : null;
  useEffect(() => {
    const text = body.trim();
    if (!open || text.length < 3) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      checkText(text, c.signal).then(
        (r) => setBlocked(blockedOf(r)),
        () => undefined,
      );
    }, 700);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [body, open]);

  const fail = (e: unknown) => {
    const refused = isApiError(e) ? blockedFromError(e.code, e.details) : null;
    if (refused) {
      setBlocked(refused);
      return;
    }
    setError(isApiError(e) && errors.has(e.code as never) ? errors(e.code as never) : t("failed"));
  };

  const addPictures = async (camera: boolean) => {
    const room = MAX_PICTURES - pictures.length;
    if (room <= 0) return;
    setError(null);
    const picked = await pickFiles({ camera, multiple: !camera }).catch(() => []);
    if (picked.length === 0) return;
    setUploading(true);
    for (const asset of picked.slice(0, room)) {
      try {
        const media = await uploadPicture((await toUploadSource(asset)) as unknown as File);
        setPictures((prev) => [...prev, media]);
      } catch (e) {
        fail(e);
      }
    }
    setUploading(false);
  };

  const send = async () => {
    if (!body.trim() || busy || uploading || blocked || masking.length > 0) return;
    setBusy(true);
    setError(null);
    try {
      const c = await addComment(postId, {
        body: body.trim(),
        parent_id: parentId,
        media_ids: pictures.map((p) => p.id),
      });
      setBody("");
      setPictures([]);
      onPosted(c);
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const canSend = !!body.trim() && !busy && !uploading && !blocked && masking.length === 0;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={parent ? tc("reply") : t("send")}
      testID="reply-sheet"
      footer={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            variant="subtle"
            label={t("cancel")}
            onPress={() => {
              setBody("");
              setPictures([]);
              setError(null);
              onClose();
            }}
          />
          <Button
            testID="reply-send"
            style={{ flex: 1 }}
            block
            label={t("send")}
            loading={busy}
            disabled={!canSend}
            onPress={() => void send()}
          />
        </View>
      }
    >
      <Text size={12.5} tone="faint">
        {t.rich("as", {
          me,
          b: (chunks) => (
            <Text size={12.5} weight={700}>
              {chunks}
            </Text>
          ),
        })}
      </Text>
      {parent?.author ? (
        <View
          style={{ paddingStart: 10, borderStartWidth: 2, borderStartColor: theme.colors.line2 }}
        >
          <Text size={13} tone="muted" numberOfLines={2}>
            {parent.body}
          </Text>
        </View>
      ) : null}
      <Input
        testID="reply-body"
        value={body}
        onChangeText={(v) => setBody(v.slice(0, BODY_MAX))}
        multiline
        autoFocus
        placeholder={parent ? t("placeholderReply") : t("placeholderOpen")}
        accessibilityLabel={t("placeholder", { me })}
      />
      {pictures.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {pictures.map((p) => (
            <View key={p.id}>
              <Picture
                url={p.thumb_url ?? p.url}
                masked={p.check?.state === "masked"}
                width={96}
                height={72}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tApp("removePhoto")}
                onPress={() => setPictures((prev) => prev.filter((x) => x.id !== p.id))}
                hitSlop={8}
                style={{
                  position: "absolute",
                  top: -8,
                  end: -8,
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: theme.colors.paper,
                  borderWidth: 1,
                  borderColor: theme.colors.lineHi,
                }}
              >
                <Icon name="close" size={12} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {pictures.length < MAX_PICTURES ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Button
            size="sm"
            variant="secondary"
            icon="image"
            label={t("addPicture")}
            disabled={uploading}
            onPress={() => void addPictures(false)}
          />
          <Button
            size="sm"
            variant="secondary"
            icon="picture"
            label={tApp("takePhoto")}
            disabled={uploading}
            onPress={() => void addPictures(true)}
          />
          {uploading ? <ActivityIndicator color={theme.colors.muted} /> : null}
        </View>
      ) : null}
      {masking.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text size={12.5} tone="warnText" style={{ flex: 1 }}>
            {t("toMask")}
          </Text>
          <Button
            size="sm"
            variant="secondary"
            label={t("mask")}
            onPress={async () => {
              for (const p of masking) {
                const m = await maskPicture(p.id).catch(() => null);
                if (m) setPictures((prev) => prev.map((x) => (x.id === m.id ? m : x)));
              }
            }}
          />
        </View>
      ) : null}
      {blocked ? (
        <View
          accessibilityRole="alert"
          style={{
            gap: 8,
            padding: 12,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.redLine,
            backgroundColor: theme.colors.redBg,
          }}
        >
          <Text size={13.5} weight={600} tone="redText">
            {tBlocked(blocked.code)}
          </Text>
          {blocked.fileClaim ? (
            <Button
              size="sm"
              variant="outline"
              icon="plus"
              label={tc("file")}
              onPress={() => {
                onClose();
                router.push(CLAIM_TAB as Href);
              }}
            />
          ) : null}
        </View>
      ) : null}
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
