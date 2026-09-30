import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import styles from "./brand.module.css";

export type ScanlineOverlayProps = HTMLAttributes<HTMLDivElement>;

/**
 * Faint horizontal scanlines (1 px every 4 px) laid over the console while
 * scanning. Absolutely positioned over a `position: relative` host.
 */
export function ScanlineOverlay({ className, ...rest }: ScanlineOverlayProps) {
  return <div aria-hidden="true" className={clsx(styles.scanlines, className)} {...rest} />;
}
