"use client";

import { Globe, Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";

import { webSearchImage, type ImageMatch, type WebResult } from "../api";
import { canWebSearch, shortId } from "../data";
import { useErrorText } from "../hooks";
import { Out, Refused, Since, StatusChip } from "./bits";

/** How close a match is, as a dot (facts, never red: the same file reads amber, a look-alike faint). */
const KIND_DOT = { identical: "todo", same_photo: "todo", similar: "idle" } as const;

/**
 * One image that looks like the file: where it is (another claim's file, a store's photo, a
 * registered original), how close (pixels apart, or the share alike), when it was seen, the store
 * it belongs to. A file opens here; any match opens its own matches; a public photo can be
 * searched on the web (the API's automatic search, at most 15 results).
 */
export function MatchCard({
  match,
  busy,
  onDrill,
  onOpen,
}: {
  match: ImageMatch;
  busy: boolean;
  onDrill: () => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("modEvidence.similar");
  const errorText = useErrorText();
  const [web, setWeb] = useState<{ results: WebResult[] | null; error: unknown } | null>(null);
  const [searching, setSearching] = useState(false);
  const closeness =
    match.distance != null
      ? match.distance === 0
        ? t("identical")
        : t("distance", { n: match.distance })
      : match.similarity != null
        ? t("similarity", { n: Math.round(match.similarity * 100) })
        : null;
  const search = async () => {
    setSearching(true);
    try {
      setWeb({ results: await webSearchImage(match.image_id), error: null });
    } catch (error) {
      setWeb({ results: null, error });
    } finally {
      setSearching(false);
    }
  };
  return (
    <li
      className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-2.5"
      data-testid="similar-match"
    >
      <div className="flex gap-2.5">
        <span className="relative grid size-[64px] shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-panel2 text-muted">
          {match.view_url ? (
            // A short-lived link to our copy of a public photo.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={match.view_url} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <Icon name={match.source === "evidence" ? "image" : "storefront"} size={20} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1">
            <StatusChip tone={KIND_DOT[match.kind as keyof typeof KIND_DOT] ?? "idle"}>
              {t(`kinds.${match.kind}` as "kinds.similar")}
            </StatusChip>
            {closeness ? (
              <span className="font-mono text-[11px] text-muted">{closeness}</span>
            ) : null}
          </div>
          <p className="m-0 mt-1 text-[13px] font-bold">
            {t(`sources.${match.source}` as "sources.evidence")}
          </p>
          {match.store ? (
            <p className="m-0 truncate text-[12.5px] text-muted">
              <Out href={match.store.url}>
                {match.store.platform}
                {match.store.handle ? ` · @${match.store.handle.replace(/^@/, "")}` : ""}
              </Out>
            </p>
          ) : null}
          <p className="m-0 flex items-center gap-1 text-[11.5px] text-faint">
            {t("seen")} <Since at={match.seen_at} />
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {match.evidence_id ? (
          <Button size="sm" variant="outline" onClick={() => onOpen(match.evidence_id!)}>
            {t("openFile", { id: shortId(match.evidence_id) })}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="secondary"
          loading={busy}
          onClick={onDrill}
          data-testid="similar-drill"
        >
          <Layers size={13} aria-hidden />
          {t("drill")}
        </Button>
        {match.source_url ? (
          <Button asChild size="sm" variant="ghost">
            <a href={match.source_url} target="_blank" rel="noopener noreferrer nofollow">
              {t("online")}
            </a>
          </Button>
        ) : null}
        {canWebSearch(match) ? (
          <Button
            size="sm"
            variant="ghost"
            loading={searching}
            onClick={() => void search()}
            data-testid="similar-web"
          >
            <Globe size={13} aria-hidden />
            {t("web")}
          </Button>
        ) : null}
      </div>
      {web?.error ? <Refused text={errorText(web.error)} /> : null}
      {web?.results ? <WebResults results={web.results} /> : null}
    </li>
  );
}

function WebResults({ results }: { results: WebResult[] }) {
  const t = useTranslations("modEvidence.similar");
  if (!results.length) return <p className="m-0 text-[12.5px] text-muted">{t("webNone")}</p>;
  return (
    <ul
      className="m-0 flex list-none flex-col gap-1.5 border-t border-line2 p-0 pt-2"
      data-testid="web-results"
    >
      {results.map((r, i) => (
        <li key={`${r.link ?? i}`} className="flex items-center gap-2">
          <span className="relative size-9 shrink-0 overflow-hidden rounded-sm border border-line bg-panel2">
            {r.thumbnail ? (
              // A thumbnail the web search returned (another site's image).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={r.thumbnail}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 size-full object-cover"
              />
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            {r.link ? (
              <Out href={r.link} className="block truncate text-[12.5px]">
                {r.title ?? r.link}
              </Out>
            ) : (
              <span className="block truncate text-[12.5px] font-semibold">{r.title ?? "—"}</span>
            )}
            {r.source ? (
              <span className="block truncate text-[11.5px] text-muted">{r.source}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
