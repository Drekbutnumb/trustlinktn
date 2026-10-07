"use client";

import { useState } from "react";

import { Button, Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { viewEvidence } from "./api";
import { useLoad } from "./hooks";
import { ErrorLine } from "./parts";

export type OriginalWord =
  "audited" | "openLarge" | "evidencePage" | "loadError" | "refresh" | "expired" | "alt";

/**
 * An evidence original as staff see it: the API gives a short-lived link and logs the opening.
 * Never used on a public page. `over` is drawn on the image's top edge (e.g. the code to find).
 */
export function OriginalImage({
  evidenceId,
  words,
  over,
  errorText,
  testId,
}: {
  evidenceId: string;
  words: (key: OriginalWord) => string;
  over?: React.ReactNode;
  errorText: (e: unknown) => string;
  testId?: string;
}) {
  const link = useLoad(evidenceId, (signal) => viewEvidence(evidenceId, "original", signal));
  const [broken, setBroken] = useState<string | null>(null);
  const url = link.data?.url ?? null;
  const expired = !!url && broken === url;
  return (
    <figure className="m-0 flex flex-col gap-2" data-testid={testId}>
      <div className="relative overflow-clip rounded-tile border border-line bg-input">
        <p className="m-0 flex items-center gap-1.5 border-b border-line2 px-3 py-1.5 font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">
          <Icon name="lock" size={12} />
          {words("audited")}
        </p>
        {over ? <div className="border-b border-line2 px-3 py-1.5">{over}</div> : null}
        {link.loading && !url ? <Skeleton className="m-3 h-64 rounded-md" /> : null}
        {url && !expired ? (
          // eslint-disable-next-line @next/next/no-img-element -- presigned storage URL, short-lived
          <img
            src={url}
            alt={words("alt")}
            onError={() => setBroken(url)}
            className="block max-h-[560px] w-full object-contain"
            data-testid="original-image"
          />
        ) : null}
        {expired ? (
          <p className="m-0 px-3 py-6 text-center text-[13px] text-muted">{words("expired")}</p>
        ) : null}
        {link.error ? (
          <div className="px-3 py-4">
            <ErrorLine>{errorText(link.error)}</ErrorLine>
          </div>
        ) : null}
      </div>
      <figcaption className="flex flex-wrap items-center gap-2">
        {url ? (
          <Button asChild variant="subtle" size="sm">
            <a href={url} target="_blank" rel="noreferrer noopener">
              <Icon name="eye" size={14} />
              {words("openLarge")}
            </a>
          </Button>
        ) : null}
        <Button asChild variant="subtle" size="sm">
          <Link href={moderationHref("evidence", evidenceId)}>
            <Icon name="image" size={14} />
            {words("evidencePage")}
          </Link>
        </Button>
        {expired || link.error ? (
          <Button variant="ghost" size="sm" onClick={link.reload}>
            <Icon name="refresh" size={14} />
            {words("refresh")}
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
