"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Chip, EmptyState, Icon, Skeleton } from "@/components/ui";

import { similarToEvidence, similarToImage, type ImageView, type Review } from "../api";
import { familyOf, shortId, WEB_ENGINES } from "../data";
import { useErrorText } from "../hooks";
import { Eyebrow, Out, Refused } from "./bits";
import { MatchCard } from "./MatchCard";

type Step = { key: string; view: ImageView | null; error: unknown };

/**
 * Images that look alike (copied photos): the near-identical files the review lists, then a
 * search everywhere (other claims' files, store photos, registered originals). A match opens its
 * own matches (a trail you can go back on); a public photo also has its web searches.
 */
export function SimilarPanel({ review, onOpen }: { review: Review; onOpen: (id: string) => void }) {
  const t = useTranslations("modEvidence.similar");
  const errorText = useErrorText();
  const image = familyOf(review.evidence.mime) === "image";
  const [trail, setTrail] = useState<Step[]>([]);
  const [asked, setAsked] = useState<string | null>(null);
  const top = trail.at(-1) ?? null;

  // the first level: the file itself, asked once when the part opens (images only)
  useEffect(() => {
    if (!image) return;
    const c = new AbortController();
    similarToEvidence(review.evidence.id, c.signal).then(
      (view) => setTrail([{ key: review.evidence.id, view, error: null }]),
      (error) => {
        if (!c.signal.aborted) setTrail([{ key: review.evidence.id, view: null, error }]);
      },
    );
    return () => c.abort();
  }, [image, review.evidence.id]);

  const drill = async (imageId: string) => {
    setAsked(imageId);
    try {
      const view = await similarToImage(imageId);
      setTrail((tr) => [...tr, { key: imageId, view, error: null }]);
    } catch (error) {
      setTrail((tr) => [...tr, { key: imageId, view: null, error }]);
    } finally {
      setAsked(null);
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="evidence-similar">
      <section className="flex flex-col gap-2">
        <Eyebrow>{t("quick", { n: review.similar.length })}</Eyebrow>
        {review.similar.length === 0 ? (
          <p className="m-0 text-[13px] text-muted">{t("quickNone")}</p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {review.similar.map((s) => (
              <li key={s.evidence_id}>
                <button
                  type="button"
                  onClick={() => onOpen(s.evidence_id)}
                  className="inline-flex h-8 items-center gap-2 rounded-md border border-line bg-panel2 px-2.5 text-[12.5px] font-bold text-text hover:border-line-hi"
                  data-testid="similar-quick"
                >
                  <Icon name="image" size={13} className="text-muted" />
                  <span dir="ltr" className="font-mono text-[11.5px]">
                    {shortId(s.evidence_id)}
                  </span>
                  <span className="font-mono text-[11px] font-medium text-muted">
                    {s.distance === 0 ? t("identical") : t("distance", { n: s.distance })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 text-[12px] text-faint">{t("quickNote")}</p>
      </section>

      <section className="flex flex-col gap-3">
        <Eyebrow>{t("everywhere")}</Eyebrow>
        {!image ? (
          <p className="m-0 text-[13px] text-muted">{t("imagesOnly")}</p>
        ) : trail.length === 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[150px] rounded-lg" />
            ))}
          </div>
        ) : (
          <>
            <nav
              aria-label={t("trailAria")}
              className="flex flex-wrap items-center gap-1 text-[12.5px]"
            >
              {trail.map((lv, i) => (
                <span key={`${lv.key}-${i}`} className="inline-flex items-center gap-1">
                  {i > 0 ? (
                    <Icon name="chevronRight" size={12} className="text-faint rtl:-scale-x-100" />
                  ) : null}
                  <button
                    type="button"
                    disabled={i === trail.length - 1}
                    onClick={() => setTrail((tr) => tr.slice(0, i + 1))}
                    className="border-0 bg-transparent p-0 font-bold text-text disabled:text-muted"
                  >
                    {i === 0 ? (
                      t("thisFile")
                    ) : (
                      <span dir="ltr" className="font-mono">
                        {shortId(lv.key)}
                      </span>
                    )}
                  </button>
                </span>
              ))}
            </nav>
            {top?.error ? <Refused text={errorText(top.error)} /> : null}
            {top?.view ? (
              <Level view={top.view} asked={asked} onDrill={drill} onOpen={onOpen} />
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function Level({
  view,
  asked,
  onDrill,
  onOpen,
}: {
  view: ImageView;
  asked: string | null;
  onDrill: (imageId: string) => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("modEvidence.similar");
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
        <Chip variant="strong">{t(`sources.${view.source}` as "sources.evidence")}</Chip>
        {t("found", { n: view.matches.length })}
        {view.source_url ? (
          <Out href={view.source_url} className="text-[12.5px]">
            {t("online")}
          </Out>
        ) : null}
      </p>
      {view.web_search ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="web-links">
          <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("webLinks")}
          </span>
          {WEB_ENGINES.map((e) => (
            <Button key={e} asChild size="sm" variant="outline">
              <a href={view.web_search![e]} target="_blank" rel="noopener noreferrer nofollow">
                {t(`engines.${e}`)}
              </a>
            </Button>
          ))}
        </div>
      ) : null}
      {view.matches.length === 0 ? (
        <EmptyState size="sm" icon={<Icon name="image" />} title={t("none")} text={t("noneText")} />
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 p-0">
          {view.matches.map((m) => (
            <MatchCard
              key={m.image_id}
              match={m}
              busy={asked === m.image_id}
              onDrill={() => onDrill(m.image_id)}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
