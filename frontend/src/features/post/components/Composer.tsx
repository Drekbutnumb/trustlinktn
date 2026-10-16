"use client";

import { useTranslations } from "next-intl";
import { useCallback, useRef, useState, type ClipboardEvent, type DragEvent } from "react";

import { usePresence } from "@/components/motion";
import { Button, Icon, useDismiss } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { addComment, maskPicture, uploadPicture, type Comment, type Media } from "../api";
import { useCommunityReference, usePostingLimits, useTextCheck } from "../hooks";
import { isBlocked, limitState } from "../rules";
import { LimitsLine, TextCheckLine } from "./community-parts";
import { FileChip, initials, isFile, Picture, RemoveButton } from "./parts";

const BODY_MAX = 2000;
/** Used while the community reference is not there (the server re-checks anyway). */
const FALLBACK = { pictures: 4, files: 0, fileMimes: [] as string[], fileMaxMb: 5 };
const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"];

/**
 * "Répondre en tant que @amira": a reply with optional pictures and one file (a PDF). A picture
 * where the automatic check sees a phone number or a face must be masked before it goes out (the
 * server refuses otherwise). The text is checked live with the publishing rules; "@" cites a name
 * already on the page (never a suggestion of anyone else).
 */
export function Composer({
  postId,
  parentId = null,
  me,
  citable = [],
  onPosted,
}: {
  postId: string;
  parentId?: string | null;
  /** The reader's name for the placeholder; null under a comment ("Votre réponse"). */
  me: string | null;
  /** Names the "@" button may cite. */
  citable?: readonly string[];
  onPosted: (c: Comment) => void;
}) {
  const t = useTranslations("post.composer");
  const errors = useTranslations("errors.codes");
  const [body, setBody] = useState("");
  const [attached, setAttached] = useState<Media[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [atOpen, setAtOpen] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const atRef = useRef<HTMLDivElement>(null);
  const closeAt = useCallback(() => setAtOpen(false), []);
  useDismiss(atOpen, closeAt, atRef);
  const atMenu = usePresence(atOpen);
  const open = me === null || focused || body.length > 0 || attached.length > 0;
  const ref = useCommunityReference();
  const limits = ref?.limits;
  const caps = {
    pictures: limits?.media_per_comment ?? FALLBACK.pictures,
    files: limits?.files_per_comment ?? FALLBACK.files,
    fileMimes: limits?.file_mimes ?? FALLBACK.fileMimes,
    fileMaxMb: limits?.file_max_mb ?? FALLBACK.fileMaxMb,
  };
  const check = useTextCheck(body);
  const { limits: posting, refresh } = usePostingLimits(open);
  const state = posting ? limitState(posting, "comment") : null;
  const blocked = isBlocked(state) || (check !== null && !check.allowed);
  const pictures = attached.filter((m) => !isFile(m));
  const files = attached.filter(isFile);
  const toMask = pictures.filter(
    (p) =>
      p.check &&
      p.check.state !== "masked" &&
      (p.check.phones?.length ?? 0) + (p.check.faces?.length ?? 0) > 0,
  );

  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );

  const add = async (list: FileList | File[] | null) => {
    setError(null);
    let picturesLeft = caps.pictures - pictures.length;
    let filesLeft = caps.files - files.length;
    for (const file of Array.from(list ?? [])) {
      const isImage = IMAGE_MIMES.includes(file.type);
      const isDoc = !isImage && caps.fileMimes.includes(file.type);
      if (!isImage && !isDoc) {
        setError(t("notAllowed"));
        continue;
      }
      if (isImage && picturesLeft <= 0) {
        setError(t("tooManyPictures", { n: caps.pictures }));
        continue;
      }
      if (isDoc && filesLeft <= 0) {
        setError(t("oneFile", { mb: caps.fileMaxMb }));
        continue;
      }
      if (isDoc && file.size > caps.fileMaxMb * 1024 * 1024) {
        setError(t("fileTooBig", { mb: caps.fileMaxMb }));
        continue;
      }
      if (isImage) picturesLeft -= 1;
      else filesLeft -= 1;
      setUploading((n) => n + 1);
      const m = await uploadPicture(file).catch((e: unknown) => {
        fail(e);
        return null;
      });
      setUploading((n) => n - 1);
      if (m) setAttached((prev) => [...prev, m]);
    }
  };

  const send = async () => {
    if (!body.trim() || busy || uploading > 0 || blocked) return;
    setBusy(true);
    setError(null);
    try {
      const c = await addComment(postId, {
        body: body.trim(),
        parent_id: parentId,
        media_ids: attached.map((p) => p.id),
      });
      setBody("");
      setAttached([]);
      setFocused(false);
      refresh();
      onPosted(c);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  /** Puts "@name " where the cursor is (a space before it when needed). */
  const cite = (name: string | null) => {
    setAtOpen(false);
    const el = area.current;
    const at = el?.selectionStart ?? body.length;
    const before = body.slice(0, at);
    const word = name ? `@${name} ` : "@";
    const glue = before && !/\s$/.test(before) ? " " : "";
    const next = `${before}${glue}${word}${body.slice(at)}`.slice(0, BODY_MAX);
    setBody(next);
    setFocused(true);
    window.setTimeout(() => {
      el?.focus();
      const pos = before.length + glue.length + word.length;
      el?.setSelectionRange(pos, pos);
    }, 0);
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length === 0) return;
    e.preventDefault();
    void add(pasted);
  };
  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length === 0) return;
    e.preventDefault();
    setFocused(true);
    void add(dropped);
  };

  const pickers = (
    <>
      <label
        className="grid size-[34px] cursor-pointer place-items-center rounded-sm text-muted hover:bg-panel2 hover:text-text"
        title={t("addPictureTitle")}
      >
        <Icon name="image" size={16} />
        <span className="sr-only">{t("addPicture")}</span>
        <input
          type="file"
          accept={IMAGE_MIMES.join(",")}
          multiple
          className="sr-only"
          onChange={(e) => {
            void add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {caps.files > 0 && caps.fileMimes.length > 0 ? (
        <label
          className="grid size-[34px] cursor-pointer place-items-center rounded-sm text-muted hover:bg-panel2 hover:text-text"
          title={t("addFileTitle", { mb: caps.fileMaxMb })}
        >
          <Icon name="chain" size={16} />
          <span className="sr-only">{t("addFile")}</span>
          <input
            type="file"
            accept={caps.fileMimes.join(",")}
            className="sr-only"
            data-testid="composer-file"
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      ) : null}
      <div ref={atRef} className="relative">
        <button
          type="button"
          aria-expanded={atOpen}
          aria-label={t("cite")}
          title={t("cite")}
          onClick={() => (citable.length > 0 ? setAtOpen(!atOpen) : cite(null))}
          className="grid size-[34px] place-items-center rounded-sm border-0 bg-transparent font-mono text-[15px] font-bold text-muted hover:bg-panel2 hover:text-text"
        >
          @
        </button>
        {atMenu.mounted ? (
          <div
            {...atMenu.props}
            role="menu"
            className="absolute start-0 top-[38px] z-30 flex w-[230px] tl-popover tl-origin-top-start flex-col rounded-tile border border-line-hi bg-pop p-1.5 shadow-lg"
          >
            {citable.map((n) => (
              <button
                key={n}
                type="button"
                role="menuitem"
                onClick={() => cite(n)}
                className="flex min-h-[38px] items-center rounded-sm border-0 bg-transparent px-2.5 text-start text-[13.5px] font-bold text-text hover:bg-panel2"
              >
                @{n}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              onClick={() => cite(null)}
              className="flex min-h-[38px] items-center rounded-sm border-0 bg-transparent px-2.5 text-start text-[12.5px] text-muted hover:bg-panel2"
            >
              {t("citeOther")}
            </button>
          </div>
        ) : null}
      </div>
    </>
  );

  const extras = (
    <>
      {attached.length > 0 || uploading > 0 ? (
        <div className="mt-2 flex flex-wrap items-end gap-2" data-testid="composer-attachments">
          {attached.map((m) =>
            isFile(m) ? (
              <FileChip
                key={m.id}
                media={m}
                onRemove={() => setAttached((prev) => prev.filter((x) => x.id !== m.id))}
              />
            ) : (
              <span key={m.id} className="relative inline-flex">
                <Picture url={m.thumb_url ?? m.url} masked={m.check?.state === "masked"} />
                <RemoveButton
                  onClick={() => setAttached((prev) => prev.filter((x) => x.id !== m.id))}
                />
              </span>
            ),
          )}
          {uploading > 0 ? (
            <span className="text-[12px] text-muted" role="status">
              {t("uploading")}
            </span>
          ) : null}
        </div>
      ) : null}
      {toMask.length > 0 ? (
        <p className="mt-2 mb-0 flex flex-wrap items-center gap-2 text-[12.5px] text-warn-text">
          {t("toMask")}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={async () => {
              for (const p of toMask) {
                const m = await maskPicture(p.id).catch(() => null);
                if (m) setAttached((prev) => prev.map((x) => (x.id === m.id ? m : x)));
              }
            }}
          >
            {t("mask")}
          </Button>
        </p>
      ) : null}
      <TextCheckLine check={check} text={body} />
      <LimitsLine state={state} action="comment" />
      {error ? (
        <p className="mt-2 mb-0 text-[12.5px] text-red" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );

  const textarea = (rows: number, className: string, placeholder: string, label: string) => (
    <textarea
      ref={area}
      value={body}
      onChange={(e) => setBody(e.target.value.slice(0, BODY_MAX))}
      onFocus={() => setFocused(true)}
      onPaste={onPaste}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
      }}
      rows={rows}
      placeholder={placeholder}
      aria-label={label}
      className={className}
    />
  );

  // The answer row at the foot of the post (drawn): one line that opens when you click in it.
  if (me) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        data-testid="composer"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className={cn(
              "grid shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] font-display font-bold text-white",
              open ? "size-9 text-[14px]" : "size-8 text-[12px]",
            )}
          >
            {initials(me)}
          </span>
          <div className="min-w-0 flex-1">
            {open ? (
              <p className="m-0 mb-1 text-[12.5px] text-faint">
                {t.rich("as", {
                  me,
                  b: (chunks) => <strong className="text-text">{chunks}</strong>,
                })}
              </p>
            ) : null}
            {textarea(
              open ? 3 : 1,
              cn(
                "block w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-[1.6] text-text outline-none placeholder:text-faint",
                open ? "h-[76px]" : "h-8 leading-8",
              ),
              open ? t("placeholderOpen") : t("placeholder", { me }),
              t("placeholder", { me }),
            )}
            {extras}
          </div>
          {open ? null : (
            <button
              type="button"
              onClick={() => area.current?.focus()}
              className="h-[34px] shrink-0 rounded-md border border-line-hi bg-transparent px-[13px] text-[13px] font-bold text-text hover:bg-panel2"
            >
              {t("send")}
            </button>
          )}
        </div>
        {open ? (
          <div className="ms-10 mt-2 flex flex-wrap items-center gap-1">
            {pickers}
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => {
                setBody("");
                setAttached([]);
                setError(null);
                setFocused(false);
              }}
              className="h-[34px] rounded-sm border-0 bg-transparent px-2.5 text-[13px] font-bold text-muted hover:bg-panel2 hover:text-text"
            >
              {t("cancel")}
            </button>
            <span aria-hidden className="mx-1 font-mono text-[11px] text-faint max-[640px]:hidden">
              Ctrl ↵
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={!body.trim() || busy || uploading > 0 || blocked}
            >
              {t("send")}
            </Button>
          </div>
        ) : null}
      </form>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      data-testid="composer"
    >
      <div className="flex items-start gap-2">
        {textarea(
          body ? 3 : 1,
          "min-h-10 flex-1 resize-y rounded-md border border-line bg-input px-3 py-2 text-[14px] leading-[1.5] text-text",
          t("placeholderReply"),
          t("placeholderReply"),
        )}
        <Button
          type="submit"
          variant="secondary"
          disabled={!body.trim() || busy || uploading > 0 || blocked}
        >
          {t("send")}
        </Button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">{pickers}</div>
      {extras}
    </form>
  );
}
