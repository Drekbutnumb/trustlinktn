"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon, Skeleton } from "@/components/ui";
import type { Impact } from "@/lib/impact";

import { getTransparency } from "../api";
import { ImpactHead, ImpactNumbers } from "./ImpactNumbers";
import { InfoPage } from "./parts";

type State = { status: "loading" } | { status: "ready"; data: Impact } | { status: "error" };

export function TransparencyScreen() {
  const t = useTranslations("info.transparency");
  const [state, setState] = useState<State>({ status: "loading" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    getTransparency(c.signal).then(
      (data) => {
        if (!c.signal.aborted) setState({ status: "ready", data });
      },
      () => {
        if (!c.signal.aborted) setState({ status: "error" });
      },
    );
    return () => c.abort();
  }, [round]);

  return (
    <InfoPage page="transparency" title={t("title")} lead={t("lead")}>
      <p
        role="note"
        className="m-0 flex items-start gap-2 rounded-strip border border-line px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-text-soft"
        data-testid="transparency-measured"
      >
        <Icon name="scale" size={14} className="mt-0.5 shrink-0" />
        {t("measured")}
      </p>
      {state.status === "loading" ? (
        <Skeleton className="h-[320px] w-full rounded-xl" />
      ) : state.status === "error" ? (
        <div role="alert" className="rounded-xl border border-line bg-panel px-5 py-4 text-[14px]">
          {t("error")}{" "}
          <button
            type="button"
            className="font-bold text-text underline-offset-2 hover:underline"
            onClick={() => {
              setState({ status: "loading" });
              setRound((n) => n + 1);
            }}
          >
            {t("retry")}
          </button>
        </div>
      ) : (
        <>
          <ImpactHead impact={state.data} />
          <ImpactNumbers impact={state.data} idPrefix="transparency" />
        </>
      )}
    </InfoPage>
  );
}
