"use client";

import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Icon,
} from "@/components/ui";

import { zoneCount, type MediaCheck, type Part } from "../data";
import { KeyCap } from "./bits";
import { ZonedPhoto } from "./ZonedPhoto";

/** The large view of a photo (key F), with its zones (key Z) and its own link. */
export function PhotoViewer({
  open,
  onOpenChange,
  src,
  check,
  zones,
  onZones,
  title,
  part,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string | null | undefined;
  check?: MediaCheck | null;
  zones: boolean;
  onZones?: (on: boolean) => void;
  title: string;
  part: Part;
}) {
  const t = useTranslations("modReviews");
  const n = zoneCount(check);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("close")}
        size="lg"
        className="sm:max-w-[min(1120px,calc(100vw-32px))]"
        data-testid="photo-viewer"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {n ? t("photo.zonesFound", { n }) : t("photo.noZones")}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <ZonedPhoto src={src} check={check} zones={zones} size="lg" />
          <div className="flex flex-wrap items-center gap-2">
            {onZones && n ? (
              <button
                type="button"
                aria-pressed={zones}
                onClick={() => onZones(!zones)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent px-3 text-[12.5px] font-bold text-text hover:bg-panel2"
              >
                <Icon name={zones ? "eyeOff" : "eye"} size={14} />
                {zones ? t("photo.hideZones") : t("photo.showZones")}
                {part === "photos" ? <KeyCap action="zones" part={part} /> : null}
              </button>
            ) : null}
            <span className="flex-1" />
            {src ? (
              <a
                href={src}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 text-[12.5px] font-bold text-text"
              >
                {t("photo.newTab")} ↗
              </a>
            ) : null}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
