"use client";

import { useEffect, useState } from "react";

import { parseTunisianPhone } from "@/lib/scan";

import { readInbox } from "../api";
import { INBOX_LIMIT, INBOX_POLL_MS } from "../data";
import { latestSms, type LastSms } from "../logic";

interface Found {
  phone: string;
  sms: LastSms;
}

const same = (a: LastSms, b: LastSms) => a.at === b.at && a.text === b.text;

export function useLastSms(phone: string | null, active: boolean, wake?: unknown): LastSms | null {
  const e164 = phone ? (parseTunisianPhone(phone)?.e164 ?? null) : null;
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    if (!active || !e164) return;
    let stopped = false;
    let busy = false;
    let controller: AbortController | null = null;

    const read = async () => {
      if (busy) return;
      busy = true;
      controller = new AbortController();
      try {
        const messages = await readInbox({ limit: INBOX_LIMIT, signal: controller.signal });
        if (stopped) return;
        const sms = latestSms(messages, e164);
        setFound((previous) => {
          if (!sms) return previous?.phone === e164 ? null : previous;
          if (previous?.phone === e164 && same(previous.sms, sms)) return previous;
          return { phone: e164, sms };
        });
      } catch {
      } finally {
        busy = false;
      }
    };

    void read();
    const id = window.setInterval(() => void read(), INBOX_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(id);
      controller?.abort();
    };
  }, [active, e164, wake]);

  return found && found.phone === e164 ? found.sms : null;
}
