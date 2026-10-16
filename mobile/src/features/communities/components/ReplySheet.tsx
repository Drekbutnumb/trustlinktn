import { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import { Button, Input, Pill, Sheet, Text } from "@/components/ui";
import { acceptsMime, isApiError, pickDocuments, toUploadSource } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { addComment, maskPicture, uploadPicture, type Comment, type Media } from "../api";
import { BODY_MAX, citeAt, FILE_FALLBACK, isFile, pictureRoom, toMask } from "../data";
import { useCommunityReference, usePostingLimits, useTextCheck } from "../hooks";
import { isBlocked, limitState } from "../post/rules";
import {
  Attachment,
  LimitsLine,
  pickAttachments,
  TextCheckLine,
  type AttachSource,
} from "./community-parts";

/**
 * "Répondre en tant que @amira" (website post `Composer`), as a bottom sheet: an answer to the post
 * or a reply under a comment, with pictures from the phone (gallery, camera, or a capture copied to
 * the clipboard: the website's paste) and one file (a PDF, "Joindre un fichier" from the phone's
 * files, as the website: the community reference's `file_mimes`, `files_per_comment`,
 * `file_max_mb`), each with "Retirer". A picture where the automatic check sees
 * a phone number or a face must be masked before it goes out (the server refuses otherwise). The
 * text is checked live with the publishing rules, the posting limits are said before sending, and
 * "@" cites a name already on the page (never a suggestion of anyone else).
 */
export function ReplySheet({
  open,
  onClose,
  postId,
  parent,
  me,
  citable,
  onPosted,
}: {
  open: boolean;
  onClose: () => void;
  postId: string;
  /** The comment answered; null: an answer to the post. */
  parent: Comment | null;
  /** "@amira", the reader's name. */
  me: string;
  /** Names the "@" may cite (already on the page). */
  citable: readonly string[];
  onPosted: (c: Comment) => void;
}) {
  const t = useTranslations("post.composer");
  const tApp = useTranslations("app.communities");
  const tc = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const [body, setBody] = useState("");
  const [cursor, setCursor] = useState(0);
  const [attached, setAttached] = useState<Media[]>([]);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useCommunityReference();
  const maxPictures = ref?.limits.media_per_comment ?? FILE_FALLBACK.pictures;
  const fileCaps = {
    files: ref?.limits.files_per_comment ?? FILE_FALLBACK.files,
    mimes: ref?.limits.file_mimes ?? FILE_FALLBACK.fileMimes,
    maxMb: ref?.limits.file_max_mb ?? FILE_FALLBACK.fileMaxMb,
  };
  const filesLeft = fileCaps.files - attached.filter(isFile).length;
  const check = useTextCheck(body, open);
  const { limits, refresh } = usePostingLimits(open);
  const limit = limits ? limitState(limits, "comment") : null;
  const masking = useMemo(() => toMask(attached), [attached]);
  const room = pictureRoom(maxPictures, attached);

  // a new parent: a new draft
  const parentId = parent?.id ?? null;
  const [draftFor, setDraftFor] = useState(parentId);
  if (draftFor !== parentId) {
    setDraftFor(parentId);
    setBody("");
    setCursor(0);
    setAttached([]);
    setError(null);
  }

  const words = (e: unknown) =>
    isApiError(e) && errors.has(e.code as never) ? errors(e.code as never) : t("failed");

  const add = async (source: AttachSource) => {
    if (room <= 0) {
      setError(t("tooManyPictures", { n: maxPictures }));
      return;
    }
    setError(null);
    const picked = await pickAttachments(source, room).catch(() => ({ files: [], empty: false }));
    if (picked.empty) setError(tApp("pasteEmpty"));
    for (const file of picked.files) {
      setUploading((n) => n + 1);
      const m = await uploadPicture(file as unknown as File).catch((e: unknown) => {
        setError(words(e));
        return null;
      });
      setUploading((n) => n - 1);
      if (m) setAttached((prev) => [...prev, m]);
    }
  };

  /** "Joindre un fichier": one PDF from the phone's files, checked as the website does. */
  const addFile = async () => {
    setError(null);
    if (filesLeft <= 0) {
      setError(t("oneFile", { mb: fileCaps.maxMb }));
      return;
    }
    const [asset] = await pickDocuments({ types: fileCaps.mimes }).catch(() => []);
    if (!asset) return;
    if (!acceptsMime(fileCaps.mimes, asset.mimeType)) {
      setError(t("notAllowed"));
      return;
    }
    setUploading((n) => n + 1);
    try {
      const file = await toUploadSource(asset);
      if (file.size > fileCaps.maxMb * 1024 * 1024) {
        setError(t("fileTooBig", { mb: fileCaps.maxMb }));
        return;
      }
      const m = await uploadPicture(file as unknown as File);
      setAttached((prev) => [...prev, m]);
    } catch (e) {
      setError(words(e));
    } finally {
      setUploading((n) => n - 1);
    }
  };

  const reset = () => {
    setBody("");
    setCursor(0);
    setAttached([]);
    setError(null);
  };

  const refused = check !== null && !check.allowed;
  const canSend =
    !!body.trim() &&
    !busy &&
    uploading === 0 &&
    !refused &&
    !isBlocked(limit) &&
    masking.length === 0;

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      const c = await addComment(postId, {
        body: body.trim(),
        parent_id: parentId,
        media_ids: attached.map((p) => p.id),
      });
      reset();
      refresh();
      onPosted(c);
      onClose();
    } catch (e) {
      setError(words(e));
      if (isApiError(e) && e.is("posting_paused", "rate_limited")) refresh();
    } finally {
      setBusy(false);
    }
  };

  /** Puts "@name " where the cursor is (a space before it when needed). */
  const cite = (name: string | null) => {
    const next = citeAt(body, cursor, name);
    setBody(next.text);
    setCursor(next.cursor);
  };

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
              reset();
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
        onChangeText={(v) => {
          const text = v.slice(0, BODY_MAX);
          setBody(text);
          setCursor((at) => Math.min(at, text.length));
        }}
        onSelectionChange={(e) => setCursor(e.nativeEvent.selection.end)}
        multiline
        autoFocus
        placeholder={parent ? t("placeholderReply") : t("placeholderOpen")}
        accessibilityLabel={t("placeholder", { me })}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 6 }}
        accessibilityLabel={t("cite")}
        testID="reply-cite"
      >
        {citable.map((n) => (
          <Pill key={n} size="sm" label={`@${n}`} onPress={() => cite(n)} />
        ))}
        <Pill size="sm" label={t("citeOther")} onPress={() => cite(null)} />
      </ScrollView>

      {attached.length > 0 || uploading > 0 ? (
        <View
          testID="composer-attachments"
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 10 }}
        >
          {attached.map((m) => (
            <Attachment
              key={m.id}
              media={m}
              onRemove={() => setAttached((prev) => prev.filter((x) => x.id !== m.id))}
            />
          ))}
          {uploading > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <ActivityIndicator color={theme.colors.muted} />
              <Text size={12} tone="muted" accessibilityLiveRegion="polite">
                {t("uploading")}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {room > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            size="sm"
            variant="secondary"
            icon="image"
            label={t("addPicture")}
            disabled={uploading > 0}
            onPress={() => void add("gallery")}
          />
          <Button
            size="sm"
            variant="secondary"
            icon="picture"
            label={tApp("takePhoto")}
            disabled={uploading > 0}
            onPress={() => void add("camera")}
          />
          <Button
            testID="reply-paste"
            size="sm"
            variant="secondary"
            icon="copy"
            label={tApp("paste")}
            disabled={uploading > 0}
            onPress={() => void add("clipboard")}
          />
        </View>
      ) : null}
      {fileCaps.files > 0 && fileCaps.mimes.length > 0 ? (
        <Button
          testID="reply-file"
          size="sm"
          variant="secondary"
          icon="chain"
          label={t("addFile")}
          accessibilityHint={t("addFileTitle", { mb: fileCaps.maxMb })}
          disabled={uploading > 0 || filesLeft <= 0}
          onPress={() => void addFile()}
          style={{ alignSelf: "flex-start" }}
        />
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
                if (m) setAttached((prev) => prev.map((x) => (x.id === m.id ? m : x)));
              }
            }}
          />
        </View>
      ) : null}
      <TextCheckLine check={check} text={body} onLeave={onClose} />
      <LimitsLine state={limit} action="comment" />
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
