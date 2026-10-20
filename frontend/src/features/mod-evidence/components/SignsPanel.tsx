"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { EmptyState, Icon, Mono, SegmentedSwitch } from "@/components/ui";
import { useFormatter } from "@/i18n";

import type { PictureSign, Review } from "../api";
import { SIGN_COLOR, signLayers, signValues, SIGN_CODES, type SignLayer } from "../data";
import { Eyebrow } from "./bits";

const pct = (n: number) => `${(n * 100).toFixed(3)}%`;

export function SignsPanel({ review }: { review: Review }) {
  const t = useTranslations("modEvidence.signs");
  const format = useFormatter();
  const [layer, setLayer] = useState<SignLayer>("lines");
  const facts = review.signs;
  const width = review.width;
  const height = review.height;
  const boxes = useMemo(() => {
    if (!facts || !width || !height) return [];
    const ids = new Set(facts.signs.flatMap((s) => s.words));
    return (review.ocr_words ?? [])
      .filter((w) => ids.has(w.id) && w.page == null)
      .map((w) => ({ id: w.id, x: w.x / width, y: w.y / height, w: w.w / width, h: w.h / height }));
  }, [facts, review.ocr_words, width, height]);

  if (!facts)
    return (
      <EmptyState
        icon={<Icon name="eyeOff" />}
        title={t("none")}
        text={review.processing_status === "pending" ? t("pending") : t("noneText")}
        data-testid="evidence-signs"
      />
    );

  const known = (s: PictureSign) => (SIGN_CODES as readonly string[]).includes(s.code);
  const layers = signLayers(!!facts.ela_url);
  return (
    <div className="@container" data-testid="evidence-signs">
      <div className="grid grid-cols-1 items-start gap-5 @[800px]:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-2.5">
          <SegmentedSwitch
            size="sm"
            aria-label={t("layerAria")}
            options={layers.map((v) => ({ value: v, label: t(`layers.${v}`) }))}
            value={layer}
            onValueChange={setLayer}
            data-testid="signs-layer"
          />
          {width && height ? (
            <div
              dir="ltr"
              className="relative mx-auto w-full max-w-[520px] overflow-hidden rounded-xl border border-line bg-panel2"
              style={{ aspectRatio: `${width} / ${height}` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={layer === "ela" && facts.ela_url ? facts.ela_url : review.preview_url}
                alt={t(layer === "ela" ? "altEla" : "alt")}
                className="absolute inset-0 size-full"
                data-testid="signs-image"
              />
              {layer === "lines"
                ? boxes.map((b) => (
                    <span
                      key={b.id}
                      aria-hidden
                      className="pointer-events-none absolute rounded-bar border-2 border-dashed"
                      style={{
                        left: pct(b.x),
                        top: pct(b.y),
                        width: pct(b.w),
                        height: pct(b.h),
                        borderColor: SIGN_COLOR,
                      }}
                      data-testid="sign-box"
                    />
                  ))
                : null}
            </div>
          ) : null}
          <p className="m-0 text-[12px] text-faint">
            {layer === "ela" ? t("elaNote") : t("linesNote")}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <p className="m-0 flex items-start gap-2 rounded-lg border border-line2 bg-panel2 px-3 py-2 text-[12.5px] text-muted">
            <Icon name="info" size={13} className="mt-0.5 shrink-0" />
            {t("rule")}
          </p>
          <Eyebrow>{t("found")}</Eyebrow>
          {facts.signs.length ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {facts.signs.map((s, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-line px-3 py-2 text-[13px]"
                  data-testid="picture-sign"
                  data-code={s.code}
                >
                  <span className="flex items-center gap-2 font-bold">
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: SIGN_COLOR }}
                    />
                    {known(s) ? t(`codes.${s.code}.title`) : s.code}
                  </span>
                  {known(s) ? (
                    <span className="mt-0.5 block text-[12.5px] text-muted">
                      {t(`codes.${s.code}.text`, signValues(s.params))}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-[13px] text-muted" data-testid="picture-signs-none">
              {t("noSigns")}
            </p>
          )}
          <dl className="m-0 grid grid-cols-2 gap-2 text-[12px]">
            <div>
              <dt className="text-muted">{t("ratio")}</dt>
              <dd className="m-0">
                <Mono>{facts.ratio != null ? format.number(facts.ratio) : "—"}</Mono>
              </dd>
            </div>
            <div>
              <dt className="text-muted">{t("quality")}</dt>
              <dd className="m-0">
                <Mono>{facts.ela_quality ?? "—"}</Mono>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
