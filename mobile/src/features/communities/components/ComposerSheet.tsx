import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import { SharedProduct } from "@/components/brand";
import {
  Button,
  Icon,
  Input,
  OutlineChip,
  Pill,
  Segmented,
  Sheet,
  Text,
  useToast,
} from "@/components/ui";
import { isApiError, useMe } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  createPost,
  draftCaption,
  getComposerHints,
  getMyDisputes,
  getMyStore,
  getPostTargets,
  getSharedPreview,
  maskPicture,
  uploadPicture,
  type Community,
  type ComposerHints,
  type Media,
  type PostCard,
  type PostTarget,
  type ProductCard,
} from "../api";
import {
  chosenCommunity,
  communityOptions,
  effectiveMode,
  kindOf,
  MAX_PICTURES,
  modesFor,
  pictureRoom,
  sendOff,
  TITLE_MIN,
  toMask,
} from "../data";
import {
  POST_LANGUAGES,
  QUALITY,
  QUICK_STARTS,
  SIMILAR_MIN_WORDS,
  type ComposeMode,
} from "../home/data";
import {
  composeMissing,
  disputeChoices,
  priceOf,
  wordCount,
  type DisputeChoice,
} from "../home/rules";
import { useCommunityReference, usePostingLimits, useTextCheck } from "../hooks";
import { limitState } from "../post/rules";
import {
  Attachment,
  LimitsLine,
  pickAttachments,
  TextCheckLine,
  type AttachSource,
} from "./community-parts";

type Shape = "big" | "mini";
const SIMILAR_DELAY_MS = 700;

/** What opened the composer: a link's mode (`?compose=store`, `?share_dispute=<case>`). */
export interface ComposerLink {
  mode: ComposeMode;
  caseNumber: string | null;
}

/**
 * The composer (website `CommunityComposer`, drawing "composer: community"), as a bottom sheet: the
 * community, then a question, a discussion, a verified store's post (price, its own photos, "Rédiger
 * la légende", its category communities with what is left today) or one of her public disputes
 * ("Litige"), and a Marché product shared from "Ma boutique" (a big or mini card). Pictures from the
 * phone (gallery, camera, a copied capture) with "Retirer", a visible number or face masked first;
 * the language, a preview, the quality dots. The text is checked live with the publishing rules,
 * the posting limits are said before sending, similar questions show once the title is written.
 * Facts only: a post never names a person.
 */
export function ComposerSheet({
  open,
  onClose,
  communities,
  initial,
  shareId,
  onShareRemoved,
  link,
  onLinkUsed,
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
  /** The link that opened it (a new object each time a link comes in). */
  link: ComposerLink | null;
  /** The post is out: the link's words can go. */
  onLinkUsed: () => void;
  onPosted: (post: PostCard) => void;
}) {
  const t = useTranslations("home.composer");
  const langs = useTranslations("home.composer.language");
  const tApp = useTranslations("app.communities");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const toast = useToast();
  const format = useFormatter();
  const { me, isSignedIn } = useMe();
  const canStore = Boolean(me?.verified_store);
  const [community, setCommunity] = useState<string>(initial ?? "");
  const [picked, setMode] = useState<ComposeMode>(link?.mode ?? "question");
  const mode = effectiveMode(picked, canStore);
  const [shape, setShape] = useState<Shape>("big");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [price, setPrice] = useState("");
  const [language, setLanguage] = useState("");
  const [photos, setPhotos] = useState<Media[]>([]);
  const [uploading, setUploading] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; postId?: string } | null>(null);
  const [product, setProduct] = useState<{ id: string; card: ProductCard | null } | null>(null);
  const sharing = Boolean(shareId);
  const card = shareId && product?.id === shareId ? product.card : null;
  const reference = useCommunityReference();
  const maxPhotos = reference?.limits.media_per_post ?? MAX_PICTURES;

  // the composer opens where the reader is, in the mode a link asked for
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && initial) setCommunity(initial);
  }
  const [caseNumber, setCase] = useState<string | null>(link?.caseNumber ?? null);
  const [seenLink, setSeenLink] = useState(link);
  if (link !== seenLink) {
    setSeenLink(link);
    if (link) {
      setMode(link.mode);
      if (link.caseNumber) setCase(link.caseNumber);
      setError(null);
    }
  }

  useEffect(() => {
    if (!shareId) return;
    const c = new AbortController();
    getSharedPreview(shareId, c.signal).then(
      (found) => setProduct({ id: shareId, card: found as ProductCard }),
      () => setProduct({ id: shareId, card: null }),
    );
    return () => c.abort();
  }, [shareId]);

  // a verified store: who it posts as, and its category communities with what is left today
  const [store, setStore] = useState<{ profileId: string; name: string } | null>(null);
  const [targets, setTargets] = useState<PostTarget[]>([]);
  const [captionOff, setCaptionOff] = useState(false);
  const [captionBusy, setCaptionBusy] = useState(false);
  const wantStore = open && canStore;
  useEffect(() => {
    if (!wantStore) return;
    const c = new AbortController();
    getMyStore(c.signal).then(setStore, () => undefined);
    getPostTargets(c.signal).then(setTargets, () => undefined);
    return () => c.abort();
  }, [wantStore]);

  // "Litige": her disputes (public ones can be shared), or the one the link names
  const [choices, setChoices] = useState<DisputeChoice[] | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const wantDisputes = open && mode === "dispute" && isSignedIn;
  useEffect(() => {
    if (!wantDisputes) return;
    const c = new AbortController();
    getMyDisputes(c.signal).then(
      ({ mine, against }) => setChoices(disputeChoices(mine, against)),
      () => setChoices([]),
    );
    return () => c.abort();
  }, [wantDisputes]);
  const choice = choices?.find((d) => d.caseNumber === caseNumber) ?? null;

  // similar questions, once the title is written (a pause in typing): hints only
  const [hints, setHints] = useState<ComposerHints | null>(null);
  const [hintsClosed, setHintsClosed] = useState(false);
  const askSimilar = mode === "question" || mode === "discussion";
  const similarTitle =
    open && askSimilar && !sharing && !hintsClosed && wordCount(title) >= SIMILAR_MIN_WORDS
      ? title.trim()
      : "";
  useEffect(() => {
    if (!similarTitle || !isSignedIn) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      getComposerHints(similarTitle, body.trim(), c.signal).then(setHints, () => undefined);
    }, SIMILAR_DELAY_MS);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
    // the body is read when the title settles; typing in it does not ask again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [similarTitle, isSignedIn]);

  const checked = mode === "dispute" && !sharing ? body : `${title}\n${body}`;
  const check = useTextCheck(checked, open);
  const { limits, refresh } = usePostingLimits(open);
  const limit = limits ? limitState(limits, "post") : null;

  const options = communityOptions(mode, targets, communities);
  const chosen = chosenCommunity(community, mode, targets, options);
  const target = targets.find((x) => x.community.slug === chosen) ?? null;
  const missing = composeMissing(
    sharing ? "question" : mode,
    { title, body, picked: Boolean(caseNumber) },
    TITLE_MIN,
  );
  const refused = check !== null && !check.allowed;
  // a dispute named by a link that is not hers: only its two parties may share it
  const notHers =
    mode === "dispute" && !sharing && Boolean(caseNumber) && choices !== null && !choice?.shareable;
  const masking = useMemo(() => toMask(photos), [photos]);
  const off =
    !chosen ||
    sendOff({
      missing,
      busy,
      uploading: uploading > 0,
      refused,
      notHers,
      limit,
      toMask: masking.length,
    });
  const nickname = me?.nickname ? `@${me.nickname.replace(/^@/, "")}` : "";
  const room = pictureRoom(maxPhotos, photos);

  const reset = () => {
    setTitle("");
    setBody("");
    setPrice("");
    setPhotos([]);
    setPreviewOpen(false);
    setHints(null);
    setHintsClosed(false);
    setError(null);
    if (mode === "dispute") setCase(null);
  };

  const fail = (e: unknown) => {
    const code = isApiError(e) ? e.code : "";
    const postId =
      isApiError(e) && typeof e.details.post_id === "string" ? e.details.post_id : undefined;
    setError({ text: errors.has(code as never) ? errors(code as never) : t("error"), postId });
  };

  const addPhotos = async (source: AttachSource) => {
    if (room <= 0) {
      setError({ text: t("photos.tooMany", { n: maxPhotos }) });
      return;
    }
    setError(null);
    const got = await pickAttachments(source, room).catch(() => ({ files: [], empty: false }));
    if (got.empty) setError({ text: tApp("pasteEmpty") });
    for (const file of got.files) {
      setUploading((n) => n + 1);
      const m = await uploadPicture(file as unknown as File).catch((e: unknown) => {
        fail(e);
        return null;
      });
      setUploading((n) => n - 1);
      if (m) setPhotos((prev) => [...prev, m]);
    }
  };

  const maskAll = async () => {
    for (const p of masking) {
      const m = await maskPicture(p.id).catch(() => null);
      if (m) setPhotos((prev) => prev.map((x) => (x.id === m.id ? m : x)));
    }
  };

  const submit = async () => {
    if (off) return;
    setBusy(true);
    setError(null);
    try {
      const lang = language ? { language } : {};
      const media = photos.length ? { media_ids: photos.map((p) => p.id) } : {};
      const post = sharing
        ? await createPost({
            community: chosen,
            kind: "shared_product",
            title: title.trim(),
            body: body.trim(),
            product_id: shareId ?? undefined,
            product_card: shape,
            ...media,
            ...lang,
          })
        : mode === "dispute"
          ? await createPost({
              community: chosen,
              kind: "shared_dispute",
              title: "",
              body: body.trim(),
              case_number: caseNumber ?? undefined,
              ...lang,
            })
          : await createPost({
              community: chosen,
              kind: kindOf(mode),
              title: title.trim(),
              body: body.trim(),
              ...media,
              ...lang,
              ...(mode === "store" && store
                ? {
                    store_profile_id: store.profileId,
                    ...(priceOf(price) ? { price: priceOf(price) ?? undefined } : {}),
                  }
                : {}),
            });
      onPosted(post);
      reset();
      refresh();
      toast.show(tApp("posted"), "success");
      if (sharing) onShareRemoved();
      onLinkUsed();
      onClose();
    } catch (e) {
      fail(e);
      if (isApiError(e) && e.is("posting_paused", "rate_limited")) refresh();
    } finally {
      setBusy(false);
    }
  };

  const caption = async () => {
    if (captionBusy || title.trim().length < 3) return;
    setCaptionBusy(true);
    try {
      const out = await draftCaption(title.trim(), body.trim(), language || null);
      if (out === null) setCaptionOff(true);
      else {
        const tags = out.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ");
        setBody(tags ? `${out.caption}\n\n${tags}` : out.caption);
      }
    } catch {
      setError({ text: t("store.captionFailed") });
    } finally {
      setCaptionBusy(false);
    }
  };

  /** Leaves the sheet for another screen (a similar post, the existing discussion). */
  const go = (href: string) => {
    onClose();
    router.push(href as Href);
  };

  const modes = modesFor(canStore);
  const any = Boolean(title || body || photos.length || price || caseNumber);
  const quality = QUALITY.map((q) => q.ok(title, body, photos.length));
  const done = quality.filter(Boolean).length;
  const communityName = options.find((o) => o.slug === chosen)?.name ?? "";
  const similar = hints?.similar.slice(0, 3) ?? [];
  const elsewhere = hints?.communities.find((h) => h.community.slug !== chosen) ?? null;
  const sendLabel = sharing
    ? t("share.send")
    : mode === "dispute"
      ? t("dispute.send")
      : mode === "store"
        ? t("store.send")
        : mode === "discussion"
          ? t("send.discussion")
          : t("send.question");
  const qualityWords =
    done === QUALITY.length
      ? t("quality.all")
      : t("quality.some", { n: done, max: QUALITY.length });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tApp("composerTitle")}
      testID="composer"
      footer={
        <View style={{ gap: 6 }}>
          {missing && !refused ? (
            <Text size={12.5} tone="muted" align="center" testID="composer-missing">
              {missing === "title" ? t("missing") : t(`missingWhat.${missing}`)}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            {any ? <Button variant="subtle" label={t("cancel")} onPress={reset} /> : null}
            <Button
              testID="composer-send"
              style={{ flex: 1 }}
              block
              size="lg"
              loading={busy}
              disabled={off}
              label={sendLabel}
              onPress={() => void submit()}
            />
          </View>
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
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 6 }}
        >
          {options.map((c) => (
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
        <Segmented<ComposeMode>
          testID="compose"
          options={modes.map((m) => ({ id: m.key, label: t(`kind.${m.key}`) }))}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
        />
      )}

      {mode === "store" && store && !sharing ? (
        <Text size={12.5} tone="muted" testID="compose-as-store">
          {t.rich("asStore", {
            who: store.name,
            strong: (chunks) => (
              <Text size={12.5} weight={700} tone="seller">
                {chunks}
              </Text>
            ),
          })}
        </Text>
      ) : nickname ? (
        <Text size={12.5} tone="muted">
          {t.rich("asWho", {
            who: nickname,
            strong: (chunks) => (
              <Text size={12.5} weight={700}>
                {chunks}
              </Text>
            ),
          })}
        </Text>
      ) : null}
      {mode === "store" && target && !sharing ? (
        <Text size={12} tone="faint" testID="compose-targets">
          {t("store.left", {
            n: target.remaining_today,
            max: target.posted_today + target.remaining_today,
            community: target.community.name,
          })}
        </Text>
      ) : null}

      {mode === "dispute" && !sharing ? (
        <DisputePick
          caseNumber={caseNumber}
          choice={choice}
          choices={choices}
          open={pickOpen}
          onToggle={() => setPickOpen((v) => !v)}
          onPick={(c) => {
            setCase(c);
            setPickOpen(false);
          }}
          onClear={() => setCase(null)}
        />
      ) : (
        <Input
          testID="composer-title"
          accessibilityLabel={t("titleLabel")}
          value={title}
          onChangeText={setTitle}
          maxLength={reference?.limits.title_max_chars ?? 200}
          placeholder={
            mode === "store"
              ? t("titlePh.store")
              : mode === "discussion"
                ? t("titlePh.discussion")
                : t("titlePh.question")
          }
          style={{ fontSize: 17 }}
        />
      )}
      <Input
        testID="composer-body"
        accessibilityLabel={t("bodyLabel")}
        value={body}
        onChangeText={setBody}
        multiline
        placeholder={
          mode === "dispute" && !sharing
            ? t("bodyPhDispute")
            : mode === "store"
              ? t("bodyPhStore")
              : t("bodyPh")
        }
      />

      {mode === "dispute" && !sharing && caseNumber && notHers ? (
        <View testID="compose-dispute-not-hers" style={{ gap: 6 }}>
          <Text size={12.5} tone="muted" lineHeight={18}>
            <Text size={12.5} weight={700}>
              {t("dispute.notHersB")}
            </Text>{" "}
            {t("dispute.notHers")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode("question");
              setCase(null);
            }}
            hitSlop={{ top: 12, bottom: 12 }}
            style={{ alignSelf: "flex-start", minHeight: 24, justifyContent: "center" }}
          >
            <Text size={12.5} weight={700} style={{ textDecorationLine: "underline" }}>
              {t("dispute.askInstead")}
            </Text>
          </Pressable>
        </View>
      ) : mode === "dispute" && !sharing && caseNumber ? (
        <Text size={12.5} tone="muted" lineHeight={18} testID="compose-dispute-note">
          <Text size={12.5} weight={700} tone="warnText">
            {t("dispute.ownB", { who: nickname })}
          </Text>{" "}
          {choice?.role === "store" ? t("dispute.ownStore") : t("dispute.ownBuyer")}
        </Text>
      ) : null}

      {mode === "store" && !sharing ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 10 }}>
          <View style={{ width: 150 }}>
            <Input
              testID="compose-price"
              label={t("store.price")}
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              placeholder="0 DT"
              mono
            />
          </View>
          {!captionOff ? (
            <Button
              testID="compose-caption"
              size="sm"
              variant="secondary"
              icon="sparkles"
              label={captionBusy ? t("store.captionBusy") : t("store.caption")}
              accessibilityHint={t("store.captionTitle")}
              disabled={captionBusy || title.trim().length < 3}
              onPress={() => void caption()}
            />
          ) : null}
        </View>
      ) : null}

      {!title && !sharing && (mode === "question" || mode === "discussion") ? (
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

      <TextCheckLine check={check} title={title} text={checked} onLeave={onClose} />

      {mode !== "dispute" || sharing ? (
        <View style={{ gap: 8 }} testID="compose-photos">
          {photos.length > 0 || uploading > 0 ? (
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 10 }}
            >
              {photos.map((p) => (
                <Attachment
                  key={p.id}
                  media={p}
                  onRemove={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                />
              ))}
              {uploading > 0 ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <ActivityIndicator color={theme.colors.muted} />
                  <Text size={12} tone="muted" accessibilityLiveRegion="polite">
                    {t("photos.uploading")}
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
                label={tApp("choosePhoto")}
                disabled={uploading > 0}
                onPress={() => void addPhotos("gallery")}
              />
              <Button
                size="sm"
                variant="secondary"
                icon="picture"
                label={tApp("takePhoto")}
                disabled={uploading > 0}
                onPress={() => void addPhotos("camera")}
              />
              <Button
                testID="compose-paste"
                size="sm"
                variant="secondary"
                icon="copy"
                label={tApp("paste")}
                disabled={uploading > 0}
                onPress={() => void addPhotos("clipboard")}
              />
            </View>
          ) : null}
          <Text size={11.5} tone="faint">
            {mode === "store" ? t("photos.noteStore") : t("photos.note")}
          </Text>
          {masking.length > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text size={12.5} tone="warnText" style={{ flex: 1 }}>
                {t("photos.toMask")}
              </Text>
              <Button
                size="sm"
                variant="secondary"
                label={t("photos.mask")}
                onPress={() => void maskAll()}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert" testID="composer-error">
          {error.text}
          {error.postId ? (
            <>
              {" "}
              <Text
                size={13}
                weight={700}
                accessibilityRole="link"
                onPress={() => go(postHref(error.postId ?? ""))}
                suppressHighlighting
              >
                {t("dispute.seeIt")} ›
              </Text>
            </>
          ) : null}
        </Text>
      ) : null}

      <View style={{ gap: 6 }}>
        <Text size={12} weight={600} tone="muted">
          {t("languageLabel")}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 6 }}
          testID="composer-language"
        >
          <Pill
            size="sm"
            label={langs("auto")}
            on={language === ""}
            onPress={() => setLanguage("")}
          />
          {POST_LANGUAGES.map((l) => (
            <Pill
              key={l}
              size="sm"
              label={langs(l)}
              on={language === l}
              onPress={() => setLanguage(l)}
            />
          ))}
        </ScrollView>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pill
          size="sm"
          icon="eye"
          label={t("preview.toggle")}
          on={previewOpen}
          onPress={() => setPreviewOpen((v) => !v)}
          testID="composer-preview-toggle"
        />
        {any && (mode === "question" || mode === "discussion") ? (
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={qualityWords}
            style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
          >
            {quality.map((ok, i) => (
              <View
                key={QUALITY[i].key}
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: ok ? theme.colors.red : theme.colors.line2,
                }}
              />
            ))}
            <Text size={11.5} tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>
              {done}/{QUALITY.length}
            </Text>
          </View>
        ) : null}
      </View>

      <Text size={12} tone="faint">
        {t("rule")}
      </Text>
      <LimitsLine state={limit} action="post" />

      {similar.length > 0 && !hintsClosed ? (
        <View
          testID="compose-similar"
          style={{
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingStart: 12,
              paddingEnd: 4,
              paddingVertical: 4,
            }}
          >
            <Text caps size={10.5} weight={600} tone="faint" style={{ flex: 1 }}>
              {t("similar.title", { n: similar.length })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("similar.close")}
              onPress={() => setHintsClosed(true)}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={12} tone="muted" strokeWidth={2.6} />
            </Pressable>
          </View>
          {similar.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="link"
              onPress={() => go(postHref(s.id))}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 48,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderTopWidth: 1,
                borderTopColor: theme.colors.line2,
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={13.5} weight={600} numberOfLines={2}>
                  {s.title || s.body_preview}
                </Text>
                <Text
                  face="mono"
                  size={11.5}
                  tone={s.has_accepted_answer ? "green" : "faint"}
                  numberOfLines={1}
                >
                  {s.has_accepted_answer
                    ? t("similar.accepted", { n: s.counts.comments })
                    : s.counts.comments
                      ? t("similar.answers", { n: s.counts.comments })
                      : t("similar.none")}
                </Text>
              </View>
              <Text size={12.5} weight={700}>
                {t("similar.see")} ›
              </Text>
            </Pressable>
          ))}
          {elsewhere ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderTopWidth: 1,
                borderTopColor: theme.colors.line2,
              }}
            >
              <Text size={12.5} tone="muted" style={{ flexShrink: 1 }}>
                {t("similar.elsewhere", { community: elsewhere.community.name })}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setCommunity(elsewhere.community.slug)}
                hitSlop={{ top: 12, bottom: 12 }}
              >
                <Text size={12.5} weight={700} style={{ textDecorationLine: "underline" }}>
                  {t("similar.move")}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {previewOpen ? (
        <View
          testID="compose-preview"
          accessibilityLabel={t("preview.toggle")}
          style={{
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderRadius: theme.radii.strip,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
          }}
        >
          <Text size={13} numberOfLines={1}>
            <Text size={13} weight={700} tone={mode === "store" ? "seller" : "text"}>
              {mode === "store" && store ? store.name : nickname}
            </Text>
            <Text size={13} tone="faint">
              {" "}
              · #{communityName} · {t("preview.now")}
            </Text>
          </Text>
          {mode !== "dispute" || sharing ? (
            <Text face="display" weight={700} size={17} lineHeight={22}>
              {title.trim() || t("preview.noTitle")}
            </Text>
          ) : null}
          <Text size={14.5} lineHeight={22} tone="textSoft">
            {body.trim() || t("preview.noBody")}
          </Text>
          {mode === "store" && priceOf(price) ? (
            <Text face="display" weight={700} size={20}>
              {format.number(Number(priceOf(price)), { maximumFractionDigits: 3 })} DT
            </Text>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

/**
 * "Choisir un litige" (drawing `compMine`): the dispute picked (with "Retirer ce litige"), or the
 * list of hers, inline in the sheet; private ones are listed greyed and never picked.
 */
function DisputePick({
  caseNumber,
  choice,
  choices,
  open,
  onToggle,
  onPick,
  onClear,
}: {
  caseNumber: string | null;
  choice: DisputeChoice | null;
  choices: DisputeChoice[] | null;
  open: boolean;
  onToggle: () => void;
  onPick: (caseNumber: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations("home.composer");
  const theme = useTheme();
  if (caseNumber) {
    return (
      <View
        testID="compose-dispute-picked"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 48,
          paddingStart: 10,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderStartWidth: 3,
          borderColor: theme.colors.lineHi,
          borderStartColor: theme.colors.seller,
        }}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: theme.radii.xs,
            backgroundColor: theme.colors.panel2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text face="display" weight={700} size={9.5} tone="avatarText">
            {(choice?.name ?? "TL").slice(0, 2).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 6 }}>
          {choice?.name ? (
            <Text size={12.5} weight={700} numberOfLines={1}>
              {choice.name}
            </Text>
          ) : null}
          <Text face="display" weight={700} size={14} numberOfLines={1}>
            {choice?.title || caseNumber}
          </Text>
        </View>
        {choice?.state ? (
          <OutlineChip size="sm" label={t(`dispute.state.${choice.state}`)} />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("dispute.clear")}
          onPress={onClear}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="close" size={12} tone="muted" strokeWidth={2.8} />
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        testID="compose-dispute-pick"
        accessibilityRole="button"
        aria-expanded={open}
        onPress={onToggle}
        style={{
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          height: 44,
          paddingHorizontal: 14,
          borderRadius: theme.radii.pill,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
        }}
      >
        <Text size={13.5} weight={700}>
          {t("dispute.pick")}
        </Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={13} strokeWidth={2.6} />
        </View>
      </Pressable>
      {open ? (
        <View
          accessibilityLabel={t("dispute.listAria")}
          style={{
            padding: 4,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.pop,
          }}
        >
          {choices === null ? (
            <Text size={13} tone="muted" style={{ padding: 10 }}>
              {t("dispute.loading")}
            </Text>
          ) : choices.length === 0 ? (
            <Text size={13} tone="muted" style={{ padding: 10 }}>
              {t("dispute.none")}
            </Text>
          ) : (
            choices.map((d) => (
              <Pressable
                key={d.key}
                accessibilityRole="button"
                aria-disabled={!d.shareable}
                disabled={!d.shareable}
                onPress={() => (d.shareable && d.caseNumber ? onPick(d.caseNumber) : undefined)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 52,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: theme.radii.sm,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  opacity: d.shareable ? 1 : 0.55,
                })}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text size={13.5} weight={700} numberOfLines={1}>
                    {d.name ? `${d.name} · ` : ""}
                    {d.title || d.caseNumber}
                  </Text>
                  <Text size={12} tone="muted" numberOfLines={2}>
                    {d.shareable
                      ? t(`dispute.meta.${d.role}`, {
                          state: t(`dispute.state.${d.state ?? "unverified"}`),
                        })
                      : t("dispute.meta.private")}
                  </Text>
                </View>
                <OutlineChip
                  size="sm"
                  dashed={!d.shareable}
                  label={d.shareable ? t("dispute.tag.public") : t("dispute.tag.private")}
                />
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}
