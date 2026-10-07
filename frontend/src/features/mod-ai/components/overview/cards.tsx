"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Led } from "@/components/brand";
import { Chip, KeyValue, KeyValueList, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { AiModel, AiOverview, AiProviders } from "../../api";
import { FAST_TRACK_KEYS, FEEDBACK_SIGNALS, type AiPart } from "../../data";
import { Kicker, Meter, Panel } from "../bits";
import { useCategoryName, useModelText, useModelTitle } from "../names";

type Go = (part: AiPart, extra?: Record<string, string | null>) => void;

/** The external providers in the order the router asks them, with today's calls. */
export function ProvidersCard({ providers, go }: { providers: AiProviders | null; go: Go }) {
  const t = useTranslations("modAi.overview.providers");
  const format = useFormatter();
  return (
    <section aria-labelledby="ai-prov-title" data-testid="ai-providers">
      <Kicker
        id="ai-prov-title"
        trailing={
          <button
            type="button"
            onClick={() => go("router")}
            className="border-0 bg-transparent p-0 text-[12px] font-bold text-text hover:underline"
          >
            {t("router")}
          </button>
        }
      >
        {t("title")}
      </Kicker>
      <Panel className="mt-3 flex flex-col gap-3">
        {!providers ? (
          <p className="m-0 text-[13px] text-muted">{t("none")}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Chip variant={providers.external_enabled ? "green" : "neutral"} dot>
                {providers.external_enabled ? t("externalOn") : t("externalOff")}
              </Chip>
              <Chip variant={providers.any_available ? "green" : "warn"} dot>
                {providers.any_available ? t("available") : t("unavailable")}
              </Chip>
            </div>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {providers.providers.map((p, i) => (
                <li key={p.name} className="flex items-start gap-2.5" data-testid="ai-provider">
                  <span className="mt-1 font-mono text-[10.5px] text-faint">{i + 1}</span>
                  <Led on={p.configured && !p.cooling_down} className="mt-1.5" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-[13.5px]">{p.name}</strong>
                      {!p.configured ? <Chip variant="neutral">{t("notConfigured")}</Chip> : null}
                      {p.cooling_down ? <Chip variant="warn">{t("cooling")}</Chip> : null}
                    </span>
                    <Mono className="block truncate text-[11px] text-faint">{p.model}</Mono>
                    <span className="block text-[12px] text-muted">
                      {p.per_day != null
                        ? t("callsOf", { n: p.calls_today, max: p.per_day })
                        : t("calls", { n: p.calls_today })}
                      {p.errors_today ? ` · ${t("errors", { n: p.errors_today })}` : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <KeyValueList density="compact">
              <KeyValue
                label={t("cacheRate")}
                value={
                  providers.cache_hit_rate != null
                    ? format.number(providers.cache_hit_rate, {
                        style: "percent",
                        maximumFractionDigits: 1,
                      })
                    : null
                }
                mono
              />
              <KeyValue label={t("cacheEntries")} value={providers.cache_entries} mono />
              <KeyValue label={t("cacheHits")} value={providers.cache_total_hits} mono />
            </KeyValueList>
          </>
        )}
      </Panel>
    </section>
  );
}

/** The Derja glossary in numbers: applied words, suggestions to confirm, categories. */
export function GlossaryCard({ glossary, go }: { glossary: AiOverview["glossary"]; go: Go }) {
  const t = useTranslations("modAi.overview.glossary");
  const categoryName = useCategoryName();
  const cats = Object.entries(glossary.by_category).sort((a, b) => b[1] - a[1]);
  const most = Math.max(1, ...cats.map((c) => c[1]));
  return (
    <section aria-labelledby="ai-glo-title" data-testid="ai-glossary-card">
      <Kicker id="ai-glo-title">{t("title")}</Kicker>
      <Panel className="mt-3 flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          {(
            [
              ["terms", glossary.terms, null],
              ["active", glossary.active, "active"],
              ["suggested", glossary.suggested, "suggested"],
            ] as const
          ).map(([k, n, state]) => (
            <button
              key={k}
              type="button"
              onClick={() => go("glossary", { state })}
              className="rounded-md border border-line2 bg-input px-2 py-2 text-text hover:border-line-hi"
            >
              <span className="block font-display text-[20px] font-bold">{n}</span>
              <span className="block text-[11.5px] text-muted">{t(k)}</span>
            </button>
          ))}
        </div>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {cats.slice(0, 6).map(([code, n]) => (
            <li key={code}>
              <button
                type="button"
                onClick={() => go("glossary", { category: code })}
                className="flex w-full items-center gap-2 border-0 bg-transparent p-0 text-start text-[12.5px] text-text"
              >
                <span className="w-28 shrink-0 truncate">{categoryName(code)}</span>
                <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-bar bg-line2">
                  <span
                    className="block h-full rounded-bar bg-(--tint)"
                    style={{ width: `${Math.round((n / most) * 100)}%` }}
                  />
                </span>
                <Mono className="w-9 text-end text-[11.5px] text-muted">{n}</Mono>
              </button>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[12px] text-faint">{t("seed", { n: glossary.seed_terms })}</p>
      </Panel>
    </section>
  );
}

/** What people and staff told the AI in 7 days (examples, re-checks, helpful answers...). */
export function FeedbackCard({ rows }: { rows: AiOverview["feedback_7d"] }) {
  const t = useTranslations("modAi.overview.feedback");
  const signals = useTranslations("modAi.overview.signals");
  return (
    <section aria-labelledby="ai-fb-title" data-testid="ai-feedback">
      <Kicker id="ai-fb-title">{t("title")}</Kicker>
      <Panel className="mt-3">
        {rows.length === 0 ? (
          <p className="m-0 text-[13px] text-muted">{t("empty")}</p>
        ) : (
          <KeyValueList density="compact">
            {rows.map((r) => (
              <KeyValue
                key={r.signal}
                label={
                  (FEEDBACK_SIGNALS as readonly string[]).includes(r.signal)
                    ? signals(r.signal as "ai_route")
                    : r.signal
                }
                value={r.count}
                mono
              />
            ))}
          </KeyValueList>
        )}
      </Panel>
    </section>
  );
}

/** The fast-track: claims the AI published as "Revue finale" (weight 0) until a moderator decides. */
export function FastTrackCard({ stats }: { stats: AiOverview["fast_track"] }) {
  const t = useTranslations("modAi.overview.fastTrack");
  return (
    <section aria-labelledby="ai-ft-title" data-testid="ai-fast-track">
      <Kicker
        id="ai-ft-title"
        trailing={
          <Link
            href={moderationHref("claims")}
            className="text-[12px] font-bold text-text no-underline hover:underline"
          >
            {t("claims")}
          </Link>
        }
      >
        {t("title")}
      </Kicker>
      <Panel className="mt-3">
        <p className="m-0 mb-3 text-[13px] leading-normal text-muted">{t("rule")}</p>
        <dl className="m-0 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line2 bg-line2 max-[560px]:grid-cols-2">
          {FAST_TRACK_KEYS.map((k) => (
            <div key={k} className="bg-panel px-3 py-2.5">
              <dt className="text-[11.5px] leading-snug text-muted">{t(k)}</dt>
              <dd className="m-0 mt-0.5 font-display text-[20px] font-bold">{stats[k]}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-muted">
          <span className="inline-flex items-center gap-2">
            {t("avg")} <Meter value={stats.avg_confidence} />
          </span>
          <span className="inline-flex items-center gap-2">
            {t("threshold")} <Meter value={stats.threshold} />
          </span>
        </div>
      </Panel>
    </section>
  );
}

/** The internal models side by side: status, active version, its macro-F1, today's answers. */
export function ModelsRow({ models, go }: { models: AiModel[]; go: Go }) {
  const t = useTranslations("modAi.overview.models");
  const title = useModelTitle();
  const text = useModelText();
  return (
    <section aria-labelledby="ai-mod-title" data-testid="ai-models-row">
      <Kicker id="ai-mod-title">{t("title")}</Kicker>
      <ul className="m-0 mt-3 grid list-none grid-cols-3 gap-3 p-0 max-[1000px]:grid-cols-1">
        {models.map((m) => (
          <li key={m.name}>
            <button
              type="button"
              onClick={() => go("models", { id: m.name })}
              className="flex h-full w-full flex-col gap-2 rounded-xl border border-line bg-panel p-4 text-start text-text hover:border-line-hi motion-safe:transition-colors"
              data-testid="ai-model-card"
            >
              <span className="flex items-center gap-2">
                <strong className="min-w-0 flex-1 truncate text-[15px]">
                  {title(m.name, m.title)}
                </strong>
                <Chip variant={m.status === "active" ? "green" : "warn"} dot>
                  {m.status === "active" ? t("active") : t("notTrained")}
                </Chip>
              </span>
              <span className="line-clamp-2 text-[12.5px] leading-snug text-muted">
                {text(m.name, m.description)}
              </span>
              <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
                <Mono className="text-text">{m.active?.tag ?? "—"}</Mono>
                <span className="inline-flex items-center gap-1.5">
                  {t("f1")} <Meter value={m.active?.metrics.macro_f1 ?? null} />
                </span>
                <span>{t("today", { n: m.predictions_24h })}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
