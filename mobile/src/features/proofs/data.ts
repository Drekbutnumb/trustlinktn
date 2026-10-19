import type { IconName } from "@/components/ui";

export const KEEP_SOURCES: readonly { key: "camera" | "gallery" | "file"; icon: IconName }[] = [
  { key: "camera", icon: "picture" },
  { key: "gallery", icon: "image" },
  { key: "file", icon: "clipboard" },
];

export const ORDER_THUMBS = 4;

export const TILE_WIDTH = "48.5%";
export const TILE_ROW = {
  flexDirection: "row",
  flexWrap: "wrap",
  justifyContent: "space-between",
  rowGap: 10,
} as const;
