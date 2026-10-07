"use client";

import { useTranslations } from "next-intl";

import { EmptyState, Icon, Mono } from "@/components/ui";

import { publicCarriers } from "../../api";
import { ErrorLine, ListSkeleton } from "../common";
import { useLoad } from "../hooks";
import { CarrierFacts } from "./CarrierFacts";

/**
 * Transporteurs for a moderator: the active delivery companies with the facts everyone sees
 * (`GET /lookup/carriers`). Adding one, its representatives and "active" are an administrator's.
 */
export function PublicCarriers() {
  const t = useTranslations("modSystem.carriers");
  const lists = useTranslations("modSystem.lists");
  const load = useLoad(publicCarriers, "public-carriers");
  return (
    <div className="flex flex-col gap-3" data-testid="system-carriers-readonly">
      <p className="m-0 text-[12px] text-muted" data-testid="system-readonly-note">
        {lists("readOnly")}
      </p>
      {load.error && !load.data ? <ErrorLine error={load.error} /> : null}
      {load.status === "loading" && !load.data ? <ListSkeleton rows={4} /> : null}
      {load.data && load.data.length === 0 ? (
        <EmptyState size="sm" title={t("empty")} as="p" />
      ) : null}
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 max-[960px]:grid-cols-1">
        {load.data?.map((c) => (
          <li
            key={c.code}
            className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-tile border border-line bg-panel2">
                <Icon name="truck" size={16} className="text-muted" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-[14.5px]">{c.name}</strong>
                <Mono className="text-[11px] text-faint">{c.code}</Mono>
              </span>
              {c.website ? (
                <a
                  href={c.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[12.5px] font-bold text-text"
                >
                  {t("site")} ↗
                </a>
              ) : null}
            </div>
            <CarrierFacts facts={c} />
          </li>
        ))}
      </ul>
    </div>
  );
}
