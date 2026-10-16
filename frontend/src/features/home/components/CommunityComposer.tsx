"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { SharedProduct } from "@/components/brand";
import { usePresence } from "@/components/motion";
import { Button, Icon, useDismiss } from "@/components/ui";
import {
  isBlocked,
  limitState,
  LimitsLine,
  maskPicture,
  Picture,
  RemoveButton,
  TextCheckLine,
  uploadPicture,
  useCommunityReference,
  usePostingLimits,
  useTextCheck,
  type Media,
} from "@/features/post";
import { Link, useRouter, useFormatter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { postHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  createPost,
  draftCaption,
  getComposerHints,
  getMyDisputes,
  getMyStore,
  getPostTargets,
  getSharedPreview,
  type Community,
  type ComposerHints,
  type PostCard as Post,
  type PostTarget,
} from "../api";
import {
  COMPOSE_MODES,
  POST_LANGUAGES,
  QUALITY,
  QUICK_STARTS,
  SIMILAR_MIN_WORDS,
  type ComposeMode,
} from "../data";
import styles from "../home.module.css";
import { composeMissing, disputeChoices, priceOf, wordCount, type DisputeChoice } from "../rules";

const TITLE_MIN = 8;
const SIMILAR_DELAY_MS = 700;
const IMAGE_MIMES = "image/png,image/jpeg,image/webp";
/** The URL words that open the composer in a mode (cleared once the post is out). */
const OPENERS = ["share", "compose", "share_dispute"] as const;

/**
 * The composer (drawing "composer: community"): always open; a question, a discussion, a verified
 * store's post (`?compose=store`) or one of her public disputes (`?share_dispute=<case>`), and a
 * Marché product shared from "Ma boutique" (`?share=<product>`). The text is checked live with the
 * publishing rules, the posting limits are said before sending, similar questions show once the
 * title is written. Facts only: a post never names a person.
 */
export function CommunityComposer({
  communities,
  initial,
  onPosted,
}: {
  communities: Community[];
  initial: string | null;
  onPosted: (post: Post) => void;
}) {
  const t = useTranslations("home.composer");
  const errors = useTranslations("errors.codes");
  const langs = useTranslations("home.composer.language");
  const format = useFormatter();
  const { me, isSignedIn } = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const canStore = Boolean(me?.verified_store);
  const [community, setCommunity] = useState<string>(initial ?? "");
  const [picked, setMode] = useState<ComposeMode>(() =>
    params.get("compose") === "store"
      ? "store"
      : params.get("share_dispute")
        ? "dispute"
        : "question",
  );
  const mode: ComposeMode = picked === "store" && !canStore ? "question" : picked;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [price, setPrice] = useState("");
  const [language, setLanguage] = useState("");
  const [photos, setPhotos] = useState<Media[]>([]);
  const [uploading, setUploading] = useState(0);
  const [preview, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; postId?: string } | null>(null);
  const reference = useCommunityReference();
  const maxPhotos = reference?.limits.media_per_post ?? 4;

  // "Partager dans une communauté" (dashboard-desktop, Catalogue): `?share=<product id>` opens the
  // composer with the product, as a big card or a mini line (drawing home-desktop, "compCard").
  const shareId = params.get("share");
  const [shape, setShape] = useState<"big" | "mini">("big");
  const [product, setProduct] = useState<Awaited<ReturnType<typeof getSharedPreview>> | null>(null);
  useEffect(() => {
    if (!shareId) return;
    const c = new AbortController();
    getSharedPreview(shareId, c.signal).then(setProduct, () => setProduct(null));
    return () => c.abort();
  }, [shareId]);
  const sharing = Boolean(shareId);

  // a verified store: who it posts as, and its category communities with what is left today
  const [store, setStore] = useState<{ profileId: string; name: string } | null>(null);
  const [targets, setTargets] = useState<PostTarget[]>([]);
  const [captionOff, setCaptionOff] = useState(false);
  const [captionBusy, setCaptionBusy] = useState(false);
  useEffect(() => {
    if (!canStore) return;
    const c = new AbortController();
    getMyStore(c.signal).then(setStore, () => undefined);
    getPostTargets(c.signal).then(setTargets, () => undefined);
    return () => c.abort();
  }, [canStore]);

  // "Litige": her disputes (public ones can be shared), or the one the link names
  const [choices, setChoices] = useState<DisputeChoice[] | null>(null);
  const [caseNumber, setCase] = useState<string | null>(params.get("share_dispute"));
  const [pickOpen, setPickOpen] = useState(false);
  const pickRef = useRef<HTMLDivElement>(null);
  const closePick = useCallback(() => setPickOpen(false), []);
  useDismiss(pickOpen, closePick, pickRef);
  const pick = usePresence(pickOpen);
  const wantDisputes = mode === "dispute" && isSignedIn;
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

  // similar questions, once the title is written (left, or a pause in typing): hints only
  const [hints, setHints] = useState<ComposerHints | null>(null);
  const [hintsClosed, setHintsClosed] = useState(false);
  const askSimilar = mode === "question" || mode === "discussion";
  const similarTitle =
    askSimilar && !sharing && !hintsClosed && wordCount(title) >= SIMILAR_MIN_WORDS
      ? title.trim()
      : "";
  useEffect(() => {
    if (!similarTitle || !isSignedIn) return;
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      getComposerHints(similarTitle, body.trim(), c.signal).then(setHints, () => undefined);
    }, SIMILAR_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
    // the body is read when the title settles; typing in it does not ask again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [similarTitle, isSignedIn]);

  const checked = mode === "dispute" ? body : `${title}\n${body}`;
  const check = useTextCheck(checked, isSignedIn);
  const { limits, refresh } = usePostingLimits(isSignedIn);
  const limit = limits ? limitState(limits, "post") : null;

  const targetSlugs = useMemo(() => new Set(targets.map((x) => x.community.slug)), [targets]);
  const options =
    mode === "store" && targets.length > 0
      ? targets.map((x) => ({ slug: x.community.slug, name: x.community.name }))
      : communities.map((c) => ({ slug: c.slug, name: c.name }));
  const chosen =
    community && (mode !== "store" || targets.length === 0 || targetSlugs.has(community))
      ? community
      : (options[0]?.slug ?? "");
  const target = targets.find((x) => x.community.slug === chosen) ?? null;

  const missing = composeMissing(
    sharing ? "question" : mode,
    { title, body, picked: Boolean(caseNumber) },
    TITLE_MIN,
  );
  const refused = check !== null && !check.allowed;
  // a dispute named by a link that is not hers: only its two parties may share it
  const notHers =
    mode === "dispute" && Boolean(caseNumber) && choices !== null && !choice?.shareable;
  const blocked =
    // no community known yet (the list still loading): the button waits instead of doing nothing
    !chosen || Boolean(missing) || busy || uploading > 0 || refused || notHers || isBlocked(limit);
  const nickname = me?.nickname ? `@${me.nickname.replace(/^@/, "")}` : "";
  const toMask = photos.filter(
    (p) =>
      p.check &&
      p.check.state !== "masked" &&
      (p.check.phones?.length ?? 0) + (p.check.faces?.length ?? 0) > 0,
  );

  if (!isSignedIn) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-5 py-4 text-[14px] text-muted">
        <span className="flex-1">{t("signedOut")}</span>
        <Link href={signInHref(ROUTES.home)} className="font-bold text-text">
          {t("signIn")}
        </Link>
      </div>
    );
  }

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

  const clearOpeners = () => {
    if (!OPENERS.some((k) => params.has(k))) return;
    router.replace(`${ROUTES.home}?feed=community`, { scroll: false });
  };

  const fail = (e: unknown) => {
    const code = e instanceof ApiError ? e.code : "";
    const postId =
      e instanceof ApiError && typeof e.details.post_id === "string"
        ? e.details.post_id
        : undefined;
    setError({ text: errors.has(code as never) ? errors(code as never) : t("error"), postId });
  };

  const addPhotos = async (files: FileList | null) => {
    setError(null);
    let left = maxPhotos - photos.length;
    for (const file of Array.from(files ?? [])) {
      if (left <= 0) {
        setError({ text: t("photos.tooMany", { n: maxPhotos }) });
        break;
      }
      left -= 1;
      setUploading((n) => n + 1);
      const m = await uploadPicture(file).catch((e: unknown) => {
        fail(e);
        return null;
      });
      setUploading((n) => n - 1);
      if (m) setPhotos((prev) => [...prev, m]);
    }
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (blocked || !chosen) return;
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
              kind: COMPOSE_MODES.find((m) => m.key === mode)?.kind ?? "question",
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
      clearOpeners();
    } catch (e) {
      fail(e);
      if (e instanceof ApiError && e.is("posting_paused", "rate_limited")) refresh();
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

  const modes = COMPOSE_MODES.filter((m) => !m.storeOnly || canStore);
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

  return (
    <form
      onSubmit={submit}
      className="mt-5 rounded-xl border border-line bg-panel px-4 pt-3 pb-2.5"
      data-testid="composer"
      data-mode={sharing ? "product" : mode}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="composer-community">
          {t("communityLabel")}
        </label>
        <select
          id="composer-community"
          value={chosen}
          onChange={(e) => setCommunity(e.target.value)}
          className="h-9 rounded-md border border-line bg-transparent px-2.5 text-[13.5px] font-bold text-text"
        >
          {options.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        {sharing ? (
          <span role="group" aria-label={t("share.shapeAria")} className={styles.viewSwitch}>
            {(["big", "mini"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={shape === k}
                onClick={() => setShape(k)}
                data-testid={`share-shape-${k}`}
              >
                {t(`share.shape.${k}`)}
              </button>
            ))}
          </span>
        ) : (
          <span role="group" aria-label={t("kindAria")} className={styles.viewSwitch}>
            {modes.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={mode === m.key}
                onClick={() => {
                  setMode(m.key);
                  setError(null);
                }}
                data-testid={`compose-${m.key}`}
              >
                {t(`kind.${m.key}`)}
              </button>
            ))}
          </span>
        )}
        <span className="flex-1" />
        {mode === "store" && store && !sharing ? (
          <span className="text-[12.5px] text-muted" data-testid="compose-as-store">
            {t.rich("asStore", {
              who: store.name,
              strong: (c) => <strong className="text-seller">{c}</strong>,
            })}
          </span>
        ) : nickname ? (
          <span className="text-[12.5px] text-muted">
            {t.rich("asWho", {
              who: nickname,
              strong: (c) => <strong className="text-text">{c}</strong>,
            })}
          </span>
        ) : null}
      </div>

      {mode === "store" && target && !sharing ? (
        <p className="mt-2 mb-0 text-[12px] text-faint" data-testid="compose-targets">
          {t("store.left", {
            n: target.remaining_today,
            max: target.posted_today + target.remaining_today,
            community: target.community.name,
          })}
        </p>
      ) : null}

      {mode === "dispute" && !sharing ? (
        <div ref={pickRef} className="relative mt-3 flex min-h-10 items-center">
          {caseNumber ? (
            <div
              className="flex h-[38px] min-w-0 flex-1 items-center gap-2.5 rounded-md border border-line-hi ps-2 pe-1.5"
              style={{ boxShadow: "inset 3px 0 0 var(--seller)" }}
              data-testid="compose-dispute-picked"
            >
              <span
                aria-hidden
                className="bg-avatar-bg grid size-6 shrink-0 place-items-center rounded-xs font-display text-[9.5px] font-bold text-avatar-text"
              >
                {(choice?.name ?? "TL").slice(0, 2).toUpperCase()}
              </span>
              {choice?.name ? (
                <strong className="text-[13px] whitespace-nowrap">{choice.name}</strong>
              ) : null}
              <span className="min-w-0 flex-1 truncate font-display text-[14px] font-bold">
                {choice?.title || caseNumber}
              </span>
              {choice?.state ? (
                <span className={cn(styles.chip, "h-6")}>{t(`dispute.state.${choice.state}`)}</span>
              ) : null}
              <button
                type="button"
                aria-label={t("dispute.clear")}
                onClick={() => setCase(null)}
                className="grid size-[26px] shrink-0 place-items-center rounded-xs border-0 bg-transparent text-muted hover:bg-panel2"
              >
                <Icon name="close" size={12} strokeWidth={2.8} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-expanded={pickOpen}
              aria-haspopup="listbox"
              onClick={() => setPickOpen(!pickOpen)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-line-hi bg-transparent px-3 text-[13.5px] font-bold text-text hover:bg-panel2"
              data-testid="compose-dispute-pick"
            >
              {t("dispute.pick")}
              <Icon name="chevronDown" size={13} strokeWidth={2.6} />
            </button>
          )}
          {pick.mounted ? (
            <div
              {...pick.props}
              role="listbox"
              aria-label={t("dispute.listAria")}
              className="absolute start-0 top-10 z-30 flex w-[min(540px,100%)] tl-popover tl-origin-top-start flex-col rounded-tile border border-line-hi bg-pop p-1.5 shadow-lg"
            >
              {choices === null ? (
                <p className="m-0 px-2.5 py-2 text-[13px] text-muted">{t("dispute.loading")}</p>
              ) : choices.length === 0 ? (
                <p className="m-0 px-2.5 py-2 text-[13px] text-muted">{t("dispute.none")}</p>
              ) : (
                choices.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    role="option"
                    aria-selected={caseNumber === d.caseNumber}
                    aria-disabled={!d.shareable}
                    onClick={() => {
                      if (!d.shareable || !d.caseNumber) return;
                      setCase(d.caseNumber);
                      setPickOpen(false);
                    }}
                    className={cn(
                      "flex min-h-[46px] items-center gap-2.5 rounded-sm border-0 bg-transparent px-2.5 py-1.5 text-start text-text hover:bg-panel2",
                      !d.shareable && "cursor-not-allowed opacity-55",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-bold">
                        {d.name ? `${d.name} · ` : ""}
                        {d.title || d.caseNumber}
                      </span>
                      <span className="block text-[12px] text-muted">
                        {d.shareable
                          ? t(`dispute.meta.${d.role}`, {
                              state: t(`dispute.state.${d.state ?? "unverified"}`),
                            })
                          : t("dispute.meta.private")}
                      </span>
                    </span>
                    <span
                      className={cn(
                        styles.chip,
                        "h-[21px] text-[11px]",
                        !d.shareable && "border-dashed",
                      )}
                    >
                      {d.shareable ? t("dispute.tag.public") : t("dispute.tag.private")}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <label className="sr-only" htmlFor="composer-title">
            {t("titleLabel")}
          </label>
          <input
            id="composer-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              } else if (e.key === "Enter") {
                e.preventDefault();
                document.getElementById("composer-body")?.focus();
              }
            }}
            maxLength={reference?.limits.title_max_chars ?? 200}
            placeholder={
              mode === "store"
                ? t("titlePh.store")
                : mode === "discussion"
                  ? t("titlePh.discussion")
                  : t("titlePh.question")
            }
            className="mt-3 h-11 w-full border-0 border-b border-line2 bg-transparent font-display text-[18px] font-bold text-text outline-none placeholder:text-faint"
          />
        </>
      )}
      <label className="sr-only" htmlFor="composer-body">
        {t("bodyLabel")}
      </label>
      <textarea
        id="composer-body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
        rows={mode === "store" ? 3 : 2}
        placeholder={
          mode === "dispute"
            ? t("bodyPhDispute")
            : mode === "store"
              ? t("bodyPhStore")
              : t("bodyPh")
        }
        className="mt-2 w-full resize-y border-0 bg-transparent text-[14.5px] leading-[1.55] text-text outline-none placeholder:text-faint"
      />

      {mode === "dispute" && !sharing && caseNumber && notHers ? (
        <p
          className="mt-1 mb-0 flex flex-wrap items-center gap-x-2 text-[12.5px] leading-[1.5] text-muted"
          data-testid="compose-dispute-not-hers"
        >
          <span>
            <strong className="text-text">{t("dispute.notHersB")}</strong> {t("dispute.notHers")}
          </span>
          <button
            type="button"
            onClick={() => {
              setMode("question");
              setCase(null);
            }}
            className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text underline-offset-2 hover:underline"
          >
            {t("dispute.askInstead")}
          </button>
        </p>
      ) : mode === "dispute" && !sharing && caseNumber ? (
        <p
          className="mt-1 mb-0 text-[12.5px] leading-[1.5] text-muted"
          data-testid="compose-dispute-note"
        >
          <strong className="text-warn-text">{t("dispute.ownB", { who: nickname })}</strong>{" "}
          {choice?.role === "store" ? t("dispute.ownStore") : t("dispute.ownBuyer")}
        </p>
      ) : null}

      {mode === "store" && !sharing ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[12.5px] font-bold text-muted">
            {t("store.price")}
            <input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              aria-invalid={price.trim() !== "" && priceOf(price) === null}
              className="h-9 w-[120px] rounded-md border border-line bg-input px-2.5 font-mono text-[14px] text-text aria-invalid:border-red-line"
              data-testid="compose-price"
            />
            <span className="font-mono text-[12px]">DT</span>
          </label>
          <span className="flex-1" />
          {!captionOff ? (
            <button
              type="button"
              onClick={() => void caption()}
              aria-disabled={captionBusy || title.trim().length < 3}
              title={t("store.captionTitle")}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2 aria-disabled:opacity-60"
              data-testid="compose-caption"
            >
              <Icon name="sparkles" size={14} strokeWidth={2.2} />
              {captionBusy ? t("store.captionBusy") : t("store.caption")}
            </button>
          ) : null}
        </div>
      ) : null}

      {!title && !sharing && (mode === "question" || mode === "discussion") ? (
        <div className="flex flex-wrap gap-2">
          {QUICK_STARTS.map((q) => (
            <button
              key={q}
              type="button"
              className={cn(
                styles.chip,
                "h-8 cursor-pointer bg-transparent text-[12.5px] text-text",
              )}
              onClick={() => setTitle(t(`quick.${q}`))}
            >
              {t(`quick.${q}`)}
            </button>
          ))}
        </div>
      ) : null}

      {sharing ? (
        <div data-testid="share-preview">
          {product ? (
            <SharedProduct
              shared={{ available: true, shape, card: product, verified_purchase: false }}
            />
          ) : null}
          <button
            type="button"
            className="mt-2 border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted underline"
            onClick={() => router.replace(`${ROUTES.home}?feed=community`, { scroll: false })}
          >
            {t("share.remove")}
          </button>
        </div>
      ) : null}

      <TextCheckLine check={check} title={title} text={checked} />

      {photos.length > 0 || uploading > 0 ? (
        <div className="mt-2.5 flex flex-wrap items-end gap-2" data-testid="compose-photos">
          {photos.map((p) => (
            <span key={p.id} className="relative inline-flex">
              <Picture url={p.thumb_url ?? p.url} masked={p.check?.state === "masked"} />
              <RemoveButton
                onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
              />
            </span>
          ))}
          {uploading > 0 ? (
            <span role="status" className="text-[12px] text-muted">
              {t("photos.uploading")}
            </span>
          ) : null}
        </div>
      ) : null}
      {toMask.length > 0 ? (
        <p className="mt-2 mb-0 flex flex-wrap items-center gap-2 text-[12.5px] text-warn-text">
          {t("photos.toMask")}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={async () => {
              for (const p of toMask) {
                const m = await maskPicture(p.id).catch(() => null);
                if (m) setPhotos((prev) => prev.map((x) => (x.id === m.id ? m : x)));
              }
            }}
          >
            {t("photos.mask")}
          </Button>
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 mb-0 text-[13px] text-red-text">
          {error.text}
          {error.postId ? (
            <>
              {" "}
              <Link href={postHref(error.postId)} className="font-bold text-text">
                {t("dispute.seeIt")} ›
              </Link>
            </>
          ) : null}
        </p>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-0.5 border-t border-line2 pt-2">
        {mode !== "dispute" ? (
          <label
            className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] font-bold text-muted hover:bg-panel2 hover:text-text"
            title={mode === "store" ? t("photos.noteStore") : t("photos.note")}
          >
            <Icon name="image" size={17} strokeWidth={2.2} />
            {t("photos.add")}
            <input
              type="file"
              accept={IMAGE_MIMES}
              multiple
              className="sr-only"
              data-testid="compose-photo-input"
              onChange={(e) => {
                void addPhotos(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        ) : null}
        <button
          type="button"
          aria-pressed={preview}
          onClick={() => setPreviewOpen(!preview)}
          className="inline-flex h-[34px] items-center gap-1.5 rounded-md border-0 bg-transparent px-2.5 text-[13px] font-bold text-muted hover:bg-panel2 hover:text-text aria-pressed:bg-panel2 aria-pressed:text-text"
        >
          <Icon name="eye" size={17} strokeWidth={2.2} />
          {t("preview.toggle")}
        </button>
        <label className="sr-only" htmlFor="composer-language">
          {t("languageLabel")}
        </label>
        <select
          id="composer-language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className="h-[30px] rounded-md border border-line bg-transparent px-2 text-[12.5px] font-bold text-muted"
        >
          <option value="">{langs("auto")}</option>
          {POST_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {langs(l)}
            </option>
          ))}
        </select>
        {any && (mode === "question" || mode === "discussion") ? (
          <span
            role="img"
            aria-label={
              done === QUALITY.length
                ? t("quality.all")
                : t("quality.some", { n: done, max: QUALITY.length })
            }
            title={
              done === QUALITY.length
                ? t("quality.all")
                : t("quality.some", { n: done, max: QUALITY.length })
            }
            className="ms-2.5 inline-flex gap-[5px]"
          >
            {quality.map((ok, i) => (
              <span
                key={QUALITY[i].key}
                className={cn(
                  "size-[7px] rounded-full motion-safe:transition-colors motion-safe:duration-normal",
                  ok ? "bg-red" : "bg-line2",
                )}
              />
            ))}
          </span>
        ) : null}
        <span className="flex-1" />
        {any ? (
          <button
            type="button"
            onClick={reset}
            className="h-8 rounded-sm border-0 bg-transparent px-2.5 text-[13px] font-bold text-muted hover:bg-panel2 hover:text-text"
          >
            {t("cancel")}
          </button>
        ) : null}
        <span aria-hidden className="mx-1 font-mono text-[11px] text-faint max-[640px]:hidden">
          Ctrl ↵
        </span>
        <button
          type="submit"
          aria-disabled={blocked}
          className="h-9 rounded-md border border-line-hi bg-panel2 px-3.5 text-[13.5px] font-bold text-text aria-disabled:opacity-60"
        >
          {sendLabel}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-faint">
        <span className="flex-1">{t("rule")}</span>
        {missing && !refused ? (
          <span>{missing === "title" ? t("missing") : t(`missingWhat.${missing}`)}</span>
        ) : null}
      </div>
      <LimitsLine state={limit} action="post" />

      {similar.length > 0 && !hintsClosed ? (
        <div
          className="mt-2.5 overflow-hidden rounded-tile border border-line2"
          data-testid="compose-similar"
        >
          <div className="flex items-center gap-2 py-2 ps-3 pe-2">
            <span className="flex-1 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
              {t("similar.title", { n: similar.length })}
            </span>
            <button
              type="button"
              aria-label={t("similar.close")}
              onClick={() => setHintsClosed(true)}
              className="grid size-6 place-items-center rounded-xs border-0 bg-transparent text-muted hover:bg-panel2"
            >
              <Icon name="close" size={12} strokeWidth={2.6} />
            </button>
          </div>
          {similar.map((s) => (
            <Link
              key={s.id}
              href={postHref(s.id)}
              className="flex items-center gap-2.5 border-t border-line2 px-3 py-2 text-text no-underline hover:bg-panel2"
            >
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                {s.title || s.body_preview}
              </span>
              <span
                className={cn(
                  "font-mono text-[11.5px] whitespace-nowrap",
                  s.has_accepted_answer ? "text-green" : "text-faint",
                )}
              >
                {s.has_accepted_answer
                  ? t("similar.accepted", { n: s.counts.comments })
                  : s.counts.comments
                    ? t("similar.answers", { n: s.counts.comments })
                    : t("similar.none")}
              </span>
              <span className="text-[12.5px] font-bold">{t("similar.see")} ›</span>
            </Link>
          ))}
          {elsewhere ? (
            <p className="m-0 flex flex-wrap items-center gap-2 border-t border-line2 px-3 py-2 text-[12.5px] text-muted">
              {t("similar.elsewhere", { community: elsewhere.community.name })}
              <button
                type="button"
                onClick={() => setCommunity(elsewhere.community.slug)}
                className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text underline-offset-2 hover:underline"
              >
                {t("similar.move")}
              </button>
            </p>
          ) : null}
        </div>
      ) : null}

      {preview ? (
        <div
          aria-label={t("preview.toggle")}
          className="mt-2.5 rounded-strip border border-dashed border-line-hi px-4 py-3.5"
          data-testid="compose-preview"
        >
          <div className="flex items-center gap-2 text-[13px]">
            <strong className={mode === "store" ? "text-seller" : undefined}>
              {mode === "store" && store ? store.name : nickname}
            </strong>
            <span className="text-faint">
              · #{communityName} · {t("preview.now")}
            </span>
          </div>
          {mode !== "dispute" ? (
            <h3 className="m-0 mt-2 font-display text-[17px] leading-[1.3] font-bold">
              {title.trim() || t("preview.noTitle")}
            </h3>
          ) : null}
          <p className="mt-1.5 mb-0 text-[14.5px] leading-[1.6] whitespace-pre-wrap text-text-soft">
            {body.trim() || t("preview.noBody")}
          </p>
          {mode === "store" && priceOf(price) ? (
            <p className="mt-2 mb-0 font-display text-[20px] font-bold">
              {format.number(Number(priceOf(price)), { maximumFractionDigits: 3 })} DT
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
