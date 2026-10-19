"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { uploadMedia } from "@/lib/api/uploads";

import { anotherDay, fixTracking, setExpected, writeReview } from "../../api";
import { ANOTHER_DAY_MAX } from "../../data";

export function TrackingFix({ orderId, onSaved }: { orderId: string; onSaved: () => void }) {
  const t = useTranslations("orders.one.fixTracking");
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ms-auto border-0 bg-transparent p-0 text-[12px] font-bold text-text underline"
        data-testid="tracking-fix"
      >
        {t("open")}
      </button>
    );
  return (
    <span className="ms-auto flex items-center gap-1.5">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={t("aria")}
        maxLength={64}
        className="h-8 w-36 rounded-md border border-line bg-input px-2 font-mono text-[12px] text-text"
        data-testid="tracking-fix-input"
      />
      <button
        type="button"
        disabled={busy || !value.trim()}
        onClick={async () => {
          setBusy(true);
          await fixTracking(orderId, value.trim()).catch(() => undefined);
          setBusy(false);
          setOpen(false);
          onSaved();
        }}
        className="h-8 rounded-md border border-line-hi bg-transparent px-2.5 text-[12px] font-bold text-text disabled:opacity-50"
        data-testid="tracking-fix-save"
      >
        {t("save")}
      </button>
    </span>
  );
}

export function AnotherDay({ orderId, onSent }: { orderId: string; onSent: () => void }) {
  const t = useTranslations("orders.another");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const [base] = useState(() => Date.now());
  const days = Array.from({ length: ANOTHER_DAY_MAX }, (_, i) => {
    const d = new Date(base + (i + 1) * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  if (state === "sent")
    return (
      <p className="m-0 mt-2 text-[13px] text-green" data-testid="another-day-sent">
        {t("sent")}
      </p>
    );
  if (!open)
    return (
      <Button
        variant="secondary"
        className="mt-2"
        onClick={() => setOpen(true)}
        data-testid="another-day"
      >
        {t("open")}
      </Button>
    );
  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="another-day-form">
      <p className="m-0 text-[12.5px] text-muted">{t("lead")}</p>
      <div className="flex flex-wrap gap-1.5">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={day === d}
            onClick={() => setDay(d)}
            className={
              day === d
                ? "h-8 rounded-full border border-text bg-text px-3 text-[12.5px] font-bold text-bg"
                : "h-8 rounded-full border border-line bg-transparent px-3 text-[12.5px] font-bold text-text"
            }
          >
            {format.dateTime(new Date(`${d}T12:00:00`), {
              weekday: "short",
              day: "2-digit",
              month: "2-digit",
            })}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder={t("notePh")}
        aria-label={t("notePh")}
        className="h-9 rounded-md border border-line bg-input px-3 text-[13px] text-text"
      />
      <div className="flex gap-2">
        <Button
          disabled={!day || state === "busy"}
          onClick={async () => {
            if (!day) return;
            setState("busy");
            try {
              await anotherDay(orderId, day, note.trim());
              setState("sent");
              onSent();
            } catch {
              setState("failed");
            }
          }}
          data-testid="another-day-send"
        >
          {t("send")}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
      {state === "failed" ? <p className="m-0 text-[12.5px] text-red-text">{t("failed")}</p> : null}
    </div>
  );
}

export function ReviewBox({ orderId, reviewed }: { orderId: string; reviewed: boolean }) {
  const t = useTranslations("orders.review");
  const [state, setState] = useState<"none" | "done" | "open">("none");
  const [stars, setStars] = useState(0);
  const [described, setDescribed] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (reviewed || state === "done")
    return (
      <p className="m-0 mt-2 text-[13px] text-green" data-testid="review-done">
        {t("done")}
      </p>
    );
  if (state === "none")
    return (
      <Button
        variant="secondary"
        className="mt-2"
        onClick={() => setState("open")}
        data-testid="review-open"
      >
        {t("open")}
      </Button>
    );
  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="review-form">
      <div role="radiogroup" aria-label={t("starsAria")} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={stars === i}
            aria-label={t("starsN", { n: i })}
            onClick={() => setStars(i)}
            className="grid size-9 place-items-center rounded-md border border-line bg-transparent text-warn-text"
          >
            <Icon name="star" size={16} className={i <= stars ? "" : "opacity-25"} />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">{t("described")}</span>
        {([true, false] as const).map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={described === v}
            onClick={() => setDescribed(v)}
            className={
              described === v
                ? "h-8 rounded-full border border-text bg-text px-3 font-bold text-bg"
                : "h-8 rounded-full border border-line bg-transparent px-3 font-bold text-text"
            }
          >
            {v ? t("yes") : t("no")}
          </button>
        ))}
      </div>
      <textarea
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        placeholder={t("textPh")}
        aria-label={t("textPh")}
        className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
      />
      <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-[12.5px] font-bold text-text">
        <Icon name="image" size={14} />
        {t("photos", { n: photos.length })}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          disabled={photos.length >= 3}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const m = await uploadMedia(file);
              setPhotos((p) => [...p, m.id].slice(0, 3));
            } catch {
              setError(t("photoFailed"));
            }
          }}
        />
      </label>
      <p className="m-0 text-[11.5px] text-muted">{t("note")}</p>
      {error ? <p className="m-0 text-[12.5px] text-red-text">{error}</p> : null}
      <div>
        <Button
          disabled={busy || stars === 0 || described === null}
          onClick={async () => {
            if (described === null) return;
            setBusy(true);
            setError(null);
            try {
              await writeReview(orderId, {
                stars,
                as_described: described,
                text: text.trim(),
                photo_media_ids: photos,
              });
              setState("done");
            } catch {
              setError(t("failed"));
            } finally {
              setBusy(false);
            }
          }}
          data-testid="review-send"
        >
          {t("send")}
        </Button>
      </div>
    </div>
  );
}

export function DayProposal({
  orderId,
  day,
  note,
  onDone,
}: {
  orderId: string;
  day: string;
  note: string | null;
  onDone: () => void;
}) {
  const t = useTranslations("orders.another");
  const format = useFormatter();
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const take = async (d: string) => {
    setBusy(true);
    await setExpected(orderId, d).catch(() => undefined);
    setBusy(false);
    onDone();
  };
  return (
    <div
      className="mb-3 rounded-md border border-warn-text/50 bg-warn-bg px-3 py-2.5 text-[13px]"
      data-testid="day-proposal"
    >
      <p className="m-0 font-bold">
        {t("proposed", {
          day: format.dateTime(new Date(`${day}T12:00:00`), {
            weekday: "long",
            day: "2-digit",
            month: "2-digit",
          }),
        })}
      </p>
      {note ? <p className="m-0 mt-0.5 text-muted">« {note} »</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => void take(day)} data-testid="day-take">
          {t("take")}
        </Button>
        <input
          type="date"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          aria-label={t("otherAria")}
          className="h-8 rounded-md border border-line bg-input px-2 text-[12.5px] text-text"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !other}
          onClick={() => void take(other)}
        >
          {t("setOther")}
        </Button>
      </div>
    </div>
  );
}
