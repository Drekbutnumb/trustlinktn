import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import { SharedProduct } from "@/components/brand";
import { Button, Icon, Input, Pill, Segmented, Sheet, Text, useToast } from "@/components/ui";
import { isApiError, pickFiles, toUploadSource, useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  checkText,
  getSharedPreview,
  maskPicture,
  publishPost,
  uploadPicture,
  type Community,
  type Media,
  type PostCard,
  type ProductCard,
} from "../api";
import {
  blockedFromError,
  blockedOf,
  canPublish,
  MAX_PICTURES,
  titleMissing,
  toMask,
  type Blocked,
} from "../data";
import { QUICK_STARTS } from "../home/data";
import { Picture } from "./parts";

type Kind = "question" | "discussion";
type Shape = "big" | "mini";

/** Where "Déposer ma réclamation" leads: the claim window, the website's own link. */
export const CLAIM_TAB = ROUTES.newClaim;

/**
 * The composer (website `CommunityView` composer, drawing "composer: community"), as a bottom
 * sheet: the community, a question or a discussion (or a shared product as a big or mini card), the
 * title with its quick starts, the details, pictures from the phone (gallery or camera; a visible
 * number or face must be masked first). Numbers and label words are refused as on the website; the
 * phone says so while typing (the community's live check) and points to a claim instead.
 */
export function ComposerSheet({
  open,
  onClose,
  communities,
  initial,
  shareId,
  onShareRemoved,
  onPosted,
}: {
  open: boolean;
  onClose: () => void;
  communities: readonly Community[];
  /** The community open in the feed: the composer starts there. */
  initial: string | null;
  /** "Partager dans une communauté" (Ma boutique, the Marché): the product to share. */
  shareId: string | null;
  onShareRemoved: () => void;
  onPosted: (post: PostCard) => void;
}) {
  const t = useTranslations("home.composer");
  const tp = useTranslations("post.composer");
  const tApp = useTranslations("app.communities");
  const tBlocked = useTranslations("setup.steps.errors");
  const tClaim = useTranslations("post.comment");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const toast = useToast();
  const { me } = useMe();
  const open_ = communities.filter((c) => !c.archived);
  const [community, setCommunity] = useState<string>(initial ?? "");
  const [kind, setKind] = useState<Kind>("question");
  const [shape, setShape] = useState<Shape>("big");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pictures, setPictures] = useState<Media[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setBlocked] = useState<Blocked | null>(null);
  const [preview, setPreview] = useState<{ id: string; card: ProductCard | null } | null>(null);
  const sharing = Boolean(shareId);
  const card = shareId && preview?.id === shareId ? preview.card : null;

  // the composer opens where the reader is
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && initial) setCommunity(initial);
  }

  useEffect(() => {
    if (!shareId) return;
    const c = new AbortController();
    getSharedPreview(shareId, c.signal).then(
      (found) => setPreview({ id: shareId, card: found as ProductCard }),
      () => setPreview({ id: shareId, card: null }),
    );
    return () => c.abort();
  }, [shareId]);

  // the community's live check (debounced): a number or a label word is said before sending
  const text = `${title}\n${body}`.trim();
  const blocked = open && text.length >= 3 ? checked : null;
  useEffect(() => {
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
  }, [text, open]);

  const chosen = community || open_[0]?.slug || "";
  const missing = titleMissing(title);
  const masking = useMemo(() => toMask(pictures), [pictures]);
  const ready = canPublish({
    community: chosen,
    title,
    sharing,
    busy,
    uploading,
    blocked,
    pictures,
  });

  const fail = (e: unknown) => {
    const code = isApiError(e) ? e.code : "";
    const refused = isApiError(e) ? blockedFromError(e.code, e.details) : null;
    if (refused) {
      setBlocked(refused);
      setError(null);
      return;
    }
    setError(errors.has(code as never) ? errors(code as never) : t("error"));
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
        const source = await toUploadSource(asset);
        const media = await uploadPicture(source as unknown as File);
        setPictures((prev) => [...prev, media]);
      } catch (e) {
        fail(e);
      }
    }
    setUploading(false);
  };

  const maskAll = async () => {
    for (const p of masking) {
      const m = await maskPicture(p.id).catch(() => null);
      if (m) setPictures((prev) => prev.map((x) => (x.id === m.id ? m : x)));
    }
  };

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const post = await publishPost({
        community: chosen,
        kind: sharing ? "shared_product" : kind,
        title: title.trim(),
        body: body.trim(),
        ...(pictures.length ? { media_ids: pictures.map((p) => p.id) } : {}),
        ...(sharing && shareId ? { product_id: shareId, product_card: shape } : {}),
      });
      setTitle("");
      setBody("");
      setPictures([]);
      setBlocked(null);
      onPosted(post);
      toast.show(tApp("posted"), "success");
      if (sharing) onShareRemoved();
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tApp("composerTitle")}
      testID="composer"
      footer={
        <View style={{ gap: 6 }}>
          {missing ? (
            <Text size={12.5} tone="muted" align="center">
              {t("missing")}
            </Text>
          ) : null}
          <Button
            testID="composer-send"
            block
            size="lg"
            loading={busy}
            disabled={!ready}
            label={
              sharing
                ? t("share.send")
                : kind === "question"
                  ? t("send.question")
                  : t("send.discussion")
            }
            onPress={() => void submit()}
          />
        </View>
      }
    >
      <View style={{ gap: 6 }}>
        <Text size={13} weight={600} tone="muted">
          {t("communityLabel")}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {open_.map((c) => (
            <Pill
              key={c.slug}
              label={`#${c.name}`}
              on={chosen === c.slug}
              onPress={() => setCommunity(c.slug)}
            />
          ))}
        </ScrollView>
      </View>

      {sharing ? (
        <Segmented<Shape>
          testID="share-shape"
          options={(["big", "mini"] as const).map((k) => ({ id: k, label: t(`share.shape.${k}`) }))}
          value={shape}
          onChange={setShape}
        />
      ) : (
        <Segmented<Kind>
          testID="composer-kind"
          options={(["question", "discussion"] as const).map((k) => ({
            id: k,
            label: t(`kind.${k}`),
          }))}
          value={kind}
          onChange={setKind}
        />
      )}

      {me?.nickname ? (
        <Text size={12.5} tone="muted">
          {t.rich("asWho", {
            who: `@${me.nickname.replace(/^@/, "")}`,
            strong: (chunks) => (
              <Text size={12.5} weight={700}>
                {chunks}
              </Text>
            ),
          })}
        </Text>
      ) : null}

      <Input
        testID="composer-title"
        accessibilityLabel={t("titleLabel")}
        value={title}
        onChangeText={setTitle}
        maxLength={200}
        placeholder={
          kind === "question" && !sharing ? t("titlePh.question") : t("titlePh.discussion")
        }
        style={{ fontSize: 17 }}
      />
      {!title && !sharing ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {QUICK_STARTS.map((q) => (
            <Pill
              key={q}
              size="sm"
              label={t(`quick.${q}`)}
              onPress={() => setTitle(t(`quick.${q}`))}
            />
          ))}
        </View>
      ) : null}
      <Input
        testID="composer-body"
        accessibilityLabel={t("bodyLabel")}
        value={body}
        onChangeText={setBody}
        multiline
        placeholder={t("bodyPh")}
      />

      {sharing ? (
        <View style={{ gap: 8 }} testID="share-preview">
          {card ? (
            <SharedProduct shared={{ available: true, shape, card, verified_purchase: false }} />
          ) : (
            <ActivityIndicator color={theme.colors.muted} />
          )}
          <Pressable
            accessibilityRole="button"
            onPress={onShareRemoved}
            hitSlop={8}
            style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}
          >
            <Text size={12.5} weight={700} tone="muted" style={{ textDecorationLine: "underline" }}>
              {t("share.remove")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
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
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              size="sm"
              variant="secondary"
              icon="image"
              label={tApp("choosePhoto")}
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
              {tp("toMask")}
            </Text>
            <Button
              size="sm"
              variant="secondary"
              label={tp("mask")}
              onPress={() => void maskAll()}
            />
          </View>
        ) : null}
      </View>

      {blocked ? (
        <View
          testID="composer-blocked"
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
              label={tClaim("file")}
              onPress={() => {
                onClose();
                router.push(CLAIM_TAB as Href);
              }}
            />
          ) : null}
        </View>
      ) : null}
      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Text size={12.5} tone="muted">
        {t("rule")}
      </Text>
    </Sheet>
  );
}
