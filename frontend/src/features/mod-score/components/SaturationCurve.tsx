"use client";

import { useTranslations } from "next-intl";

import { useFormatter } from "@/i18n";

import {
  CURVE_BOX,
  curveMaxRaw,
  curvePath,
  curveSteps,
  type Explained,
  rawOf,
  rawTicks,
  rawX,
  scoreY,
} from "../data";
import { Head } from "./parts";

const SCORE_TICKS = [0, 25, 50, 75, 100];

export function SaturationCurve({
  explained,
  letters,
}: {
  explained: Explained;
  letters: Map<string, string>;
}) {
  const t = useTranslations("modScore");
  const format = useFormatter();
  const box = CURVE_BOX;
  const { saturation, enter, stay } = explained.params;
  const raw = rawOf(explained);
  const maxRaw = curveMaxRaw(raw, saturation);
  const steps = curveSteps(explained.groups, saturation);
  const n = (v: number, d = 2) => format.number(v, { maximumFractionDigits: d });
  const base = scoreY(0, box);
  return (
    <section className="flex flex-col gap-2" data-testid="score-curve">
      <Head>{t("curveTitle")}</Head>
      <p className="m-0 text-[12px] text-muted">{t("curveHint")}</p>
      <div dir="ltr">
        <svg
          viewBox={`0 0 ${box.width} ${box.height}`}
          className="block h-auto w-full"
          role="img"
          aria-label={t("curveAria", { raw: n(raw), score: n(explained.score, 1) })}
        >
          {SCORE_TICKS.map((v) => (
            <g key={v}>
              <line
                x1={box.padStart}
                x2={box.width - box.padEnd}
                y1={scoreY(v, box)}
                y2={scoreY(v, box)}
                stroke="var(--line2)"
                strokeDasharray={v ? "3 4" : undefined}
              />
              <text
                x={box.padStart - 6}
                y={scoreY(v, box) + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="var(--muted)"
                className="font-mono"
              >
                {v}
              </text>
            </g>
          ))}
          {rawTicks(maxRaw).map((v) => (
            <text
              key={v}
              x={rawX(v, maxRaw, box)}
              y={box.height - 10}
              textAnchor="middle"
              fontSize={10}
              fill="var(--muted)"
              className="font-mono"
            >
              {n(v, 1)}
            </text>
          ))}
          {[
            { v: enter, label: t("enter", { value: n(enter, 0) }) },
            { v: stay, label: t("stay", { value: n(stay, 0) }) },
          ].map((line) => (
            <g key={line.label}>
              <line
                x1={box.padStart}
                x2={box.width - box.padEnd}
                y1={scoreY(line.v, box)}
                y2={scoreY(line.v, box)}
                stroke="var(--tier-corroborated)"
                strokeWidth={1}
                strokeDasharray="6 4"
              />
              <text
                x={box.width - box.padEnd}
                y={scoreY(line.v, box) - 4}
                textAnchor="end"
                fontSize={10}
                fill="var(--text-soft)"
                className="font-mono"
              >
                {line.label}
              </text>
            </g>
          ))}
          <path
            d={curvePath(saturation, maxRaw, box)}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {steps.map((s, i) => {
            const x = rawX(s.raw, maxRaw, box);
            const y = scoreY(s.score, box);
            const prev = i ? steps[i - 1] : null;
            return (
              <g key={s.group}>
                <line
                  x1={prev ? rawX(prev.raw, maxRaw, box) : box.padStart}
                  x2={x}
                  y1={base + 0.5}
                  y2={base + 0.5}
                  stroke={i % 2 ? "var(--step-blue)" : "var(--step-mint)"}
                  strokeWidth={4}
                />
                <circle
                  cx={x}
                  cy={y}
                  r={3.5}
                  fill="var(--panel)"
                  stroke="var(--text)"
                  strokeWidth={1.5}
                />
                <text
                  x={x}
                  y={y - 8}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--text)"
                  className="font-mono"
                >
                  {letters.get(s.group) ?? "?"} +{n(s.gain, 1)}
                </text>
              </g>
            );
          })}
          <circle
            cx={rawX(raw, maxRaw, box)}
            cy={scoreY(explained.score, box)}
            r={6}
            fill="var(--red)"
            stroke="var(--panel)"
            strokeWidth={2}
          />
        </svg>
      </div>
      <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        <span>
          {t("sum")} <strong className="font-mono text-text">{n(raw)}</strong>
        </span>
        <span>
          {t("now")} <strong className="font-mono text-text">{n(explained.score, 2)}</strong>
        </span>
        <span>
          {t("paramSaturation")} <strong className="font-mono text-text">{n(saturation)}</strong>
        </span>
      </p>
    </section>
  );
}
