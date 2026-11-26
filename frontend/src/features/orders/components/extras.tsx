"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Button, Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";

import { issueReceipt, myReceipt, setNote } from "../api";

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <h2 className="m-0 font-mono text-[11.5px] font-bold tracking-[0.12em] text-text uppercase tl-kick">
        {children}
      </h2>
      <span
        aria-hidden
        className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]"
      />
    </div>
  );
}

export function useNow(every = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

export function useLeftWords(): (left: { hours: number; minutes: number }) => string {
  const t = useTranslations("orders.left");
  return ({ hours, minutes }) =>
    hours === 0
      ? t("m", { m: minutes })
      : minutes === 0
        ? t("h", { h: hours })
        : t("hm", { h: hours, m: String(minutes).padStart(2, "0") });
}

async function openFrom(get: () => Promise<string | null>): Promise<void> {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const url = await get();
    if (!url) throw new Error("no link");
    if (tab) tab.location.href = url;
    else window.open(url, "_blank", "noopener");
  } catch (e) {
    tab?.close();
    throw e;
  }
}

function useFailText() {
  const t = useTranslations("orders.receipt");
  const errors = useTranslations("errors.codes");
  return (e: unknown) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed");
}

export function StoreReceipt({ orderId, number }: { orderId: string; number: string | null }) {
  const t = useTranslations("orders.receipt");
  const failText = useFailText();
  const [issued, setIssued] = useState(number);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      await openFrom(async () => {
        const out = await issueReceipt(orderId);
        setIssued(out.receipt_number);
        return out.pdf_url;
      });
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-testid="store-receipt">
      <Kicker>{t("k")}</Kicker>
      {issued ? (
        <p className="m-0 mt-2.5 font-mono text-[12.5px]" data-testid="receipt-number">
          {t("number", { n: issued })}
        </p>
      ) : null}
      <p className="m-0 mt-1.5 text-[12px] leading-normal text-faint">{t("storeText")}</p>
      <Button
        variant="secondary"
        size="sm"
        className="mt-2"
        disabled={busy}
        onClick={() => void issue()}
        data-testid="receipt-issue"
      >
        <Icon name="clipboard" size={14} /> {issued ? t("again") : t("issue")}
      </Button>
      {error ? (
        <p className="m-0 mt-1.5 text-[12.5px] text-red-text" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function MyReceipt({
  orderId,
  number,
  store,
}: {
  orderId: string;
  number: string;
  store: string;
}) {
  const t = useTranslations("orders.receipt");
  const failText = useFailText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      await openFrom(async () => {
        const out = await myReceipt(orderId);
        return out.pdf_url ?? out.verify_url;
      });
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="px-1" data-testid="my-receipt">
      <Kicker>{t("mineK")}</Kicker>
      <p className="m-0 mt-2.5 font-mono text-[12.5px]">{t("number", { n: number })}</p>
      <p className="m-0 mt-1.5 text-[12px] leading-normal text-faint">{t("mineText", { store })}</p>
      <Button
        variant="secondary"
        size="sm"
        className="mt-2"
        disabled={busy}
        onClick={() => void open()}
        data-testid="my-receipt-open"
      >
        <Icon name="clipboard" size={14} /> {t("open")}
      </Button>
      {error ? (
        <p className="m-0 mt-1.5 text-[12.5px] text-red-text" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

export function OrderNote({ orderId, note }: { orderId: string; note: string | null }) {
  const t = useTranslations("orders.note");
  const [text, setText] = useState(note ?? "");
  const [saved, setSaved] = useState(note ?? "");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const save = async () => {
    if (text.trim() === saved.trim()) return;
    setState("busy");
    try {
      await setNote(orderId, text);
      setSaved(text);
      setState("saved");
    } catch {
      setState("failed");
    }
  };
  return (
    <div data-testid="order-note">
      <Kicker>{t("k")}</Kicker>
      <textarea
        rows={2}
        value={text}
        maxLength={1000}
        onChange={(e) => {
          setText(e.target.value);
          if (state !== "busy") setState("idle");
        }}
        onBlur={() => void save()}
        placeholder={t("ph")}
        aria-label={t("aria")}
        className="mt-2.5 min-h-[58px] w-full resize-y rounded-md border border-line bg-input px-3 py-2 text-[13px] leading-normal text-text outline-none focus:border-text"
        data-testid="order-note-input"
      />
      {state === "saved" ? (
        <p className="m-0 mt-1 text-[12px] text-green" role="status">
          {t("saved")}
        </p>
      ) : state === "failed" ? (
        <p className="m-0 mt-1 text-[12px] text-red-text" role="alert">
          {t("failed")}
        </p>
      ) : null}
    </div>
  );
}
