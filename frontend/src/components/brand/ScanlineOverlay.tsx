import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import styles from "./brand.module.css";

export type ScanlineOverlayProps = HTMLAttributes<HTMLDivElement>;

export function ScanlineOverlay({ className, ...rest }: ScanlineOverlayProps) {
  return <div aria-hidden="true" className={clsx(styles.scanlines, className)} {...rest} />;
}
