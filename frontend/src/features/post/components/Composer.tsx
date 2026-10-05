"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";

import { addComment, maskPicture, uploadPicture, type Comment, type Media } from "../api";
import { Picture } from "./parts";

const BODY_MAX = 2000;

/**
 * "Répondre en tant que @amira": a reply with optional pictures. A picture where the automatic check
 * sees a phone number or a face must be masked before it goes out (the server refuses otherwise).
 */
export function Composer({
  postId,
  parentId = null,
  me,
  onPosted,
}: {
  postId: string;
  parentId?: string | null;
  /** The reader's name for the placeholder; null under a comment ("Votre réponse"). */
  me: string | null;
  onPosted: (c: Comment) => void;
}) {
  const t = useTranslations("post.composer");
  const errors = useTranslations("errors.codes");
  const [body, setBody] = useState("");
  const [pictures, setPictures] = useState<Media[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  const add = async (files: FileList | null) => {
    setError(null);
    for (const file of Array.from(files ?? []).slice(0, 4)) {
      const m = await uploadPicture(file).catch((e: unknown) => {
        fail(e);
        return null;
      });
      if (m) setPictures((prev) => [...prev, m]);
    }
  };

  const send = async () => {
    if (!body.trim() || busy) return;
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
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      data-testid="composer"
    >
      <div className="flex items-start gap-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, BODY_MAX))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
          }}
          rows={body ? 3 : 1}
          placeholder={me ? t("placeholder", { me }) : t("placeholderReply")}
          aria-label={me ? t("placeholder", { me }) : t("placeholderReply")}
          className="min-h-10 flex-1 resize-y rounded-md border border-line bg-input px-3 py-2 text-[14px] leading-[1.5] text-text"
        />
        <label
          className="grid size-10 cursor-pointer place-items-center rounded-md border border-line text-text-soft hover:bg-panel2"
          title={t("addPicture")}
        >
          <Icon name="image" size={16} />
          <span className="sr-only">{t("addPicture")}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="sr-only"
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <Button type="submit" variant="secondary" disabled={!body.trim() || busy}>
          {t("send")}
        </Button>
      </div>
      {pictures.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          {pictures.map((p) => (
            <Picture key={p.id} url={p.thumb_url ?? p.url} masked={p.check?.state === "masked"} />
          ))}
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
                if (m) setPictures((prev) => prev.map((x) => (x.id === m.id ? m : x)));
              }
            }}
          >
            {t("mask")}
          </Button>
        </p>
      ) : null}
      {error ? (
        <p className="mt-2 mb-0 text-[12.5px] text-red" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
